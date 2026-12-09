import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: { '@sharescan/sdk': fileURLToPath(new URL('../packages/sdk/src', import.meta.url)) },
  },
  test: { environment: 'node' },
})
