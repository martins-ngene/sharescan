import Constants from 'expo-constants'
import { useRootNavigationState, useRouter } from 'expo-router'
import { isSolanaAddress } from '@sharescan/sdk'
import { useEffect } from 'react'
import { Platform } from 'react-native'
import { withDeviceClient } from '../api/device-client'

export async function registerWatchNotifications() {
  if (Platform.OS === 'web') throw new Error('Push alerts require the native app.')
  const projectId =
    process.env.EXPO_PUBLIC_EAS_PROJECT_ID ??
    Constants.easConfig?.projectId ??
    Constants.expoConfig?.extra?.eas?.projectId
  if (!projectId) throw new Error('This build needs an Expo project ID and push credentials to receive alerts.')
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
}

export function NotificationRoutes() {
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
