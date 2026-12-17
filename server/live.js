import { MAX_PROGRAM_CHARS } from '../src/openui/program.js'

/*
 * One streaming OpenAI-compatible chat completion against Thesys (or MODEL_BASE_URL): no tools, no
 * retries, bounded in time and size. It yields text pieces as they arrive. The caller validates the
 * whole program at the end, so nothing here is trusted.
 */

const MAX_STREAM_CHARS = MAX_PROGRAM_CHARS * 2
/** Raw bytes allowed from the provider, framing included, so a line with no newline cannot grow forever. */
const MAX_STREAM_BYTES = MAX_STREAM_CHARS * 8

/** The key goes only over HTTPS, or over plain HTTP to a model running on this machine. */
function assertSafeEndpoint(baseUrl) {
  let url
  try {
    url = new URL(baseUrl)
  } catch {
    throw new ProviderError('model base URL is not a valid URL')
  }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    throw new ProviderError('model base URL must use https')
  }
}

export class ProviderError extends Error {}

function deltaOf(line) {
  if (!line.startsWith('data:')) return null
  const payload = line.slice(5).trim()
  if (!payload || payload === '[DONE]') return null
  try {
    const content = JSON.parse(payload).choices?.[0]?.delta?.content
    return typeof content === 'string' ? content : null
  } catch {
    throw new ProviderError('provider sent a malformed stream event')
  }
}

export async function* streamCompletion(o, system, user) {
  assertSafeEndpoint(o.baseUrl)
  const timeout = AbortSignal.timeout(o.timeoutMs)
  const res = await o.fetch(`${o.baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${o.apiKey}` },
    body: JSON.stringify({
      model: o.model,
      stream: true,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
    signal: o.signal ? AbortSignal.any([timeout, o.signal]) : timeout,
  })
  if (!res.ok || !res.body) {
    await res.body?.cancel().catch(() => undefined)
    throw new ProviderError(`provider status ${res.status}`)
  }
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let total = 0
  let received = 0
  let finished = false
  try {
    for (;;) {
      const { done, value } = await reader.read()
      received += value?.byteLength ?? 0
      if (received > MAX_STREAM_BYTES) throw new ProviderError('provider response too large')
      buffer += decoder.decode(value, { stream: !done })
      const lines = buffer.split('\n')
      buffer = done ? '' : (lines.pop() ?? '')
      for (const line of lines) {
        const piece = deltaOf(line.trim())
        if (!piece) continue
        total += piece.length
        if (total > MAX_STREAM_CHARS) throw new ProviderError('provider response too large')
        yield piece
      }
      if (done) {
        finished = true
        return
      }
    }
  } finally {
    // Stopping early (error, oversize, client gone) closes the upstream stream so it stops spending tokens.
    if (!finished) await reader.cancel().catch(() => undefined)
  }
}
