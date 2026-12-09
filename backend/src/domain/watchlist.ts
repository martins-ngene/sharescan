import type { AlertSettings, AlertType, ShareSource, TokenSummary, WatchItem } from '@sharescan/sdk/types'
import type { AppContext } from '../context'
import type { DeviceRow } from '../auth'
import { log } from '../log'
import { mainPoolOf } from './token'
import { num } from '../services/coingecko'

export interface WatchRow {
  device_id: string
  mint: string
  symbol: string
  name: string
  image_url: string | null
  decimals: number | null
  source_json: string | null
  notify_on_route: number
  baseline_liquidity: number | null
  last_trade_check: string | null
  added_at: string
}

export interface SettingsRow {
  push_enabled: number
  liquidity_drop_pct: number
  large_sell_usd: number
  quiet_start: string | null
  quiet_end: string | null
  quiet_tz: string | null
}

export function toSettings(row: SettingsRow): AlertSettings {
  return {
    pushEnabled: row.push_enabled === 1,
    liquidityDropPct: row.liquidity_drop_pct,
    largeSellUsd: row.large_sell_usd,
    quietHours:
      row.quiet_start && row.quiet_end && row.quiet_tz
        ? { start: row.quiet_start, end: row.quiet_end, tz: row.quiet_tz }
        : null,
  }
}

export function getSettings(ctx: AppContext, deviceId: string): AlertSettings {
  const row = ctx.db.prepare('SELECT * FROM settings WHERE device_id = ?').get(deviceId) as unknown as SettingsRow
  return toSettings(row)
}

export function tokenOf(row: WatchRow): TokenSummary {
  return { mint: row.mint, name: row.name, symbol: row.symbol, imageUrl: row.image_url, decimals: row.decimals }
}

/** Builds the Watch tab rows: live price, liquidity, sparkline, triggered chips and holdings. */
export async function buildWatchItems(ctx: AppContext, device: DeviceRow): Promise<WatchItem[]> {
  const rows = ctx.db
    .prepare('SELECT * FROM watches WHERE device_id = ? ORDER BY added_at DESC')
    .all(device.id) as unknown as WatchRow[]
  if (rows.length === 0) return []

  const prices = await ctx.coingecko.simplePrices(rows.map((r) => r.mint)).catch(() => new Map())
  const holdings = new Map<string, string>()
  if (device.wallet) {
    try {
      for (const a of await ctx.rpc.getTokenAccounts(device.wallet)) holdings.set(a.mint, a.uiAmountString)
    } catch (error) {
      log.warn('holdings lookup failed', { error: String(error) })
    }
  }
  const since = new Date(Date.now() - 24 * 3600_000).toISOString()
  const triggeredStmt = ctx.db.prepare(
    'SELECT DISTINCT type FROM alerts WHERE device_id = ? AND mint = ? AND created_at >= ?',
  )

  return mapLimit(rows, 4, async (row) => {
    let liquidityUsd: number | null = null
    let sparkline: number[] = []
    try {
      const pool = mainPoolOf(await ctx.coingecko.tokenPools(row.mint))
      liquidityUsd = num(pool?.reserve_in_usd)
      if (pool) {
        const ohlcv = await ctx.coingecko.poolOhlcv(pool.address, 'hour', 1, 24, row.mint)
        sparkline = ohlcv.map((r) => r[4]!).reverse()
      }
    } catch (error) {
      log.warn('watch row enrich failed', { mint: row.mint, error: String(error) })
    }
    const price = prices.get(row.mint)
    return {
      token: tokenOf(row),
      priceUsd: price?.priceUsd ?? null,
      priceChange24hPct: price?.change24hPct ?? null,
      liquidityUsd,
      sparkline,
      triggered: (triggeredStmt.all(device.id, row.mint, since) as { type: AlertType }[]).map((t) => t.type),
      holding: holdings.get(row.mint) ?? null,
      notifyOnRoute: row.notify_on_route === 1,
      addedAt: row.added_at,
    }
  })
}

export function parseSource(json: string | null): ShareSource | null {
  if (!json) return null
  try {
    return JSON.parse(json) as ShareSource
  } catch {
    return null
  }
}

export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const index = next++
        out[index] = await fn(items[index]!)
      }
    }),
  )
  return out
}
