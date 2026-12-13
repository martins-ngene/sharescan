import { useQuery } from '@tanstack/react-query'
import { getPreference } from './preferences'
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { ReactNode } from 'react'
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
  const animations = useQuery({ queryKey: ['preference', 'animations'], queryFn: () => getPreference('animations') })
  return (
    <Modal
      visible
      transparent
      animationType={animations.data === 'false' ? 'none' : 'slide'}
      onRequestClose={() => {
        if (!closeDisabled) onClose()
      }}
    >
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 20) }]}>
          <View style={styles.handle} />
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            {children}
            {!hideClose && (
              <Pressable accessibilityRole="button" disabled={closeDisabled} style={styles.close} onPress={onClose}>
                <Copy color={colors.muted}>Close</Copy>
              </Pressable>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000a', justifyContent: 'flex-end' },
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
