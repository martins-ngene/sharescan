import { serve } from '@hono/node-server'
import { createApp } from './app'
import { loadConfig } from './config'
import { createContext } from './context'
import { openDb } from './db'
import { log, setLogLevel } from './log'
import { startWorkers } from './workers'

const config = loadConfig()
setLogLevel(config.LOG_LEVEL)
if (!config.COINGECKO_API_KEY) log.warn('COINGECKO_API_KEY is not set; CoinGecko calls will fail with 401')

const db = openDb(config.DATABASE_PATH)
const ctx = createContext(config, db)
const app = createApp(ctx)
const stopWorkers = config.DISABLE_WORKERS ? () => {} : startWorkers(ctx)

const server = serve({ fetch: app.fetch, port: config.PORT, hostname: config.HOST }, (info) => {
  log.info('sharescan api listening', { port: info.port, coingeckoPlan: config.COINGECKO_API_PLAN })
})

function shutdown() {
  stopWorkers()
  server.close(() => {
    db.close()
    process.exit(0)
  })
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
