import type { ShareSource, Verdict } from '@sharescan/sdk/types'
import type { AppContext } from '../context'
import { getFlagSummary } from './flags'
import { assessRisk } from './risk'
import { ATTRIBUTION, loadTokenFacts } from './token'

const VERDICT_TTL_MS = 30_000

/** Builds a fresh verdict (or a cached one under 30s old unless `fresh`). */
export async function getVerdict(
  ctx: AppContext,
  mint: string,
  opts: { fresh?: boolean; source?: ShareSource | null } = {},
): Promise<Verdict> {
  const key = `verdict:${mint}`
  if (opts.fresh) ctx.cache.delete(key)
  const base = await ctx.cache.wrap(key, VERDICT_TTL_MS, async () => {
    const [facts, flags] = await Promise.all([loadTokenFacts(ctx, mint), getFlagSummary(ctx, mint)])
    const risk = assessRisk({
      mintAuthorityActive: facts.mintAuthorityActive,
      freezeAuthorityActive: facts.freezeAuthorityActive,
      honeypot: facts.honeypot,
      top10Pct: facts.market.top10HolderPct,
      hasPool: facts.hasPool,
      poolAgeSeconds: facts.market.poolAgeSeconds,
      liquidityUsd: facts.market.liquidityUsd,
      buys1h: facts.market.buys1h,
      sells1h: facts.market.sells1h,
      gtScore: facts.gtScore,
      flagsTotal: flags.total,
      flagsSeekerGenesis: flags.seekerGenesisCount,
    })
    const verdict: Verdict = {
      token: facts.token,
      score: risk.score,
      level: risk.level,
      headline: risk.headline,
      findings: risk.findings,
      market: facts.market,
      flags,
      source: null,
      scannedAt: new Date().toISOString(),
      attribution: ATTRIBUTION,
    }
    return verdict
  })
  // The token may resolve to a different mint (pool address input); key by the real mint too.
  if (base.token.mint !== mint) ctx.cache.set(`verdict:${base.token.mint}`, base, VERDICT_TTL_MS)
  return { ...base, source: opts.source ?? null }
}
