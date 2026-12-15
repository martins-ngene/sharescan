import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated'
import { useEffect, type ReactNode } from 'react'
import { FlightLayer } from '../motion/flight'
import { motion, useMotion } from '../motion/motion'
import { colors, Copy } from './ui'

export function Sheet({
  onClose,
  closeDisabled,
  hideClose,
  children,
}: {
  onClose: () => void
  closeDisabled?: boolean
  hideClose?: boolean
  children: ReactNode
}) {
  const insets = useSafeAreaInsets()
  const { height } = useWindowDimensions()
  const animate = useMotion()
  // Springs up over a 55% dim (damping 18, stiffness 180), so the source app stays visible.
  const offset = useSharedValue(animate ? height : 0)
  const dim = useSharedValue(animate ? 0 : 1)
  useEffect(() => {
    offset.value = animate ? withSpring(0, motion.sheetSpring) : 0
    dim.value = animate ? withTiming(1, { duration: 200 }) : 1
  }, [animate, offset, dim])
  const backdrop = useAnimatedStyle(() => ({ opacity: dim.value }))
  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: offset.value }] }))
  return (
    <Modal
      visible
      transparent
      animationType="none"
      onRequestClose={() => {
        if (!closeDisabled) onClose()
      }}
    >
      <View style={styles.container}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdrop]} />
        <Animated.View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 20) }, sheet]}>
          <View style={styles.handle} />
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            {children}
            {!hideClose && (
              <Pressable accessibilityRole="button" disabled={closeDisabled} style={styles.close} onPress={onClose}>
                <Copy color={colors.muted}>Close</Copy>
              </Pressable>
            )}
          </ScrollView>
        </Animated.View>
        <FlightLayer />
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: '#0000008c' },
  sheet: {
    maxHeight: '88%',
    paddingTop: 12,
    paddingHorizontal: 18,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: '#0d0d13',
  },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: '#3a3a47', alignSelf: 'center', marginBottom: 12 },
  content: { gap: 12 },
  close: { padding: 12, alignItems: 'center' },
})
