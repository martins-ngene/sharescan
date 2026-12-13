import { Image } from 'expo-image'
import { StyleSheet, View } from 'react-native'

const tileVariants = [
  { source: require('../../assets/scan/qr-tile.svg'), width: 22.2812, height: 22.2812 },
  { source: require('../../assets/scan/qr-wide-tile.svg'), width: 22.2969, height: 22.2812 },
  { source: require('../../assets/scan/qr-tall-tile.svg'), width: 22.2812, height: 22.2969 },
  { source: require('../../assets/scan/qr-large-tile.svg'), width: 22.2969, height: 22.2969 },
]
const tileColumns = [
  [0, 1, 3, 5, 6],
  [0, 2, 4, 6],
  [1, 2, 3, 5],
  [0, 3, 4, 6],
  [1, 2, 4, 6],
  [0, 1, 3, 5],
  [0, 2, 4, 5, 6],
]

export function ScanArtwork({ cameraActive }: { cameraActive: boolean }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image source={require('../../assets/scan/scanner-corners.svg')} style={styles.corners} />
      {!cameraActive && (
        <View style={styles.tiles}>
          {tileColumns.map((columns, row) =>
            columns.map((column) => {
              const tile = tileVariants[(row >= 5 ? 2 : 0) + (column === 3 || column === 6 ? 1 : 0)]!
              return (
                <Image
                  key={`${row}-${column}`}
                  source={tile.source}
                  style={{
                    position: 'absolute',
                    left: column * 26.283,
                    top: row * 26.283,
                    width: tile.width,
                    height: tile.height,
                  }}
                />
              )
            }),
          )}
        </View>
      )}
      <Image source={require('../../assets/scan/scanner-line.png')} style={styles.line} />
    </View>
  )
}

const styles = StyleSheet.create({
  corners: { position: 'absolute', left: 0.5, top: 0.5, width: 259, height: 259 },
  tiles: { position: 'absolute', top: 40, left: 40, opacity: 0.18 },
  line: { position: 'absolute', top: 102, left: -2, width: 264, height: 38 },
})
