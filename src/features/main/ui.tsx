import { Image } from 'expo-image'
import {
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type TextProps,
} from 'react-native'
import { artwork, type ArtworkName } from './artwork'

export const colors = {
  black: '#000',
  white: '#fff',
  card: '#101016',
  border: '#21212c',
  muted: '#a1a1b5',
  copy: '#b4b4c6',
  dim: '#8a8aa0',
  green: '#14f195',
  pink: '#ff5b7d',
  amber: '#ffb547',
  blue: '#14a8eb',
  purple: '#a96bff',
}
export const regular = 'Geist_400Regular'
export const bold = 'Geist_700Bold'

export function Icon({ name }: { name: ArtworkName }) {
  const { source, width, height } = artwork[name]
  return <Image accessible={false} source={source} style={{ width, height }} />
}

export function Copy({
  size = 14,
  color = colors.white,
  strong,
  style,
  ...props
}: TextProps & {
  size?: number
  color?: string
  strong?: boolean
}) {
  return (
    <Text
      {...props}
      style={[{ fontSize: size, color, fontFamily: strong ? bold : regular, includeFontPadding: false }, style]}
    />
  )
}

export function Button({
  label,
  onPress,
  disabled,
  secondary,
}: {
  label: string
  onPress: () => void
  disabled?: boolean
  secondary?: boolean
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, secondary && styles.secondary, disabled && { opacity: 0.5 }]}
    >
      <Copy strong color={secondary ? colors.white : colors.black}>
        {label}
      </Copy>
    </Pressable>
  )
}

export function Search(props: TextInputProps) {
  return (
    <View style={styles.search}>
      <Icon name="search" />
      <TextInput
        {...props}
        style={styles.input}
        autoCapitalize="none"
        autoCorrect={false}
        selectionColor={colors.green}
      />
    </View>
  )
}

export function CoinGecko({ prefix = 'Data by ', url }: { prefix?: string; url?: string }) {
  return (
    <Copy size={11} color={colors.dim}>
      {prefix}
      <Copy
        accessibilityRole={url ? 'link' : undefined}
        size={11}
        color={url ? colors.green : colors.dim}
        onPress={url ? () => void Linking.openURL(url) : undefined}
        style={url ? styles.link : undefined}
      >
        CoinGecko
      </Copy>
    </Copy>
  )
}

export function Risk({ level, score }: { level: 'LOW' | 'MEDIUM' | 'HIGH'; score?: number }) {
  const color = level === 'HIGH' ? colors.pink : level === 'MEDIUM' ? colors.amber : colors.green
  return (
    <View style={[styles.badge, { backgroundColor: color + '26' }]}>
      <Copy strong size={11} color={color}>
        {level === 'MEDIUM' ? 'MED' : level}
        {score === undefined ? '' : ` ${score}`}
      </Copy>
    </View>
  )
}

const avatarColors = [colors.green, colors.blue, colors.purple]
export function Avatar({
  symbol,
  imageUrl,
  index = 0,
  small,
  gradient,
}: {
  symbol: string
  imageUrl?: string | null
  index?: number
  small?: boolean
  gradient?: boolean
}) {
  const color = avatarColors[index % avatarColors.length]!
  const size = small ? 36 : 40
  return (
    <View style={[styles.avatar, { width: size, height: size, backgroundColor: color }]}>
      {gradient && !imageUrl && (
        <View style={StyleSheet.absoluteFill}>
          <Icon name="gradient-avatar" />
        </View>
      )}
      <Copy strong size={12} color={colors.black}>
        {symbol.slice(0, 2).toUpperCase()}
      </Copy>
      {imageUrl && <Image accessibilityIgnoresInvertColors source={imageUrl} style={StyleSheet.absoluteFill} />}
    </View>
  )
}

export function relativeTime(value: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 60_000))
  if (minutes < 1) return 'now'
  if (minutes < 60) return `${minutes}m`
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h`
  return `${Math.floor(minutes / 1440)}d`
}

export function signedPercent(value: number) {
  return `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toLocaleString(undefined, { maximumFractionDigits: 1 })}%`
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    borderRadius: 16,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 15,
  },
  secondary: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  search: {
    flex: 1,
    minHeight: 55,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#2b2b38',
    backgroundColor: colors.card,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 10,
  },
  input: { flex: 1, color: colors.white, fontFamily: regular, fontSize: 15, paddingVertical: 12 },
  badge: { paddingHorizontal: 10, height: 22, borderRadius: 11, justifyContent: 'center', alignSelf: 'center' },
  avatar: { borderRadius: 20, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  link: { textDecorationLine: 'underline' },
})
