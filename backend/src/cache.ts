/**
 * Small TTL cache with in-flight de-duplication, so ten phones scanning the
 * same trending token cost one CoinGecko call, not ten.
 */
export class TtlCache {
  private readonly values = new Map<string, { value: unknown; expires: number }>()
  private readonly inflight = new Map<string, Promise<unknown>>()

  constructor(private readonly maxEntries = 5_000) {}

  get<T>(key: string): T | undefined {
    const hit = this.values.get(key)
    if (!hit) return undefined
    if (hit.expires < Date.now()) {
      this.values.delete(key)
      return undefined
    }
    return hit.value as T
  }

  set(key: string, value: unknown, ttlMs: number) {
    if (this.values.size >= this.maxEntries) {
      const oldest = this.values.keys().next().value
      if (oldest !== undefined) this.values.delete(oldest)
    }
    this.values.set(key, { value, expires: Date.now() + ttlMs })
  }

  delete(key: string) {
    this.values.delete(key)
  }

  async wrap<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
    const cached = this.get<T>(key)
    if (cached !== undefined) return cached
    const pending = this.inflight.get(key)
    if (pending) return pending as Promise<T>
    const promise = load()
      .then((value) => {
        this.set(key, value, ttlMs)
        return value
      })
      .finally(() => this.inflight.delete(key))
    this.inflight.set(key, promise)
    return promise
  }
}
