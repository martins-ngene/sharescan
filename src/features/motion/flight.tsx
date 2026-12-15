import { useCallback, useEffect, useState } from 'react'
import { StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated'
import { colors, Copy } from '../main/ui'
import { motion } from './motion'

type Flight = { id: number; x: number; y: number; label: string }
type Listener = (flight: Omit<Flight, 'id'>) => void

// Several layers can be mounted (the app root and each open sheet); the newest one is on top.
const layers: Listener[] = []

/**
 * Sends a token chip from a point on screen (window coordinates) along an arc to the Watch tab.
 * Callers check `useMotion()` first.
 */
export function flyToWatch(flight: Omit<Flight, 'id'>) {
  layers.at(-1)?.(flight)
}

function Chip({ flight, onDone }: { flight: Flight; onDone: (id: number) => void }) {
  const { width, height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  // The Watch tab is the second of four tabs in the bottom bar.
  const targetX = 8 + ((width - 16) / 4) * 1.5
  const targetY = height - Math.max(12, insets.bottom) - 58
  const progress = useSharedValue(0)
  useEffect(() => {
    progress.value = withDelay(
      motion.blink,
      withTiming(1, { duration: motion.flight, easing: Easing.inOut(Easing.quad) }, (finished) => {
        if (finished) runOnJS(onDone)(flight.id)
      }),
    )
  }, [progress, flight.id, onDone])
  const style = useAnimatedStyle(() => {
    const p = progress.value
    return {
      opacity: p > 0.8 ? (1 - p) * 5 : 1,
      transform: [
        { translateX: flight.x + (targetX - flight.x) * p },
        { translateY: flight.y + (targetY - flight.y) * p - Math.sin(Math.PI * p) * 90 },
        { scale: 1 - 0.4 * p },
      ],
    }
  })
  return (
    <Animated.View style={[s.chip, style]}>
      <Copy strong size={12} color={colors.black}>
        {flight.label}
      </Copy>
    </Animated.View>
  )
}

export function FlightLayer() {
  const [flights, setFlights] = useState<Flight[]>([])
  useEffect(() => {
    let next = 0
    const listener: Listener = (flight) => setFlights((current) => [...current, { ...flight, id: next++ }])
    layers.push(listener)
    return () => {
      layers.splice(layers.indexOf(listener), 1)
    }
  }, [])
  const done = useCallback(
    (id: number) => setFlights((current) => current.filter((flight) => flight.id !== id)),
    [],
  )
  if (!flights.length) return null
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {flights.map((flight) => (
        <Chip key={flight.id} flight={flight} onDone={done} />
      ))}
    </View>
  )
}

const s = StyleSheet.create({
  chip: {
    position: 'absolute',
    left: -30,
    top: -13,
    minWidth: 60,
    height: 26,
    paddingHorizontal: 10,
    borderRadius: 13,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
