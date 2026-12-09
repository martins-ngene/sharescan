import type { QuietHours } from '@sharescan/sdk/types'

/** True when `now` falls inside the quiet window in its time zone. Handles windows past midnight. */
export function inQuietHours(quiet: QuietHours | null, now = new Date()): boolean {
  if (!quiet) return false
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: quiet.tz,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)
  const hh = Number(parts.find((p) => p.type === 'hour')?.value)
  const mm = Number(parts.find((p) => p.type === 'minute')?.value)
  const minutes = hh * 60 + mm
  const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5))
  const start = toMin(quiet.start)
  const end = toMin(quiet.end)
  if (start === end) return false
  return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end
}
