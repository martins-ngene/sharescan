import type { MiddlewareHandler } from 'hono'
import { getConnInfo } from '@hono/node-server/conninfo'
import type { Env } from './auth'
import { ApiError } from './errors'

/**
 * Fixed-window limiter keyed by device (or IP when anonymous). It protects
 * the CoinGecko quota: the proxy is public, so without it anyone could burn
 * the key's credits through us.
 */
export function rateLimit(perMinute: number, trustProxy: boolean): MiddlewareHandler<Env> {
  const windows = new Map<string, { count: number; resetAt: number }>()
  return async (c, next) => {
    const device = c.get('device')
    let ip = 'unknown'
    if (trustProxy) ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || ip
    if (ip === 'unknown') {
      try {
        ip = getConnInfo(c).remote.address ?? ip
      } catch {
        // not running on node-server (tests)
      }
    }
    const key = device ? `d:${device.id}` : `ip:${ip}`
    const now = Date.now()
    let window = windows.get(key)
    if (!window || window.resetAt <= now) {
      window = { count: 0, resetAt: now + 60_000 }
      windows.set(key, window)
      if (windows.size > 50_000) for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k)
    }
    window.count++
    c.header('x-ratelimit-limit', String(perMinute))
    c.header('x-ratelimit-remaining', String(Math.max(0, perMinute - window.count)))
    if (window.count > perMinute) {
      c.header('retry-after', String(Math.ceil((window.resetAt - now) / 1000)))
      throw new ApiError('RATE_LIMITED', 'Too many requests. Slow down for a minute.')
    }
    await next()
  }
}
