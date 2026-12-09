import { describe, expect, it } from 'vitest'
import { scoreShiller } from '../src/domain/shillers'
import { decodeFlag, FLAG_DISCRIMINATOR, FLAG_OFFSETS } from '../src/domain/flags'
import { inQuietHours } from '../src/domain/quiet-hours'
import { base58Decode } from '@sharescan/sdk/parse'

describe('scoreShiller', () => {
  it('needs 3 settled shares', () => {
    expect(scoreShiller([-90, 10], { total: 0, seekerGenesis: 0 })).toMatchObject({ score: null, label: 'NEW' })
  })

  it('labels a serial dumper', () => {
    const r = scoreShiller([-88, -71, 22, -64, -90, -55, -60, -80], { total: 12, seekerGenesis: 3 })
    expect(r.label).toBe('SERIAL DUMPER')
    expect(r.down50Count).toBe(7)
    expect(r.median).toBe(-67.5)
  })

  it('rewards calls that hold up', () => {
    expect(scoreShiller([12, 30, -5, 40], { total: 0, seekerGenesis: 0 }).label).toBe('RELIABLE')
  })
})

describe('decodeFlag', () => {
  it('reads the on-chain layout', () => {
    const flagger = 'So11111111111111111111111111111111111111112'
    const mint = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU'
    const data = Buffer.alloc(114)
    FLAG_DISCRIMINATOR.copy(data, 0)
    Buffer.from(base58Decode(flagger)!).copy(data, FLAG_OFFSETS.flagger)
    Buffer.from(base58Decode(mint)!).copy(data, FLAG_OFFSETS.mint)
    data[FLAG_OFFSETS.reason] = 0
    data.write('cryptoalpha_', FLAG_OFFSETS.sourceHandle, 'utf8')
    data.writeBigInt64LE(1_765_200_000n, FLAG_OFFSETS.createdAt)
    expect(decodeFlag('PDA', data)).toEqual({
      address: 'PDA',
      flagger,
      mint,
      reason: 'cant_sell',
      sourceHandle: 'cryptoalpha_',
      createdAt: new Date(1_765_200_000_000).toISOString(),
    })
  })
})

describe('inQuietHours', () => {
  const quiet = { start: '00:00', end: '07:00', tz: 'Africa/Lagos' }
  it('handles a window in the zone', () => {
    expect(inQuietHours(quiet, new Date('2026-12-09T03:00:00+01:00'))).toBe(true)
    expect(inQuietHours(quiet, new Date('2026-12-09T15:42:00+01:00'))).toBe(false)
  })
  it('handles windows past midnight', () => {
    const late = { start: '22:00', end: '06:00', tz: 'UTC' }
    expect(inQuietHours(late, new Date('2026-12-09T23:30:00Z'))).toBe(true)
    expect(inQuietHours(late, new Date('2026-12-09T12:00:00Z'))).toBe(false)
  })
})
