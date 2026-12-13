import * as SecureStore from 'expo-secure-store'
import { useEffect, useState } from 'react'
import { Platform, View } from 'react-native'
import { Main } from '../features/main/main'
import { Onboarding } from '../features/onboarding/onboarding'

const onboardingKey = 'sharescan.onboarding-complete'

export default function App() {
  const [complete, setComplete] = useState<boolean | null>(null)

  useEffect(() => {
    async function readCompletion() {
      if (Platform.OS === 'web') return globalThis.localStorage?.getItem(onboardingKey)
      return SecureStore.getItemAsync(onboardingKey)
    }
    let active = true
    void readCompletion().then(
      (value) => {
        if (active) setComplete(value === 'true')
      },
      () => {
        if (active) setComplete(false)
      },
    )
    return () => {
      active = false
    }
  }, [])

  async function finish() {
    try {
      if (Platform.OS === 'web') globalThis.localStorage?.setItem(onboardingKey, 'true')
      else await SecureStore.setItemAsync(onboardingKey, 'true')
    } finally {
      setComplete(true)
    }
  }

  if (complete === null) return <View style={{ flex: 1, backgroundColor: '#000' }} />
  if (!complete) return <Onboarding onFinish={() => void finish().catch(() => {})} />
  return <Main />
}
