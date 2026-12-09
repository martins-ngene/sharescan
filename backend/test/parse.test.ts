import { describe, expect, it } from 'vitest'
import { isSolanaAddress, parseSharedText, shortAddress } from '@sharescan/sdk/parse'

const MINT = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU'

describe('parseSharedText', () => {
  it('finds a CA in an X post and the poster handle', () => {
    const r = parseSharedText(
      `aped this, 100x incoming. CA: ${MINT} https://x.com/cryptoalpha_/status/1866000000000000000`,
    )
    expect(r).toEqual({
      ok: true,
      address: MINT,
      source: { kind: 'x', handle: 'cryptoalpha_', label: '@cryptoalpha_' },
    })
  })

  it('reads the spl-token from a Solana Pay URI', () => {
    const r = parseSharedText(`solana:9Wq2mR4tGtw8iH1jQxJ1Gv5q7z3n6bW8kPq2yYbD4mR4?amount=1&spl-token=${MINT}`)
    expect(r.ok && r.address).toBe(MINT)
  })

  it('reads the mint from a pump.fun link', () => {
    expect(parseSharedText(`https://pump.fun/coin/${MINT}`)).toMatchObject({ ok: true, address: MINT })
  })

  it('tags telegram sources', () => {
    const r = parseSharedText(`solid dev, LP locked: ${MINT} https://t.me/soldegens/4411`)
    expect(r.ok && r.source).toEqual({ kind: 'telegram', handle: 'soldegens', label: 'soldegens' })
  })

  it('rejects EVM addresses with a specific reason', () => {
    const r = parseSharedText('new gem just launched 0x71C7656EC7ab88b098defB751B7401B5f6d8976F send it')
    expect(r).toEqual({ ok: false, reason: 'evm_address', received: '0x71C7…976F' })
  })

  it('returns no_address for plain text', () => {
    expect(parseSharedText('gm frens')).toMatchObject({ ok: false, reason: 'no_address' })
  })

  it('validates base58 length', () => {
    expect(isSolanaAddress(MINT)).toBe(true)
    expect(isSolanaAddress('So11111111111111111111111111111111111111112')).toBe(true)
    expect(isSolanaAddress('0OIl' + MINT.slice(4))).toBe(false)
    expect(shortAddress(MINT, 4, 5)).toBe('7xKX…sgAsU')
  })
})
