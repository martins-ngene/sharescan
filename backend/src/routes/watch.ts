import { Hono } from 'hono'
import { z } from 'zod'
import type { AlertItem, AlertSettings, WatchlistResponse } from '@sharescan/sdk/types'
import { requireDevice, type Env } from '../auth'
import { nowIso } from '../db'
import { ATTRIBUTION, loadTokenFacts } from '../domain/token'
import { buildWatchItems, getSettings } from '../domain/watchlist'
import { shareSourceSchema, settingsPatchSchema } from './schemas'
import { assertAddress, parseWith, readJson } from '../validate'
import { ApiError } from '../errors'

export const watch = new Hono<Env>()

watch.get('/watchlist', async (c) => {
  const device = requireDevice(c.get('device'))
  const ctx = c.get('ctx')
  const items = await buildWatchItems(ctx, device)
  return c.json<WatchlistResponse>({
    items,
    pollIntervalSeconds: ctx.config.WATCH_POLL_SECONDS,
    attribution: ATTRIBUTION,
  })
})

watch.put('/watchlist/:mint', async (c) => {
  const device = requireDevice(c.get('device'))
  const ctx = c.get('ctx')
  const mint = assertAddress(c.req.param('mint'), 'mint')
  const raw = c.req.header('content-length') === '0' ? {} : await readJson(c.req).catch(() => ({}))
  const body = parseWith(
    z.object({ source: shareSourceSchema.optional(), notifyOnRoute: z.boolean().optional() }),
    raw ?? {},
  )
  const facts = await loadTokenFacts(ctx, mint)
  const count = (
    ctx.db.prepare('SELECT COUNT(*) AS n FROM watches WHERE device_id = ?').get(device.id) as { n: number }
  ).n
  if (count >= 50) throw new ApiError('BAD_REQUEST', 'You can watch up to 50 tokens.')
  ctx.db
    .prepare(
      `INSERT INTO watches (device_id, mint, symbol, name, image_url, decimals, source_json, notify_on_route, baseline_liquidity, last_trade_check, added_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(device_id, mint) DO UPDATE SET notify_on_route = excluded.notify_on_route,
         source_json = COALESCE(excluded.source_json, watches.source_json)`,
    )
    .run(
      device.id,
      facts.token.mint,
      facts.token.symbol,
      facts.token.name,
      facts.token.imageUrl,
      facts.token.decimals,
      body.source ? JSON.stringify(body.source) : null,
      body.notifyOnRoute ? 1 : 0,
      facts.market.liquidityUsd,
      nowIso(),
      nowIso(),
    )
  const items = await buildWatchItems(ctx, device)
  return c.json(items.find((i) => i.token.mint === facts.token.mint)!)
})

watch.delete('/watchlist/:mint', (c) => {
  const device = requireDevice(c.get('device'))
  const mint = assertAddress(c.req.param('mint'), 'mint')
  c.get('ctx').db.prepare('DELETE FROM watches WHERE device_id = ? AND mint = ?').run(device.id, mint)
  return c.body(null, 204)
})

watch.get('/alerts', (c) => {
  const device = requireDevice(c.get('device'))
  const limit = Math.min(100, Math.max(1, Number(c.req.query('limit') ?? 20) || 20))
  const rows = c
    .get('ctx')
    .db.prepare('SELECT * FROM alerts WHERE device_id = ? ORDER BY created_at DESC LIMIT ?')
    .all(device.id, limit) as Record<string, string>[]
  const items: AlertItem[] = rows.map((r) => ({
    id: r.id!,
    type: r.type as AlertItem['type'],
    mint: r.mint!,
    symbol: r.symbol!,
    title: r.title!,
    body: r.body!,
    data: JSON.parse(r.data_json!) as AlertItem['data'],
    createdAt: r.created_at!,
  }))
  return c.json({ items })
})

watch.get('/settings', (c) => {
  const device = requireDevice(c.get('device'))
  return c.json<AlertSettings>(getSettings(c.get('ctx'), device.id))
})

watch.put('/settings', async (c) => {
  const device = requireDevice(c.get('device'))
  const ctx = c.get('ctx')
  const patch = parseWith(settingsPatchSchema, await readJson(c.req))
  const current = getSettings(ctx, device.id)
  const next: AlertSettings = { ...current, ...patch }
  ctx.db
    .prepare(
      `UPDATE settings SET push_enabled = ?, liquidity_drop_pct = ?, large_sell_usd = ?, quiet_start = ?, quiet_end = ?, quiet_tz = ?
       WHERE device_id = ?`,
    )
    .run(
      next.pushEnabled ? 1 : 0,
      next.liquidityDropPct,
      next.largeSellUsd,
      next.quietHours?.start ?? null,
      next.quietHours?.end ?? null,
      next.quietHours?.tz ?? null,
      device.id,
    )
  return c.json<AlertSettings>(next)
})
