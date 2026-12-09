/**
 * Expo push service. The app registers an ExponentPushToken via
 * expo-notifications and sends it to POST /v1/devices.
 * https://docs.expo.dev/push-notifications/sending-notifications/
 */
import type { Config } from '../config'
import { fetchJson } from '../http-client'
import { log } from '../log'

export interface PushMessage {
  to: string
  title: string
  body: string
  data: Record<string, unknown>
  categoryId?: string
  channelId?: string
  priority?: 'default' | 'normal' | 'high'
  sound?: 'default' | null
}

interface ExpoTicket {
  status: 'ok' | 'error'
  id?: string
  message?: string
  details?: { error?: string }
}

export class PushService {
  constructor(private readonly config: Config) {}

  /** Sends in batches of 100. Returns tokens Expo says are dead, so callers can drop them. */
  async send(messages: PushMessage[]): Promise<{ deadTokens: string[] }> {
    const deadTokens: string[] = []
    for (let i = 0; i < messages.length; i += 100) {
      const batch = messages.slice(i, i + 100)
      try {
        const res = await fetchJson<{ data: ExpoTicket[] }>('expo-push', 'https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: this.config.EXPO_ACCESS_TOKEN ? { authorization: `Bearer ${this.config.EXPO_ACCESS_TOKEN}` } : {},
          body: batch,
        })
        res.data.forEach((ticket, index) => {
          if (ticket.status === 'error') {
            log.warn('push rejected', { error: ticket.details?.error, message: ticket.message })
            if (ticket.details?.error === 'DeviceNotRegistered') deadTokens.push(batch[index]!.to)
          }
        })
      } catch (error) {
        log.error('push send failed', { error: String(error) })
      }
    }
    return { deadTokens }
  }
}
