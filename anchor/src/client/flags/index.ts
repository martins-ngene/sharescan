/**
 * Hand-written helpers around the generated sharescan_flags client.
 * The `generated` folder is overwritten by `npm run codama:flags`; edit here.
 */
import {
  AccountRole,
  address,
  getUtf8Encoder,
  type AccountSignerMeta,
  type Address,
  type Instruction,
  type TransactionSigner,
} from '@solana/kit'
import {
  findFlagPda,
  findStatsPda,
  FlagReason,
  getRetractFlagInstruction,
  getSubmitFlagInstructionAsync,
} from './generated'

export * from './generated'

/** SPL Memo program v2. The memo makes the flag readable in any explorer. */
export const MEMO_PROGRAM_ADDRESS = address('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr')

/** Account sizes (with the 8-byte discriminator), for rent estimates in the UI. */
export const FLAG_ACCOUNT_SIZE = 114
export const TOKEN_FLAG_STATS_ACCOUNT_SIZE = 65

/** API reason ids (as in @sharescan/sdk FLAG_REASONS) to the on-chain enum. */
export const FLAG_REASON_BY_ID = {
  cant_sell: FlagReason.CantSell,
  liquidity_pulled: FlagReason.LiquidityPulled,
  paid_shill: FlagReason.PaidShill,
  copycat: FlagReason.Copycat,
  other: FlagReason.Other,
} as const

export type FlagReasonId = keyof typeof FLAG_REASON_BY_ID

/** Lowercase, strip "@", keep [a-z0-9_], zero-pad to 32 bytes. Empty handle = all zeros. */
export function encodeSourceHandle(handle: string | null | undefined): Uint8Array {
  const normalized = (handle ?? '')
    .trim()
    .replace(/^@/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 32)
  const out = new Uint8Array(32)
  out.set(getUtf8Encoder().encode(normalized) as Uint8Array)
  return out
}

/** "flagged: cant_sell · 7xKX…sgAsU", the memo shown on the Flag sheet. */
export function buildFlagMemo(reason: FlagReasonId, mint: string): string {
  const short = mint.length > 9 ? `${mint.slice(0, 4)}…${mint.slice(-5)}` : mint
  return `flagged: ${reason} · ${short}`
}

export function getMemoInstruction(
  memo: string,
  signer: TransactionSigner,
): Instruction<typeof MEMO_PROGRAM_ADDRESS, readonly AccountSignerMeta[]> {
  const accounts: AccountSignerMeta[] = [{ address: signer.address, role: AccountRole.READONLY_SIGNER, signer }]
  return { programAddress: MEMO_PROGRAM_ADDRESS, accounts, data: getUtf8Encoder().encode(memo) }
}

export interface FlagTokenInput {
  /** The MWA sending signer (same instance as the fee payer). */
  flagger: TransactionSigner
  mint: Address
  reason: FlagReasonId
  /** Handle that shared the token, e.g. "@cryptoalpha_". Counts on their Shiller Score. */
  sourceHandle?: string | null
  /** Override for a program deployed at another address. */
  programAddress?: Address
}

/**
 * Instructions for "Sign and flag": the program's submit_flag plus a memo.
 * Put both in one transaction and send it with signAndSendTransactionMessageWithSigners.
 *
 * Cost: network fee plus rent for the Flag account (~0.0017 SOL), and for the
 * first flag on a mint, the stats account (~0.0014 SOL). Retracting refunds the
 * Flag rent.
 */
export async function getFlagTokenInstructions(input: FlagTokenInput): Promise<Instruction[]> {
  const submit = await getSubmitFlagInstructionAsync(
    {
      flagger: input.flagger,
      mint: input.mint,
      reason: FLAG_REASON_BY_ID[input.reason],
      sourceHandle: encodeSourceHandle(input.sourceHandle),
    },
    input.programAddress ? { programAddress: input.programAddress } : undefined,
  )
  return [submit, getMemoInstruction(buildFlagMemo(input.reason, input.mint), input.flagger)]
}

/** Instruction to withdraw your own flag on `mint`. */
export async function getUnflagTokenInstruction(input: {
  flagger: TransactionSigner
  mint: Address
  programAddress?: Address
}): Promise<Instruction> {
  const config = input.programAddress ? { programAddress: input.programAddress } : {}
  const [flag] = await findFlagPda({ mint: input.mint, flagger: input.flagger.address }, config)
  const [stats] = await findStatsPda({ mint: input.mint }, config)
  return getRetractFlagInstruction({ flagger: input.flagger, flag, stats }, config)
}
