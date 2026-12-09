/** "$2.41M", "$121K", "$7.2K", "$950" */
export function formatUsdCompact(value: number): string {
  const abs = Math.abs(value)
  const sign = value < 0 ? '-' : ''
  if (abs >= 1e9) return `${sign}$${trim(abs / 1e9, 2)}B`
  if (abs >= 1e6) return `${sign}$${trim(abs / 1e6, 2)}M`
  if (abs >= 1e3) return `${sign}$${trim(abs / 1e3, abs >= 1e5 ? 0 : 1)}K`
  return `${sign}$${Math.round(abs)}`
}

function trim(n: number, digits: number) {
  return n.toFixed(digits).replace(/\.?0+$/, '')
}

/** 2820 -> "47 min", 32400 -> "9 hours", 3283200 -> "38 days" */
export function formatAge(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60))
  if (minutes < 60) return `${minutes} min`
  const hours = Math.round(minutes / 60)
  if (hours < 48) return `${hours} hour${hours === 1 ? '' : 's'}`
  const days = Math.round(hours / 24)
  return `${days} days`
}

export function formatPct(value: number, digits = 0): string {
  return `${value.toFixed(digits).replace(/\.0+$/, '')}%`
}

export function formatAmount(ui: string): string {
  const n = Number(ui)
  if (!Number.isFinite(n)) return ui
  return n.toLocaleString('en-US', { maximumFractionDigits: n >= 100 ? 0 : 2 })
}
