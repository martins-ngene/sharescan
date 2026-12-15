import * as Haptics from 'expo-haptics'
import { Platform } from 'react-native'
import { cachedPreference, getPreference } from '../main/preferences'

// Haptics from the handoff motion spec, played with expo-haptics.
const play = {
  selection: () => Haptics.selectionAsync(),
  soft: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft),
  light: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
  rigid: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid),
  heavy: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy),
  doubleHeavy: async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)
    await new Promise((resolve) => setTimeout(resolve, 90))
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)
  },
  success: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
  warning: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning),
  error: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),
}

export type Haptic = keyof typeof play

void getPreference('haptics').catch(() => {})

export function haptic(kind: Haptic) {
  if (Platform.OS === 'web' || cachedPreference('haptics') === 'false') return
  void play[kind]().catch(() => {})
}
