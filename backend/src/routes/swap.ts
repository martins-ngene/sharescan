import { randomUUID } from 'node:crypto'
import { Hono } from 'hono'
import { z } from 'zod'
import type { SwapQuote, SwapTransactionResponse } from '@sharescan/sdk/types'
import { requireDevice, type Env } from '../auth'
import { nowIso } from '../db'
import { ApiError } from '../errors'
import type { JupiterQuote } from '../services/jupiter'
import { addressSchema } from './schemas'
import { parseWith, readJson } from '../validate'

/** A quote can be turned into a transaction for this long. The app refreshes before it runs out. */
const QUOTE_TTL_MS = 30_000

interface StoredQuote {
  deviceId: string
  quote: JupiterQuote
  expiresAt: number
}

export const swap = new Hono<Env>()

swap.get('/quote', async (c) => {
  const device = requireDevice(c.get('device'))
  const ctx = c.get('ctx')
  const q = parseWith(
    z.object({
      inputMint: addressSchema,
      outputMint: addressSchema,
      amount: z.string().regex(/^[1-9]\d{0,19}$/, 'raw base units, no decimals'),
      slippageBps: z.coerce.number().int().min(1).max(5000),
    }),
    c.req.query(),
  )
  const quote = await ctx.jupiter.quote(q)
  const quoteId = randomUUID()
  const expiresAt = Date.now() + QUOTE_TTL_MS
  ctx.cache.set(
    `quote:${quoteId}`,
    { deviceId: device.id, quote, expiresAt } satisfies StoredQuote,
    QUOTE_TTL_MS + 5_000,
  )
  const hops = quote.routePlan?.length ?? 1
  return c.json<SwapQuote>({
    quoteId,
    inputMint: quote.inputMint,
    outputMint: quote.outputMint,
    inAmount: quote.inAmount,
    outAmount: quote.outAmount,
    minOutAmount: quote.otherAmountThreshold,
    priceImpactPct: Number(quote.priceImpactPct) * 100,
    slippageBps: quote.slippageBps,
    routeLabel: `Jupiter · ${hops} hop${hops === 1 ? '' : 's'}`,
    hops,
    expiresAt: new Date(expiresAt).toISOString(),
  })
})

swap.post('/transaction', async (c) => {
  const device = requireDevice(c.get('device'))
  const ctx = c.get('ctx')
  const body = parseWith(z.object({ quoteId: z.string().uuid(), userPublicKey: addressSchema }), await readJson(c.req))
  const stored = ctx.cache.get<StoredQuote>(`quote:${body.quoteId}`)
  if (!stored || stored.deviceId !== device.id || stored.expiresAt < Date.now()) {
    throw new ApiError('QUOTE_EXPIRED', 'That quote expired. Get a fresh one.')
  }
  const result = await ctx.jupiter.swap(stored.quote, body.userPublicKey)
  ctx.db
    .prepare(
      `INSERT OR REPLACE INTO swaps (quote_id, device_id, input_mint, output_mint, in_amount, out_amount, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      body.quoteId,
      device.id,
      stored.quote.inputMint,
      stored.quote.outputMint,
      stored.quote.inAmount,
      stored.quote.outAmount,
      nowIso(),
    )
  return c.json<SwapTransactionResponse>({
    transaction: result.swapTransaction,
    lastValidBlockHeight: result.lastValidBlockHeight,
    prioritizationFeeLamports: result.prioritizationFeeLamports ?? 0,
  })
})

swap.post('/confirm', async (c) => {
  const device = requireDevice(c.get('device'))
  const body = parseWith(
    z.object({ quoteId: z.string().uuid(), signature: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{64,90}$/) }),
    await readJson(c.req),
  )
  const res = c
    .get('ctx')
    .db.prepare('UPDATE swaps SET signature = ?, confirmed_at = ? WHERE quote_id = ? AND device_id = ?')
    .run(body.signature, nowIso(), body.quoteId, device.id)
  if (res.changes === 0) throw new ApiError('NOT_FOUND', 'Unknown swap')
  return c.json({ ok: true as const })
})
