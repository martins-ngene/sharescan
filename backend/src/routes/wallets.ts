import { Hono } from 'hono'
import { SOL_MINT, type Holding, type WalletHoldings } from '@sharescan/sdk/types'
import type { Env } from '../auth'
import { ATTRIBUTION } from '../domain/token'
import { assertAddress } from '../validate'
import { levelFor } from '../domain/risk'

export const wallets = new Hono<Env>()

/** Wallet tab: SOL balance, token holdings priced by CoinGecko, risk from cached scans, SGT badge. */
wallets.get('/:address/holdings', async (c) => {
  const ctx = c.get('ctx')
  const address = assertAddress(c.req.param('address'))
  const data = await ctx.cache.wrap(`holdings:${address}`, 20_000, async () => {
    const [lamports, accounts] = await Promise.all([
      ctx.rpc.getBalanceLamports(address),
      ctx.rpc.getTokenAccounts(address),
    ])
    const [prices, meta, seekerGenesisHolder] = await Promise.all([
      ctx.coingecko.simplePrices([SOL_MINT, ...accounts.map((a) => a.mint)]),
      ctx.coingecko.tokensMulti(accounts.map((a) => a.mint)).catch(() => new Map()),
      ctx.rpc.holdsSeekerGenesisToken(accounts).catch(() => false),
    ])
    const latestScan = ctx.db.prepare(
      'SELECT score, symbol, name, image_url FROM scans WHERE mint = ? ORDER BY scanned_at DESC LIMIT 1',
    )
    const holdings: Holding[] = accounts
      .filter((a) => !(a.decimals === 0 && a.amountRaw === '1' && !prices.get(a.mint)?.priceUsd)) // skip NFTs (incl. the SGT)
      .map((a) => {
        const price = prices.get(a.mint)?.priceUsd ?? null
        const scan = latestScan.get(a.mint) as
          { score: number; symbol: string; name: string; image_url: string | null } | undefined
        const info = meta.get(a.mint)
        return {
          mint: a.mint,
          token: {
            mint: a.mint,
            name: info?.name ?? scan?.name ?? 'Unknown token',
            symbol: info?.symbol ?? scan?.symbol ?? a.mint.slice(0, 4),
            imageUrl: info?.image_url ?? scan?.image_url ?? null,
            decimals: a.decimals,
          },
          amount: a.uiAmountString,
          valueUsd: price === null ? null : price * Number(a.uiAmountString),
          risk: scan ? { score: scan.score, level: levelFor(scan.score) } : null,
        }
      })
      .sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0))
    const solBalance = lamports / 1e9
    const solPrice = prices.get(SOL_MINT)?.priceUsd ?? null
    const solValueUsd = solPrice === null ? null : solPrice * solBalance
    const tokensUsd = holdings.reduce((sum, h) => sum + (h.valueUsd ?? 0), 0)
    const result: WalletHoldings = {
      address,
      solBalance,
      solValueUsd,
      totalValueUsd: solValueUsd === null ? null : solValueUsd + tokensUsd,
      seekerGenesisHolder,
      holdings,
      highRiskCount: holdings.filter((h) => h.risk?.level === 'HIGH').length,
      attribution: ATTRIBUTION,
    }
    return result
  })
  return c.json(data)
})
