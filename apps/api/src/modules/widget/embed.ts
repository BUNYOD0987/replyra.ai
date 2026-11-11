/**
 * The embeddable widget script.
 *
 * Served as JavaScript from the API so the customer pastes exactly one line
 * into their site and never has to host, update, or version anything.
 *
 * Written against the DOM directly, with no framework and no build step: it
 * runs inside someone else's page, and every kilobyte and every global we add
 * is a kilobyte and a global their site has to live with. The whole UI lives
 * in a shadow root so their CSS cannot bleed into ours and — more importantly —
 * ours cannot break their layout.
 */
export function widgetScript(apiUrl: string): string {
  return `(function () {
  var s = document.currentScript
  var key = s && s.getAttribute("data-key")
  if (!key) return console.error("[replyra] data-key is missing on the script tag")
  // Страница чата (/c/<ключ> на нашем сайте): окно сразу открыто и занимает
  // весь экран, кнопки-пузыря и крестика нет — закрывать тут нечего.
  var PAGE = s.getAttribute("data-mode") === "page"
  // "qr" — посетитель пришёл с QR-таблички в заведении.
  var SRC = s.getAttribute("data-source") === "qr" ? "qr" : null
  var API = ${JSON.stringify(apiUrl)}
  var BASE = API + "/widget/" + encodeURIComponent(key)

  // Ключ сессии открывает и переписку (GET /history), поэтому новые ключи —
  // из криптографического генератора, а не из Math.random. Выданные раньше
  // продолжают работать.
  function newSid() {
    try {
      var b = new Uint8Array(12)
      crypto.getRandomValues(b)
      var h = "w"
      for (var i = 0; i < b.length; i++) h += (b[i] < 16 ? "0" : "") + b[i].toString(16)
      return h
    } catch (e) {
      return "w" + Math.random().toString(36).slice(2) + Date.now().toString(36)
    }
  }

  // Отметка «посетитель уже писал этому виджету»: только тогда есть что
  // восстанавливать. Без неё каждая загрузка каждой страницы сайта стоила бы
  // лишнего запроса, хотя пишет в чат малая доля посетителей.
  var CHAT_MARK = "replyra_chat:" + key
  var chatted = false
  var sid = null
  try {
    sid = localStorage.getItem("replyra_sid")
    if (!sid) {
      sid = newSid()
      localStorage.setItem("replyra_sid", sid)
    }
    chatted = localStorage.getItem(CHAT_MARK) === "1"
  } catch (e) {
    // Private mode / blocked storage: fall back to a per-page session rather
    // than refusing to run.
    sid = newSid()
  }
  function markChatted() {
    if (chatted) return
    chatted = true
    try {
      localStorage.setItem(CHAT_MARK, "1")
    } catch (e) {}
  }

  // Переписка переживает F5 и переход по страницам сайта: раньше окно после
  // каждой загрузки показывало одно приветствие, хотя бот помнил разговор.
  // Запрос уходит сразу, параллельно с /config, — кнопка не ждёт его.
  var historyReq = chatted
    ? fetch(BASE + "/history?sessionId=" + encodeURIComponent(sid))
        .then(function (r) { return r.ok ? r.json() : null })
        .catch(function () { return null })
    : null

  var host = document.createElement("div")
  // Скрыт до ответа /config: иначе кнопка мигала цветом по умолчанию и
  // только потом перекрашивалась в цвет, выбранный владельцем.
  host.style.cssText = "position:fixed;bottom:0;right:0;z-index:2147483000;display:none"
  var root = host.attachShadow ? host.attachShadow({ mode: "open" }) : host
  document.body.appendChild(host)

  var cfg = { accent: "#121613", title: "Chat", greeting: "" }
  // Тексты отказов приезжают из /config вместе с языком агента. До ответа
  // конфига держим английский: пустая строка здесь означала бы пустой пузырь.
  var errs = {
    quota: "Sorry, I can't reply right now. Leave a message and a manager will get back to you.",
    busy: "Too many messages at once. Please wait a moment and try again.",
    paused: "A manager is handling this chat — they will reply shortly.",
    generic: "Could not send the message. Please try again in a minute.",
  }
  // Имена кнопок и поля для диктора — тоже из /config, на языке агента.
  var labels = { open: "Open chat", close: "Close chat", input: "Message", send: "Send" }

  var style = document.createElement("style")
  root.appendChild(style)
  var wrap = document.createElement("div")
  root.appendChild(wrap)

  // Текст на цветном фоне: белый, а на светлом цвете (жёлтый, пастель) —
  // тёмный: белое на светлом не читается. Порог — по яркости цвета.
  function ink(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(hex || "")
    if (!m) return "#fff"
    var n = parseInt(m[1], 16)
    var ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(function (v) {
      v /= 255
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
    })
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2] > 0.45 ? "#111" : "#fff"
  }

  function css() {
    var fg = ink(cfg.accent)
    style.textContent = [
      ":host,*{box-sizing:border-box}",
      ".btn{position:fixed;right:20px;bottom:20px;width:56px;height:56px;border-radius:50%;border:0;cursor:pointer;",
      "background:" + cfg.accent + ";color:" + fg + ";font-size:24px;line-height:1;box-shadow:0 8px 24px rgba(0,0,0,.18);",
      "display:grid;place-items:center;transition:transform .2s}",
      ".btn:hover{transform:scale(1.06)}",
      ".panel{position:fixed;right:20px;bottom:88px;width:360px;max-width:calc(100vw - 32px);height:520px;",
      "max-height:calc(100vh - 120px);background:#fff;border-radius:16px;overflow:hidden;display:none;flex-direction:column;",
      "box-shadow:0 16px 48px rgba(0,0,0,.22);font:14px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111}",
      ".panel.open{display:flex}",
      ".hd{padding:14px 16px;background:" + cfg.accent + ";color:" + fg + ";font-weight:600;display:flex;justify-content:space-between;align-items:center}",
      ".hd button{background:transparent;border:0;color:" + fg + ";font-size:20px;cursor:pointer;line-height:1}",
      ".log{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px;background:#fafafa}",
      ".m{max-width:85%;padding:9px 12px;border-radius:14px;white-space:pre-wrap;word-wrap:break-word}",
      ".u{align-self:flex-end;background:" + cfg.accent + ";color:" + fg + ";border-bottom-right-radius:4px}",
      ".a{align-self:flex-start;background:#fff;border:1px solid #e9e9e9;border-bottom-left-radius:4px}",
      ".src{align-self:flex-start;font-size:11px;color:#888;padding:0 4px}",
      ".ft{display:flex;gap:8px;padding:10px;border-top:1px solid #eee;background:#fff}",
      // 16px, а не шрифт панели (14px): iOS Safari увеличивает всю страницу
      // при фокусе на поле со шрифтом мельче 16px. Размер стоит ПОСЛЕ
      // font:inherit — это сокращённое свойство сбрасывает и размер.
      ".ft input{flex:1;min-width:0;border:1px solid #ddd;border-radius:10px;padding:9px 12px;font:inherit;font-size:16px;outline:0}",
      ".ft input:focus{border-color:" + cfg.accent + "}",
      ".ft button{border:0;border-radius:10px;padding:0 14px;background:" + cfg.accent + ";color:" + fg + ";cursor:pointer;font:inherit}",
      ".ft button:disabled{opacity:.5;cursor:default}",
      ".sr{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}",
      // 100dvh, а не 100vh: на телефоне адресная строка браузера иначе
      // прятала бы поле ввода под нижний край.
      ".pg .btn,.pg .hd button{display:none}",
      ".pg .panel{inset:0;width:100%;max-width:none;height:100vh;height:100dvh;max-height:none;border-radius:0;box-shadow:none}",
      ".pg .hd{padding:16px 18px;font-size:16px}.pg .log{padding:16px}.pg .m{font-size:15px}",
      "@media (prefers-color-scheme:dark){.panel{background:#161616;color:#eee}.log{background:#101010}",
      ".a{background:#1e1e1e;border-color:#2a2a2a}.ft{background:#161616;border-color:#262626}",
      ".ft input{background:#1e1e1e;border-color:#2f2f2f;color:#eee}}",
    ].join("")
  }

  // Имена всем управляющим элементам: окну — заголовок, кнопкам и полю —
  // подписи из /config. Раньше у окна имени не было, кнопки назывались
  // «Chat» и «Close» на любом сайте, поле — только placeholder'ом, а кнопка
  // отправки — глифом «➤». Скрытый .sr зачитывает готовый ответ бота: без
  // него незрячий посетитель не узнавал, что ему ответили.
  wrap.innerHTML =
    '<button type="button" class="btn" aria-expanded="false">&#128172;</button>' +
    '<div class="panel" role="dialog"><div class="hd"><span class="ttl"></span>' +
    '<button type="button" class="x">&times;</button></div>' +
    '<div class="log"></div><form class="ft"><input placeholder="..." autocomplete="off" />' +
    '<button type="submit">&#10148;</button></form><div class="sr" role="status"></div></div>'

  var btn = wrap.querySelector(".btn")
  var panel = wrap.querySelector(".panel")
  var closeBtn = wrap.querySelector(".x")
  var log = wrap.querySelector(".log")
  var form = wrap.querySelector(".ft")
  var input = wrap.querySelector("input")
  var send = form.querySelector("button")
  var sr = wrap.querySelector(".sr")

  function applyLabels() {
    panel.setAttribute("aria-label", cfg.title)
    btn.setAttribute("aria-label", labels.open)
    closeBtn.setAttribute("aria-label", labels.close)
    input.setAttribute("aria-label", labels.input)
    send.setAttribute("aria-label", labels.send)
  }

  function makeBubble(cls, text) {
    var el = document.createElement("div")
    el.className = "m " + cls
    el.textContent = text
    return el
  }

  function add(cls, text) {
    var el = makeBubble(cls, text)
    log.appendChild(el)
    log.scrollTop = log.scrollHeight
    return el
  }

  // Та же фраза подряд (второй одинаковый отказ) не изменила бы текст, и
  // диктор промолчал бы — поэтому сначала очищаем.
  function announce(text) {
    sr.textContent = ""
    setTimeout(function () { sr.textContent = text }, 60)
  }

  function setOpen(open) {
    panel.classList.toggle("open", open)
    btn.setAttribute("aria-expanded", open ? "true" : "false")
  }

  btn.addEventListener("click", function () {
    var open = !panel.classList.contains("open")
    setOpen(open)
    if (!open) return
    // Пока окно было закрыто, прокрутка не считалась: восстановленная
    // переписка открывалась бы на своём начале, а не на последней реплике.
    log.scrollTop = log.scrollHeight
    input.focus()
  })
  // Закрыли окно — фокус возвращается на кнопку, с которой его открыли, а не
  // теряется в начале чужой страницы. Esc закрывает, как любой диалог.
  function closePanel() {
    if (PAGE) return
    setOpen(false)
    btn.focus()
  }
  closeBtn.addEventListener("click", closePanel)
  panel.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closePanel()
  })

  css()
  applyLabels()
  fetch(BASE + "/config")
    .then(function (r) { return r.ok ? r.json() : null })
    .then(function (c) {
      // Виджет удалён, поставлен на паузу или домен не в списке разрешённых —
      // сервер отвечает 404/403. Раньше скрипт просто оставлял на сайте
      // клиента пузырь с заголовком «Chat», который на любое сообщение
      // отвечал тишиной: посетитель писал в никуда и уходил, считая, что его
      // проигнорировали. Нет конфига — нет и кнопки.
      if (!c) {
        if (host && host.parentNode) host.parentNode.removeChild(host)
        return
      }
      cfg.accent = c.accentColor || cfg.accent
      cfg.title = c.title || cfg.title
      if (c.errors) errs = c.errors
      if (c.labels) labels = c.labels
      if (c.lang) wrap.setAttribute("lang", c.lang)
      css()
      applyLabels()
      wrap.querySelector(".ttl").textContent = cfg.title
      host.style.display = ""
      input.placeholder = c.inputPlaceholder || "..."
      if (PAGE) {
        wrap.className = "pg"
        setOpen(true)
        document.title = cfg.title
      }
      var greet = c.greeting ? add("a", c.greeting) : null
      if (!historyReq) return
      historyReq.then(function (h) {
        var list = h && h.messages
        // Посетитель успел написать до ответа сервера: история могла уже
        // включить это сообщение, и вставка задвоила бы его. Редкий случай —
        // тогда прошлая переписка просто не показывается на этой странице.
        if (!list || !list.length || sentHere) return
        var frag = document.createDocumentFragment()
        for (var i = 0; i < list.length; i++) {
          var m = list[i]
          if (m && typeof m.text === "string") frag.appendChild(makeBubble(m.role === "user" ? "u" : "a", m.text))
        }
        // Сразу под приветствием: порядок тот же, что видел посетитель.
        log.insertBefore(frag, greet ? greet.nextSibling : log.firstChild)
        log.scrollTop = log.scrollHeight
      })
    })
    .catch(function () {})

  var busy = false
  var sentHere = false
  form.addEventListener("submit", function (e) {
    e.preventDefault()
    var text = input.value.trim()
    if (!text || busy) return
    input.value = ""
    add("u", text)
    sentHere = true
    busy = true
    send.disabled = true
    var bubble = add("a", "…")
    var acc = ""

    fetch(BASE + "/message", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(SRC ? { sessionId: sid, text: text, source: SRC } : { sessionId: sid, text: text }),
    })
      .then(function (res) {
        // Сервер сохранил сообщение (2xx, в том числе 202 при операторе, а
        // также 409 пауза и 402 квота — там сообщение тоже ложится в диалог) —
        // со следующей страницы переписку стоит восстанавливать.
        if (res.ok || res.status === 409 || res.status === 402) markChatted()
        // Отказ сервера — это НЕ «что-то сломалось»: у владельца кончились
        // сообщения, агента поставили на паузу, посетитель пишет слишком
        // часто. Раньше всё это превращалось в один значок «⚠», и человек на
        // сайте магазина уходил, не поняв, что произошло.
        if (res.status === 402) throw new Error("quota")
        // 429 бывает двух родов: личный суточный лимит посетителя (снимется
        // только завтра) и общий потолок (попробовать позже). Раньше оба
        // показывались «подождите немного» — и человек ждал того, чего не будет.
        if (res.status === 429)
          return res.json().catch(function () { return {} }).then(function (b) {
            throw new Error(b && b.error === "too_many_messages" ? "limit" : "busy")
          })
        if (res.status === 409 || res.status === 202) throw new Error("paused")
        if (!res.ok || !res.body) throw new Error("generic")
        var reader = res.body.getReader()
        var dec = new TextDecoder()
        var buf = ""
        function pump() {
          return reader.read().then(function (r) {
            if (r.done) return
            buf += dec.decode(r.value, { stream: true })
            var lines = buf.split("\\n")
            buf = lines.pop() || ""
            for (var i = 0; i < lines.length; i++) {
              var ln = lines[i]
              if (ln.indexOf("data: ") !== 0) continue
              try {
                var ev = JSON.parse(ln.slice(6))
                if (ev.delta) {
                  acc += ev.delta
                  bubble.textContent = acc
                  log.scrollTop = log.scrollHeight
                } else if (ev.sources && ev.sources.length) {
                  var s = document.createElement("div")
                  s.className = "src"
                  s.textContent = ev.sourcesLabel + ": " + ev.sources.join(", ")
                  log.appendChild(s)
                } else if (ev.error) {
                  bubble.textContent = ev.error
                }
              } catch (err) {}
            }
            return pump()
          })
        }
        return pump()
      })
      .catch(function (e) {
        if (acc) return // часть ответа уже дошла — обрывать её текстом ошибки хуже
        var m = e && e.message
        bubble.textContent = errs[m] || errs.generic
      })
      .finally(function () {
        busy = false
        send.disabled = false
        // Готовый ответ (или отказ) — диктору целиком, один раз, а не по
        // кусочку на каждый пришедший фрагмент потока.
        announce(bubble.textContent)
        input.focus()
      })
  })
})();`
}
