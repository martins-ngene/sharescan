import {
  AccountRole,
  appendTransactionMessageInstructions,
  assertIsTransactionWithBlockhashLifetime,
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
import { beforeAll, describe, expect, it } from 'vitest'
import {
  fetchFlag,
  fetchMaybeFlag,
  fetchTokenFlagStats,
  findFlagPda,
  findStatsPda,
  FlagReason,
  getFlagTokenInstructions,
  getUnflagTokenInstruction,
} from '../src'
import { createFundedSigner } from './create-funded-signer'

// The `anchor test` command starts a local validator and provides this variable.
const rpcUrl = process.env.ANCHOR_PROVIDER_URL!
const rpc = createSolanaRpc(rpcUrl)
const rpcSubscriptions = createSolanaRpcSubscriptions(rpcUrl.replace('http', 'ws').replace('8899', '8900'))
const sendAndConfirm = sendAndConfirmTransactionFactory({ rpc, rpcSubscriptions })

const SYSTEM_PROGRAM = '11111111111111111111111111111111' as Address
const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' as Address
const MINT_SIZE = 82

describe('sharescan_flags', () => {
  let flagger: KeyPairSigner
  let mint: Address

  beforeAll(async () => {
    flagger = await createFundedSigner({ rpc, rpcSubscriptions })
    mint = await createMint(flagger)
  })

  it('submits a flag with a shiller handle and bumps the stats', async () => {
    const instructions = await getFlagTokenInstructions({
      flagger,
      mint,
      reason: 'cant_sell',
      sourceHandle: '@CryptoAlpha_',
    })
    await send(flagger, instructions)

    const [flagAddress] = await findFlagPda({ mint, flagger: flagger.address })
    const flag = await fetchFlag(rpc, flagAddress)
    expect(flag.data.flagger).toBe(flagger.address)
    expect(flag.data.mint).toBe(mint)
    expect(flag.data.reason).toBe(FlagReason.CantSell)
    expect(new TextDecoder().decode(flag.data.sourceHandle).replace(/\0+$/, '')).toBe('cryptoalpha_')

    const [statsAddress] = await findStatsPda({ mint })
    const stats = await fetchTokenFlagStats(rpc, statsAddress)
    expect(stats.data.total).toBe(1)
    expect(stats.data.byReason).toEqual([1, 0, 0, 0, 0])
  })

  it('allows one flag per wallet per mint', async () => {
    const instructions = await getFlagTokenInstructions({ flagger, mint, reason: 'liquidity_pulled' })
    await expect(send(flagger, instructions)).rejects.toThrow()
  })

  it('retracts the flag, refunds rent and decrements the stats', async () => {
    await send(flagger, [await getUnflagTokenInstruction({ flagger, mint })])
    const [flagAddress] = await findFlagPda({ mint, flagger: flagger.address })
    expect((await fetchMaybeFlag(rpc, flagAddress)).exists).toBe(false)
    const [statsAddress] = await findStatsPda({ mint })
    const stats = await fetchTokenFlagStats(rpc, statsAddress)
    expect(stats.data.total).toBe(0)
  })

  it('rejects an address that is not a mint', async () => {
    const notAMint = await generateKeyPairSigner()
    const instructions = await getFlagTokenInstructions({ flagger, mint: notAMint.address, reason: 'other' })
    await expect(send(flagger, instructions)).rejects.toThrow()
  })
})

// Creates a 6-decimal SPL mint with raw instructions, so the test needs no extra packages.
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
