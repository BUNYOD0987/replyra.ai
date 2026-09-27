/**
 * Подсети, из которых Telegram шлёт вебхуки (core.telegram.org/bots/webhooks):
 * 149.154.160.0/20 и 91.108.4.0/22. Подделать их нельзя: адрес берётся из
 * последнего звена x-forwarded-for, которое пишет Caddy по TCP-соединению.
 */
const TELEGRAM_NETS: ReadonlyArray<readonly [base: number, bits: number]> = [
  [ipv4ToInt("149.154.160.0") as number, 20],
  [ipv4ToInt("91.108.4.0") as number, 22],
]

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".")
  if (parts.length !== 4) return null
  let n = 0
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null
    const v = Number(p)
    if (v > 255) return null
    n = n * 256 + v
  }
  return n
}

export function isTelegramIp(ip: string): boolean {
  const n = ipv4ToInt(ip)
  if (n === null) return false
  return TELEGRAM_NETS.some(([base, bits]) => {
    const size = 2 ** (32 - bits)
    return n >= base && n < base + size
  })
}
