import { Platform, Vibration } from 'react-native'
import { cachedPreference, getPreference } from '../main/preferences'

// Haptics from the motion spec, played with the built-in vibrator so no extra native module is
// needed. Durations are in milliseconds; arrays are Android patterns (wait, buzz, wait, buzz).
const patterns = {
  selection: 8,
  soft: 8,
  light: 12,
  rigid: 18,
  heavy: 30,
  doubleHeavy: [0, 30, 90, 30],
  success: [0, 12, 70, 18],
  warning: [0, 22, 90, 22],
  error: [0, 30, 60, 30, 60, 30],
} satisfies Record<string, number | number[]>

export type Haptic = keyof typeof patterns

void getPreference('haptics').catch(() => {})

export function haptic(kind: Haptic) {
  if (Platform.OS !== 'android' || cachedPreference('haptics') === 'false') return
  Vibration.vibrate(patterns[kind])
}
