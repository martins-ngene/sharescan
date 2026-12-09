import type { z } from 'zod'
import { isSolanaAddress } from '@sharescan/sdk/parse'
import { ApiError } from './errors'

export function parseWith<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value)
  if (!result.success) {
    const message = result.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ')
    throw new ApiError('BAD_REQUEST', message)
  }
  return result.data
}

export function assertAddress(value: string, what = 'address'): string {
  if (!isSolanaAddress(value)) throw new ApiError('BAD_REQUEST', `${what} is not a valid Solana address`)
  return value
}

export async function readJson(req: { json: () => Promise<unknown> }): Promise<unknown> {
  try {
    return await req.json()
  } catch {
    throw new ApiError('BAD_REQUEST', 'Body must be JSON')
  }
}
