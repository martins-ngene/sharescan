import type { ParseResult, ShareSource } from './types'

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
const BASE58_MAP: Record<string, number> = Object.fromEntries([...BASE58_ALPHABET].map((c, i) => [c, i]))

/** Decodes base58 to bytes, or returns null if the string is not valid base58. */
export function base58Decode(input: string): Uint8Array | null {
  if (input.length === 0) return new Uint8Array()
  const bytes: number[] = [0]
  for (const char of input) {
    const value = BASE58_MAP[char]
    if (value === undefined) return null
    let carry = value
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i] * 58
      bytes[i] = carry & 0xff
      carry >>= 8
    }
    while (carry > 0) {
      bytes.push(carry & 0xff)
      carry >>= 8
    }
  }
  for (const char of input) {
    if (char !== '1') break
    bytes.push(0)
  }
  return new Uint8Array(bytes.reverse())
}

/** True when the string is a base58 string that decodes to exactly 32 bytes. */
export function isSolanaAddress(value: string): boolean {
  if (value.length < 32 || value.length > 44) return false
  const decoded = base58Decode(value)
  return decoded !== null && decoded.length === 32
}

/** "7xKXtg2C...sgAsU" -> "7xKX…sgAsU" (the format used across the designs). */
export function shortAddress(address: string, head = 4, tail = 4): string {
  if (address.length <= head + tail + 1) return address
  return `${address.slice(0, head)}…${address.slice(-tail)}`
}

/** Lowercase, strip "@", keep [a-z0-9_], max 32 chars. Matches the program's source_handle. */
export function normalizeHandle(handle: string): string {
  return handle
    .trim()
    .replace(/^@/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 32)
}

const EVM_ADDRESS = /\b0x[a-fA-F0-9]{40}\b/
const BASE58_CANDIDATE = /[1-9A-HJ-NP-Za-km-z]{32,44}/g
const X_URL = /(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})(?:\/|\b)/i
const TG_URL = /(?:https?:\/\/)?t\.me\/(?:s\/)?([A-Za-z0-9_]{4,32})(?:\/|\b)/i
const X_RESERVED = new Set(['home', 'i', 'intent', 'search', 'share', 'explore', 'hashtag', 'messages'])

/** Finds who shared the post from links in the shared text. Returns null when unknown. */
export function detectSource(text: string): ShareSource | null {
  const x = text.match(X_URL)
  if (x && !X_RESERVED.has(x[1].toLowerCase())) {
    const handle = normalizeHandle(x[1])
    return { kind: 'x', handle, label: `@${x[1]}` }
  }
  const tg = text.match(TG_URL)
  if (tg) {
    const handle = normalizeHandle(tg[1])
    return { kind: 'telegram', handle, label: tg[1] }
  }
  return null
}

/**
 * Pulls a Solana address out of anything a user can share or scan:
 * a raw address, a post with "CA: <address>", a Solana Pay URI
 * (`solana:<recipient>?spl-token=<mint>`), or a link like
 * pump.fun/coin/<mint> or dexscreener.com/solana/<pair>.
 *
 * Pure function: the app can call it locally for instant feedback, and the
 * backend runs the same code for `POST /v1/parse` and `POST /v1/scans`.
 */
export function parseSharedText(text: string): ParseResult {
  const source = detectSource(text)
  const trimmed = text.trim()

  // Solana Pay: prefer the spl-token param, which is the token mint.
  const pay = trimmed.match(/^solana:([1-9A-HJ-NP-Za-km-z]{32,44})(\?[^\s]*)?/)
  if (pay) {
    const params = new URLSearchParams(pay[2]?.slice(1) ?? '')
    const splToken = params.get('spl-token')
    if (splToken && isSolanaAddress(splToken)) return { ok: true, address: splToken, source }
    if (isSolanaAddress(pay[1])) return { ok: true, address: pay[1], source }
  }

  // Strip URLs of social sites before looking for addresses, so status ids and
  // handles never match, but keep token-site URLs which carry the mint.
  const withoutSocialUrls = trimmed.replace(/https?:\/\/(?:www\.)?(?:x|twitter|t)\.(?:com|me)\/\S*/gi, ' ')

  for (const candidate of withoutSocialUrls.match(BASE58_CANDIDATE) ?? []) {
    if (isSolanaAddress(candidate)) return { ok: true, address: candidate, source }
  }

  const evm = trimmed.match(EVM_ADDRESS)
  if (evm) return { ok: false, reason: 'evm_address', received: shortAddress(evm[0], 6, 4) }

  return { ok: false, reason: 'no_address', received: trimmed ? trimmed.slice(0, 80) : null }
}
