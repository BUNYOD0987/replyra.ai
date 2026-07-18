/**
 * In-memory daily limits for the public demo endpoint.
 *
 * Deliberately not Redis-backed: the API runs as a single Render instance, the
 * counters guard a marketing demo (not billing), and losing them on restart
 * only resets a *stricter* state to a fresh day. Day boundaries are UTC.
 */
export function createDailyLimiter(opts: { perKey: number; global: number }) {
  let day = ""
  let globalCount = 0
  const perKey = new Map<string, number>()

  function roll(now: number) {
    const d = new Date(now).toISOString().slice(0, 10)
    if (d !== day) {
      day = d
      globalCount = 0
      perKey.clear()
    }
  }

  return {
    /** Count one hit for `key`; false when the key is over its daily budget. */
    allowKey(key: string, now = Date.now()): boolean {
      roll(now)
      const n = (perKey.get(key) ?? 0) + 1
      perKey.set(key, n)
      return n <= opts.perKey
    },
    /** Count one global (paid) generation; false when the day's cap is spent. */
    allowGlobal(now = Date.now()): boolean {
      roll(now)
      globalCount += 1
      return globalCount <= opts.global
    },
  }
}
