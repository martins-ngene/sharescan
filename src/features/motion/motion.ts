import { useQuery } from '@tanstack/react-query'
import { Easing, useReducedMotion } from 'react-native-reanimated'
import { getPreference } from '../main/preferences'

/** Timings from the handoff motion spec. Everything stays under 400 ms except the scan and gauge. */
export const motion = {
  sheetSpring: { damping: 18, stiffness: 180 },
  scanStagger: 80,
  scanRow: 240,
  gauge: 700,
  gaugeEasing: Easing.bezier(0.2, 0.8, 0.2, 1),
  pillDelay: 200,
  flagRow: 220,
  numbers: 300,
  swapMorph: 300,
  riskLock: 3000,
  blink: 180,
  flight: 380,
  radar: 1200,
  shake: 360,
  walletSlide: 320,
  typePerChar: 55,
}

/**
 * False when the system "remove animations" setting is on or the user turned animations off in
 * Settings. Components then jump straight to their final state.
 */
export function useMotion() {
  const reduced = useReducedMotion()
  const preference = useQuery({ queryKey: ['preference', 'animations'], queryFn: () => getPreference('animations') })
  return !reduced && preference.data !== 'false'
}
