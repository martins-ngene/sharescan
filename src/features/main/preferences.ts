import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'

type PreferenceKey = 'haptics' | 'slippage' | 'amount' | 'riskLock' | 'animations'

// Last value read or written, for callers that cannot wait on storage (haptics fire mid-gesture).
const cache: Partial<Record<PreferenceKey, string | null>> = {}

export function cachedPreference(key: PreferenceKey) {
  return cache[key]
}

export async function getPreference(key: PreferenceKey) {
  const name = `sharescan.${key}`
  const value =
    Platform.OS === 'web' ? (globalThis.localStorage?.getItem(name) ?? null) : await SecureStore.getItemAsync(name)
  cache[key] = value
  return value
}

export async function setPreference(key: PreferenceKey, value: string) {
  const name = `sharescan.${key}`
  if (Platform.OS === 'web') globalThis.localStorage?.setItem(name, value)
  else await SecureStore.setItemAsync(name, value)
  cache[key] = value
}
