// Проверка прод-конфига сервера: deploy/docker-compose.prod.yml, deploy/Caddyfile
// и deploy/deploy.sh держат обещания, которые легко нарушить одной строкой.
// Падает с exit 1 и списком нарушений.
// Запуск: bun scripts/check-deploy-config.ts [compose] [Caddyfile] [deploy.sh]
// (есть в CI и в preflight deploy.sh; аргументы — чтобы прогнать старую версию).
//
// Зачем: сервер общий. Caddy на нём обслуживает и соседние проекты, а они
// подключаются к нашей сети deploy_default. Аудит 30.09 нашёл, что в той же
// сети жили Redis без пароля, Postgres и API, — соседний контейнер мог читать
// очереди и отправлять сообщения от ботов клиентов. Достаточно добавить сервис
// без ключа networks, и он снова окажется рядом с чужими контейнерами: compose
// кладёт такой сервис в default молча.
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..")
const [composePath, caddyPath, deployPath] = [
  process.argv[2] ?? join(ROOT, "deploy/docker-compose.prod.yml"),
  process.argv[3] ?? join(ROOT, "deploy/Caddyfile"),
  process.argv[4] ?? join(ROOT, "deploy/deploy.sh"),
]

type Networks = string[] | Record<string, { aliases?: string[] } | null> | undefined
type Service = {
  command?: string[] | string
  healthcheck?: { test?: string[] | string }
  networks?: Networks
  ports?: string[]
  volumes?: string[]
}
type Compose = { services: Record<string, Service>; networks?: Record<string, unknown> }

const compose = Bun.YAML.parse(readFileSync(composePath, "utf8")) as Compose
const caddyfile = readFileSync(caddyPath, "utf8")
const deploySh = readFileSync(deployPath, "utf8")

const problems: string[] = []
const netNames = (n: Networks): string[] => (Array.isArray(n) ? n : Object.keys(n ?? {}))
const asText = (v: string[] | string | undefined): string =>
  Array.isArray(v) ? v.join(" ") : (v ?? "")

// 1. В default (deploy_default, куда подключаются соседи) — только caddy.
for (const [name, svc] of Object.entries(compose.services)) {
  const nets = netNames(svc.networks)
  if (name === "caddy") {
    // Без ключа networks сервис и так в default; с ключом — только если назван.
    if (nets.length > 0 && !nets.includes("default")) {
      problems.push("caddy не в сети default — соседи (vendlingo, dino) останутся без Caddy")
    }
    continue
  }
  if (nets.length === 0) {
    problems.push(`${name}: нет ключа networks — compose положит сервис в deploy_default к соседям`)
  } else if (nets.includes("default")) {
    problems.push(`${name}: подключён к default — это сеть, общая с чужими контейнерами`)
  }
}

// Сеть default должна остаться такой, какой её знают соседи.
if (compose.networks && "default" in compose.networks) {
  problems.push("networks.default объявлена явно — соседи ищут deploy_default в прежнем виде")
}

// 2. Caddy ходит в API по уникальному имени, которое у API есть в общей с Caddy сети.
const replyraBlock = caddyfile.slice(caddyfile.indexOf("{$API_DOMAIN"))
const blockEnd = replyraBlock.search(/^}/m)
const block = blockEnd === -1 ? replyraBlock : replyraBlock.slice(0, blockEnd)
const upstream = block.match(/^\s*reverse_proxy\s+([\w.-]+):(\d+)/m)
if (!block.startsWith("{$API_DOMAIN") || !upstream) {
  problems.push("Caddyfile: не нашёл блок {$API_DOMAIN…} с reverse_proxy host:port")
} else {
  const host = upstream[1] as string
  const caddyNets = netNames(compose.services.caddy?.networks)
  const apiNets = compose.services.api?.networks
  const reachable =
    apiNets && !Array.isArray(apiNets)
      ? caddyNets.some((n) => n !== "default" && apiNets[n]?.aliases?.includes(host))
      : false
  if (!reachable) {
    problems.push(
      `Caddyfile: апстрим «${host}» — не алиас api в сети, общей с caddy (кроме default). Имя вроде «api» есть и у соседей: Docker DNS может ответить чужим контейнером`,
    )
  }
  if (!/^\s*encode\s/m.test(block)) {
    problems.push("Caddyfile: в блоке Replyra нет encode — embed.js и JSON уходят несжатыми")
  }
}

// 2б. Сайт (web): Caddy ходит в него по уникальному имени, а сам он не видит
// базу и Redis — данные только через API.
const web = compose.services.web
if (web) {
  const webNets = web.networks
  const webUpstream = caddyfile.match(/^\s*reverse_proxy\s+(replyra-web):(\d+)/m)
  const caddyNets = netNames(compose.services.caddy?.networks)
  const aliased =
    webNets && !Array.isArray(webNets)
      ? caddyNets.some((n) => n !== "default" && webNets[n]?.aliases?.includes("replyra-web"))
      : false
  if (!webUpstream || !aliased) {
    problems.push(
      "web: Caddyfile должен ходить в replyra-web — алиас сервиса web в сети, общей с caddy (кроме default)",
    )
  }
  if (netNames(webNets).includes("backend")) {
    problems.push("web подключён к backend — сайту незачем видеть Postgres и Redis напрямую")
  }
  // Оптимизатор картинок Next наружу закрыт: сайту он не нужен, а чужому это
  // способ грузить наши два ядра перекодированием.
  if (
    !/^\s*respond\s+@next_image\s+404/m.test(caddyfile) ||
    !/^\s*@next_image\s+path\s+\/_next\/image\*/m.test(caddyfile)
  ) {
    problems.push("web: в Caddyfile нет блока, закрывающего /_next/image (respond @next_image 404)")
  }
  // Сайт читает x-real-ip первым (api-forward.ts) и по нему считаются лимиты
  // входа. Без перезаписи в Caddy этот заголовок целиком в руках клиента.
  if (!/^\s*header_up\s+X-Real-IP\s+\{remote_host\}/m.test(caddyfile)) {
    problems.push(
      "web: в Caddyfile нет `header_up X-Real-IP {remote_host}` — посетитель сможет подделать свой адрес",
    )
  }
}

// 3. Redis с паролем, и healthcheck это видит.
const redis = compose.services.redis
if (!asText(redis?.command).includes("--requirepass")) {
  problems.push("redis запущен без --requirepass")
}
if (!asText(redis?.healthcheck?.test).includes("PONG")) {
  problems.push("redis healthcheck не проверяет PONG — redis-cli выходит с 0 и на NOAUTH")
}

// 4. Caddyfile смонтирован каталогом и перечитывается деплоем.
const caddyVolumes = compose.services.caddy?.volumes ?? []
if (caddyVolumes.some((v) => /:\/etc\/caddy\/Caddyfile(:|$)/.test(v))) {
  problems.push("caddy монтирует Caddyfile одним файлом — после rsync контейнер видит старый inode")
}
if (!deploySh.includes("caddy reload")) {
  problems.push("deploy.sh не делает caddy reload — правки Caddyfile не применяются")
}

// 5. HTTP/3: Caddy объявляет h3 в alt-svc, значит UDP 443 должен быть открыт.
if (!(compose.services.caddy?.ports ?? []).includes("443:443/udp")) {
  problems.push("caddy без 443:443/udp — alt-svc обещает HTTP/3, которого нет")
}

// 6. Уборка кэша сборки: без неё он рос на 10–14 ГБ в месяц.
if (!deploySh.includes("docker builder prune")) {
  problems.push("deploy.sh не чистит кэш сборки (docker builder prune)")
}

if (problems.length > 0) {
  console.error(`✗ прод-конфиг: ${problems.length} нарушений`)
  for (const p of problems) console.error(`    ${p}`)
  process.exit(1)
}
console.log(
  `✓ прод-конфиг: ${Object.keys(compose.services).length} сервисов, в общей сети только caddy`,
)
