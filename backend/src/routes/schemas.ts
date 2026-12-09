import { z } from 'zod'
import { isSolanaAddress, normalizeHandle } from '@sharescan/sdk/parse'

export const addressSchema = z.string().refine(isSolanaAddress, 'not a valid Solana address')

export const shareSourceSchema = z
  .object({
    kind: z.enum(['x', 'telegram', 'qr', 'manual', 'other']),
    handle: z.string().max(64).optional(),
    label: z.string().min(1).max(64),
  })
  .transform((s) => ({ ...s, handle: s.handle ? normalizeHandle(s.handle) || undefined : undefined }))

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'use HH:MM')

export const settingsPatchSchema = z
  .object({
    pushEnabled: z.boolean(),
    liquidityDropPct: z.number().min(5).max(95),
    largeSellUsd: z.number().min(100).max(10_000_000),
    quietHours: z
      .object({
        start: hhmm,
        end: hhmm,
        tz: z.string().refine((tz) => {
          try {
            new Intl.DateTimeFormat('en-US', { timeZone: tz })
            return true
          } catch {
            return false
          }
        }, 'unknown IANA time zone'),
      })
      .nullable(),
  })
  .partial()
