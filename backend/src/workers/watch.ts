/**
 * Watch alerts worker. Every WATCH_POLL_SECONDS it checks each watched mint
 * once (shared across devices) and creates alerts per device:
 *
 * - liquidity_drop: main-pool liquidity fell liquidityDropPct below the
 *   highest level seen since the device started watching.
 * - large_sell: a single sell of this token above largeSellUsd.
 * - route_available: Jupiter can now route SOL -> token (opt-in per watch).
 *
 * Alerts are stored (Watch tab banner) and pushed via Expo unless push is
 * off or the device is in quiet hours.
 */
import { randomUUID } from 'node:crypto'
import { SOL_MINT, type AlertType, type PushPayload } from '@sharescan/sdk/types'
import type { AppContext } from '../context'
import { nowIso } from '../db'
import { formatAmount, formatPct, formatUsdCompact } from '../domain/format'
import { inQuietHours } from '../domain/quiet-hours'
import { mainPoolOf } from '../domain/token'
import { mapLimit, toSettings, type SettingsRow, type WatchRow } from '../domain/watchlist'
import { log } from '../log'
import { num, type CgTrade } from '../services/coingecko'

type Row = WatchRow & SettingsRow & { expo_push_token: string | null; wallet: string | null }

interface NewAlert {
  deviceId: string
  mint: string
  symbol: string
  type: AlertType
  title: string
  body: string
  data: Record<string, number | string | null>
  dedupeKey: string
}

export async function runWatchCycle(ctx: AppContext): Promise<number> {
  const rows = ctx.db
    .prepare(
      `SELECT w.*, s.push_enabled, s.liquidity_drop_pct, s.large_sell_usd, s.quiet_start, s.quiet_end, s.quiet_tz,
              d.expo_push_token, d.wallet
       FROM watches w JOIN devices d ON d.id = w.device_id JOIN settings s ON s.device_id = w.device_id`,
    )
    .all() as unknown as Row[]
  if (rows.length === 0) return 0

  const byMint = new Map<string, Row[]>()
  for (const row of rows) byMint.set(row.mint, [...(byMint.get(row.mint) ?? []), row])

  const alerts: NewAlert[] = []
  await mapLimit([...byMint.entries()], 4, async ([mint, watchers]) => {
    try {
      alerts.push(...(await checkMint(ctx, mint, watchers)))
    } catch (error) {
      log.warn('watch check failed', { mint, error: String(error) })
    }
  })

  const inserted = storeAlerts(ctx, alerts)
  await pushAlerts(ctx, inserted, rows)
  if (inserted.length) log.info('watch alerts', { count: inserted.length })
  return inserted.length
}

async function checkMint(ctx: AppContext, mint: string, watchers: Row[]): Promise<NewAlert[]> {
  const out: NewAlert[] = []
  const pools = await ctx.coingecko.tokenPools(mint)
  const pool = mainPoolOf(pools)
  const liquidity = num(pool?.reserve_in_usd)
  const updateBaseline = ctx.db.prepare('UPDATE watches SET baseline_liquidity = ? WHERE device_id = ? AND mint = ?')

  // Liquidity drops ---------------------------------------------------------
  if (liquidity !== null) {
    for (const w of watchers) {
      const baseline = w.baseline_liquidity
      if (baseline === null || liquidity > baseline) {
        updateBaseline.run(liquidity, w.device_id, mint)
        continue
      }
      const dropPct = ((baseline - liquidity) / baseline) * 100
      if (dropPct >= w.liquidity_drop_pct) {
        const removed = baseline - liquidity
        out.push({
          deviceId: w.device_id,
          mint,
          symbol: w.symbol,
          type: 'liquidity_drop',
          title: `${w.name} liquidity down ${formatPct(dropPct)}`,
          body: `${formatUsdCompact(removed)} left the main pool.${await holdingSentence(ctx, w)}`,
          data: { dropPct: Math.round(dropPct), removedUsd: Math.round(removed), liquidityUsd: Math.round(liquidity) },
          dedupeKey: `liq:${mint}:${Math.round(liquidity)}`,
        })
        // Re-arm from the new level so the next alert needs a further drop.
        updateBaseline.run(liquidity, w.device_id, mint)
      }
    }
  }

  // Large sells -------------------------------------------------------------
  if (pool) {
    const minThreshold = Math.min(...watchers.map((w) => w.large_sell_usd))
    const trades = await ctx.coingecko.poolTrades(pool.address, minThreshold)
    // A sell of *our* token is a trade whose input is our mint.
    const sells = trades.filter(
      (t) => t.from_token_address === mint || (t.kind === 'sell' && pool.baseTokenAddress === mint),
    )
    const priceMove = num(pool.price_change_percentage?.m5)
    const markChecked = ctx.db.prepare('UPDATE watches SET last_trade_check = ? WHERE device_id = ? AND mint = ?')
    const now = nowIso()
    for (const w of watchers) {
      const since = w.last_trade_check ?? w.added_at
      const fresh = sells.filter((t) => t.block_timestamp > since && Number(t.volume_in_usd) >= w.large_sell_usd)
      markChecked.run(now, w.device_id, mint)
      if (fresh.length === 0) continue
      const biggest = fresh.reduce((a, b) => (Number(b.volume_in_usd) > Number(a.volume_in_usd) ? b : a))
      out.push(largeSellAlert(w, mint, biggest, fresh.length, priceMove))
    }
  }

  // Route opened ------------------------------------------------------------
  const routeWatchers = watchers.filter((w) => w.notify_on_route === 1)
  if (routeWatchers.length && (await ctx.jupiter.hasRoute(mint, SOL_MINT).catch(() => false))) {
    const clear = ctx.db.prepare('UPDATE watches SET notify_on_route = 0 WHERE device_id = ? AND mint = ?')
    for (const w of routeWatchers) {
      clear.run(w.device_id, mint)
      out.push({
        deviceId: w.device_id,
        mint,
        symbol: w.symbol,
        type: 'route_available',
        title: `${w.symbol} is tradable now`,
        body: 'Jupiter found a swap route. Rescan before you buy.',
        data: {},
        dedupeKey: `route:${mint}`,
      })
    }
  }
  return out
}

function largeSellAlert(w: Row, mint: string, trade: CgTrade, count: number, priceMove: number | null): NewAlert {
  const size = formatUsdCompact(Number(trade.volume_in_usd))
  const move = priceMove === null ? '' : ` Price moved ${priceMove > 0 ? '+' : '−'}${Math.abs(priceMove).toFixed(1)}%.`
  return {
    deviceId: w.device_id,
    mint,
    symbol: w.symbol,
    type: 'large_sell',
    title: `Large sell on ${w.name}`,
    body: count > 1 ? `${count} large sells, the biggest ${size}.${move}` : `One wallet sold ${size}.${move}`,
    data: {
      volumeUsd: Math.round(Number(trade.volume_in_usd)),
      count,
      priceMovePct: priceMove,
      txHash: trade.tx_hash,
      seller: trade.tx_from_address,
    },
    dedupeKey: `sell:${trade.tx_hash}`,
  }
}

async function holdingSentence(ctx: AppContext, w: Row): Promise<string> {
  if (!w.wallet) return ''
  try {
    const accounts = await ctx.rpc.getTokenAccounts(w.wallet, w.mint)
    const total = accounts.reduce((sum, a) => sum + Number(a.uiAmountString), 0)
    return total > 0 ? ` You hold ${formatAmount(String(total))} ${w.symbol}.` : ''
  } catch {
    return ''
  }
}

function storeAlerts(ctx: AppContext, alerts: NewAlert[]): (NewAlert & { id: string })[] {
  const insert = ctx.db.prepare(
    `INSERT OR IGNORE INTO alerts (id, device_id, mint, symbol, type, title, body, data_json, dedupe_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  const inserted: (NewAlert & { id: string })[] = []
  for (const alert of alerts) {
    const id = randomUUID()
    const res = insert.run(
      id,
      alert.deviceId,
      alert.mint,
      alert.symbol,
      alert.type,
      alert.title,
      alert.body,
      JSON.stringify(alert.data),
      alert.dedupeKey,
      nowIso(),
    )
    if (res.changes > 0) inserted.push({ ...alert, id })
  }
  return inserted
}

async function pushAlerts(ctx: AppContext, alerts: (NewAlert & { id: string })[], rows: Row[]) {
  const devices = new Map(rows.map((r) => [r.device_id, r]))
  const messages = alerts.flatMap((alert) => {
    const device = devices.get(alert.deviceId)
    if (!device?.expo_push_token) return []
    const settings = toSettings(device)
    if (!settings.pushEnabled || inQuietHours(settings.quietHours)) return []
    const payload: PushPayload = {
      alertId: alert.id,
      type: alert.type,
      mint: alert.mint,
      categoryId: alert.type === 'route_available' ? 'route_alert' : 'watch_alert',
    }
    return [
      {
        to: device.expo_push_token,
        title: alert.title,
        body: alert.body,
        data: { ...payload },
        categoryId: payload.categoryId,
        channelId: 'watch-alerts',
        priority: 'high' as const,
        sound: 'default' as const,
      },
    ]
  })
  if (messages.length === 0) return
  const { deadTokens } = await ctx.push.send(messages)
  const markPushed = ctx.db.prepare('UPDATE alerts SET pushed = 1 WHERE id = ?')
  for (const a of alerts) markPushed.run(a.id)
  const drop = ctx.db.prepare('UPDATE devices SET expo_push_token = NULL WHERE expo_push_token = ?')
  for (const token of deadTokens) drop.run(token)
}
