import { randomUUID } from 'node:crypto'
import { Hono } from 'hono'
import { z } from 'zod'
import type { HomeSummary, ScanListItem, ScanResponse, ShareSource } from '@sharescan/sdk/types'
import { parseSharedText } from '@sharescan/sdk/parse'
import { requireDevice, type Env } from '../auth'
import { nowIso } from '../db'
import { ApiError } from '../errors'
import { recordShare } from '../domain/shillers'
import { getVerdict } from '../domain/verdict'
import { addressSchema, shareSourceSchema } from './schemas'
import { parseWith, readJson } from '../validate'

export const scans = new Hono<Env>()

scans.post('/parse', async (c) => {
  const { text } = parseWith(z.object({ text: z.string().max(10_000) }), await readJson(c.req))
  return c.json(parseSharedText(text))
})

scans.post('/scans', async (c) => {
  const device = requireDevice(c.get('device'))
  const ctx = c.get('ctx')
  const body = parseWith(
    z
      .object({
        address: addressSchema.optional(),
        text: z.string().max(10_000).optional(),
        source: shareSourceSchema.optional(),
      })
      .refine((b) => b.address || b.text, 'send address or text'),
    await readJson(c.req),
  )

  let address = body.address
  let source: ShareSource | null = body.source ?? null
  if (!address) {
    const parsed = parseSharedText(body.text!)
    if (!parsed.ok) {
      throw new ApiError(
        'NO_SOLANA_ADDRESS',
        parsed.reason === 'evm_address'
          ? 'This looks like an Ethereum address. ShareScan only checks Solana tokens.'
          : "We couldn't find a Solana address in what you shared.",
        parsed,
      )
    }
    address = parsed.address
    source = source ?? parsed.source
  }
  const finalSource: ShareSource = source ?? { kind: 'manual', label: 'Manual entry' }

  const verdict = await getVerdict(ctx, address, { source: finalSource })
  const scanId = randomUUID()
  ctx.db
    .prepare(
      `INSERT INTO scans (id, device_id, mint, symbol, name, image_url, decimals, score, level, source_kind, source_handle, source_label, price_usd, scanned_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      scanId,
      device.id,
      verdict.token.mint,
      verdict.token.symbol,
      verdict.token.name,
      verdict.token.imageUrl,
      verdict.token.decimals,
      verdict.score,
      verdict.level,
      finalSource.kind,
      finalSource.handle ?? null,
      finalSource.label,
      verdict.market.priceUsd,
      nowIso(),
    )
  recordShare(ctx, finalSource, verdict)
  return c.json<ScanResponse>({ scanId, verdict })
})

scans.get('/scans', (c) => {
  const device = requireDevice(c.get('device'))
  const limit = Math.min(100, Math.max(1, Number(c.req.query('limit') ?? 20) || 20))
  const rows = c
    .get('ctx')
    .db.prepare('SELECT * FROM scans WHERE device_id = ? ORDER BY scanned_at DESC LIMIT ?')
    .all(device.id, limit) as Record<string, string | number | null>[]
  const items: ScanListItem[] = rows.map((r) => ({
    scanId: String(r.id),
    token: {
      mint: String(r.mint),
      name: String(r.name),
      symbol: String(r.symbol),
      imageUrl: (r.image_url as string | null) ?? null,
      decimals: (r.decimals as number | null) ?? null,
    },
    score: Number(r.score),
    level: r.level as ScanListItem['level'],
    source: r.source_kind
      ? {
          kind: r.source_kind as NonNullable<ScanListItem['source']>['kind'],
          handle: (r.source_handle as string | null) ?? undefined,
          label: String(r.source_label),
        }
      : null,
    scannedAt: String(r.scanned_at),
  }))
  return c.json({ items })
})

scans.get('/me/summary', (c) => {
  const device = requireDevice(c.get('device'))
  const db = c.get('ctx').db
  const weekAgo = new Date(Date.now() - 7 * 24 * 3600_000).toISOString()
  const scansThisWeek = (
    db.prepare('SELECT COUNT(*) AS n FROM scans WHERE device_id = ? AND scanned_at >= ?').get(device.id, weekAgo) as {
      n: number
    }
  ).n
  const highRiskSkipped = (
    db
      .prepare(
        `SELECT COUNT(DISTINCT mint) AS n FROM scans s WHERE s.device_id = ? AND s.scanned_at >= ? AND s.level = 'HIGH'
         AND NOT EXISTS (SELECT 1 FROM swaps w WHERE w.device_id = s.device_id AND w.output_mint = s.mint AND w.signature IS NOT NULL)`,
      )
      .get(device.id, weekAgo) as { n: number }
  ).n
  const watching = (db.prepare('SELECT COUNT(*) AS n FROM watches WHERE device_id = ?').get(device.id) as { n: number })
    .n
  return c.json<HomeSummary>({ scansThisWeek, highRiskSkipped, watching })
})
