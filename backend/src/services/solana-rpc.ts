/**
 * Minimal JSON-RPC client (no web3 dependency on the server). The RPC URL may
 * carry a provider key, which is why the app never calls it directly.
 */
import { fetchJson } from '../http-client'
import { UpstreamError } from '../errors'

export const TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
export const TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'

/**
 * Seeker Genesis Token (Token-2022). Every SGT mint is a member of this group;
 * its mint authority is the SGT mint authority.
 * https://docs.solanamobile.com/solana-mobile-stack/seeker-genesis-token
 */
export const SGT_GROUP_ADDRESS = 'GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te'
export const SGT_MINT_AUTHORITY = 'GT2zuHVaZQYZSyQMgJPLzvkmyztfyXg2NJunqFp4p3A4'

export interface ParsedTokenAccount {
  mint: string
  owner: string
  programId: string
  amountRaw: string
  decimals: number
  uiAmountString: string
}

export interface MintInfo {
  programId: string
  mintAuthority: string | null
  freezeAuthority: string | null
  decimals: number
  supply: string
  /** Token-2022 extension names, e.g. "permanentDelegate", "transferHook". */
  extensions: string[]
}

interface RpcResponse<T> {
  result?: T
  error?: { code: number; message: string }
}

export class SolanaRpc {
  private id = 0

  constructor(
    private readonly url: string,
    private readonly name = 'solana-rpc',
  ) {}

  async call<T>(method: string, params: unknown[]): Promise<T> {
    const res = await fetchJson<RpcResponse<T>>(this.name, this.url, {
      method: 'POST',
      body: { jsonrpc: '2.0', id: ++this.id, method, params },
      timeoutMs: 15_000,
    })
    if (res.error) throw new UpstreamError(this.name, 200, `${method}: ${res.error.message}`, res.error)
    return res.result as T
  }

  async getBalanceLamports(address: string): Promise<number> {
    const res = await this.call<{ value: number }>('getBalance', [address, { commitment: 'confirmed' }])
    return res.value
  }

  /** All SPL Token and Token-2022 accounts of a wallet with a non-zero balance. */
  async getTokenAccounts(owner: string, mint?: string): Promise<ParsedTokenAccount[]> {
    const filters = mint ? [{ mint }] : [{ programId: TOKEN_PROGRAM_ID }, { programId: TOKEN_2022_PROGRAM_ID }]
    const results = await Promise.all(
      filters.map((filter) =>
        this.call<{
          value: {
            account: {
              owner: string
              data: {
                parsed: {
                  info: {
                    mint: string
                    owner: string
                    tokenAmount: { amount: string; decimals: number; uiAmountString: string }
                  }
                }
              }
            }
          }[]
        }>('getTokenAccountsByOwner', [owner, filter, { encoding: 'jsonParsed', commitment: 'confirmed' }]),
      ),
    )
    return results
      .flatMap((r) => r.value)
      .map(({ account }) => ({
        mint: account.data.parsed.info.mint,
        owner: account.data.parsed.info.owner,
        programId: account.owner,
        amountRaw: account.data.parsed.info.tokenAmount.amount,
        decimals: account.data.parsed.info.tokenAmount.decimals,
        uiAmountString: account.data.parsed.info.tokenAmount.uiAmountString,
      }))
      .filter((a) => a.amountRaw !== '0')
  }

  /**
   * True when any Token-2022 NFT in the list is a member of the SGT group
   * (the same group-membership check @solana-mobile/skr-genesis-token does).
   */
  async holdsSeekerGenesisToken(accounts: ParsedTokenAccount[]): Promise<boolean> {
    const candidates = accounts
      .filter((a) => a.programId === TOKEN_2022_PROGRAM_ID && a.decimals === 0 && a.amountRaw === '1')
      .map((a) => a.mint)
    for (let i = 0; i < candidates.length; i += 100) {
      const res = await this.call<{
        value: ({
          data: {
            parsed?: {
              info?: {
                mintAuthority?: string | null
                extensions?: { extension: string; state?: { group?: string } }[]
              }
            }
          }
        } | null)[]
      }>('getMultipleAccounts', [candidates.slice(i, i + 100), { encoding: 'jsonParsed' }])
      for (const account of res.value) {
        const info = account?.data.parsed?.info
        const member = info?.extensions?.find((e) => e.extension === 'tokenGroupMember')
        if (member?.state?.group === SGT_GROUP_ADDRESS) return true
      }
    }
    return false
  }

  /** Parsed SPL mint, or null when the address is not a token mint. */
  async getMintInfo(address: string): Promise<MintInfo | null> {
    const res = await this.call<{
      value: {
        owner: string
        data:
          | {
              parsed?: {
                type?: string
                info?: {
                  mintAuthority?: string | null
                  freezeAuthority?: string | null
                  decimals?: number
                  supply?: string
                  extensions?: { extension: string }[]
                }
              }
            }
          | [string, string]
      } | null
    }>('getAccountInfo', [address, { encoding: 'jsonParsed', commitment: 'confirmed' }])
    const value = res.value
    if (!value || Array.isArray(value.data)) return null
    if (value.owner !== TOKEN_PROGRAM_ID && value.owner !== TOKEN_2022_PROGRAM_ID) return null
    const parsed = value.data.parsed
    if (parsed?.type !== 'mint' || !parsed.info) return null
    return {
      programId: value.owner,
      mintAuthority: parsed.info.mintAuthority ?? null,
      freezeAuthority: parsed.info.freezeAuthority ?? null,
      decimals: parsed.info.decimals ?? 0,
      supply: parsed.info.supply ?? '0',
      extensions: (parsed.info.extensions ?? []).map((e) => e.extension),
    }
  }

  /** Raw program accounts as bytes. `filters` are standard getProgramAccounts filters. */
  async getProgramAccounts(programId: string, filters: unknown[]): Promise<{ pubkey: string; data: Buffer }[]> {
    const res = await this.call<{ pubkey: string; account: { data: [string, string] } }[]>('getProgramAccounts', [
      programId,
      { encoding: 'base64', commitment: 'confirmed', filters },
    ])
    return res.map((r) => ({ pubkey: r.pubkey, data: Buffer.from(r.account.data[0], 'base64') }))
  }
}
