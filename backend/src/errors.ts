import type { ApiErrorCode } from '@sharescan/sdk/types'

const STATUS: Record<ApiErrorCode, number> = {
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  NOT_FOUND: 404,
  NO_SOLANA_ADDRESS: 422,
  TOKEN_NOT_FOUND: 404,
  NO_ROUTE: 422,
  QUOTE_EXPIRED: 410,
  RATE_LIMITED: 429,
  UPSTREAM_UNAVAILABLE: 503,
  INTERNAL: 500,
}

export class ApiError extends Error {
  readonly status: number
  constructor(
    readonly code: ApiErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message)
    this.status = STATUS[code]
  }
}

/** Thrown by upstream clients (CoinGecko, Jupiter, RPC) on non-2xx responses. */
export class UpstreamError extends Error {
  constructor(
    readonly service: string,
    readonly status: number,
    message: string,
    readonly body?: unknown,
  ) {
    super(`${service} ${status}: ${message}`)
  }
}
