/**
 * Reads sharescan_flags accounts straight from the chain (getProgramAccounts
 * with memcmp filters) and decorates them with the Seeker Genesis badge.
 * Layout must match anchor/programs/sharescan_flags/src/state.rs.
 */
import { FLAG_REASONS, type FlagRecord, type FlagReason, type FlagSummary } from '@sharescan/sdk/types'
import { base58Encode } from '../base58'
import type { AppContext } from '../context'
import { nowIso } from '../db'
import { log } from '../log'

export const FLAG_DISCRIMINATOR = Buffer.from([156, 221, 153, 134, 84, 147, 165, 54])
export const FLAG_ACCOUNT_SIZE = 114
export const FLAG_OFFSETS = { flagger: 8, mint: 40, reason: 72, sourceHandle: 73, createdAt: 105, bump: 113 } as const

const SGT_RECHECK_MS = 24 * 3600_000

export interface DecodedFlag {
  address: string
  flagger: string
  mint: string
  reason: FlagReason
  sourceHandle: string | null
  createdAt: string
}

export function decodeFlag(address: string, data: Buffer): DecodedFlag | null {
  if (data.length < FLAG_ACCOUNT_SIZE || !data.subarray(0, 8).equals(FLAG_DISCRIMINATOR)) return null
  const reason = FLAG_REASONS[data[FLAG_OFFSETS.reason]!]
  if (!reason) return null
  const handleBytes = data.subarray(FLAG_OFFSETS.sourceHandle, FLAG_OFFSETS.sourceHandle + 32)
  const end = handleBytes.indexOf(0)
  const handle = handleBytes.subarray(0, end === -1 ? 32 : end).toString('utf8')
  return {
    address,
    flagger: base58Encode(data.subarray(FLAG_OFFSETS.flagger, FLAG_OFFSETS.flagger + 32)),
    mint: base58Encode(data.subarray(FLAG_OFFSETS.mint, FLAG_OFFSETS.mint + 32)),
    reason,
    sourceHandle: handle || null,
    createdAt: new Date(Number(data.readBigInt64LE(FLAG_OFFSETS.createdAt)) * 1000).toISOString(),
  }
}

function handleFilterBytes(handle: string): string {
  const out = Buffer.alloc(32)
  out.write(handle, 'utf8')
  return out.toString('base64')
}

async function fetchFlags(ctx: AppContext, filter: { mint?: string; handle?: string }): Promise<DecodedFlag[]> {
  const filters: unknown[] = [
    { dataSize: FLAG_ACCOUNT_SIZE },
    { memcmp: { offset: 0, bytes: FLAG_DISCRIMINATOR.toString('base64'), encoding: 'base64' } },
  ]
  if (filter.mint) filters.push({ memcmp: { offset: FLAG_OFFSETS.mint, bytes: filter.mint } })
  if (filter.handle) {
    filters.push({
      memcmp: { offset: FLAG_OFFSETS.sourceHandle, bytes: handleFilterBytes(filter.handle), encoding: 'base64' },
    })
  }
  const accounts = await ctx.flagsRpc.getProgramAccounts(ctx.config.FLAGS_PROGRAM_ID, filters)
  return accounts
    .map((a) => decodeFlag(a.pubkey, a.data))
    .filter((f): f is DecodedFlag => f !== null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

/** Seeker Genesis status per wallet, cached in SQLite for a day. */
export async function seekerGenesisStatus(ctx: AppContext, wallets: string[]): Promise<Map<string, boolean>> {
  const out = new Map<string, boolean>()
  const select = ctx.db.prepare('SELECT holder, checked_at FROM wallet_sgt WHERE wallet = ?')
  const upsert = ctx.db.prepare(
    'INSERT INTO wallet_sgt (wallet, holder, checked_at) VALUES (?, ?, ?) ON CONFLICT(wallet) DO UPDATE SET holder = excluded.holder, checked_at = excluded.checked_at',
  )
  for (const wallet of new Set(wallets)) {
    const row = select.get(wallet) as { holder: number; checked_at: string } | undefined
    if (row && Date.now() - Date.parse(row.checked_at) < SGT_RECHECK_MS) {
      out.set(wallet, row.holder === 1)
      continue
    }
    try {
      const accounts = await ctx.rpc.getTokenAccounts(wallet)
      const holder = await ctx.rpc.holdsSeekerGenesisToken(accounts)
      upsert.run(wallet, holder ? 1 : 0, nowIso())
      out.set(wallet, holder)
    } catch (error) {
      log.warn('sgt check failed', { wallet, error: String(error) })
      out.set(wallet, row ? row.holder === 1 : false)
    }
  }
  return out
}

export function emptyFlagSummary(): FlagSummary {
  return {
    total: 0,
    seekerGenesisCount: 0,
    byReason: Object.fromEntries(FLAG_REASONS.map((r) => [r, 0])) as Record<FlagReason, number>,
    recent: [],
  }
}

async function summarize(ctx: AppContext, flags: DecodedFlag[]): Promise<FlagSummary> {
  const summary = emptyFlagSummary()
  const sgt = await seekerGenesisStatus(
    ctx,
    flags.map((f) => f.flagger),
  )
  const records: FlagRecord[] = flags.map((f) => ({ ...f, seekerGenesis: sgt.get(f.flagger) ?? false }))
  summary.total = records.length
  summary.seekerGenesisCount = records.filter((r) => r.seekerGenesis).length
  for (const r of records) summary.byReason[r.reason]++
  summary.recent = records.slice(0, 20)
  return summary
}

/** Flags for a mint. Never throws: an RPC hiccup must not block a scan. */
export async function getFlagSummary(ctx: AppContext, mint: string): Promise<FlagSummary> {
  try {
    return await ctx.cache.wrap(`flags:${mint}`, 60_000, async () => summarize(ctx, await fetchFlags(ctx, { mint })))
  } catch (error) {
    log.warn('flag lookup failed', { mint, error: String(error) })
    return emptyFlagSummary()
  }
}

/** Flags that name a shiller handle (they count against their Shiller Score). */
export async function getFlagsForHandle(ctx: AppContext, handle: string): Promise<FlagSummary> {
  try {
    return await ctx.cache.wrap(`flags-handle:${handle}`, 5 * 60_000, async () =>
      summarize(ctx, await fetchFlags(ctx, { handle })),
    )
  } catch (error) {
    log.warn('handle flag lookup failed', { handle, error: String(error) })
    return emptyFlagSummary()
  }
}
