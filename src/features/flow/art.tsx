import { Image } from 'expo-image'
import type { ImageStyle } from 'react-native'

const assets = {
  copy: require('../../assets/flow/copy.svg'),
  'swap-gradient': require('../../assets/flow/swap-gradient.svg'),
  'medium-gauge': require('../../assets/flow/medium-gauge.svg'),
  warning: require('../../assets/flow/warning.svg'),
  check: require('../../assets/flow/check.svg'),
  'route-input': require('../../assets/flow/route-input.svg'),
  'route-link': require('../../assets/flow/route-link.svg'),
  'route-cross-ring': require('../../assets/flow/route-cross-ring.svg'),
  'route-cross': require('../../assets/flow/route-cross.svg'),
  'route-link-muted': require('../../assets/flow/route-link-muted.svg'),
  'route-output': require('../../assets/flow/route-output.svg'),
  retry: require('../../assets/flow/retry.svg'),
  'flag-tile': require('../../assets/flow/flag-tile.svg'),
  flag: require('../../assets/flow/flag.svg'),
  'lock-wallpaper': require('../../assets/flow/lock-wallpaper.svg'),
  'notification-logo': require('../../assets/flow/notification-logo.svg'),
  'lock-control': require('../../assets/flow/lock-control.svg'),
  'lock-torch': require('../../assets/flow/lock-torch.svg'),
  'lock-camera': require('../../assets/flow/lock-camera.svg'),
}

export function Art({
  name,
  width,
  height,
  style,
}: {
  name: keyof typeof assets
  width: number
  height: number
  style?: ImageStyle
}) {
  return <Image source={assets[name]} style={[{ width, height }, style]} />
}
