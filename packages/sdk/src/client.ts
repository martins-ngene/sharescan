import type {
  AlertListResponse,
  AlertSettings,
  ApiErrorBody,
  ApiErrorCode,
  ChartRange,
  ChartResponse,
  FlagSummary,
  HomeSummary,
  ParseResult,
  RegisterDeviceRequest,
  RegisterDeviceResponse,
  ScanListResponse,
  ScanRequest,
  ScanResponse,
  ShillerListResponse,
  ShillerProfile,
  SwapConfirmRequest,
  SwapQuote,
  SwapQuoteRequest,
  SwapTransactionRequest,
  SwapTransactionResponse,
  TokenDetail,
  UpdateDeviceRequest,
  Verdict,
  WalletHoldings,
  WatchItem,
  WatchlistResponse,
  WatchRequest,
} from './types'

export class ShareScanApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message)
    this.name = 'ShareScanApiError'
  }
}

export interface ShareScanClientOptions {
  /** e.g. process.env.EXPO_PUBLIC_SHARESCAN_API_URL */
  baseUrl: string
  /** Returns the device bearer token from SecureStore, or null before registration. */
  getToken?: () => string | null | Promise<string | null>
  /** Override for tests. Defaults to global fetch. */
  fetch?: typeof fetch
  /** Per-request timeout in ms. Default 15000. */
  timeoutMs?: number
}

type Query = Record<string, string | number | boolean | undefined>

/**
 * Typed client for the ShareScan backend. Holds no secrets: the only
 * credential is the per-device token the backend issued.
 *
 * Every method throws ShareScanApiError on a non-2xx response. Network
 * failures and timeouts throw ShareScanApiError with code UPSTREAM_UNAVAILABLE
 * and status 0, which is the "Couldn't check this token" state.
 */
export function createShareScanClient(options: ShareScanClientOptions) {
  const baseUrl = options.baseUrl.replace(/\/+$/, '')
  const doFetch = options.fetch ?? fetch
  const timeoutMs = options.timeoutMs ?? 15_000

  async function request<T>(
    method: string,
    path: string,
    init: { body?: unknown; query?: Query; auth?: boolean } = {},
  ) {
    const url = new URL(baseUrl + path)
    for (const [key, value] of Object.entries(init.query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value))
    }
    const headers: Record<string, string> = { accept: 'application/json' }
    if (init.body !== undefined) headers['content-type'] = 'application/json'
    if (init.auth !== false && options.getToken) {
      const token = await options.getToken()
      if (token) headers.authorization = `Bearer ${token}`
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    let response: Response
    try {
      response = await doFetch(url.toString(), {
        method,
        headers,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: controller.signal,
      })
    } catch (error) {
      throw new ShareScanApiError(0, 'UPSTREAM_UNAVAILABLE', 'Could not reach ShareScan. Check your connection.', error)
    } finally {
      clearTimeout(timer)
    }

    if (response.status === 204) return undefined as T
    const json = (await response.json().catch(() => null)) as unknown
    if (!response.ok) {
      const body = json as Partial<ApiErrorBody> | null
      throw new ShareScanApiError(
        response.status,
        body?.error?.code ?? 'INTERNAL',
        body?.error?.message ?? `Request failed with ${response.status}`,
        body?.error?.details,
      )
    }
    return json as T
  }

  const enc = encodeURIComponent

  return {
    // Devices -----------------------------------------------------------------
    registerDevice: (body: RegisterDeviceRequest) =>
      request<RegisterDeviceResponse>('POST', '/v1/devices', { body, auth: false }),
    updateDevice: (body: UpdateDeviceRequest) => request<{ ok: true }>('PATCH', '/v1/devices/me', { body }),

    // Scanning ----------------------------------------------------------------
    parse: (text: string) => request<ParseResult>('POST', '/v1/parse', { body: { text }, auth: false }),
    scan: (body: ScanRequest) => request<ScanResponse>('POST', '/v1/scans', { body }),
    listScans: (limit = 20) => request<ScanListResponse>('GET', '/v1/scans', { query: { limit } }),
    getHomeSummary: () => request<HomeSummary>('GET', '/v1/me/summary'),

    // Tokens ------------------------------------------------------------------
    getToken: (mint: string) => request<TokenDetail>('GET', `/v1/tokens/${enc(mint)}`),
    getVerdict: (mint: string, fresh = false) =>
      request<Verdict>('GET', `/v1/tokens/${enc(mint)}/verdict`, { query: { fresh: fresh || undefined } }),
    getChart: (mint: string, range: ChartRange = '1d') =>
      request<ChartResponse>('GET', `/v1/tokens/${enc(mint)}/chart`, { query: { range } }),
    getFlags: (mint: string) => request<FlagSummary>('GET', `/v1/tokens/${enc(mint)}/flags`),

    // Watchlist and alerts ----------------------------------------------------
    getWatchlist: () => request<WatchlistResponse>('GET', '/v1/watchlist'),
    watch: (mint: string, body: WatchRequest = {}) => request<WatchItem>('PUT', `/v1/watchlist/${enc(mint)}`, { body }),
    unwatch: (mint: string) => request<void>('DELETE', `/v1/watchlist/${enc(mint)}`),
    listAlerts: (limit = 20) => request<AlertListResponse>('GET', '/v1/alerts', { query: { limit } }),
    getSettings: () => request<AlertSettings>('GET', '/v1/settings'),
    updateSettings: (patch: Partial<AlertSettings>) => request<AlertSettings>('PUT', '/v1/settings', { body: patch }),

    // Swaps -------------------------------------------------------------------
    getSwapQuote: (query: SwapQuoteRequest) => request<SwapQuote>('GET', '/v1/swap/quote', { query: { ...query } }),
    buildSwapTransaction: (body: SwapTransactionRequest) =>
      request<SwapTransactionResponse>('POST', '/v1/swap/transaction', { body }),
    confirmSwap: (body: SwapConfirmRequest) => request<{ ok: true }>('POST', '/v1/swap/confirm', { body }),

    // Wallet ------------------------------------------------------------------
    getHoldings: (address: string) => request<WalletHoldings>('GET', `/v1/wallets/${enc(address)}/holdings`),

    // Shillers ----------------------------------------------------------------
    searchShillers: (query?: string) => request<ShillerListResponse>('GET', '/v1/shillers', { query: { query } }),
    getShiller: (handle: string) => request<ShillerProfile>('GET', `/v1/shillers/${enc(handle)}`),
  }
}

export type ShareScanClient = ReturnType<typeof createShareScanClient>
