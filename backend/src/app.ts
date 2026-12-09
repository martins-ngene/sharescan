import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { cors } from 'hono/cors'
import { secureHeaders } from 'hono/secure-headers'
import type { ApiErrorBody } from '@sharescan/sdk/types'
import { optionalDevice, type Env } from './auth'
import type { AppContext } from './context'
import { ApiError, UpstreamError } from './errors'
import { log } from './log'
import { rateLimit } from './rate-limit'
import { devices } from './routes/devices'
import { scans } from './routes/scans'
import { shillers } from './routes/shillers'
import { swap } from './routes/swap'
import { tokens } from './routes/tokens'
import { wallets } from './routes/wallets'
import { watch } from './routes/watch'

export function createApp(ctx: AppContext) {
  const app = new Hono<Env>()

  app.use('*', secureHeaders())
  app.use('*', cors({ origin: '*', allowHeaders: ['authorization', 'content-type'] }))
  app.use('*', async (c, next) => {
    c.set('ctx', ctx)
    await next()
  })

  app.get('/', (c) => c.json({ name: 'sharescan-api', docs: 'See HANDSHAKE.md in the repo' }))
  app.get('/health', (c) =>
    c.json({
      ok: true,
      coingecko: ctx.coingecko.configured ? ctx.config.COINGECKO_API_PLAN : 'missing-key',
      jupiter: ctx.config.JUPITER_API_KEY ? 'key' : 'keyless',
      flagsCluster: ctx.config.FLAGS_CLUSTER,
      flagsProgramId: ctx.config.FLAGS_PROGRAM_ID,
      time: new Date().toISOString(),
    }),
  )

  const v1 = new Hono<Env>()
  v1.use('*', optionalDevice)
  v1.use('*', rateLimit(ctx.config.RATE_LIMIT_PER_MINUTE, ctx.config.TRUST_PROXY))
  v1.route('/devices', devices)
  v1.route('/', scans)
  v1.route('/tokens', tokens)
  v1.route('/', watch)
  v1.route('/swap', swap)
  v1.route('/wallets', wallets)
  v1.route('/shillers', shillers)
  app.route('/v1', v1)

  app.notFound((c) => c.json<ApiErrorBody>({ error: { code: 'NOT_FOUND', message: 'No such endpoint' } }, 404))

  app.onError((error, c) => {
    if (error instanceof ApiError) {
      return c.json<ApiErrorBody>(
        { error: { code: error.code, message: error.message, details: error.details } },
        error.status as 400,
      )
    }
    if (error instanceof UpstreamError) {
      log.warn('upstream error', { service: error.service, status: error.status, message: error.message })
      const code = error.status === 429 ? 'RATE_LIMITED' : 'UPSTREAM_UNAVAILABLE'
      return c.json<ApiErrorBody>(
        { error: { code, message: 'The data service is busy. Try again in a moment.' } },
        code === 'RATE_LIMITED' ? 429 : 503,
      )
    }
    if (error instanceof HTTPException) return error.getResponse()
    log.error('unhandled error', { error: error instanceof Error ? error.stack : String(error) })
    return c.json<ApiErrorBody>({ error: { code: 'INTERNAL', message: 'Something went wrong' } }, 500)
  })

  return app
}
