import Constants from 'expo-constants'
import { useRootNavigationState, useRouter } from 'expo-router'
import { isSolanaAddress } from '@sharescan/sdk'
import { useEffect } from 'react'
import { Platform } from 'react-native'
import * as SecureStore from 'expo-secure-store'
import { withDeviceClient } from '../api/device-client'

const promptedKey = 'sharescan.push-prompted'
const registeredKey = 'sharescan.push-token'

function projectIdOrThrow() {
  const projectId =
    process.env.EXPO_PUBLIC_EAS_PROJECT_ID ??
    Constants.easConfig?.projectId ??
    Constants.expoConfig?.extra?.eas?.projectId
  if (!projectId) throw new Error('This build needs an Expo project ID and push credentials to receive alerts.')
  return projectId
}

export async function registerWatchNotifications() {
  if (Platform.OS === 'web') throw new Error('Push alerts require the native app.')
  const projectId = projectIdOrThrow()
  const notifications = await import('expo-notifications')
  if (Platform.OS === 'android')
    await notifications.setNotificationChannelAsync('watch-alerts', {
      name: 'Watchlist',
      importance: notifications.AndroidImportance.HIGH,
      lockscreenVisibility: notifications.AndroidNotificationVisibility.PUBLIC,
    })
  const current = await notifications.getPermissionsAsync()
  const permission = current.granted ? current : await notifications.requestPermissionsAsync()
  if (!permission.granted) throw new Error('Allow notifications in your device settings to receive watch alerts.')
  const { data: token } = await notifications.getExpoPushTokenAsync({ projectId })
  await withDeviceClient((api) => api.updateDevice({ expoPushToken: token }))
  await SecureStore.setItemAsync(registeredKey, token)
}

let syncing: Promise<void> | undefined

/**
 * Registers the push token when Push alerts is on (the backend default), so alerts work
 * without the user flipping the toggle. At launch (`prompt: false`) it only registers when
 * notification permission is already granted; on the first watch (`prompt: true`) it asks
 * for permission once. An unchanged token is not sent again.
 */
export function syncPushRegistration({ prompt }: { prompt: boolean }) {
  if (Platform.OS === 'web') return Promise.resolve()
  syncing ??= (async () => {
    const settings = await withDeviceClient((api) => api.getSettings())
    if (!settings.pushEnabled) return
    const notifications = await import('expo-notifications')
    const permission = await notifications.getPermissionsAsync()
    if (permission.granted) {
      const { data: token } = await notifications.getExpoPushTokenAsync({ projectId: projectIdOrThrow() })
      if (token === (await SecureStore.getItemAsync(registeredKey))) return
    } else {
      if (!prompt || (await SecureStore.getItemAsync(promptedKey))) return
      await SecureStore.setItemAsync(promptedKey, 'true')
    }
    await registerWatchNotifications()
  })().finally(() => {
    syncing = undefined
  })
  return syncing
}

/** Call after a successful watch. Errors are swallowed: watching works without push. */
export function registerPushAfterWatch() {
  void syncPushRegistration({ prompt: true }).catch(() => {})
}

export function NotificationRoutes() {
  useEffect(() => {
    void syncPushRegistration({ prompt: false }).catch(() => {})
  }, [])
  const navigation = useRootNavigationState()
  const router = useRouter()
  const ready = !!navigation?.key
  useEffect(() => {
    if (!ready || Platform.OS === 'web') return
    let disposed = false
    let unsubscribe: (() => void) | undefined
    void import('expo-notifications')
      .then(async (notifications) => {
        if (disposed) return
        const actions = [
          { identifier: 'sell_now', buttonTitle: 'Sell now', options: { opensAppToForeground: true } },
          { identifier: 'rescan', buttonTitle: 'Rescan', options: { opensAppToForeground: true } },
        ]
        const handle = (response: import('expo-notifications').NotificationResponse) => {
          if (disposed) return
          const mint = response.notification.request.content.data?.mint
          if (typeof mint !== 'string' || !isSolanaAddress(mint)) return
          router.push({ pathname: '/token', params: { mint, action: response.actionIdentifier } })
          void notifications.clearLastNotificationResponseAsync().catch(() => {})
        }
        const subscription = notifications.addNotificationResponseReceivedListener(handle)
        unsubscribe = () => subscription.remove()
        await Promise.all([
          notifications.setNotificationCategoryAsync('watch_alert', actions),
          notifications.setNotificationCategoryAsync('route_alert', actions.slice(1)),
        ])
        const last = await notifications.getLastNotificationResponseAsync()
        if (last) handle(last)
      })
      .catch(() => {})
    return () => {
      disposed = true
      unsubscribe?.()
    }
  }, [ready, router])
  return null
}
