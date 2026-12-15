import { ScanError } from '../scan/scan-error'
import { Geist_400Regular } from '@expo-google-fonts/geist/400Regular'
import { Geist_700Bold } from '@expo-google-fonts/geist/700Bold'
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular'
import { useFonts } from '@expo-google-fonts/geist/useFonts'
import type { ShillerProfile, Verdict } from '@sharescan/sdk'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useRouter } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useRef, useState } from 'react'
import { Alert, BackHandler, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { withDeviceClient } from '../api/device-client'
import { Onboarding } from '../onboarding/onboarding'
import { scanToken } from '../scan/scan-token'
import { VerdictContent } from '../scan/verdict-content'
import { formatError } from '../../utils/format-error'
import { Home } from './home'
import { haptic } from '../motion/haptics'
import { Radar } from '../motion/widgets'
import { Sheet } from './sheet'
import { Shillers } from './shillers'
import { colors, Copy, Icon } from './ui'
import { Wallet } from './wallet'
import { Watching } from './watching'
import { FlagAction, SellAction } from './wallet-actions'

const tabs = [
  { key: 'home', label: 'Scan', icon: 'scan-icon', active: 'scan-active' },
  { key: 'watch', label: 'Watch', icon: 'watch-icon', active: 'watch-active' },
  { key: 'shillers', label: 'Shillers', icon: 'shillers-icon', active: 'shillers-active' },
  { key: 'wallet', label: 'Wallet', icon: 'wallet-icon', active: 'wallet-active' },
] as const

type Tab = (typeof tabs)[number]['key']
type Details =
  | { kind: 'scan'; text: string }
  | { kind: 'verdict'; mint: string }
  | { kind: 'flag'; profile: ShillerProfile }
  | { kind: 'sell'; mint: string }

function TokenSheet({
  details,
  onShiller,
  onClose,
}: {
  details: Extract<Details, { kind: 'scan' | 'verdict' }>
  onShiller: (handle: string) => void
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [attempt, setAttempt] = useState(details.kind === 'scan' ? details.text : details.mint)
  const [verdict, setVerdict] = useState<Verdict | null>(null)
  const result = useQuery({
    queryKey: ['verdict', details.kind === 'verdict' ? details.mint : null],
    queryFn: () => withDeviceClient((api) => api.getVerdict(details.kind === 'verdict' ? details.mint : '')),
    enabled: details.kind === 'verdict',
    retry: false,
  })
  const scan = useMutation({
    mutationFn: (input: string) => scanToken(input, 'manual'),
    onSuccess: ({ verdict }) => {
      setVerdict(verdict)
      void queryClient.invalidateQueries({ queryKey: ['scans'] })
      void queryClient.invalidateQueries({ queryKey: ['summary'] })
      void queryClient.invalidateQueries({ queryKey: ['shillers'] })
    },
  })
  const start = scan.mutate
  const started = useRef(false)
  useEffect(() => {
    if (details.kind !== 'scan' || started.current) return
    started.current = true
    start(details.text)
  }, [details, start])
  const data = verdict ?? result.data
  const error = scan.error ?? result.error
  return (
    <Sheet onClose={onClose} hideClose={!!error && !scan.isPending && !data}>
      {data ? (
        <VerdictContent verdict={data} onShiller={onShiller} />
      ) : error && !scan.isPending ? (
        <ScanError
          key={attempt}
          error={error}
          text={attempt}
          onRetry={(value) => {
            setAttempt(value)
            start(value)
          }}
          onClose={onClose}
        />
      ) : (
        <Copy strong size={22}>
          Checking token…
        </Copy>
      )}
    </Sheet>
  )
}

export function Main() {
  const router = useRouter()
  const [fontsLoaded, fontError] = useFonts({ Geist_400Regular, Geist_700Bold, Inter_400Regular })
  const [tab, setTab] = useState<Tab>('home')
  const [handle, setHandle] = useState<string | null>(null)
  const [guide, setGuide] = useState(false)
  const [details, setDetails] = useState<Details | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [signing, setSigning] = useState(false)
  const insets = useSafeAreaInsets()
  const queryClient = useQueryClient()
  const { account, connect, disconnect } = useMobileWallet()
  const walletAddress = account?.address.toString()
  const alerts = useQuery({
    queryKey: ['alerts'],
    queryFn: () => withDeviceClient((api) => api.listAlerts(1)),
    enabled: tab === 'watch',
  })
  // Plays the wallet connect animation once, until the user leaves the Wallet tab.
  const [freshConnect, setFreshConnect] = useState(false)
  const link = useMutation({
    mutationFn: async (mode: 'connect' | 'disconnect') => (mode === 'connect' ? connect() : disconnect()),
    onSuccess: (_, mode) => {
      if (mode !== 'connect') return
      haptic('success')
      setFreshConnect(true)
    },
    onError: (error) => Alert.alert('Wallet connection', formatError(error)),
  })

  useEffect(() => {
    if (!walletAddress) return
    void withDeviceClient((api) => api.updateDevice({ wallet: walletAddress }))
      .then(() => {
        void queryClient.invalidateQueries({ queryKey: ['watchlist'] })
      })
      .catch(() => {})
  }, [walletAddress, queryClient])

  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (tab === 'shillers' && handle) setHandle(null)
      else if (tab !== 'home') setTab('home')
      else return false
      return true
    })
    return () => listener.remove()
  }, [tab, handle])

  const openShiller = (selected: string) => {
    setDetails(null)
    setHandle(selected)
    setTab('shillers')
  }
  const openVerdict = (mint: string) => router.push({ pathname: '/token', params: { mint } })
  const scanTokenText = (text: string) => setDetails({ kind: 'scan', text })
  const openWallet = () => {
    setTab('wallet')
    if (!walletAddress) link.mutate('connect')
  }

  async function refresh() {
    haptic('soft')
    setRefreshing(true)
    try {
      await queryClient.refetchQueries({ type: 'active' })
    } finally {
      setRefreshing(false)
    }
  }

  if (!fontsLoaded && !fontError) return <View style={styles.screen} />
  if (guide) return <Onboarding onFinish={() => setGuide(false)} />

  return (
    <View style={styles.screen}>
      <StatusBar hidden style="light" />
      <ScrollView
        key={tab}
        contentContainerStyle={[
          styles.scroll,
          { paddingTop: Math.max(insets.top, tab === 'home' || (tab === 'shillers' && handle) ? 23 : 33) },
        ]}
        refreshControl={
          // The radar sweep below replaces the stock spinner, so the spinner is see-through.
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor="transparent"
            colors={['transparent']}
            progressBackgroundColor="transparent"
          />
        }
        keyboardShouldPersistTaps="handled"
      >
        {tab === 'home' && (
          <Home
            wallet={walletAddress}
            onWallet={openWallet}
            onGuide={() => setGuide(true)}
            onScan={scanTokenText}
            onVerdict={openVerdict}
          />
        )}
        {tab === 'watch' && (
          <Watching
            onRescan={scanTokenText}
            onVerdict={openVerdict}
            onSell={(mint) => setDetails({ kind: 'sell', mint })}
          />
        )}
        {tab === 'shillers' && (
          <Shillers
            handle={handle}
            onSelect={openShiller}
            onBack={() => setHandle(null)}
            onVerdict={openVerdict}
            onFlag={(profile) => setDetails({ kind: 'flag', profile })}
          />
        )}
        {tab === 'wallet' && (
          <Wallet
            address={walletAddress}
            animateConnect={freshConnect}
            onConnect={openWallet}
            pending={link.isPending}
            onDisconnect={() =>
              link.mutate('disconnect', {
                onSuccess: () => {
                  void withDeviceClient((api) => api.updateDevice({ wallet: null }))
                    .then(() => queryClient.invalidateQueries({ queryKey: ['watchlist'] }))
                    .catch((error) =>
                      Alert.alert('Wallet disconnected', `Could not update ShareScan: ${formatError(error)}`),
                    )
                },
              })
            }
            onVerdict={openVerdict}
          />
        )}
      </ScrollView>
      {refreshing && (
        <View pointerEvents="none" style={[styles.radar, { top: Math.max(insets.top, 12) }]}>
          <Radar />
        </View>
      )}
      <View style={[styles.tabBar, { paddingBottom: Math.max(12, insets.bottom) }]}>
        {tabs.map(({ key, label, icon, active }) => {
          const selected = key === tab
          return (
            <Pressable
              key={key}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={label}
              onPress={() => {
                if (key === 'shillers' && tab === key) setHandle(null)
                if (key !== tab) haptic('selection')
                setFreshConnect(false)
                setTab(key)
              }}
              style={styles.tab}
            >
              <View style={styles.tabIcon}>
                {selected && (
                  <View style={styles.iconOverlay}>
                    <Icon name="tab-pill" />
                  </View>
                )}
                <Icon name={selected ? active : icon} />
                {selected && key === 'watch' && !!alerts.data?.items.length && (
                  <View style={styles.alertDot}>
                    <Icon name="alert-dot" />
                  </View>
                )}
              </View>
              <Copy size={11} strong={selected} color={selected ? colors.white : colors.muted}>
                {label}
              </Copy>
            </Pressable>
          )
        })}
      </View>
      {details &&
        (details.kind === 'scan' || details.kind === 'verdict' ? (
          <TokenSheet details={details} onShiller={openShiller} onClose={() => setDetails(null)} />
        ) : (
          <Sheet onClose={() => setDetails(null)} closeDisabled={signing}>
            {details.kind === 'flag' ? (
              <FlagAction profile={details.profile} onSigning={setSigning} />
            ) : (
              <SellAction mint={details.mint} onSigning={setSigning} />
            )}
          </Sheet>
        ))}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.black },
  scroll: { paddingHorizontal: 18, paddingBottom: 24, flexGrow: 1, width: '100%', maxWidth: 520, alignSelf: 'center' },
  tabBar: {
    minHeight: 93,
    borderTopWidth: 1,
    borderTopColor: '#17171f',
    backgroundColor: '#07070a',
    flexDirection: 'row',
    paddingHorizontal: 8,
    paddingTop: 16,
  },
  tab: { flex: 1, alignItems: 'center', gap: 7 },
  tabIcon: { width: 56, height: 30, alignItems: 'center', justifyContent: 'center' },
  iconOverlay: { ...StyleSheet.absoluteFill, alignItems: 'center' },
  alertDot: { position: 'absolute', top: 1, right: 12 },
  radar: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
})
