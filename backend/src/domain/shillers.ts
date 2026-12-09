/**
 * Shiller Score: built only from real ShareScan shares. When a scan arrives
 * with an X or Telegram source, we record the first time that handle shared
 * that mint and its price. 24 hours later the settle worker prices it again.
 */
import type {
  ShareSource,
  ShareSourceKind,
  ShillerLabel,
  ShillerListItem,
  ShillerProfile,
  SharedTokenOutcome,
  Verdict,
} from '@sharescan/sdk/types'
import type { AppContext } from '../context'
import { nowIso } from '../db'
import { ApiError } from '../errors'
import { log } from '../log'
import { getFlagsForHandle } from './flags'
import { ATTRIBUTION } from './token'

export const MIN_SETTLED_FOR_SCORE = 3
const DAY_MS = 24 * 3600_000

interface ShareRow {
  handle: string
  mint: string
  kind: ShareSourceKind
  label: string
  symbol: string
  name: string
  image_url: string | null
  price_at_share: number | null
  shared_at: string
  change_24h_pct: number | null
  settled_at: string | null
}

export function recordShare(ctx: AppContext, source: ShareSource | null, verdict: Verdict) {
  if (!source?.handle || (source.kind !== 'x' && source.kind !== 'telegram')) return
  ctx.db
    .prepare(
      `INSERT OR IGNORE INTO shares (handle, mint, kind, label, symbol, name, image_url, price_at_share, shared_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      source.handle,
      verdict.token.mint,
      source.kind,
      source.label,
      verdict.token.symbol,
      verdict.token.name,
      verdict.token.imageUrl,
      verdict.market.priceUsd,
      nowIso(),
    )
}

export interface ScoreResult {
  score: number | null
  label: ShillerLabel
  summary: string
  down50Count: number
  median: number | null
}

/** Pure scoring from settled 24h outcomes (percent changes) and on-chain flags. */
export function scoreShiller(outcomes: number[], flags: { total: number; seekerGenesis: number }): ScoreResult {
  const down50Count = outcomes.filter((c) => c <= -50).length
  const median = outcomes.length ? medianOf(outcomes) : null
  if (outcomes.length < MIN_SETTLED_FOR_SCORE || median === null) {
    return {
      score: null,
      label: 'NEW',
      summary: 'Not enough track record yet. Scores appear 24 hours after shares come in.',
      down50Count,
      median,
    }
  }
  const n = outcomes.length
  const winRate = outcomes.filter((c) => c > 0).length / n
  const dumpRate = down50Count / n
  const medianFactor = Math.min(1, Math.max(0, (median + 100) / 200))
  const raw = 100 * (0.5 * (1 - dumpRate) + 0.3 * winRate + 0.2 * medianFactor)
  const penalty = Math.min(15, flags.total + flags.seekerGenesis)
  const score = Math.max(0, Math.min(100, Math.round(raw - penalty)))
  const label: ShillerLabel = score < 30 ? 'SERIAL DUMPER' : score < 50 ? 'RISKY' : score < 70 ? 'MIXED' : 'RELIABLE'
  const summary = {
    'SERIAL DUMPER': 'Most tokens this account shares lose over half their value within a day.',
    RISKY: 'Many tokens this account shares drop hard within a day.',
    MIXED: "This account's calls are hit and miss.",
    RELIABLE: 'Tokens this account shares tend to hold up after 24 hours.',
    NEW: '',
  }[label]
  return { score, label, summary, down50Count, median }
}

function medianOf(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
}

function rowsFor(ctx: AppContext, handle: string): ShareRow[] {
  return ctx.db
    .prepare('SELECT * FROM shares WHERE handle = ? ORDER BY shared_at DESC')
    .all(handle) as unknown as ShareRow[]
}

export async function getShillerProfile(ctx: AppContext, handle: string): Promise<ShillerProfile> {
  const rows = rowsFor(ctx, handle)
  const flags = await getFlagsForHandle(ctx, handle)
  if (rows.length === 0 && flags.total === 0) throw new ApiError('NOT_FOUND', 'No shares from this account yet.')
  const outcomes = rows.filter((r) => r.settled_at && r.change_24h_pct !== null).map((r) => r.change_24h_pct!)
  const result = scoreShiller(outcomes, { total: flags.total, seekerGenesis: flags.seekerGenesisCount })
  const first = rows[0]
  const shares: SharedTokenOutcome[] = rows.map((r) => ({
    mint: r.mint,
    token: { mint: r.mint, name: r.name, symbol: r.symbol, imageUrl: r.image_url, decimals: null },
    sharedAt: r.shared_at,
    change24hPct: r.settled_at ? r.change_24h_pct : null,
    pending: !r.settled_at,
  }))
  return {
    handle,
    kind: first?.kind ?? 'x',
    label: first?.label ?? `@${handle}`,
    score: result.score,
    scoreLabel: result.label,
    summary: result.summary,
    tokensShared: rows.length,
    down50Count: result.down50Count,
    median24hPct: result.median,
    shares,
    onchainFlags: flags.total,
    seekerGenesisFlags: flags.seekerGenesisCount,
    attribution: ATTRIBUTION,
  }
}

/** Search by handle prefix, or the most active accounts when query is empty. */
export function listShillers(ctx: AppContext, query: string | undefined): ShillerListItem[] {
  const q = (query ?? '').replace(/^@/, '').toLowerCase()
  const handles = ctx.db
    .prepare(
      `SELECT handle, kind, label, COUNT(*) AS shared FROM shares
       WHERE handle LIKE ? GROUP BY handle ORDER BY shared DESC LIMIT 25`,
    )
    .all(`${q}%`) as { handle: string; kind: ShareSourceKind; label: string; shared: number }[]
  return handles.map((h) => {
    const outcomes = (
      ctx.db
        .prepare(
          'SELECT change_24h_pct FROM shares WHERE handle = ? AND settled_at IS NOT NULL AND change_24h_pct IS NOT NULL',
        )
        .all(h.handle) as { change_24h_pct: number }[]
    ).map((r) => r.change_24h_pct)
    // Flags are left out of list scores to avoid an RPC call per row; the profile includes them.
    const result = scoreShiller(outcomes, { total: 0, seekerGenesis: 0 })
    return {
      handle: h.handle,
      kind: h.kind,
      label: h.label,
      score: result.score,
      scoreLabel: result.label,
      tokensShared: h.shared,
    }
  })
}

/** Prices shares that are 24h old. A token with no price any more counts as -100%. */
export async function settleDueShares(ctx: AppContext): Promise<number> {
  const due = ctx.db
    .prepare('SELECT handle, mint, price_at_share FROM shares WHERE settled_at IS NULL AND shared_at <= ? LIMIT 200')
    .all(new Date(Date.now() - DAY_MS).toISOString()) as {
    handle: string
    mint: string
    price_at_share: number | null
  }[]
  if (due.length === 0) return 0
  const prices = await ctx.coingecko.simplePrices(due.map((d) => d.mint))
  const update = ctx.db.prepare(
    'UPDATE shares SET price_24h = ?, change_24h_pct = ?, settled_at = ? WHERE handle = ? AND mint = ?',
  )
  const now = nowIso()
  for (const row of due) {
    const price = prices.get(row.mint)?.priceUsd ?? null
    let change: number | null = null
    if (row.price_at_share && row.price_at_share > 0) {
      change = price === null ? -100 : ((price - row.price_at_share) / row.price_at_share) * 100
    }
    update.run(price, change, now, row.handle, row.mint)
  }
  log.info('settled shares', { count: due.length })
  return due.length
}
