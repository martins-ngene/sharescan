import { Image } from 'expo-image'
import { useEffect, useState } from 'react'
import { View, type ViewStyle } from 'react-native'
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import { colors, Copy } from '../main/ui'
import { motion, useMotion } from './motion'

const digits = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']

function Digit({
  digit,
  size,
  strong,
  color,
  delay,
}: {
  digit: number
  size: number
  strong?: boolean
  color?: string
  delay: number
}) {
  const animate = useMotion()
  const lineHeight = Math.round(size * 1.25)
  const offset = useSharedValue(animate ? 0 : -digit * lineHeight)
  useEffect(() => {
    const target = -digit * lineHeight
    offset.value = animate
      ? withDelay(delay, withTiming(target, { duration: motion.numbers, easing: Easing.out(Easing.cubic) }))
      : target
  }, [offset, animate, digit, lineHeight, delay])
  const column = useAnimatedStyle(() => ({ transform: [{ translateY: offset.value }] }))
  return (
    <View style={{ height: lineHeight, overflow: 'hidden' }}>
      {/* Invisible copy of the final digit sizes the column. */}
      <Copy size={size} strong={strong} style={{ lineHeight, opacity: 0 }}>
        {digit}
      </Copy>
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0 }, column]}>
        {digits.map((value) => (
          <Copy key={value} size={size} strong={strong} color={color} style={{ lineHeight, textAlign: 'center' }}>
            {value}
          </Copy>
        ))}
      </Animated.View>
    </View>
  )
}

/** Text whose digits roll up from 0, one after another (300 ms ease-out). */
export function RollingText({
  value,
  size = 14,
  strong,
  color = colors.white,
}: {
  value: string
  size?: number
  strong?: boolean
  color?: string
}) {
  const lineHeight = Math.round(size * 1.25)
  let index = 0
  return (
    <View accessible accessibilityLabel={value} style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
      {[...value].map((char, position) =>
        /\d/.test(char) ? (
          <Digit key={position} digit={Number(char)} size={size} strong={strong} color={color} delay={index++ * 25} />
        ) : (
          <Copy key={position} size={size} strong={strong} color={color} style={{ lineHeight }}>
            {char}
          </Copy>
        ),
      )}
    </View>
  )
}

/** Types `text` out one character at a time (55 ms per character) after `delay` ms. */
export function useTypeOut(text: string, enabled: boolean, delay: number = motion.walletSlide) {
  const animate = useMotion()
  const run = enabled && animate
  const [typed, setTyped] = useState({ text: '', count: 0 })
  useEffect(() => {
    if (!run) return
    let timer: ReturnType<typeof setInterval> | undefined
    const start = setTimeout(() => {
      timer = setInterval(() => {
        setTyped((current) => {
          const count = current.text === text ? current.count + 1 : 1
          if (count >= text.length && timer) clearInterval(timer)
          return { text, count: Math.min(text.length, count) }
        })
      }, motion.typePerChar)
    }, delay)
    return () => {
      clearTimeout(start)
      if (timer) clearInterval(timer)
    }
  }, [text, run, delay])
  if (!run) return text
  return text.slice(0, typed.text === text ? typed.count : 0)
}

/** Radar sweep that replaces the pull-to-refresh spinner (1.2 s loop). */
export function Radar({ style }: { style?: ViewStyle }) {
  const animate = useMotion()
  const rotation = useSharedValue(0)
  useEffect(() => {
    if (!animate) return
    rotation.value = withRepeat(withTiming(360, { duration: motion.radar, easing: Easing.linear }), -1)
    return () => cancelAnimation(rotation)
  }, [animate, rotation])
  const sweep = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.value}deg` }] }))
  return (
    <View accessibilityRole="progressbar" accessibilityLabel="Refreshing" style={[{ width: 47, height: 47 }, style]}>
      <Image source={require('../../assets/sharing/scan-orbit.svg')} style={{ width: 47, height: 47 }} />
      <Animated.View style={[{ position: 'absolute', width: 47, height: 47, transformOrigin: [23.5, 23.5, 0] }, sweep]}>
        <Image
          source={require('../../assets/sharing/scan-sweep.svg')}
          style={{ width: 18, height: 20, position: 'absolute', top: 4, left: 23 }}
        />
      </Animated.View>
    </View>
  )
}

/** Horizontal shake for the "Not Solana" error: twice, ±10 px, 360 ms. */
export function useShake(active: boolean) {
  const animate = useMotion()
  const x = useSharedValue(0)
  useEffect(() => {
    if (!active || !animate) return
    const step = motion.shake / 8
    x.value = withSequence(
      withTiming(-10, { duration: step }),
      withTiming(10, { duration: step * 2 }),
      withTiming(-10, { duration: step * 2 }),
      withTiming(10, { duration: step * 2 }),
      withTiming(0, { duration: step }),
    )
  }, [active, animate, x])
  return useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }))
}

/** Eye blink for the Watch icon: squashed shut, then opens over 180 ms. */
export function useBlink() {
  const animate = useMotion()
  const scale = useSharedValue(1)
  const style = useAnimatedStyle(() => ({ transform: [{ scaleY: scale.value }] }))
  const blink = () => {
    if (!animate) return
    scale.set(
      withSequence(
        withTiming(0.1, { duration: 0 }),
        withTiming(1, { duration: motion.blink, easing: Easing.out(Easing.cubic) }),
      ),
    )
  }
  return { style, blink }
}
