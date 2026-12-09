/**
 * The verdict engine: turns token facts into a 0-100 risk score, a level and
 * plain-language findings. Pure and deterministic so it is easy to test and
 * tune. Weights are a first pass calibrated against the three design
 * examples (Solstice ~18 LOW, Moonwire ~47 MEDIUM, BonkAI ~82 HIGH).
 */
import type { Finding, FindingSeverity, RiskLevel } from '@sharescan/sdk/types'
import { formatAge, formatPct, formatUsdCompact } from './format'

export interface RiskInputs {
  /** null = unknown */
  mintAuthorityActive: boolean | null
  freezeAuthorityActive: boolean | null
  honeypot: boolean | null
  top10Pct: number | null
  hasPool: boolean
  poolAgeSeconds: number | null
  liquidityUsd: number | null
  buys1h: number | null
  sells1h: number | null
  /** CoinGecko GT score 0-100, higher is healthier. */
  gtScore: number | null
  flagsTotal: number
  flagsSeekerGenesis: number
}

export interface RiskResult {
  score: number
  level: RiskLevel
  headline: string
  findings: Finding[]
}

export const LEVEL_THRESHOLDS = { medium: 30, high: 60 } as const

export function levelFor(score: number): RiskLevel {
  if (score >= LEVEL_THRESHOLDS.high) return 'HIGH'
  if (score >= LEVEL_THRESHOLDS.medium) return 'MEDIUM'
  return 'LOW'
}

const HOUR = 3600
const DAY = 24 * HOUR

export function assessRisk(input: RiskInputs): RiskResult {
  const findings: Finding[] = []
  let points = 0
  const add = (p: number, finding: Finding) => {
    points += p
    findings.push(finding)
  }

  // Authorities ------------------------------------------------------------
  if (input.freezeAuthorityActive) {
    add(35, {
      id: 'freeze_authority',
      severity: 'critical',
      title: 'Freeze authority active',
      detail: 'The creator can freeze your tokens at any time, so you might never be able to sell.',
    })
  }
  if (input.mintAuthorityActive) {
    add(20, {
      id: 'mint_authority',
      severity: 'critical',
      title: 'Mint authority active',
      detail: 'The creator can print more tokens at any time and dilute what you hold.',
    })
  }
  if (input.freezeAuthorityActive === false && input.mintAuthorityActive === false) {
    findings.push({
      id: 'authorities',
      severity: 'ok',
      title: 'Mint and freeze revoked',
      detail: 'Nobody can print more of this token or freeze your balance.',
    })
  } else {
    if (input.freezeAuthorityActive === false) {
      findings.push({
        id: 'freeze_authority',
        severity: 'ok',
        title: 'Freeze authority revoked',
        detail: 'Nobody can freeze your balance.',
      })
    }
    if (input.mintAuthorityActive === false) {
      findings.push({
        id: 'mint_authority',
        severity: 'ok',
        title: 'Mint authority revoked',
        detail: 'Nobody can print more of this token.',
      })
    }
  }
  if (input.freezeAuthorityActive === null && input.mintAuthorityActive === null) {
    add(5, {
      id: 'authorities',
      severity: 'warn',
      title: "Couldn't check authorities",
      detail: "We couldn't read who controls this token's mint. Treat it as unverified.",
    })
  }

  if (input.honeypot) {
    add(40, {
      id: 'honeypot',
      severity: 'critical',
      title: 'Looks like a honeypot',
      detail: 'Sells appear to fail or be blocked. Buyers may be unable to exit.',
    })
  }

  // Holders ----------------------------------------------------------------
  if (input.top10Pct !== null) {
    const pct = formatPct(input.top10Pct)
    if (input.top10Pct >= 50) {
      add(20, {
        id: 'holder_concentration',
        severity: 'critical',
        title: `Top 10 wallets hold ${pct}`,
        detail: 'A handful of wallets can crash the price by selling. You would be exit liquidity.',
      })
    } else if (input.top10Pct >= 30) {
      add(12, {
        id: 'holder_concentration',
        severity: 'warn',
        title: `Top 10 wallets hold ${pct}`,
        detail: 'Supply is fairly concentrated. A few large holders selling would move the price hard.',
      })
    } else {
      findings.push({
        id: 'holder_concentration',
        severity: 'ok',
        title: `Top 10 hold ${pct}`,
        detail: 'Supply is spread across many wallets.',
      })
    }
  }

  // Pool -------------------------------------------------------------------
  if (!input.hasPool) {
    add(40, {
      id: 'no_pool',
      severity: 'critical',
      title: 'No trading pool found',
      detail: "There is nowhere to trade this token yet, so you couldn't sell it.",
    })
  } else {
    if (input.poolAgeSeconds !== null) {
      const age = formatAge(input.poolAgeSeconds)
      if (input.poolAgeSeconds < HOUR) {
        add(15, {
          id: 'pool_age',
          severity: 'warn',
          title: `Pool created ${age} ago`,
          detail: 'Brand new pools are where most rugs happen. Liquidity can vanish in one transaction.',
        })
      } else if (input.poolAgeSeconds < DAY) {
        add(15, {
          id: 'pool_age',
          severity: 'warn',
          title: `Pool created ${age} ago`,
          detail: 'The pool is less than a day old, so there is little track record.',
        })
      } else if (input.poolAgeSeconds < 7 * DAY) {
        add(5, {
          id: 'pool_age',
          severity: 'warn',
          title: `Pool ${age} old`,
          detail: 'The pool is under a week old.',
        })
      } else {
        findings.push({
          id: 'pool_age',
          severity: 'ok',
          title: `Pool ${age} old`,
          detail: 'The pool has been trading for a while.',
        })
      }
    }

    if (input.liquidityUsd !== null) {
      const liq = formatUsdCompact(input.liquidityUsd)
      if (input.liquidityUsd < 10_000) {
        add(20, {
          id: 'liquidity',
          severity: 'critical',
          title: `Only ${liq} liquidity`,
          detail: 'Even a small sell will move the price a lot, and it is cheap to drain.',
        })
      } else if (input.liquidityUsd < 50_000) {
        add(10, {
          id: 'liquidity',
          severity: 'warn',
          title: `Thin liquidity, ${liq}`,
          detail: 'Expect heavy slippage on larger trades.',
        })
      } else if (input.liquidityUsd < 250_000) {
        points += 8 // fine to trade, but not deep; no separate row
      }
    }

    const buys = input.buys1h ?? 0
    const sells = input.sells1h ?? 0
    if (sells >= 20 && sells >= buys * 1.5) {
      const ratio = buys > 0 ? (sells / buys).toFixed(1) : 'many'
      add(12, {
        id: 'sell_pressure',
        severity: 'warn',
        title: 'Sellers outpace buyers',
        detail: `There were ${ratio} sells for every buy in the last hour. Early holders may be taking profit.`,
      })
    }
  }

  // Community flags --------------------------------------------------------
  if (input.flagsTotal > 0) {
    const weight = Math.min(15, input.flagsTotal * 2 + input.flagsSeekerGenesis * 3)
    add(weight, {
      id: 'community_flags',
      severity: input.flagsTotal >= 3 ? 'critical' : 'warn',
      title: `${input.flagsTotal} on-chain flag${input.flagsTotal === 1 ? '' : 's'}`,
      detail:
        input.flagsSeekerGenesis > 0
          ? `ShareScan users flagged this token on Solana, ${input.flagsSeekerGenesis} of them verified Seeker owners.`
          : 'ShareScan users flagged this token on Solana.',
    })
  }

  // CoinGecko's own health score nudges the total (max 15 points).
  if (input.gtScore !== null) points += Math.round(((100 - clamp(input.gtScore, 0, 100)) / 100) * 15)

  const score = clamp(Math.round(points), 0, 100)
  const level = levelFor(score)
  findings.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])
  return { score, level, findings, headline: buildHeadline(level, findings) }
}

const SEVERITY_ORDER: Record<FindingSeverity, number> = { critical: 0, warn: 1, ok: 2 }

function buildHeadline(level: RiskLevel, findings: Finding[]): string {
  const critical = findings.filter((f) => f.severity === 'critical').length
  const warns = findings.filter((f) => f.severity === 'warn')
  const contractClean = !findings.some(
    (f) => ['freeze_authority', 'mint_authority', 'honeypot'].includes(f.id) && f.severity === 'critical',
  )

  if (level === 'HIGH') {
    const lead =
      critical === 0
        ? 'Several warning signs.'
        : critical === 1
          ? 'One critical flag.'
          : `${spell(critical)} critical flags.`
    return `${lead} Only buy what you can afford to lose entirely.`
  }
  if (level === 'MEDIUM') {
    const young = warns.some((f) => f.id === 'pool_age')
    const selling = warns.some((f) => f.id === 'sell_pressure')
    const parts = [young && "it's young", selling && 'sellers are in control'].filter(Boolean)
    const tail = parts.length ? `, but ${parts.join(' and ')}` : ', but there are warning signs'
    return `${contractClean ? 'No traps in the contract' : 'Some contract risk'}${tail}. Size small.`
  }
  if (findings.some((f) => f.id === 'authorities' && f.severity === 'ok')) {
    return 'No red flags. Authorities are revoked and supply is spread out.'
  }
  return 'No red flags found.'
}

function spell(n: number) {
  return ['Zero', 'One', 'Two', 'Three', 'Four', 'Five'][n] ?? String(n)
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
