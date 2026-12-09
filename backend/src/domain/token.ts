/**
 * Gathers everything we know about a mint from CoinGecko (market, pools,
 * holders, security) and the chain (authorities), in parallel.
 */
import type { Attribution, MarketSnapshot, TokenSummary } from '@sharescan/sdk/types'
import type { AppContext } from '../context'
import { ApiError, UpstreamError } from '../errors'
import { num, type CgPool, type CgTokenInfo } from '../services/coingecko'
import type { MintInfo } from '../services/solana-rpc'
import { log } from '../log'

export const ATTRIBUTION: Attribution = {
  provider: 'CoinGecko',
  text: 'Data by CoinGecko',
  url: 'https://www.coingecko.com/en/api',
}

export interface TokenFacts {
  token: TokenSummary
  market: MarketSnapshot
  mintAuthorityActive: boolean | null
  freezeAuthorityActive: boolean | null
  honeypot: boolean | null
  gtScore: number | null
  hasPool: boolean
  pools: CgPool[]
}

/** CoinGecko reports authorities as "no" when revoked; anything else non-empty means active. */
export function authorityActive(value: string | null | undefined): boolean | null {
  if (value === undefined || value === null || value === '') return null
  return !['no', 'none', 'false', 'revoked'].includes(value.toLowerCase())
}

function honeypot(info: CgTokenInfo | null): boolean | null {
  const v = info?.is_honeypot
  if (typeof v === 'boolean') return v
  if (v === 'yes' || v === 'true') return true
  if (v === 'no' || v === 'false') return false
  return null
}

/** Pick the deepest pool by USD reserve. */
export function mainPoolOf(pools: CgPool[]): CgPool | null {
  return [...pools].sort((a, b) => (num(b.reserve_in_usd) ?? 0) - (num(a.reserve_in_usd) ?? 0))[0] ?? null
}

export async function loadTokenFacts(ctx: AppContext, mint: string, allowPoolResolve = true): Promise<TokenFacts> {
  const [info, data, pools, mintInfo] = await Promise.all([
    ctx.coingecko.tokenInfo(mint).catch(soft<CgTokenInfo>('tokenInfo')),
    ctx.coingecko.tokenData(mint),
    ctx.coingecko.tokenPools(mint).catch((e) => (soft('tokenPools')(e) ?? []) as CgPool[]),
    ctx.rpc.getMintInfo(mint).catch(soft<MintInfo>('getMintInfo')),
  ])

  if (!data && !mintInfo) {
    // Maybe a pool/pair address from a DEX link: resolve to its base token.
    if (allowPoolResolve) {
      const pool = await ctx.coingecko.pool(mint).catch(() => null)
      if (pool?.baseTokenAddress && pool.baseTokenAddress !== mint) {
        return loadTokenFacts(ctx, pool.baseTokenAddress, false)
      }
    }
    throw new ApiError('TOKEN_NOT_FOUND', "We couldn't find a Solana token at this address.", { address: mint })
  }

  const main = mainPoolOf(pools)
  const isBase = main ? main.baseTokenAddress === mint || main.baseTokenAddress === null : true
  const h1 = main?.transactions?.h1
  const createdAt = main?.pool_created_at ?? null
  const holders = info?.holders

  const token: TokenSummary = {
    mint,
    name: data?.name ?? info?.name ?? 'Unknown token',
    symbol: data?.symbol ?? info?.symbol ?? '???',
    imageUrl: info?.image?.large ?? info?.image_url ?? data?.image_url ?? null,
    decimals: mintInfo?.decimals ?? data?.decimals ?? info?.decimals ?? null,
  }

  const market: MarketSnapshot = {
    priceUsd: num(data?.price_usd) ?? num(main?.token_price_usd),
    priceChange24hPct: isBase ? num(main?.price_change_percentage?.h24) : null,
    liquidityUsd: num(main?.reserve_in_usd),
    totalLiquidityUsd: num(data?.total_reserve_in_usd),
    // Pool tx counts are from the base token's side; flip them if ours is the quote.
    buys1h: h1 ? ((isBase ? h1.buys : h1.sells) ?? null) : null,
    sells1h: h1 ? ((isBase ? h1.sells : h1.buys) ?? null) : null,
    poolAgeSeconds: createdAt ? Math.max(0, Math.round((Date.now() - Date.parse(createdAt)) / 1000)) : null,
    top10HolderPct: num(holders?.distribution_percentage?.top_10),
    holderCount: holders?.count ?? null,
    mainPool: main
      ? { address: main.address, name: main.name, dex: main.dexId, createdAt }
      : null,
  }

  return {
    token,
    market,
    // The chain is authoritative; CoinGecko is the fallback when RPC is down.
    mintAuthorityActive: mintInfo ? mintInfo.mintAuthority !== null : authorityActive(info?.mint_authority),
    freezeAuthorityActive: mintInfo ? mintInfo.freezeAuthority !== null : authorityActive(info?.freeze_authority),
    honeypot: honeypot(info),
    gtScore: info?.gt_score ?? null,
    hasPool: pools.length > 0,
    pools,
  }
}

function soft<T>(what: string) {
  return (error: unknown): T | null => {
    if (error instanceof UpstreamError && error.status === 404) return null
    log.warn(`${what} failed, continuing without it`, { error: String(error) })
    return null
  }
}
