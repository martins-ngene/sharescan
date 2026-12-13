/**
 * Devnet smoke test for sharescan_flags: creates a throwaway SPL mint, submits
 * a flag on it with a shiller handle, then reads the Flag and TokenFlagStats
 * accounts back. The flag is left in place so the backend's
 * GET /v1/tokens/:mint/flags can be checked against it afterwards.
 *
 *   npx tsx anchor/scripts/devnet-flag-smoke.ts <keypair.json> [rpcUrl]
 *
 * The keypair pays for everything and must hold ~0.01 devnet SOL. Devnet only.
 */
import { readFileSync } from 'node:fs'
import {
  AccountRole,
  appendTransactionMessageInstructions,
  assertIsTransactionWithBlockhashLifetime,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createSolanaRpcSubscriptions,
  createTransactionMessage,
  generateKeyPairSigner,
  getAddressEncoder,
  getSignatureFromTransaction,
  pipe,
  sendAndConfirmTransactionFactory,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type AccountSignerMeta,
  type Address,
  type Instruction,
  type KeyPairSigner,
} from '@solana/kit'
import { fetchFlag, fetchTokenFlagStats, findFlagPda, findStatsPda, getFlagTokenInstructions } from '../src'

const [keypairPath, rpcUrl = 'https://api.devnet.solana.com'] = process.argv.slice(2)
if (!keypairPath) throw new Error('usage: devnet-flag-smoke.ts <keypair.json> [rpcUrl]')
if (/mainnet/i.test(rpcUrl)) throw new Error('devnet only')

const rpc = createSolanaRpc(rpcUrl)
const rpcSubscriptions = createSolanaRpcSubscriptions(rpcUrl.replace(/^http/, 'ws'))
const sendAndConfirm = sendAndConfirmTransactionFactory({ rpc, rpcSubscriptions })

const SYSTEM_PROGRAM = '11111111111111111111111111111111' as Address
const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' as Address
const MINT_SIZE = 82

async function main() {
  const flagger = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(keypairPath!, 'utf8'))))
  const mint = await createMint(flagger)
  console.log('mint', mint)

  const signature = await send(
    flagger,
    await getFlagTokenInstructions({ flagger, mint, reason: 'cant_sell', sourceHandle: '@ShareScanSmoke' }),
  )
  console.log('flag tx', signature)

  const [flagAddress] = await findFlagPda({ mint, flagger: flagger.address })
  const flag = await fetchFlag(rpc, flagAddress, { commitment: 'confirmed' })
  const [statsAddress] = await findStatsPda({ mint })
  const stats = await fetchTokenFlagStats(rpc, statsAddress, { commitment: 'confirmed' })
  console.log(
    JSON.stringify(
      {
        flagAddress,
        flagger: flag.data.flagger,
        mint: flag.data.mint,
        reason: flag.data.reason,
        sourceHandle: new TextDecoder().decode(flag.data.sourceHandle).replace(/\0+$/, ''),
        createdAt: new Date(Number(flag.data.createdAt) * 1000).toISOString(),
        stats: { total: stats.data.total, byReason: stats.data.byReason },
      },
      (_, v) => (typeof v === 'bigint' ? v.toString() : v),
      2,
    ),
  )
}

// Creates a 6-decimal SPL mint with raw instructions (same as tests/sharescan_flags.test.ts).
async function createMint(payer: KeyPairSigner): Promise<Address> {
  const mint = await generateKeyPairSigner()
  const rent = await rpc.getMinimumBalanceForRentExemption(BigInt(MINT_SIZE)).send()
  const createData = new Uint8Array(4 + 8 + 8 + 32)
  const view = new DataView(createData.buffer)
  view.setUint32(0, 0, true) // SystemInstruction::CreateAccount
  view.setBigUint64(4, rent, true)
  view.setBigUint64(12, BigInt(MINT_SIZE), true)
  createData.set(getAddressEncoder().encode(TOKEN_PROGRAM), 20)
  const accounts: AccountSignerMeta[] = [
    { address: payer.address, role: AccountRole.WRITABLE_SIGNER, signer: payer },
    { address: mint.address, role: AccountRole.WRITABLE_SIGNER, signer: mint },
  ]
  const createAccount: Instruction<Address, readonly AccountSignerMeta[]> = {
    programAddress: SYSTEM_PROGRAM,
    accounts,
    data: createData,
  }
  const initData = new Uint8Array(1 + 1 + 32 + 1)
  initData[0] = 20 // TokenInstruction::InitializeMint2
  initData[1] = 6
  initData.set(getAddressEncoder().encode(payer.address), 2)
  initData[34] = 0 // no freeze authority
  const initializeMint: Instruction = {
    programAddress: TOKEN_PROGRAM,
    accounts: [{ address: mint.address, role: AccountRole.WRITABLE }],
    data: initData,
  }
  await send(payer, [createAccount, initializeMint])
  return mint.address
}

async function send(payer: KeyPairSigner, instructions: Instruction[]) {
  const { value: latestBlockhash } = await rpc.getLatestBlockhash().send()
  const transaction = await pipe(
    createTransactionMessage({ version: 0 }),
    (tx) => setTransactionMessageFeePayerSigner(payer, tx),
    (tx) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, tx),
    (tx) => appendTransactionMessageInstructions(instructions, tx),
    (tx) => signTransactionMessageWithSigners(tx),
  )
  assertIsTransactionWithBlockhashLifetime(transaction)
  await sendAndConfirm(transaction, { commitment: 'confirmed' })
  return getSignatureFromTransaction(transaction)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
