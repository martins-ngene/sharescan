/**
 * CoinGecko onchain (GeckoTerminal) client. Runs only on the server, so the
 * API key never ships in the APK. Responses are cached per endpoint to stay
 * well under the plan's rate limit.
 *
 * Docs: https://docs.coingecko.com/reference/endpoint-overview (network id "solana").
 */
import { coingeckoBaseUrl, type Config } from '../config'
import { TtlCache } from '../cache'
import { UpstreamError } from '../errors'
import { fetchJson } from '../http-client'

const NETWORK = 'solana'

type Str = string | null | undefined

export interface CgTokenInfo {
  address: string
  name: string
  symbol: string
  decimals?: number | null
  image_url?: Str
  image?: { thumb?: Str; small?: Str; large?: Str }
  coingecko_coin_id?: Str
  gt_score?: number | null
  gt_verified?: boolean
  holders?: { count?: number | null; distribution_percentage?: Record<string, Str>; last_updated?: Str } | null
  /** "no" or null when revoked; an address or "yes" when active. */
  mint_authority?: Str
  freeze_authority?: Str
  is_honeypot?: boolean | string | null
  developer_holding_percentage?: Str
}

export interface CgTokenData {
  address: string
  name: string
  symbol: string
  decimals?: number | null
  image_url?: Str
  price_usd?: Str
  total_reserve_in_usd?: Str
  market_cap_usd?: Str
  fdv_usd?: Str
  volume_usd?: { h24?: Str }
}

type Windowed<T> = Partial<Record<'m5' | 'm15' | 'm30' | 'h1' | 'h6' | 'h24', T>>

export interface CgPool {
  address: string
  name: string
  pool_created_at?: Str
  base_token_price_usd?: Str
  quote_token_price_usd?: Str
  token_price_usd?: Str
  reserve_in_usd?: Str
  price_change_percentage?: Windowed<Str>
  transactions?: Windowed<{ buys?: number; sells?: number; buyers?: number; sellers?: number }>
  volume_usd?: Windowed<Str>
  /** Filled from relationships. */
  dexId: string | null
  baseTokenAddress: string | null
  quoteTokenAddress: string | null
}

export interface CgTrade {
  tx_hash: string
  tx_from_address: string
  kind: 'buy' | 'sell'
  volume_in_usd: string
  block_timestamp: string
  from_token_address: string
  to_token_address: string
}

export interface CgSimplePrice {
  priceUsd: number | null
  change24hPct: number | null
  totalReserveUsd: number | null
}

interface JsonApiResource<A> {
  id: string
  type: string
  attributes: A
  relationships?: Record<string, { data?: { id: string; type: string } | null }>
}

const stripNetwork = (id: string | undefined | null) => (id ? id.replace(/^solana_/, '') : null)

export const num = (value: Str | number): number | null => {
  if (value === null || value === undefined || value === '') return null
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? n : null
}

export type OhlcvTimeframe = 'day' | 'hour' | 'minute'

export class CoinGeckoClient {
  private readonly cache = new TtlCache()
  private readonly baseUrl: string

  constructor(private readonly config: Config) {
    this.baseUrl = coingeckoBaseUrl(config)
  }

  get configured() {
    return Boolean(this.config.COINGECKO_API_KEY)
  }

  private get<T>(path: string, query: Record<string, string | number | boolean | undefined> = {}) {
    const url = new URL(this.baseUrl + path)
    for (const [k, v] of Object.entries(query)) if (v !== undefined) url.searchParams.set(k, String(v))
    const header = this.config.COINGECKO_API_PLAN === 'pro' ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key'
    const headers: Record<string, string> = {}
    if (this.config.COINGECKO_API_KEY) headers[header] = this.config.COINGECKO_API_KEY
    return fetchJson<T>('coingecko', url.toString(), { headers })
  }

  /** Returns null when CoinGecko has never seen the address. */
  private async getOrNull<T>(path: string, query?: Record<string, string | number | boolean | undefined>) {
    try {
      return await this.get<T>(path, query)
    } catch (error) {
      if (error instanceof UpstreamError && error.status === 404) return null
      throw error
    }
  }

  tokenInfo(mint: string): Promise<CgTokenInfo | null> {
    return this.cache.wrap(`info:${mint}`, 5 * 60_000, async () => {
      const res = await this.getOrNull<{ data: JsonApiResource<CgTokenInfo> }>(
        `/onchain/networks/${NETWORK}/tokens/${mint}/info`,
      )
      return res?.data.attributes ?? null
    })
  }

  tokenData(mint: string): Promise<CgTokenData | null> {
    return this.cache.wrap(`token:${mint}`, 30_000, async () => {
      const res = await this.getOrNull<{ data: JsonApiResource<CgTokenData> }>(
        `/onchain/networks/${NETWORK}/tokens/${mint}`,
      )
      return res?.data.attributes ?? null
    })
  }

  /** Name, symbol, image and price for up to 30 mints per call (used for wallet holdings). */
  async tokensMulti(mints: string[]): Promise<Map<string, CgTokenData>> {
    const out = new Map<string, CgTokenData>()
    const unique = [...new Set(mints)]
    for (let i = 0; i < unique.length; i += 30) {
      const chunk = unique.slice(i, i + 30)
      const res = await this.cache.wrap(`multi:${chunk.join(',')}`, 5 * 60_000, () =>
        this.getOrNull<{ data: JsonApiResource<CgTokenData>[] }>(
          `/onchain/networks/${NETWORK}/tokens/multi/${chunk.join(',')}`,
        ),
      )
      for (const d of res?.data ?? []) out.set(d.attributes.address, d.attributes)
    }
    return out
  }

  /** Pools for a token, deepest first (CoinGecko's default sort). */
  tokenPools(mint: string): Promise<CgPool[]> {
    return this.cache.wrap(`pools:${mint}`, 30_000, async () => {
      const res = await this.getOrNull<{ data: JsonApiResource<Omit<CgPool, 'dexId' | 'baseTokenAddress' | 'quoteTokenAddress'>>[] }>(
        `/onchain/networks/${NETWORK}/tokens/${mint}/pools`,
      )
      return (res?.data ?? []).map(toPool)
    })
  }

  /** Resolves a pool/pair address (e.g. a DEX Screener link) to a pool. */
  pool(address: string): Promise<CgPool | null> {
    return this.cache.wrap(`pool:${address}`, 30_000, async () => {
      const res = await this.getOrNull<{ data: JsonApiResource<Omit<CgPool, 'dexId' | 'baseTokenAddress' | 'quoteTokenAddress'>> }>(
        `/onchain/networks/${NETWORK}/pools/${address}`,
      )
      return res ? toPool(res.data) : null
    })
  }

  /** OHLCV newest first, as [t, o, h, l, c, v]. `token` = the mint to price (base or quote side). */
  poolOhlcv(pool: string, timeframe: OhlcvTimeframe, aggregate: number, limit: number, token = 'base') {
    return this.cache.wrap(`ohlcv:${pool}:${timeframe}:${aggregate}:${limit}:${token}`, 60_000, async () => {
      const res = await this.getOrNull<{ data: { attributes: { ohlcv_list: number[][] } } }>(
        `/onchain/networks/${NETWORK}/pools/${pool}/ohlcv/${timeframe}`,
        { aggregate, limit, currency: 'usd', token },
      )
      return res?.data.attributes.ohlcv_list ?? []
    })
  }

  /** Last 24h of trades (up to 300) above a USD size. */
  poolTrades(pool: string, minVolumeUsd: number): Promise<CgTrade[]> {
    return this.cache.wrap(`trades:${pool}:${minVolumeUsd}`, 20_000, async () => {
      const res = await this.getOrNull<{ data: JsonApiResource<CgTrade>[] }>(
        `/onchain/networks/${NETWORK}/pools/${pool}/trades`,
        { trade_volume_in_usd_greater_than: minVolumeUsd },
      )
      return (res?.data ?? []).map((d) => d.attributes)
    })
  }

  /**
   * Prices for many mints. Pro plans take up to 100 addresses per call; the
   * Demo plan only one, so we fan out there.
   */
  async simplePrices(mints: string[]): Promise<Map<string, CgSimplePrice>> {
    const out = new Map<string, CgSimplePrice>()
    const unique = [...new Set(mints)]
    const chunkSize = this.config.COINGECKO_API_PLAN === 'pro' ? 100 : 1
    for (let i = 0; i < unique.length; i += chunkSize) {
      const chunk = unique.slice(i, i + chunkSize)
      const key = `simple:${chunk.join(',')}`
      const res = await this.cache.wrap(key, 30_000, () =>
        this.getOrNull<{
          data: {
            attributes: {
              token_prices?: Record<string, Str>
              h24_price_change_percentage?: Record<string, Str>
              total_reserve_in_usd?: Record<string, Str>
            }
          }
        }>(`/onchain/simple/networks/${NETWORK}/token_price/${chunk.join(',')}`, {
          include_24hr_price_change: true,
          include_total_reserve_in_usd: true,
        }),
      )
      const attrs = res?.data.attributes
      for (const mint of chunk) {
        out.set(mint, {
          priceUsd: num(lookup(attrs?.token_prices, mint)),
          change24hPct: num(lookup(attrs?.h24_price_change_percentage, mint)),
          totalReserveUsd: num(lookup(attrs?.total_reserve_in_usd, mint)),
        })
      }
    }
    return out
  }
}

/** Base58 keys are case sensitive, but be lenient in case the API lowercases. */
function lookup(map: Record<string, Str> | undefined, key: string): Str {
  if (!map) return null
  return map[key] ?? map[key.toLowerCase()] ?? null
}

function toPool(resource: JsonApiResource<Omit<CgPool, 'dexId' | 'baseTokenAddress' | 'quoteTokenAddress'>>): CgPool {
  return {
    ...resource.attributes,
    dexId: resource.relationships?.dex?.data?.id ?? null,
    baseTokenAddress: stripNetwork(resource.relationships?.base_token?.data?.id),
    quoteTokenAddress: stripNetwork(resource.relationships?.quote_token?.data?.id),
  }
}
