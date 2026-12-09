import { createHash, randomBytes, randomUUID } from 'node:crypto'
import type { MiddlewareHandler } from 'hono'
import type { AppContext } from './context'
import { nowIso } from './db'
import { ApiError } from './errors'

export interface DeviceRow {
  id: string
  platform: string
  expo_push_token: string | null
  wallet: string | null
}

export type Env = { Variables: { device: DeviceRow | null; ctx: AppContext } }

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

/**
 * ASSUMPTION: device-scoped bearer tokens (issued once, stored hashed) are
 * enough for a hackathon. They stop other people editing your watchlist but
 * do not prove wallet ownership. Add Sign-In-With-Solana (MWA signIn) before
 * anything here touches funds.
 */
export function createDevice(ctx: AppContext, input: { platform: string; expoPushToken?: string; wallet?: string }) {
  const id = randomUUID()
  const token = randomBytes(32).toString('base64url')
  const now = nowIso()
  ctx.db
    .prepare(
      'INSERT INTO devices (id, token_hash, platform, expo_push_token, wallet, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
    .run(id, hashToken(token), input.platform, input.expoPushToken ?? null, input.wallet ?? null, now, now)
  ctx.db.prepare('INSERT INTO settings (device_id) VALUES (?)').run(id)
  return { deviceId: id, token }
}

/** Resolves the bearer token if present. Never rejects; use requireDevice for that. */
export const optionalDevice: MiddlewareHandler<Env> = async (c, next) => {
  const header = c.req.header('authorization')
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : null
  let device: DeviceRow | null = null
  if (token) {
    const ctx = c.get('ctx')
    device =
      (ctx.db
        .prepare('SELECT id, platform, expo_push_token, wallet FROM devices WHERE token_hash = ?')
        .get(hashToken(token)) as unknown as DeviceRow | undefined) ?? null
    if (device) ctx.db.prepare('UPDATE devices SET last_seen_at = ? WHERE id = ?').run(nowIso(), device.id)
  }
  c.set('device', device)
  await next()
}

export function requireDevice(device: DeviceRow | null): DeviceRow {
  if (!device) throw new ApiError('UNAUTHORIZED', 'Register this device first (POST /v1/devices).')
  return device
}
