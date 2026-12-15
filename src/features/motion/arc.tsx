import { Image } from 'expo-image'
import { useEffect, type ReactNode } from 'react'
import { View } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { motion, useMotion } from './motion'

/**
 * Shows the part of `children` swept clockwise from 9 o'clock by `angle` degrees (0 to 180)
 * around the pivot. A half-plane "wiper" view rotates over the content while the content
 * counter-rotates, so the clip edge sweeps like a gauge needle. No SVG library needed.
 */
function HalfSweep({
  angle,
  width,
  height,
  pivotX,
  pivotY,
  radius,
  children,
}: {
  angle: Readonly<SharedValue<number>>
  width: number
  height: number
  pivotX: number
  pivotY: number
  radius: number
  children: ReactNode
}) {
  const wiper = useAnimatedStyle(() => ({
    // Below ~4° the clip edge would show a sliver of the far end cap, so hide it instead.
    opacity: angle.value < 4 ? 0 : 1,
    transform: [{ rotate: `${angle.value}deg` }],
  }))
  const content = useAnimatedStyle(() => ({ transform: [{ rotate: `${-angle.value}deg` }] }))
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height, overflow: 'hidden' }}>
      <Animated.View
        style={[
          {
            position: 'absolute',
            left: pivotX - radius,
            top: pivotY,
            width: radius * 2,
            height: radius,
            overflow: 'hidden',
            transformOrigin: [radius, 0, 0],
          },
          wiper,
        ]}
      >
        <Animated.View
          style={[
            {
              position: 'absolute',
              left: radius - pivotX,
              top: -pivotY,
              width,
              height,
              transformOrigin: [pivotX, pivotY, 0],
            },
            content,
          ]}
        >
          {children}
        </Animated.View>
      </Animated.View>
    </View>
  )
}

const gaugeSize = { width: 209.777, height: 111.444, pivot: 104.889 }
const gaugeArt = {
  LOW: require('../../assets/sharing/low-gauge.svg'),
  MEDIUM: require('../../assets/flow/medium-gauge.svg'),
  HIGH: require('../../assets/sharing/high-gauge.svg'),
}

/** Verdict gauge: the coloured arc sweeps from 0 to the score over 700 ms. */
export function Gauge({ level, score }: { level: keyof typeof gaugeArt; score: number }) {
  const animate = useMotion()
  const target = (Math.min(100, Math.max(0, score)) / 100) * 180
  const angle = useSharedValue(animate ? 0 : target)
  useEffect(() => {
    angle.value = animate ? withTiming(target, { duration: motion.gauge, easing: motion.gaugeEasing }) : target
  }, [angle, animate, target])
  const { width, height, pivot } = gaugeSize
  return (
    <View style={{ width, height }}>
      <Image source={require('../../assets/flow/gauge-track.svg')} style={{ width, height }} />
      <HalfSweep angle={angle} width={width} height={height} pivotX={pivot} pivotY={pivot} radius={pivot + 6}>
        <Image source={gaugeArt[level]} style={{ width, height }} />
      </HalfSweep>
    </View>
  )
}

/**
 * Ring that drains linearly over `duration` ms, for the high-risk swap lock. Replaces the static
 * risk-ack ring art (same size, stroke and colours).
 */
export function DrainRing({
  duration,
  size = 20.7778,
  stroke = 2.44444,
  color = '#FF4D6D',
  track = '#3A1520',
}: {
  duration: number
  size?: number
  stroke?: number
  color?: string
  track?: string
}) {
  const animate = useMotion()
  // Degrees of ring left, 360 → 0. Top half shows the first 180, bottom half the rest.
  const left = useSharedValue(duration > 0 ? 360 : 0)
  useEffect(() => {
    if (duration <= 0) left.value = 0
    else if (!animate) left.value = withDelay(duration, withTiming(0, { duration: 0 }))
    else left.value = withTiming(0, { duration, easing: Easing.linear })
  }, [left, animate, duration])
  const top = useDerivedValue(() => Math.min(180, left.value))
  const bottom = useDerivedValue(() => Math.max(0, left.value - 180))
  const half = size / 2
  const ring = (
    <View style={{ width: size, height: size, borderRadius: half, borderWidth: stroke, borderColor: color }} />
  )
  return (
    <View style={{ width: size, height: size }}>
      <View
        style={{
          position: 'absolute',
          width: size,
          height: size,
          borderRadius: half,
          borderWidth: stroke,
          borderColor: track,
        }}
      />
      <HalfSweep angle={top} width={size} height={half} pivotX={half} pivotY={half} radius={half + 1}>
        {ring}
      </HalfSweep>
      <View style={{ position: 'absolute', top: half, width: size, height: half, transform: [{ rotate: '180deg' }] }}>
        <HalfSweep angle={bottom} width={size} height={half} pivotX={half} pivotY={half} radius={half + 1}>
          {ring}
        </HalfSweep>
      </View>
    </View>
  )
}
