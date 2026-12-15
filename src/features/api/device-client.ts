import { createShareScanClient, type ShareScanClient, ShareScanApiError } from '@sharescan/sdk'
import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'

const tokenKey = 'sharescan.device-token'
let registration: Promise<string> | undefined

async function getToken() {
  if (Platform.OS === 'web') return globalThis.localStorage?.getItem(tokenKey) ?? null
  return SecureStore.getItemAsync(tokenKey)
}

function register(client: ShareScanClient, staleToken: string | null) {
  registration ??= (async () => {
    const current = await getToken()
    if (current && current !== staleToken) return current

    const { token } = await client.registerDevice({ platform: Platform.OS === 'ios' ? 'ios' : 'android' })
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(tokenKey, token)
    else {
      await SecureStore.setItemAsync(tokenKey, token)
      // A new device has no push token yet, so let the next push sync send it again.
      await SecureStore.deleteItemAsync('sharescan.push-token')
    }
    return token
  })().finally(() => {
    registration = undefined
  })
  return registration
}

export async function withDeviceClient<Result>(call: (client: ShareScanClient) => Promise<Result>) {
  const baseUrl = process.env.EXPO_PUBLIC_SHARESCAN_API_URL
  if (!baseUrl) throw new Error('The ShareScan API URL is missing.')

  let token = await getToken()
  const client = createShareScanClient({ baseUrl, getToken: () => token })
  token ??= await register(client, null)
  try {
    return await call(client)
  } catch (error) {
    if (!(error instanceof ShareScanApiError) || error.code !== 'UNAUTHORIZED') throw error
    token = await register(client, token)
    return call(client)
  }
}
