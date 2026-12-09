import { describe, expect, it } from 'vitest'
import { assessRisk, type RiskInputs } from '../src/domain/risk'

const base: RiskInputs = {
  mintAuthorityActive: false,
  freezeAuthorityActive: false,
  honeypot: false,
  top10Pct: 14,
  hasPool: true,
  poolAgeSeconds: 38 * 86400,
  liquidityUsd: 2_410_000,
  buys1h: 612,
  sells1h: 498,
  gtScore: 80,
  flagsTotal: 0,
  flagsSeekerGenesis: 0,
}

describe('assessRisk (calibrated against the design examples)', () => {
  it('Solstice is LOW with no red flags', () => {
    const r = assessRisk(base)
    expect(r.level).toBe('LOW')
    expect(r.findings.every((f) => f.severity === 'ok')).toBe(true)
    expect(r.headline).toBe('No red flags. Authorities are revoked and supply is spread out.')
  })

  it('Moonwire is MEDIUM: young, concentrated, sellers in control', () => {
    const r = assessRisk({
      ...base,
      top10Pct: 34,
      poolAgeSeconds: 9 * 3600,
      liquidityUsd: 121_000,
      buys1h: 188,
      sells1h: 301,
      gtScore: 60,
    })
    expect(r.level).toBe('MEDIUM')
    expect(r.score).toBeGreaterThanOrEqual(40)
    expect(r.findings.map((f) => f.title)).toEqual(
      expect.arrayContaining([
        'Sellers outpace buyers',
        'Pool created 9 hours ago',
        'Top 10 wallets hold 34%',
        'Mint and freeze revoked',
      ]),
    )
    expect(r.headline).toBe("No traps in the contract, but it's young and sellers are in control. Size small.")
  })

  it('BonkAI is HIGH with two critical flags', () => {
    const r = assessRisk({
      ...base,
      freezeAuthorityActive: true,
      top10Pct: 61,
      poolAgeSeconds: 47 * 60,
      liquidityUsd: 18_400,
      buys1h: 214,
      sells1h: 389,
      gtScore: 30,
    })
    expect(r.level).toBe('HIGH')
    expect(r.findings[0]).toMatchObject({ id: 'freeze_authority', severity: 'critical' })
    expect(r.findings.find((f) => f.id === 'mint_authority')).toMatchObject({
      severity: 'ok',
      title: 'Mint authority revoked',
    })
    expect(r.headline).toMatch(/^Two critical flags\. Only buy what you can afford to lose entirely\.$/)
  })

  it('no pool is HIGH', () => {
    expect(assessRisk({ ...base, hasPool: false, freezeAuthorityActive: true }).level).toBe('HIGH')
  })
})
