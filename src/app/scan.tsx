import { ScanError } from '../features/scan/scan-error'
import { Geist_400Regular } from '@expo-google-fonts/geist/400Regular'
import { Geist_700Bold } from '@expo-google-fonts/geist/700Bold'
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular'
import { useFonts } from '@expo-google-fonts/geist/useFonts'
import type { Verdict } from '@sharescan/sdk'
import { CameraView, scanFromURLAsync, useCameraPermissions } from 'expo-camera'
import * as Clipboard from 'expo-clipboard'
import { Image } from 'expo-image'
import { launchImageLibraryAsync } from 'expo-image-picker'
import { useFocusEffect, useIsFocused, useRouter } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { VerdictContent } from '../features/scan/verdict-content'
import { Sheet } from '../features/main/sheet'
import { ScanArtwork } from '../features/scan/scan-artwork'
import { scanToken } from '../features/scan/scan-token'
import { formatError } from '../utils/format-error'

export default function ScanScreen() {
  const [fontsLoaded, fontError] = useFonts({ Geist_400Regular, Geist_700Bold, Inter_400Regular })
  const router = useRouter()
  const queryClient = useQueryClient()
  const insets = useSafeAreaInsets()
  const { height } = useWindowDimensions()
  const focused = useIsFocused()
  const [permission, requestPermission] = useCameraPermissions()
  const [cameraEnabled, setCameraEnabled] = useState(true)
  const [torch, setTorch] = useState(false)
  const [pasteOpen, setPasteOpen] = useState(false)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<{ error: Error; text: string; kind: 'qr' | 'manual' } | null>(null)
  const [error, setError] = useState('')
  const [verdict, setVerdict] = useState<Verdict | null>(null)
  const locked = useRef(false)
  const lastCode = useRef('')
  const cameraActive = focused && cameraEnabled && permission?.granted && !pasteOpen && !verdict && !failure
  const scannerGap = Math.max(24, Math.round(height * 0.237) - Math.max(insets.top, 24) - 46)

  useFocusEffect(
    useCallback(() => {
      return () => setTorch(false)
    }, []),
  )

  async function run(action: () => Promise<void>) {
    if (locked.current) return
    locked.current = true
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (cause) {
      setError(formatError(cause))
    } finally {
      locked.current = false
      setBusy(false)
    }
  }

  async function check(value: string, kind: 'qr' | 'manual') {
    setFailure(null)
    try {
      const result = await scanToken(value, kind)
      setPasteOpen(false)
      setTorch(false)
      setVerdict(result.verdict)
      void queryClient.invalidateQueries({ queryKey: ['scans'] })
      void queryClient.invalidateQueries({ queryKey: ['summary'] })
      void queryClient.invalidateQueries({ queryKey: ['shillers'] })
    } catch (cause) {
      setPasteOpen(false)
      setFailure({ error: cause instanceof Error ? cause : new Error(formatError(cause)), text: value, kind })
    }
  }

  function activateCamera(enableTorch = false) {
    void run(async () => {
      if (Platform.OS === 'web') throw new Error('Use the Android or iOS app to scan with the camera.')
      if (permission?.canAskAgain === false && !permission.granted) {
        await Linking.openSettings()
        return
      }
      const access = permission?.granted ? permission : await requestPermission()
      if (!access.granted) throw new Error('Camera access is off. You can still scan from gallery or paste an address.')
      lastCode.current = ''
      setCameraEnabled(true)
      setTorch(enableTorch)
    })
  }

  function pickImage() {
    void run(async () => {
      if (Platform.OS === 'web') throw new Error('Use the Android or iOS app to scan from your gallery.')
      const selection = await launchImageLibraryAsync({ mediaTypes: ['images'] })
      if (selection.canceled) return
      const [code] = await scanFromURLAsync(selection.assets[0]!.uri, ['qr'])
      if (!code) throw new Error('No QR code found in that image.')
      await check(code.data, 'qr')
    })
  }

  async function openPaste() {
    setError('')
    setInput('')
    setPasteOpen(true)
    try {
      setInput(await Clipboard.getStringAsync())
    } catch {
      // The text field remains available for manual entry if clipboard access fails.
    }
  }

  if (!fontsLoaded && !fontError) return <View style={styles.screen} />

  return (
    <View style={styles.screen}>
      <StatusBar style="light" hidden />
      <Image source={require('../assets/scan/screen-base.svg')} style={StyleSheet.absoluteFill} contentFit="fill" />
      <Image
        source={require('../assets/scan/screen-background.svg')}
        style={StyleSheet.absoluteFill}
        contentFit="fill"
      />
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 24) }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={styles.headerButton}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        >
          <Image source={require('../assets/scan/back-button.svg')} style={{ width: 47, height: 47 }} />
          <Image
            source={require('../assets/scan/back-chevron.svg')}
            style={[styles.headerIcon, { width: 6.31066, height: 10.5 }]}
          />
        </Pressable>
        <Text style={styles.title}>Scan QR code</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Flashlight"
          accessibilityState={{ selected: torch, disabled: busy }}
          disabled={busy}
          style={styles.headerButton}
          onPress={() => (cameraActive ? setTorch(!torch) : activateCamera(true))}
        >
          <Image source={require('../assets/scan/torch-button.svg')} style={{ width: 45, height: 45 }} />
          <Image
            source={require('../assets/scan/torch-icon.svg')}
            style={[styles.headerIcon, { width: 12.6, height: 16.3501, opacity: torch ? 0.65 : 1 }]}
          />
        </Pressable>
      </View>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingTop: scannerGap }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.aperture}>
          {cameraActive && (
            <CameraView
              style={styles.preview}
              facing="back"
              enableTorch={torch}
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onMountError={({ message }) => {
                setCameraEnabled(false)
                setError(message)
              }}
              onBarcodeScanned={({ data }) => {
                if (locked.current || lastCode.current === data) return
                lastCode.current = data
                void run(() => check(data, 'qr'))
              }}
            />
          )}
          <ScanArtwork cameraActive={!!cameraActive} />
        </View>
        <View style={styles.caption}>
          <View style={styles.statusRow}>
            {busy ? (
              <ActivityIndicator size="small" color="#14f195" />
            ) : (
              <Image source={require('../assets/scan/status-dot.svg')} style={styles.dot} />
            )}
            <Text style={styles.status}>{busy ? 'CHECKING FOR A SOLANA TOKEN' : 'LOOKING FOR A SOLANA ADDRESS'}</Text>
          </View>
          <Text style={styles.description}>Point at a token QR, a Solana Pay code or a wallet screen.</Text>
          {!!error && !pasteOpen && (
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
          )}
        </View>
      </ScrollView>
      <View style={[styles.footer, { marginBottom: Math.max(insets.bottom, 20) + 12 }]}>
        <Image
          source={require('../assets/scan/input-switcher.svg')}
          style={StyleSheet.absoluteFill}
          contentFit="fill"
        />
        <Pressable accessibilityRole="button" disabled={busy} style={styles.tab} onPress={() => activateCamera()}>
          <Image source={require('../assets/scan/camera-pill.svg')} style={styles.activePill} />
          <Text style={styles.activeText}>Camera</Text>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={busy} style={styles.tab} onPress={pickImage}>
          <Text style={styles.tabText}>From gallery</Text>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={busy} style={styles.tab} onPress={() => void openPaste()}>
          <Text style={styles.tabText}>Paste</Text>
        </Pressable>
      </View>

      <Modal visible={pasteOpen} animationType="slide" transparent onRequestClose={() => setPasteOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 24 }]}>
            <Text style={styles.sheetTitle}>Paste a Solana address</Text>
            <TextInput
              accessibilityLabel="Solana address"
              style={styles.input}
              value={input}
              onChangeText={setInput}
              autoCapitalize="none"
              autoCorrect={false}
              multiline
              scrollEnabled
              textAlignVertical="top"
              placeholder="Token address or link"
              placeholderTextColor="#a1a1b5"
            />
            {!!error && (
              <Text accessibilityRole="alert" style={styles.error}>
                {error}
              </Text>
            )}
            <Pressable
              accessibilityRole="button"
              disabled={busy || !input.trim()}
              style={[styles.action, (busy || !input.trim()) && styles.disabled]}
              onPress={() => void run(() => check(input, 'manual'))}
            >
              <Text style={styles.activeText}>{busy ? 'Checking…' : 'Check token'}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              style={styles.secondaryAction}
              onPress={() => {
                setPasteOpen(false)
                setError('')
              }}
            >
              <Text style={styles.tabText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {failure && (
        <Sheet hideClose onClose={() => setFailure(null)}>
          <ScanError
            error={failure.error}
            text={failure.text}
            kind={failure.kind}
            onClose={() => {
              setFailure(null)
              lastCode.current = ''
            }}
            onRetry={(value) => void run(() => check(value, value === failure.text ? failure.kind : 'manual'))}
          />
        </Sheet>
      )}
      {verdict && (
        <Sheet onClose={() => setVerdict(null)}>
          <VerdictContent verdict={verdict} />
        </Sheet>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#07070a' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18 },
  headerButton: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  headerIcon: { position: 'absolute' },
  title: { color: '#fff', fontSize: 16, fontFamily: 'Geist_700Bold' },
  scroll: { flex: 1 },
  content: { alignItems: 'center', paddingBottom: 20 },
  aperture: { width: 260, height: 260 },
  preview: { position: 'absolute', top: 3, right: 3, bottom: 3, left: 3, borderRadius: 20, overflow: 'hidden' },
  caption: { width: 282, maxWidth: '90%', marginTop: 36, gap: 10, alignItems: 'center' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8 },
  status: { color: '#14f195', fontFamily: 'Inter_400Regular', fontSize: 12 },
  description: {
    color: '#b4b4c6',
    fontFamily: 'Geist_400Regular',
    fontSize: 14,
    lineHeight: 20.3,
    textAlign: 'center',
  },
  error: { color: '#ff9eab', fontFamily: 'Geist_400Regular', fontSize: 14 },
  footer: { height: 55, marginHorizontal: 17.5, flexDirection: 'row', padding: 5.5 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  activePill: {
    position: 'absolute',
    width: 114.656,
    maxWidth: '100%',
    height: 44,
    borderRadius: 22,
    backgroundColor: '#fff',
  },
  activeText: { color: '#000', fontSize: 14, fontFamily: 'Geist_700Bold' },
  tabText: { color: '#a1a1b5', fontFamily: 'Geist_400Regular', fontSize: 14 },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0009' },
  sheet: {
    maxHeight: '85%',
    backgroundColor: '#13131b',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    gap: 16,
  },
  sheetTitle: { color: '#fff', fontSize: 20, fontFamily: 'Geist_700Bold', marginBottom: 8 },
  // Long pasted posts scroll inside the box, so the buttons below stay on screen.
  input: { color: '#fff', backgroundColor: '#222230', padding: 14, borderRadius: 12, minHeight: 56, maxHeight: 132 },
  action: { backgroundColor: '#fff', borderRadius: 22, padding: 14, alignItems: 'center' },
  disabled: { opacity: 0.5 },
  secondaryAction: { alignItems: 'center', padding: 8 },
})
