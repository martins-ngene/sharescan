/**
 * ShareScan API contract.
 *
 * This file is the single source of truth for every request and response the
 * backend speaks. The backend imports it directly, and the app imports it via
 * `@sharescan/sdk`. Change a shape here and both sides fail to compile until
 * they agree.
 *
 * Conventions:
 * - Amounts in USD are plain numbers (floats). Token amounts the wallet signs
 *   are strings in base units (lamports / raw token units) to avoid precision loss.
 * - Timestamps are ISO-8601 strings in UTC.
 * - Solana addresses are base58 strings.
 * - Nullable means "CoinGecko or the chain did not tell us", never "zero".
 */

// ---------------------------------------------------------------------------
// Shared building blocks
// ---------------------------------------------------------------------------

export type Address = string
export type IsoDate = string

/** Every response that shows CoinGecko data carries this. Render `text` with a link to `url`. */
export interface Attribution {
  provider: 'CoinGecko'
  text: 'Data by CoinGecko'
  url: string
}

export interface TokenSummary {
  mint: Address
  name: string
  symbol: string
  /** CoinGecko image, unvetted unless the token is verified. May be null for brand new tokens. */
  imageUrl: string | null
  decimals: number | null
}

export interface PoolSummary {
  address: Address
  /** e.g. "SOLX / SOL" */
  name: string
  /** CoinGecko dex id, e.g. "raydium", "pump-fun", "meteora" */
  dex: string | null
  createdAt: IsoDate | null
}

export interface MarketSnapshot {
  priceUsd: number | null
  priceChange24hPct: number | null
  /** Liquidity of the main (deepest) pool, in USD. */
  liquidityUsd: number | null
  /** Liquidity summed over every pool of the token, in USD. */
  totalLiquidityUsd: number | null
  buys1h: number | null
  sells1h: number | null
  /** Seconds since the main pool was created. */
  poolAgeSeconds: number | null
  /** Share of supply held by the top 10 wallets, 0 to 100. */
  top10HolderPct: number | null
  holderCount: number | null
  mainPool: PoolSummary | null
}

// ---------------------------------------------------------------------------
// Verdict (scan result)
// ---------------------------------------------------------------------------

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH'

/** ok = green check, warn = amber triangle, critical = red exclamation. */
export type FindingSeverity = 'ok' | 'warn' | 'critical'

export type FindingId =
  | 'freeze_authority'
  | 'mint_authority'
  | 'authorities'
  | 'honeypot'
  | 'holder_concentration'
  | 'pool_age'
  | 'liquidity'
  | 'sell_pressure'
  | 'no_pool'
  | 'community_flags'

export interface Finding {
  id: FindingId
  severity: FindingSeverity
  /** Short line shown on the collapsed row, e.g. "Top 10 wallets hold 34%". */
  title: string
  /** Plain-language explanation shown when the row is expanded. */
  detail: string
}

export type ShareSourceKind = 'x' | 'telegram' | 'qr' | 'manual' | 'other'

/** Where the address came from. Shown as "via @cryptoalpha_" and feeds the Shiller Score. */
export interface ShareSource {
  kind: ShareSourceKind
  /** Normalised account id without "@", lowercase, max 32 chars. Present for x and telegram. */
  handle?: string
  /** Display label, e.g. "@cryptoalpha_", "SOL Degens", "Manual entry". */
  label: string
}

export interface Verdict {
  token: TokenSummary
  /** 0 (safe) to 100 (dangerous). */
  score: number
  level: RiskLevel
  /** One or two sentences under the gauge. */
  headline: string
  /** Sorted critical first, then warn, then ok. */
  findings: Finding[]
  market: MarketSnapshot
  /** Community flags saved on Solana for this mint. */
  flags: FlagSummary
  source: ShareSource | null
  scannedAt: IsoDate
  attribution: Attribution
}

// ---------------------------------------------------------------------------
// Scanning
// ---------------------------------------------------------------------------

export type ParseFailureReason = 'evm_address' | 'no_address'

export type ParseResult =
  | { ok: true; address: Address; source: ShareSource | null }
  | { ok: false; reason: ParseFailureReason; /** What we found, shortened for display. */ received: string | null }

export interface ParseRequest {
  text: string
}

/** Send either `address` (QR, paste) or `text` (Android share intent). */
export interface ScanRequest {
  address?: Address
  text?: string
  source?: ShareSource
}

export interface ScanResponse {
  scanId: string
  verdict: Verdict
}

export interface ScanListItem {
  scanId: string
  token: TokenSummary
  score: number
  level: RiskLevel
  source: ShareSource | null
  scannedAt: IsoDate
}

export interface ScanListResponse {
  items: ScanListItem[]
}

export interface HomeSummary {
  scansThisWeek: number
  /** HIGH risk scans this week that the user did not swap into. */
  highRiskSkipped: number
  watching: number
}

// ---------------------------------------------------------------------------
// Token details and chart
// ---------------------------------------------------------------------------

export interface TokenDetail {
  token: TokenSummary
  market: MarketSnapshot
  /** Latest cached verdict, or null if never scanned. Call getVerdict for a fresh one. */
  verdict: (Pick<Verdict, 'score' | 'level' | 'headline' | 'scannedAt'> & { redFlagCount: number }) | null
  watching: boolean
  attribution: Attribution
}

export type ChartRange = '1h' | '6h' | '1d' | '1w'

export interface ChartPoint {
  /** Unix seconds. */
  t: number
  /** Close price in USD. */
  price: number
}

export interface ChartResponse {
  range: ChartRange
  pool: Address | null
  /** Oldest first. */
  points: ChartPoint[]
  attribution: Attribution
}

// ---------------------------------------------------------------------------
// On-chain flags (sharescan_flags program)
// ---------------------------------------------------------------------------

/** Matches the program's FlagReason enum, in the same order. */
export const FLAG_REASONS = ['cant_sell', 'liquidity_pulled', 'paid_shill', 'copycat', 'other'] as const
export type FlagReason = (typeof FLAG_REASONS)[number]

export const FLAG_REASON_LABELS: Record<FlagReason, string> = {
  cant_sell: "I couldn't sell (frozen)",
  liquidity_pulled: 'Liquidity was pulled',
  paid_shill: 'Paid shill, no disclosure',
  copycat: 'Copycat of another token',
  other: 'Something else',
}

export interface FlagRecord {
  /** Flag PDA address. */
  address: Address
  flagger: Address
  mint: Address
  reason: FlagReason
  sourceHandle: string | null
  /** Flagger held a Seeker Genesis Token when we last checked. */
  seekerGenesis: boolean
  createdAt: IsoDate
}

export interface FlagSummary {
  total: number
  seekerGenesisCount: number
  byReason: Record<FlagReason, number>
  recent: FlagRecord[]
}

// ---------------------------------------------------------------------------
// Watchlist, alerts and settings
// ---------------------------------------------------------------------------

export type AlertType = 'liquidity_drop' | 'large_sell' | 'route_available'

export interface WatchItem {
  token: TokenSummary
  priceUsd: number | null
  priceChange24hPct: number | null
  liquidityUsd: number | null
  /** ~24 close prices over the last day, oldest first, for the row sparkline. */
  sparkline: number[]
  /** Alert types fired in the last 24h, for the "LIQ -30% TRIGGERED" chips. */
  triggered: AlertType[]
  /** Raw token amount the linked wallet holds, as a UI string, or null if no wallet / none held. */
  holding: string | null
  notifyOnRoute: boolean
  addedAt: IsoDate
}

export interface WatchlistResponse {
  items: WatchItem[]
  /** How often the server checks, in seconds ("Live every 60s"). */
  pollIntervalSeconds: number
  attribution: Attribution
}

export interface WatchRequest {
  source?: ShareSource
  /** Push once a Jupiter route exists (the "No swap route yet" screen). */
  notifyOnRoute?: boolean
}

export interface AlertItem {
  id: string
  type: AlertType
  mint: Address
  symbol: string
  title: string
  body: string
  /** Numbers behind the copy, e.g. { dropPct: 34, removedUsd: 41000 }. */
  data: Record<string, number | string | null>
  createdAt: IsoDate
}

export interface AlertListResponse {
  items: AlertItem[]
}

export interface QuietHours {
  /** "HH:MM" 24h, local to tz. */
  start: string
  end: string
  /** IANA zone, e.g. "Africa/Lagos". */
  tz: string
}

/** Server-side alert settings. Swap defaults, haptics and animations stay on the device. */
export interface AlertSettings {
  pushEnabled: boolean
  /** Alert when main pool liquidity falls by this percent from when you started watching. */
  liquidityDropPct: number
  /** Alert on a single sell larger than this, in USD. */
  largeSellUsd: number
  quietHours: QuietHours | null
}

/** Payload inside every push notification's `data`. */
export interface PushPayload {
  alertId: string
  type: AlertType
  mint: Address
  /** Android notification category with action buttons: "sell_now" and "rescan". */
  categoryId: 'watch_alert' | 'route_alert'
}

// ---------------------------------------------------------------------------
// Devices
// ---------------------------------------------------------------------------

export interface RegisterDeviceRequest {
  platform: 'android' | 'ios'
  expoPushToken?: string
  wallet?: Address
}

export interface RegisterDeviceResponse {
  deviceId: string
  /** Bearer token. Store it in SecureStore; it is shown only once. */
  token: string
}

export interface UpdateDeviceRequest {
  expoPushToken?: string | null
  wallet?: Address | null
}

// ---------------------------------------------------------------------------
// Swaps (Jupiter, proxied)
// ---------------------------------------------------------------------------

export const SOL_MINT = 'So11111111111111111111111111111111111111112'

export interface SwapQuoteRequest {
  inputMint: Address
  outputMint: Address
  /** Raw base units of inputMint, as a string. 0.5 SOL = "500000000". */
  amount: string
  slippageBps: number
}

export interface SwapQuote {
  quoteId: string
  inputMint: Address
  outputMint: Address
  inAmount: string
  outAmount: string
  /** Minimum out after slippage. */
  minOutAmount: string
  priceImpactPct: number
  slippageBps: number
  /** e.g. "Jupiter · 2 hops" */
  routeLabel: string
  hops: number
  /** The quote can be turned into a transaction until this time. */
  expiresAt: IsoDate
}

export interface SwapTransactionRequest {
  quoteId: string
  userPublicKey: Address
}

export interface SwapTransactionResponse {
  /** Base64 serialized unsigned versioned transaction. Sign and send through MWA. */
  transaction: string
  lastValidBlockHeight: number
  prioritizationFeeLamports: number
}

export interface SwapConfirmRequest {
  signature: string
  quoteId: string
}

// ---------------------------------------------------------------------------
// Wallet
// ---------------------------------------------------------------------------

export interface Holding {
  mint: Address
  token: TokenSummary
  /** UI amount (decimals applied) as a string. */
  amount: string
  valueUsd: number | null
  risk: { score: number; level: RiskLevel } | null
}

export interface WalletHoldings {
  address: Address
  solBalance: number
  solValueUsd: number | null
  totalValueUsd: number | null
  seekerGenesisHolder: boolean
  holdings: Holding[]
  highRiskCount: number
  attribution: Attribution
}

// ---------------------------------------------------------------------------
// Shiller Score
// ---------------------------------------------------------------------------

export type ShillerLabel = 'SERIAL DUMPER' | 'RISKY' | 'MIXED' | 'RELIABLE' | 'NEW'

export interface SharedTokenOutcome {
  mint: Address
  token: TokenSummary
  sharedAt: IsoDate
  /** Price change 24h after the first share, or null while pending. */
  change24hPct: number | null
  pending: boolean
}

export interface ShillerProfile {
  handle: string
  kind: ShareSourceKind
  label: string
  /** 0 (dumps everything) to 100 (calls hold up). Null until 3 shares have settled. */
  score: number | null
  scoreLabel: ShillerLabel
  /** One sentence under the handle. */
  summary: string
  tokensShared: number
  down50Count: number
  median24hPct: number | null
  shares: SharedTokenOutcome[]
  onchainFlags: number
  seekerGenesisFlags: number
  attribution: Attribution
}

export interface ShillerListItem {
  handle: string
  kind: ShareSourceKind
  label: string
  score: number | null
  scoreLabel: ShillerLabel
  tokensShared: number
}

export interface ShillerListResponse {
  items: ShillerListItem[]
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export type ApiErrorCode =
  | 'BAD_REQUEST'
  | 'UNAUTHORIZED'
  | 'NOT_FOUND'
  | 'NO_SOLANA_ADDRESS'
  | 'TOKEN_NOT_FOUND'
  | 'NO_ROUTE'
  | 'QUOTE_EXPIRED'
  | 'RATE_LIMITED'
  | 'UPSTREAM_UNAVAILABLE'
  | 'INTERNAL'

export interface ApiErrorBody {
  error: {
    code: ApiErrorCode
    message: string
    /** Extra context, e.g. the ParseResult for NO_SOLANA_ADDRESS. */
    details?: unknown
  }
}
