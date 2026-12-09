import { Hono } from 'hono'
import type { ChartRange, ChartResponse, TokenDetail, Verdict } from '@sharescan/sdk/types'
import type { Env } from '../auth'
import { getFlagSummary } from '../domain/flags'
import { ATTRIBUTION, loadTokenFacts, mainPoolOf } from '../domain/token'
import { getVerdict } from '../domain/verdict'
import { ApiError } from '../errors'
import type { OhlcvTimeframe } from '../services/coingecko'
import { assertAddress } from '../validate'

export const tokens = new Hono<Env>()

tokens.get('/:mint', async (c) => {
  const ctx = c.get('ctx')
  const mint = assertAddress(c.req.param('mint'), 'mint')
  const device = c.get('device')
  const facts = await loadTokenFacts(ctx, mint)
  const last = ctx.db
    .prepare('SELECT score, level, scanned_at FROM scans WHERE mint = ? ORDER BY scanned_at DESC LIMIT 1')
    .get(facts.token.mint) as { score: number; level: 'LOW' | 'MEDIUM' | 'HIGH'; scanned_at: string } | undefined
  const cachedVerdict = ctx.cache.get<Verdict>(`verdict:${facts.token.mint}`)
  const watching = device
    ? Boolean(ctx.db.prepare('SELECT 1 FROM watches WHERE device_id = ? AND mint = ?').get(device.id, facts.token.mint))
    : false
  const verdict = cachedVerdict
    ? {
        score: cachedVerdict.score,
        level: cachedVerdict.level,
        headline: cachedVerdict.headline,
        scannedAt: cachedVerdict.scannedAt,
        redFlagCount: cachedVerdict.findings.filter((f) => f.severity !== 'ok').length,
      }
    : last
      ? { score: last.score, level: last.level, headline: '', scannedAt: last.scanned_at, redFlagCount: -1 }
      : null
  return c.json<TokenDetail>({ token: facts.token, market: facts.market, verdict, watching, attribution: ATTRIBUTION })
})

tokens.get('/:mint/verdict', async (c) => {
  const mint = assertAddress(c.req.param('mint'), 'mint')
  return c.json(await getVerdict(c.get('ctx'), mint, { fresh: c.req.query('fresh') === 'true' }))
})

const RANGES: Record<ChartRange, { timeframe: OhlcvTimeframe; aggregate: number; limit: number }> = {
  '1h': { timeframe: 'minute', aggregate: 1, limit: 60 },
  '6h': { timeframe: 'minute', aggregate: 5, limit: 72 },
  '1d': { timeframe: 'minute', aggregate: 15, limit: 96 },
  '1w': { timeframe: 'hour', aggregate: 1, limit: 168 },
}

tokens.get('/:mint/chart', async (c) => {
  const ctx = c.get('ctx')
  const mint = assertAddress(c.req.param('mint'), 'mint')
  const range = (c.req.query('range') ?? '1d') as ChartRange
  const spec = RANGES[range]
  if (!spec) throw new ApiError('BAD_REQUEST', 'range must be one of 1h, 6h, 1d, 1w')
  const pool = mainPoolOf(await ctx.coingecko.tokenPools(mint))
  if (!pool) return c.json<ChartResponse>({ range, pool: null, points: [], attribution: ATTRIBUTION })
  const ohlcv = await ctx.coingecko.poolOhlcv(pool.address, spec.timeframe, spec.aggregate, spec.limit, mint)
  const points = ohlcv
    .map((row) => ({ t: row[0]!, price: row[4]! }))
    .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.price))
    .sort((a, b) => a.t - b.t)
  return c.json<ChartResponse>({ range, pool: pool.address, points, attribution: ATTRIBUTION })
})

tokens.get('/:mint/flags', async (c) => {
  const mint = assertAddress(c.req.param('mint'), 'mint')
  return c.json(await getFlagSummary(c.get('ctx'), mint))
})
