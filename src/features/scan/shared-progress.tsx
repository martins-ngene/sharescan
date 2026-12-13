import { Image } from 'expo-image'
import { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { colors, Copy } from '../main/ui'

export function SharedProgress({ subtitle }: { subtitle: string }) {
  const [started] = useState(Date.now)
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setElapsed((Date.now() - started) / 1000), 150)
    return () => clearInterval(timer)
  }, [started])
  const active = Math.floor(elapsed / 0.65) % 5
  return (
    <View style={s.content} accessibilityLabel="Scanning shared token">
      <View style={s.row}>
        <View style={s.orbit}>
          <Image source={require('../../assets/sharing/scan-orbit.svg')} style={{ width: 47, height: 47 }} />
          <Image
            source={require('../../assets/sharing/scan-sweep.svg')}
            style={{
              width: 18,
              height: 20,
              position: 'absolute',
              top: 4,
              left: 23,
              transform: [{ rotate: elapsed * 100 + 'deg' }],
            }}
          />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Copy size={17} strong>
            Scanning token
          </Copy>
          <Copy color={colors.muted} size={12}>
            {subtitle}
          </Copy>
        </View>
      </View>
      {['Authority', 'Holders', 'Liquidity', 'Pool age', 'Trades'].map((label, index) => (
        <View key={label} style={[s.row, s.card, index > active && { opacity: 0.55 }]}>
          <View style={[s.dot, index === active && { backgroundColor: '#125941' }]} />
          <Copy style={{ flex: 1 }}>{label}</Copy>
          {index === active ? (
            <Copy size={11} color={colors.green}>
              scanning
            </Copy>
          ) : (
            <View style={s.skeleton} />
          )}
        </View>
      ))}
      <View style={s.footer}>
        <View style={s.track}>
          <View style={{ width: Math.min(219.469, 18 + elapsed * 90), overflow: 'hidden' }}>
            <Image
              source={require('../../assets/sharing/progress-gradient.svg')}
              style={{ width: 219.469, height: 4 }}
            />
          </View>
        </View>
        <View style={s.row}>
          <Copy size={11} color={colors.dim} style={{ flex: 1 }}>
            Reading on-chain data · Data by CoinGecko
          </Copy>
          <Copy size={11} color={colors.dim}>
            {elapsed.toFixed(1)}s
          </Copy>
        </View>
      </View>
    </View>
  )
}
const s = StyleSheet.create({
  content: { minHeight: 488, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  orbit: { width: 47, height: 47 },
  card: { height: 52, paddingHorizontal: 14, borderRadius: 16, backgroundColor: '#13131b' },
  dot: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#232330' },
  skeleton: { height: 10, width: 56, borderRadius: 6, backgroundColor: '#21212b' },
  footer: { marginTop: 'auto', gap: 12, paddingTop: 20 },
  track: { height: 4, borderRadius: 3, backgroundColor: '#20202b', overflow: 'hidden' },
})
