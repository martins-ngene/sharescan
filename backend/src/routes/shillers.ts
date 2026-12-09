import { Hono } from 'hono'
import { normalizeHandle } from '@sharescan/sdk/parse'
import type { Env } from '../auth'
import { getShillerProfile, listShillers } from '../domain/shillers'
import { ApiError } from '../errors'

export const shillers = new Hono<Env>()

shillers.get('/', (c) => c.json({ items: listShillers(c.get('ctx'), c.req.query('query')) }))

shillers.get('/:handle', async (c) => {
  const handle = normalizeHandle(c.req.param('handle'))
  if (!handle) throw new ApiError('BAD_REQUEST', 'handle is empty')
  return c.json(await getShillerProfile(c.get('ctx'), handle))
})
