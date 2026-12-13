import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'

export async function getPreference(key: 'haptics' | 'slippage' | 'amount' | 'riskLock' | 'animations') {
  const name = `sharescan.${key}`
  if (Platform.OS === 'web') return globalThis.localStorage?.getItem(name) ?? null
  return SecureStore.getItemAsync(name)
}

export async function setPreference(key: 'haptics' | 'slippage' | 'amount' | 'riskLock' | 'animations', value: string) {
  const name = `sharescan.${key}`
  if (Platform.OS === 'web') globalThis.localStorage?.setItem(name, value)
  else await SecureStore.setItemAsync(name, value)
}
