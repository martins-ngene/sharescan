import * as SecureStore from 'expo-secure-store'
import { useEffect } from 'react'
import { Alert, AppState, Platform } from 'react-native'
import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { parseSharedText, ShareScanApiError } from '@sharescan/sdk'
import { scanToken } from './scan-token'

const key = 'sharescan.scan-reminders'
type Reminder = { text: string; kind: 'manual' | 'qr'; mint: string }
let queue = Promise.resolve()
function serialize(work: () => Promise<void>) {
  const next = queue.then(work)
  queue = next.catch(() => {})
  return next
}
async function read(): Promise<Reminder[]> {
  const raw = Platform.OS === 'web' ? globalThis.localStorage?.getItem(key) : await SecureStore.getItemAsync(key)
  return raw ? JSON.parse(raw) : []
}
async function write(items: Reminder[]) {
  const value = JSON.stringify(items)
  if (Platform.OS === 'web') globalThis.localStorage?.setItem(key, value)
  else await SecureStore.setItemAsync(key, value)
}
export async function saveScanReminder(text: string, kind: Reminder['kind']) {
  const parsed = parseSharedText(text)
  if (!parsed.ok) throw new Error('A Solana address is required.')
  await serialize(async () => {
    const items = await read()
    await write([...items.filter((item) => item.mint !== parsed.address), { mint: parsed.address, text, kind }])
  })
}
let retrying = false
export function useScanReminders() {
  const cache = useQueryClient()
  const router = useRouter()
  useEffect(() => {
    let disposed = false
    async function retry() {
      if (disposed || retrying || AppState.currentState !== 'active') return
      retrying = true
      try {
        for (const item of await read()) {
          if (disposed || AppState.currentState !== 'active') break
          try {
            const { verdict } = await scanToken(item.text, item.kind)
            await serialize(async () => write((await read()).filter((entry) => entry.mint !== item.mint)))
            void cache.invalidateQueries({ queryKey: ['scans'] })
            void cache.invalidateQueries({ queryKey: ['summary'] })
            void cache.invalidateQueries({ queryKey: ['shillers'] })
            if (!disposed)
              Alert.alert('Token scan ready', verdict.token.name, [
                { text: 'Dismiss', style: 'cancel' },
                { text: 'View token', onPress: () => router.push({ pathname: '/token', params: { mint: item.mint } }) },
              ])
          } catch (error) {
            if (error instanceof ShareScanApiError && error.code === 'TOKEN_NOT_FOUND')
              await serialize(async () => write((await read()).filter((entry) => entry.mint !== item.mint)))
            else break
          }
        }
      } catch {
      } finally {
        retrying = false
      }
    }
    const timer = setInterval(() => void retry(), 60000)
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void retry()
    })
    void retry()
    return () => {
      disposed = true
      clearInterval(timer)
      subscription.remove()
    }
  }, [cache, router])
}

export function ScanReminders() {
  useScanReminders()
  return null
}
