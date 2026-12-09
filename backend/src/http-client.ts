import { UpstreamError } from './errors'

export interface FetchJsonOptions {
  method?: 'GET' | 'POST'
  headers?: Record<string, string>
  body?: unknown
  timeoutMs?: number
  /** Retries on 429 and 5xx with exponential backoff. */
  retries?: number
}

export async function fetchJson<T>(service: string, url: string, options: FetchJsonOptions = {}): Promise<T> {
  const retries = options.retries ?? 2
  let attempt = 0
  for (;;) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 10_000)
    try {
      const response = await fetch(url, {
        method: options.method ?? 'GET',
        headers: {
          accept: 'application/json',
          ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
          ...options.headers,
        },
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: controller.signal,
      })
      const text = await response.text()
      const json = text ? safeJson(text) : null
      if (response.ok) return json as T
      const retryable = response.status === 429 || response.status >= 500
      if (retryable && attempt < retries) {
        await sleep(300 * 2 ** attempt)
        attempt++
        continue
      }
      throw new UpstreamError(service, response.status, response.statusText || 'request failed', json ?? text)
    } catch (error) {
      if (error instanceof UpstreamError) throw error
      if (attempt < retries) {
        await sleep(300 * 2 ** attempt)
        attempt++
        continue
      }
      throw new UpstreamError(service, 0, error instanceof Error ? error.message : String(error))
    } finally {
      clearTimeout(timer)
    }
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
