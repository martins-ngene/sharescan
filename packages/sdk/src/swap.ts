import { getBase64Encoder, getTransactionDecoder, type Transaction } from '@solana/kit'

/**
 * Turns `SwapTransactionResponse.transaction` (base64) into a kit Transaction
 * you can hand straight to Mobile Wallet Adapter:
 *
 *   const { signAndSendTransaction, client } = useMobileWallet()
 *   const tx = decodeSwapTransaction(res.transaction)
 *   const { context } = await client.rpc.getLatestBlockhash().send()
 *   const [signature] = await signAndSendTransaction([tx], context.slot)
 */
export function decodeSwapTransaction(base64: string): Transaction {
  return getTransactionDecoder().decode(getBase64Encoder().encode(base64))
}

/** "0.5" SOL -> "500000000". Accepts up to `decimals` fraction digits. */
export function toBaseUnits(amount: string | number, decimals: number): string {
  const [whole, fraction = ''] = String(amount).trim().split('.')
  if (!/^\d*$/.test(whole) || !/^\d*$/.test(fraction)) throw new Error(`Invalid amount: ${amount}`)
  const padded = (fraction + '0'.repeat(decimals)).slice(0, decimals)
  return (BigInt(whole || '0') * 10n ** BigInt(decimals) + BigInt(padded || '0')).toString()
}

/** "2486200000", 6 -> "2486.2" */
export function fromBaseUnits(raw: string, decimals: number): string {
  const value = BigInt(raw)
  const base = 10n ** BigInt(decimals)
  const fraction = (value % base).toString().padStart(decimals, '0').replace(/0+$/, '')
  return fraction ? `${value / base}.${fraction}` : `${value / base}`
}

export const SOL_DECIMALS = 9
