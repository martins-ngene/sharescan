import { Hono } from 'hono'
import { z } from 'zod'
import { createDevice, requireDevice, type Env } from '../auth'
import { addressSchema } from './schemas'
import { parseWith, readJson } from '../validate'

const expoToken = z.string().regex(/^Expo(nent)?PushToken\[.+\]$/, 'expected an ExponentPushToken[...]')

export const devices = new Hono<Env>()

devices.post('/', async (c) => {
  const body = parseWith(
    z.object({
      platform: z.enum(['android', 'ios']),
      expoPushToken: expoToken.optional(),
      wallet: addressSchema.optional(),
    }),
    await readJson(c.req),
  )
  return c.json(createDevice(c.get('ctx'), body), 201)
})

devices.patch('/me', async (c) => {
  const device = requireDevice(c.get('device'))
  const body = parseWith(
    z.object({ expoPushToken: expoToken.nullable().optional(), wallet: addressSchema.nullable().optional() }),
    await readJson(c.req),
  )
  const db = c.get('ctx').db
  if (body.expoPushToken !== undefined)
    db.prepare('UPDATE devices SET expo_push_token = ? WHERE id = ?').run(body.expoPushToken, device.id)
  if (body.wallet !== undefined) db.prepare('UPDATE devices SET wallet = ? WHERE id = ?').run(body.wallet, device.id)
  return c.json({ ok: true as const })
})
