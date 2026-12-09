/**
 * Jupiter Swap API (Metis v1: /quote + /swap). The backend proxies it so the
 * optional Jupiter key stays server-side and the app gets one consistent
 * error ("NO_ROUTE") for the "No swap route yet" screen.
 *
 * ASSUMPTION: v1 still serves in Dec 2026 (verified live while scaffolding).
 * Jupiter has announced a unified /swap/v2; migrate here if v1 is retired.
 */
import { jupiterBaseUrl, type Config } from '../config'
import { ApiError, UpstreamError } from '../errors'
import { fetchJson } from '../http-client'

export interface JupiterQuote {
  inputMint: string
  outputMint: string
  inAmount: string
  outAmount: string
  otherAmountThreshold: string
  swapMode: string
  slippageBps: number
  priceImpactPct: string
  routePlan: { swapInfo: { label?: string; ammKey: string }; percent: number }[]
  [key: string]: unknown
}

export interface JupiterSwap {
  swapTransaction: string
  lastValidBlockHeight: number
  prioritizationFeeLamports?: number
}

const NO_ROUTE_CODES = new Set([
  'COULD_NOT_FIND_ANY_ROUTE',
  'NO_ROUTES_FOUND',
  'TOKEN_NOT_TRADABLE',
  'ROUTE_PLAN_DOES_NOT_CONSUME_ALL_THE_AMOUNT',
  'MARKET_NOT_FOUND',
])

export class JupiterClient {
  private readonly baseUrl: string

  constructor(private readonly config: Config) {
    this.baseUrl = jupiterBaseUrl(config)
  }

  private headers(): Record<string, string> {
    return this.config.JUPITER_API_KEY ? { 'x-api-key': this.config.JUPITER_API_KEY } : {}
  }

  async quote(input: { inputMint: string; outputMint: string; amount: string; slippageBps: number }) {
    const url = new URL(`${this.baseUrl}/quote`)
    url.searchParams.set('inputMint', input.inputMint)
    url.searchParams.set('outputMint', input.outputMint)
    url.searchParams.set('amount', input.amount)
    url.searchParams.set('slippageBps', String(input.slippageBps))
    url.searchParams.set('restrictIntermediateTokens', 'true')
    try {
      return await fetchJson<JupiterQuote>('jupiter', url.toString(), { headers: this.headers(), retries: 1 })
    } catch (error) {
      throw mapJupiterError(error)
    }
  }

  async swap(quote: JupiterQuote, userPublicKey: string) {
    try {
      return await fetchJson<JupiterSwap>('jupiter', `${this.baseUrl}/swap`, {
        method: 'POST',
        headers: this.headers(),
        retries: 1,
        body: {
          quoteResponse: quote,
          userPublicKey,
          wrapAndUnwrapSol: true,
          dynamicComputeUnitLimit: true,
          dynamicSlippage: false,
          prioritizationFeeLamports: {
            priorityLevelWithMaxLamports: { maxLamports: 1_000_000, priorityLevel: 'high' },
          },
        },
      })
    } catch (error) {
      throw mapJupiterError(error)
    }
  }

  /** True when any route exists for a small SOL amount (used by the route watcher). */
  async hasRoute(outputMint: string, inputMint: string, amount = '10000000'): Promise<boolean> {
    try {
      await this.quote({ inputMint, outputMint, amount, slippageBps: 300 })
      return true
    } catch (error) {
      if (error instanceof ApiError && error.code === 'NO_ROUTE') return false
      throw error
    }
  }
}

function mapJupiterError(error: unknown): unknown {
  if (!(error instanceof UpstreamError)) return error
  const body = (error.body ?? {}) as { errorCode?: string; error?: string }
  if (error.status === 400 && (NO_ROUTE_CODES.has(body.errorCode ?? '') || /route|tradable/i.test(body.error ?? ''))) {
    return new ApiError('NO_ROUTE', "Jupiter can't find a pool deep enough to trade this token yet.", {
      jupiterCode: body.errorCode ?? null,
    })
  }
  if (error.status === 429) return new ApiError('RATE_LIMITED', 'Swap quotes are busy. Try again in a few seconds.')
  return new ApiError('UPSTREAM_UNAVAILABLE', 'The swap service is unavailable right now.')
}
