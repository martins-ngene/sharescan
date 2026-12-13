let sequence = 0

export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  if (/^(?:sharescan:\/\/expo-sharing|\/expo-sharing)(?:[/?#]|$)/.test(path)) return `/shared?delivery=${++sequence}`
  return path
}
