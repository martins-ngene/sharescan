import { Geist_400Regular } from '@expo-google-fonts/geist/400Regular'
import { Geist_700Bold } from '@expo-google-fonts/geist/700Bold'
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular'
import { useFonts } from '@expo-google-fonts/geist/useFonts'
import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { Image } from 'expo-image'
import { StatusBar } from 'expo-status-bar'
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react'
import { BackHandler, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { withDeviceClient } from '../api/device-client'
import { formatError } from '../../utils/format-error'
import Animated, { SlideInLeft } from 'react-native-reanimated'
import { haptic } from '../motion/haptics'
import { motion, useMotion } from '../motion/motion'
import { useTypeOut } from '../motion/widgets'
import { chooser, connected, decide, press, share, shared, splash } from './artwork'

type Layer = { source: number; x: number; y: number; width: number; height: number }
const Scale = createContext(1)

function Art({
  asset,
  x = asset.x,
  y = asset.y,
  opacity = 1,
  onDisplay,
}: {
  asset: Layer
  x?: number
  y?: number
  opacity?: number
  onDisplay?: () => void
}) {
  const scale = useContext(Scale)
  return (
    <Image
      accessible={false}
      cachePolicy="memory"
      source={asset.source}
      onDisplay={onDisplay}
      style={{
        position: 'absolute',
        left: x * scale,
        top: y * scale,
        width: asset.width * scale,
        height: asset.height * scale,
        opacity,
      }}
    />
  )
}

function Region({
  x,
  y,
  width,
  height,
  children,
  background,
  radius = 0,
}: {
  x: number
  y: number
  width: number
  height: number
  children?: ReactNode
  background?: string
  radius?: number
}) {
  const scale = useContext(Scale)
  return (
    <View
      style={{
        position: 'absolute',
        left: x * scale,
        top: y * scale,
        width: width * scale,
        height: height * scale,
        backgroundColor: background,
        borderRadius: radius * scale,
      }}
    >
      {children}
    </View>
  )
}

function Copy({
  x,
  y,
  width = 354,
  size,
  color = '#fff',
  bold,
  inter,
  center,
  lineHeight,
  children,
}: {
  x: number
  y: number
  width?: number
  size: number
  color?: string
  bold?: boolean
  inter?: boolean
  center?: boolean
  lineHeight?: number
  children: ReactNode
}) {
  const scale = useContext(Scale)
  return (
    <Text
      style={{
        position: 'absolute',
        left: x * scale,
        top: y * scale,
        width: width * scale,
        color,
        textAlign: center ? 'center' : 'left',
        includeFontPadding: false,
        fontSize: size * scale,
        lineHeight: (lineHeight ?? size * 1.24) * scale,
        fontFamily: bold ? 'Geist_700Bold' : inter ? 'Inter_400Regular' : 'Geist_400Regular',
      }}
    >
      {children}
    </Text>
  )
}

function Action({
  label,
  x,
  y,
  width,
  height,
  onPress,
  disabled,
}: {
  label: string
  x: number
  y: number
  width: number
  height: number
  onPress: () => void
  disabled?: boolean
}) {
  const scale = useContext(Scale)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={{ position: 'absolute', left: x * scale, top: y * scale, width: width * scale, height: height * scale }}
    />
  )
}

function Splash({ extra, onReady }: { extra: number; onReady: () => void }) {
  const offset = extra / 2
  return (
    <>
      <Art asset={splash['background-lines']} opacity={0.5} />
      <Art asset={splash['outer-glow']} y={209 + offset} />
      <Art asset={splash['logo-base']} y={289 + offset} />
      <Art asset={splash['inner-glow']} y={249 + offset} />
      <Art asset={splash['logo-outline']} y={288.5 + offset} />
      <Art asset={splash.logo} y={311 + offset} onDisplay={onReady} />
      <Art asset={splash['logo-scan-line']} y={342 + offset} />
      <Copy x={0} y={428 + offset} width={390} size={40} bold center>
        ShareScan
      </Copy>
      <Copy x={0} y={482 + offset} width={390} size={13} inter color="#a1a1b5" center>
        CHECK BEFORE YOU APE
      </Copy>
      {[splash['purple-dot'], splash['blue-dot'], splash['green-dot']].map((dot) => (
        <Art key={dot.x} asset={dot} y={dot.y + extra} />
      ))}
      <Copy x={0} y={788 + extra} width={390} size={12} color="#8a8aa0" center>
        Data by CoinGecko · Built for Solana Mobile
      </Copy>
    </>
  )
}

function LongPressIllustration() {
  return (
    <>
      <Art asset={press['illustration-card']} />
      <Art asset={press['post-card']} />
      <Art asset={press['profile-placeholder']} />
      <Copy x={94} y={171} size={14} bold>
        alpha caller
      </Copy>
      <Copy x={94} y={191} size={12} color="#a1a1b5">
        @cryptoalpha_ · 2m
      </Copy>
      <Region x={53} y={218} width={281} height={41} radius={6} background="#503078" />
      <Copy x={63} y={224} width={266} size={14} color="#e4e4ee">
        aped this, 100x incoming. CA: 7xKXtg2C
      </Copy>
      <Copy x={63} y={242} size={12} inter color="#e4e4ee">
        TZRuJosgAsU
      </Copy>
      <Art asset={press['context-menu']} />
      <Region x={92} y={307} width={180} height={34} radius={12} background="#281e39" />
      <Art asset={press['copy-icon']} />
      <Art asset={press['share-icon']} />
      <Art asset={press['select-icon']} />
      <Copy x={123} y={281} size={13} color="#c9c9d6">
        Copy
      </Copy>
      <Copy x={121} y={316} size={13} bold>
        Share
      </Copy>
      <Copy x={123} y={353} size={13} color="#c9c9d6">
        Select text
      </Copy>
      <Art asset={press['touch-indicator']} />
      <Art asset={press['touch-center']} />
    </>
  )
}

function ShareIllustration() {
  const targets = [
    { x: 52, label: 'Messages', icon: share['messages-icon'] },
    { x: 125, label: 'Notes', icon: share['notes-icon'] },
    { x: 202, label: 'ShareScan', icon: share['share-logo'] },
    { x: 278, label: 'Copy link', icon: share['link-icon'] },
  ]
  return (
    <>
      <Art asset={share['illustration-card']} />
      <Art asset={share['message-placeholder']} opacity={0.4} />
      <Art asset={share['short-skeleton']} opacity={0.4} />
      <Art asset={share['long-skeleton']} opacity={0.4} />
      <Region x={31} y={193} width={328} height={201} radius={20} background="#1a1a22" />
      <Art asset={share['share-sheet-handle']} />
      <Copy x={52} y={229} size={14} bold>
        Share to
      </Copy>
      {targets.map(({ x, label, icon }) => (
        <View key={label}>
          {label === 'ShareScan' ? (
            <Art asset={share['share-target']} />
          ) : (
            <Art asset={shared['share-target-background']} x={x} y={257} />
          )}
          <Art asset={icon} />
          <Copy
            x={x - 7}
            y={318}
            width={66}
            size={11}
            center
            bold={label === 'ShareScan'}
            color={label === 'ShareScan' ? '#14f195' : '#a1a1b5'}
          >
            {label}
          </Copy>
        </View>
      ))}
      <Art asset={share['tip-background']} />
      <Art asset={share['tip-icon']} />
      <Copy x={86} y={351} size={12} color="#c9c9d6">
        Tip: pin ShareScan so it is always first
      </Copy>
    </>
  )
}

function DecisionsIllustration() {
  const options = [
    {
      title: 'Swap',
      detail: 'Slide to buy, signed in your wallet',
      y: 193,
      icon: decide['swap-icon'],
      background: decide['swap-icon-background'],
    },
    {
      title: 'Watch',
      detail: 'Push alert on a liquidity drop or big sell',
      y: 259,
      icon: decide['watch-icon'],
      background: decide['watch-icon-background'],
    },
    {
      title: 'Walk away',
      detail: 'Skip it and flag the account that shilled it',
      y: 325,
      icon: decide['walk-icon'],
      background: decide['walk-icon-background'],
    },
  ]
  return (
    <>
      <Art asset={decide['decisions-card']} />
      <Art asset={decide['risk-row']} />
      <Art asset={decide['risk-gauge']} />
      <Art asset={decide['low-badge']} />
      <Copy x={49} y={141} width={58} size={15} center bold>
        18
      </Copy>
      <Copy x={122} y={119} size={14} bold>
        Solstice $SOLX
      </Copy>
      <Copy x={122} y={140} size={12} color="#a1a1b5">
        No red flags found
      </Copy>
      <Copy x={304} y={132} width={40} size={9} center color="#000" bold>
        LOW
      </Copy>
      <Art asset={decide['swap-row']} />
      <Art asset={shared['decision-row']} x={32.5} y={246.5} />
      <Art asset={shared['decision-row']} x={32.5} y={312.5} />
      {options.map(({ title, detail, y, icon, background }) => (
        <View key={title}>
          <Art asset={background} />
          <Art asset={icon} />
          <Copy x={94} y={y} size={14} bold>
            {title}
          </Copy>
          <Copy x={94} y={y + 19} size={12} color="#a1a1b5">
            {detail}
          </Copy>
        </View>
      ))}
    </>
  )
}

const steps = [
  {
    title: 'Long-press the post',
    description:
      'Spot a contract address on X, Telegram or any app? Press and hold the post or message that contains it.',
    Illustration: LongPressIllustration,
  },
  {
    title: 'Tap Share, pick\nShareScan',
    description:
      "The verdict opens right on top of the app you're in. No copying, no switching tabs, no pasting into a browser.",
    Illustration: ShareIllustration,
  },
  {
    title: 'Swap, watch or walk\naway',
    description: 'One clear rating, every flag in plain words. Then decide in a single tap.',
    Illustration: DecisionsIllustration,
  },
] as const

function Step({
  step,
  extra,
  onNext,
  onBack,
  onConnect,
  onFinish,
}: {
  step: 1 | 2 | 3
  extra: number
  onNext: () => void
  onBack: () => void
  onConnect: () => void
  onFinish: () => void
}) {
  const { title, description, Illustration } = steps[step - 1]!
  const buttonY = (step === 1 ? 744 : 754) + extra
  let progressX = 18
  return (
    <>
      {[1, 2, 3].map((index) => {
        const asset = index === step ? shared['progress-active'] : shared['progress-inactive']
        const x = progressX
        progressX += asset.width + 6
        return <Art key={index} asset={asset} x={x} y={step === 3 ? 44 : 48} />
      })}
      {step < 3 && (
        <>
          <Copy x={339} y={42} width={38} size={14} color="#a1a1b5">
            Skip
          </Copy>
          <Action label="Skip" x={321} y={26} width={69} height={48} onPress={onFinish} />
        </>
      )}
      <Illustration />
      <Copy x={18} y={step === 3 ? 420 : 422} size={12} inter color="#14f195">
        STEP {step} OF 3
      </Copy>
      <Copy x={18} y={step === 3 ? 451 : 453} width={360} size={34} lineHeight={36.03} bold>
        {title}
      </Copy>
      <Copy x={18} y={step === 1 ? 496 : step === 2 ? 532 : 530} size={16} lineHeight={23.19} color="#b4b4c6">
        {description}
      </Copy>
      {step < 3 ? (
        <>
          <Region
            x={step === 1 ? 19 : 86}
            y={buttonY}
            width={step === 1 ? 353 : 284}
            height={56}
            radius={10}
            background="#fff"
          />
          <Copy x={step === 1 ? 163 : 195} y={buttonY + 18} width={45} size={16} color="#000" bold>
            Next
          </Copy>
          <Art asset={step === 1 ? press['next-arrow'] : share['next-arrow']} y={buttonY + 22} />
          <Action
            label="Next"
            x={step === 1 ? 19 : 86}
            y={buttonY}
            width={step === 1 ? 353 : 284}
            height={56}
            onPress={onNext}
          />
          {step === 2 && (
            <>
              <Art asset={share['back-button']} y={buttonY - 0.5} />
              <Art asset={share['back-arrow']} y={buttonY + 23.5} />
              <Action label="Back" x={17.5} y={buttonY} width={59} height={59} onPress={onBack} />
            </>
          )}
        </>
      ) : (
        <>
          <Art asset={decide['connect-button']} y={652.5 + extra} />
          <Art asset={decide['wallet-icon']} y={674 + extra} />
          <Copy x={149} y={669 + extra} width={150} size={16} color="#000" bold>
            Connect wallet
          </Copy>
          <Action label="Connect wallet" x={18} y={652.5 + extra} width={354} height={56} onPress={onConnect} />
          <Art asset={decide['skip-wallet-button']} y={717.5 + extra} />
          <Copy x={18} y={734 + extra} size={15} center>
            Scan without a wallet
          </Copy>
          <Action label="Scan without a wallet" x={18} y={718 + extra} width={354} height={50} onPress={onFinish} />
          <Copy x={11} y={784 + extra} width={368} size={12} lineHeight={18} color="#8a8aa0" center>
            {'Connects through Mobile Wallet Adapter. ShareScan never holds\nyour keys.'}
          </Copy>
        </>
      )}
    </>
  )
}

const wallets = [
  { name: 'Seed Vault', icon: chooser['seed-vault-icon-background'], letter: '', color: '#14f195' },
  { name: 'Phantom', icon: chooser['phantom-icon-background'], letter: 'P', color: '#b57bff' },
  { name: 'Solflare', icon: chooser['solflare-icon-background'], letter: 'S', color: '#ffb547' },
  { name: 'Backpack', icon: chooser['backpack-icon-background'], letter: 'B', color: '#ff6b85' },
]

function WalletChooser({
  extra,
  onClose,
  onConnect,
  pending,
  error,
}: {
  extra: number
  onClose: () => void
  onConnect: () => void
  pending: boolean
  error: string
}) {
  return (
    <>
      <Copy x={18} y={64} size={12} color="#063a25" inter>
        STEP 3 OF 3
      </Copy>
      <Copy x={18} y={94} size={34} lineHeight={36.03} color="#232326" bold>
        {steps[2].title}
      </Copy>
      <Region x={0} y={154} width={390} height={690 + extra} radius={28} background="#0d0d13" />
      <Art asset={chooser['wallet-sheet']} />
      <Art asset={chooser['wallet-sheet-handle']} />
      <Copy x={18} y={185} size={24} bold>
        Connect a wallet
      </Copy>
      <Copy x={18} y={220} width={303} size={14} lineHeight={20.3} color="#b4b4c6">
        {"Wallets found on this phone. You'll approve the connection inside your wallet app."}
      </Copy>
      <Art asset={chooser['close-button']} />
      <Art asset={chooser['close-icon']} />
      <Action label="Close" x={326} y={181} width={50} height={50} onPress={onClose} disabled={pending} />
      {wallets.map(({ name, letter, color, icon }, index) => {
        const y = 278 + index * 74
        return (
          <View key={name}>
            <Art asset={index === 0 ? chooser['seed-vault-row'] : chooser['wallet-row']} y={y} />
            <Art asset={icon} />
            {letter ? (
              <Copy x={33} y={y + 23} width={40} size={15} color={color} bold center>
                {letter}
              </Copy>
            ) : (
              <Art asset={chooser['seed-vault-icon']} />
            )}
            <Copy x={85} y={y + (index === 0 ? 15 : 23)} size={15} bold>
              {name}
            </Copy>
            {index === 0 && (
              <Copy x={85} y={y + 35} size={12} color="#14f195">
                Built into Seeker · recommended
              </Copy>
            )}
            <Art asset={chooser['wallet-chevron']} y={y + 28.5} />
            <Action label={name} x={18} y={y} width={354} height={67} onPress={onConnect} disabled={pending} />
          </View>
        )
      })}
      <Art asset={chooser['wallet-privacy-card']} />
      <Copy x={33} y={596} size={11} inter color="#a1a1b5">
        SHARESCAN WILL
      </Copy>
      <Art asset={chooser['check-small']} />
      <Art asset={chooser['check-small']} y={645.5} />
      <Art asset={chooser['cross-small']} />
      <Copy x={59} y={617} size={13}>
        See your address and token holdings
      </Copy>
      <Copy x={59} y={642} size={13}>
        Ask you to sign each swap or flag
      </Copy>
      <Copy x={59} y={667} size={13} color="#c9c9d6">
        Never move funds without your approval
      </Copy>
      {(pending || error) && (
        <Copy x={18} y={716} size={13} color={error ? '#ff6b85' : '#b4b4c6'}>
          {error || 'Waiting for wallet approval…'}
        </Copy>
      )}
      <Copy x={18} y={805 + extra} size={12} color="#8a8aa0">
        Connects with Mobile Wallet Adapter
      </Copy>
      <Copy x={260} y={805 + extra} size={11} inter color="#a1a1b5">
        Demo: Fake Wallet
      </Copy>
      <Action
        label="Demo: Fake Wallet"
        x={247}
        y={792 + extra}
        width={125}
        height={44}
        onPress={onConnect}
        disabled={pending}
      />
    </>
  )
}

function Connected({ extra, onFinish }: { extra: number; onFinish: () => void }) {
  const { account, chain } = useMobileWallet()
  const address = account?.address.toString()
  const holdings = useQuery({
    queryKey: ['onboarding-holdings', address, chain],
    queryFn: () => withDeviceClient((client) => client.getHoldings(address!)),
    enabled: !!address,
    retry: false,
  })
  const animate = useMotion()
  // The badge slides in over 320 ms, then the address types out at 55 ms a character.
  const typedAddress = useTypeOut(address ? `${address.slice(0, 4)}...${address.slice(-4)}` : '', true)
  useEffect(() => haptic('success'), [])
  return (
    <>
      <Animated.View
        pointerEvents="none"
        entering={animate ? SlideInLeft.duration(motion.walletSlide) : undefined}
        style={StyleSheet.absoluteFill}
      >
        <Art asset={connected['success-ring']} />
        <Art asset={connected['success-circle']} />
        <Art asset={connected['success-check']} />
      </Animated.View>
      <Copy x={0} y={210} width={390} size={30} bold center>
        Wallet connected
      </Copy>
      <Art asset={connected['address-pill']} />
      <Copy x={135} y={264} width={120} size={15} inter center>
        {typedAddress}
      </Copy>
      <Art asset={connected['approval-row']} />
      <Art asset={connected['check-background']} />
      <Art asset={connected['check-icon']} />
      <Copy x={69} y={334} size={14}>
        Approved in your wallet
      </Copy>
      <Copy x={303} y={337} width={56} size={11} inter color="#8a8aa0" center>
        {chain.replace('solana:', '')}
      </Copy>
      <Art asset={connected['holdings-row']} />
      {holdings.data != null && (
        <>
          <Art asset={connected['check-background']} y={393} />
          <Art asset={connected['check-icon']} y={401.5} />
        </>
      )}
      <Copy x={69} y={396} size={14}>
        {holdings.data != null ? 'Holdings loaded' : holdings.isError ? 'Holdings unavailable' : 'Loading holdings'}
      </Copy>
      {holdings.data != null && (
        <Copy x={221} y={398} width={148} size={12} inter color="#d4d4e0" center>
          {holdings.data.solBalance.toLocaleString(undefined, { maximumFractionDigits: 2 })} SOL ·{' '}
          {holdings.data.holdings.length} tokens
        </Copy>
      )}
      {holdings.data?.seekerGenesisHolder && (
        <>
          <Art asset={connected['verified-row']} />
          <Art asset={connected['verified-icon']} />
          <Copy x={69} y={452} size={14} bold>
            Seeker Genesis Token found
          </Copy>
          <Copy x={69} y={471} size={12} color="#a1a1b5">
            Your flags will carry a verified badge
          </Copy>
        </>
      )}
      <Art asset={connected['start-button']} y={732 + extra} />
      <Art asset={connected['start-arrow']} y={755 + extra} />
      <Copy x={125} y={750 + extra} width={124} size={16} color="#000" bold>
        Start scanning
      </Copy>
      <Action label="Start scanning" x={18} y={732 + extra} width={354} height={56} onPress={onFinish} />
      <Copy x={18} y={803 + extra} size={12} color="#8a8aa0" center>
        You can disconnect any time from the Wallet tab.
      </Copy>
    </>
  )
}

type Page = 'splash' | 1 | 2 | 3 | 'wallet' | 'connected'

export function Onboarding({ onFinish }: { onFinish: () => void }) {
  const [fontsLoaded, fontError] = useFonts({ Geist_400Regular, Geist_700Bold, Inter_400Regular })
  const [page, setPage] = useState<Page>('splash')
  const [splashReady, setSplashReady] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const { connect } = useMobileWallet()
  const { width, height } = useWindowDimensions()
  const scale = Math.min(width / 390, height / 844)
  const extra = height / scale - 844

  useEffect(() => {
    if (page !== 'splash' || (!fontsLoaded && !fontError)) return
    const timer = setTimeout(() => setPage(1), splashReady ? 1400 : 6000)
    return () => clearTimeout(timer)
  }, [page, fontsLoaded, fontError, splashReady])

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (pending) return true
      if (page === 'wallet') setPage(3)
      else if (page === 3) setPage(2)
      else if (page === 2) setPage(1)
      else return false
      return true
    })
    return () => subscription.remove()
  }, [page, pending])

  async function connectWallet() {
    if (pending) return
    setPending(true)
    setError('')
    try {
      await connect()
      setPage('connected')
    } catch (cause) {
      setError(formatError(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <View style={styles.screen}>
      <StatusBar style="light" hidden />
      {(fontsLoaded || fontError) && (
        <Scale.Provider value={scale}>
          <View style={{ width: 390 * scale, height, overflow: 'hidden' }}>
            {page === 'splash' && <Splash extra={extra} onReady={() => setSplashReady(true)} />}
            {typeof page === 'number' && (
              <Step
                step={page}
                extra={extra}
                onNext={() => setPage(page === 1 ? 2 : 3)}
                onBack={() => setPage(1)}
                onConnect={() => {
                  setError('')
                  setPage('wallet')
                }}
                onFinish={onFinish}
              />
            )}
            {page === 'wallet' && (
              <WalletChooser
                extra={extra}
                onClose={() => setPage(3)}
                onConnect={() => void connectWallet()}
                pending={pending}
                error={error}
              />
            )}
            {page === 'connected' && <Connected extra={extra} onFinish={onFinish} />}
          </View>
        </Scale.Provider>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000', alignItems: 'center' },
})
