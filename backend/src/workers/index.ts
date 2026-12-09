import type { AppContext } from '../context'
import { settleDueShares } from '../domain/shillers'
import { log } from '../log'
import { runWatchCycle } from './watch'

/** Runs a job on an interval without overlapping runs. Returns a stop function. */
function every(name: string, seconds: number, job: () => Promise<unknown>) {
  let running = false
  const tick = async () => {
    if (running) return
    running = true
    try {
      await job()
    } catch (error) {
      log.error(`${name} failed`, { error: String(error) })
    } finally {
      running = false
    }
  }
  const timer = setInterval(tick, seconds * 1000)
  void tick()
  return () => clearInterval(timer)
}

export function startWorkers(ctx: AppContext) {
  const stops = [
    every('watch', ctx.config.WATCH_POLL_SECONDS, () => runWatchCycle(ctx)),
    every('settle-shares', ctx.config.SHILLER_SETTLE_POLL_SECONDS, () => settleDueShares(ctx)),
  ]
  log.info('workers started', { watchSeconds: ctx.config.WATCH_POLL_SECONDS })
  return () => stops.forEach((stop) => stop())
}
