import { parseSharedText } from '@sharescan/sdk'
import { withDeviceClient } from '../api/device-client'

export async function scanToken(text: string, kind: 'qr' | 'manual') {
  const parsed = parseSharedText(text)
  if (!parsed.ok) {
    throw new Error(
      parsed.reason === 'evm_address' ? 'ShareScan only supports Solana addresses.' : 'No Solana address found.',
    )
  }

  const request = {
    address: parsed.address,
    source: parsed.source ?? { kind, label: kind === 'qr' ? 'QR code' : 'Manual entry' },
  }
  return withDeviceClient((client) => client.scan(request))
}
