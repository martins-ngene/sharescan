import { StatusBar } from 'expo-status-bar'
import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { withDeviceClient } from '../features/api/device-client'
import { Art } from '../features/flow/art'
import { Button, colors, Copy, Icon, relativeTime } from '../features/main/ui'

export default function AlertPreview() {
  const router = useRouter()
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15000)
    return () => clearInterval(timer)
  }, [])
  const alerts = useQuery({ queryKey: ['lock-alerts'], queryFn: () => withDeviceClient((api) => api.listAlerts(2)) })
  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <StatusBar hidden style="light" />
      <Art name="lock-wallpaper" width={451.5} height={782.69} style={{ position: 'absolute', top: 17, left: -30 }} />
      <Pressable accessibilityLabel="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}>
        <Icon name="back-button" />
      </Pressable>
      <Copy style={s.center} color={colors.copy}>
        {now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
      </Copy>
      <Copy style={s.center} size={84}>
        {now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false })}
      </Copy>
      {alerts.data?.items.map((alert, index) => (
        <View key={alert.id} style={s.card}>
          <View style={s.row}>
            <Art name="notification-logo" width={7.19456} height={7.19457} />
            <Copy size={12} color={colors.copy} style={{ flex: 1 }}>
              ShareScan · Watchlist
            </Copy>
            <Copy size={11} color={colors.muted}>
              {relativeTime(alert.createdAt)}
            </Copy>
          </View>
          <Copy strong size={15}>
            {alert.title}
          </Copy>
          <Copy color={colors.copy}>{alert.body}</Copy>
          {index === 0 && (
            <View style={s.row}>
              {alert.type !== 'route_available' && (
                <View style={{ flex: 1 }}>
                  <Button
                    label="Sell now"
                    onPress={() =>
                      router.push({ pathname: '/token', params: { mint: alert.mint, action: 'sell_now' } })
                    }
                  />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Button
                  secondary
                  label="Rescan"
                  onPress={() => router.push({ pathname: '/token', params: { mint: alert.mint, action: 'rescan' } })}
                />
              </View>
            </View>
          )}
        </View>
      ))}
      {alerts.isSuccess && !alerts.data.items.length && (
        <Copy color={colors.muted} style={s.center}>
          No watchlist alerts yet.
        </Copy>
      )}
      {alerts.isPending && (
        <Copy color={colors.muted} style={s.center}>
          Loading alerts…
        </Copy>
      )}
      {alerts.isError && (
        <Copy color={colors.pink} onPress={() => void alerts.refetch()}>
          Alerts unavailable · Retry
        </Copy>
      )}
      <View style={s.controls}>
        {(['lock-torch', 'lock-camera'] as const).map((name) => (
          <View
            key={name}
            pointerEvents="none"
            accessibilityElementsHidden
            style={{ alignItems: 'center', justifyContent: 'center' }}
          >
            <Art name="lock-control" width={52} height={52} />
            <Art
              name={name}
              width={name === 'lock-torch' ? 14 : 16.5}
              height={name === 'lock-torch' ? 18.1668 : 14.8333}
              style={{ position: 'absolute' }}
            />
          </View>
        ))}
      </View>
    </ScrollView>
  )
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#07070a' },
  content: { flexGrow: 1, padding: 16, paddingTop: 24, gap: 8, overflow: 'hidden' },
  center: { textAlign: 'center' },
  card: { backgroundColor: '#191923', borderColor: '#30303e', borderWidth: 1, borderRadius: 23, padding: 15, gap: 7 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  controls: {
    flex: 1,
    minHeight: 140,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: 30,
    paddingBottom: 18,
  },
})
