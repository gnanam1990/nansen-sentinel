import express from 'express'
import { afterEach, describe, expect, it } from 'vitest'
import { isLoopback, mountAsk } from '../server/ask.js'

const servers = []
afterEach(() => servers.splice(0).forEach((s) => s.close()))

async function start(options) {
  const app = express()
  app.use(express.json())
  mountAsk(app, options)
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s))
  })
  servers.push(server)
  return `http://127.0.0.1:${server.address().port}`
}

function parseEvents(text) {
  return text
    .replace(/\r\n/g, '\n')
    .split('\n\n')
    .filter(Boolean)
    .map((block) => {
      const event = /^event: (.*)$/m.exec(block)?.[1]
      const data = block.split('\n').filter((l) => l.startsWith('data: ')).map((l) => l.slice(6)).join('\n')
      return { event, data: JSON.parse(data) }
    })
}

async function ask(base, question) {
  const res = await fetch(`${base}/api/ask`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ question }),
  })
  return { res, events: res.ok ? parseEvents(await res.text()) : [] }
}

/** A fake OpenAI-compatible stream that replies with the given program. */
function fakeProvider(program, calls = []) {
  return async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) })
    const chunks = program.match(/[\s\S]{1,20}/g).map((c) => `data: ${JSON.stringify({ choices: [{ delta: { content: c } }] })}\n\n`)
    return new Response(chunks.join('') + 'data: [DONE]\n\n', { status: 200 })
  }
}

const LIVE_ENV = { ASK_MODE: 'live', THESYS_API_KEY: 'test-key', MODEL_NAME: 'test-model' }

describe('POST /api/ask', () => {
  it('replay mode works with no key: facts, deltas and a validated done event', async () => {
    const base = await start({ env: {}, delayMs: 0 })
    const { res, events } = await ask(base, 'Is BTC leverage crowded?')
    expect(res.headers.get('x-mode')).toBe('replay')
    expect(res.headers.get('x-facts-digest')).toMatch(/^[a-f0-9]{64}$/)
    expect(events[0].event).toBe('facts')
    expect(events[0].data.facts.demo).toBe(true)
    const done = events.at(-1)
    expect(done.event).toBe('done')
    expect(done.data).toMatchObject({ mode: 'replay', intent: 'leverage' })
    expect(done.data.program).toContain('PerpPanel(["perp-BTC"]')
  })

  it('rejects an empty or oversize question', async () => {
    const base = await start({ env: {}, delayMs: 0 })
    expect((await ask(base, '')).res.status).toBe(400)
    expect((await ask(base, 'x'.repeat(501))).res.status).toBe(400)
  })

  it('live mode streams a valid model program and labels it live', async () => {
    const program = 'root = Report("BTC longs look crowded", [p])\np = PerpPanel(["perp-BTC"], @OpenTab("briefing"))'
    const calls = []
    const base = await start({ env: LIVE_ENV, fetch: fakeProvider(program, calls), delayMs: 0 })
    const { res, events } = await ask(base, 'Is BTC leverage crowded? My wallet is 0x3f4a9b2c3f4a9b2c3f4a9b2c3f4a9b2c3f4a9b2c')
    expect(res.headers.get('x-mode')).toBe('live')
    expect(events.at(-1).data).toMatchObject({ mode: 'live', program })
    expect(calls[0].url).toBe('https://api.thesys.dev/v1/chat/completions')
    expect(calls[0].body.stream).toBe(true)
    expect(JSON.stringify(calls[0].body)).not.toContain('0x3f4a9b2c')
  })

  it('falls back to the code-built program when the model output is invalid', async () => {
    const bad = 'root = Report("Act", [w])\nw = WalletProfile("wallet-demo", @Swap("all"))'
    const base = await start({ env: LIVE_ENV, fetch: fakeProvider(bad), delayMs: 0 })
    const done = (await ask(base, 'Profile this wallet')).events.at(-1).data
    expect(done).toMatchObject({ mode: 'replay', fallback: 'invalid_output', intent: 'wallet' })
    expect(done.program).toContain('WalletProfile("wallet-demo"')
  })

  it('falls back when the provider is down', async () => {
    const down = async () => new Response('nope', { status: 503 })
    const base = await start({ env: LIVE_ENV, fetch: down, delayMs: 0 })
    const done = (await ask(base, 'Morning brief for ETH, SOL and Base')).events.at(-1).data
    expect(done).toMatchObject({ mode: 'replay', fallback: 'provider_unavailable', intent: 'brief' })
  })

  it('never sends the key to a plain http endpoint off this machine', async () => {
    const calls = []
    const env = { ...LIVE_ENV, MODEL_BASE_URL: 'http://models.example.com/v1' }
    const base = await start({ env, fetch: fakeProvider('x', calls), delayMs: 0 })
    const done = (await ask(base, 'Morning brief')).events.at(-1).data
    expect(done).toMatchObject({ mode: 'replay', fallback: 'provider_unavailable' })
    expect(calls).toHaveLength(0)
  })

  it('falls back when the provider streams a huge line with no newline', async () => {
    // An endless line: only a received-bytes bound can stop it before the long model timeout.
    const flood = async () =>
      new Response(
        new ReadableStream({
          pull(controller) {
            controller.enqueue(new TextEncoder().encode('x'.repeat(4096)))
          },
        }),
        { status: 200 },
      )
    const base = await start({ env: { ...LIVE_ENV, MODEL_TIMEOUT_MS: '60000' }, fetch: flood, delayMs: 0 })
    const done = (await ask(base, 'Morning brief')).events.at(-1).data
    expect(done).toMatchObject({ mode: 'replay', fallback: 'provider_unavailable' })
  }, 5000)

  it('needs ASK_MODE=live before it spends a key', async () => {
    const calls = []
    const base = await start({ env: { THESYS_API_KEY: 'k', MODEL_NAME: 'm' }, fetch: fakeProvider('x', calls), delayMs: 0 })
    const { res } = await ask(base, 'Morning brief')
    expect(res.headers.get('x-mode')).toBe('replay')
    expect(calls).toHaveLength(0)
  })

  it('refuses a request from another website', async () => {
    const base = await start({ env: {}, delayMs: 0 })
    const res = await fetch(`${base}/api/ask`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
      body: JSON.stringify({ question: 'Morning brief' }),
    })
    expect(res.status).toBe(403)
    const ok = await fetch(`${base}/api/ask`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost:5173' },
      body: JSON.stringify({ question: 'Morning brief' }),
    })
    expect(ok.status).toBe(200)
    await ok.text()
  })

  it('stops calling the model after the daily live cap and serves replay', async () => {
    const program = 'root = Report("BTC", [p])\np = PerpPanel(["perp-BTC"])'
    const calls = []
    const base = await start({ env: { ...LIVE_ENV, ASK_LIVE_DAILY_CAP: '1' }, fetch: fakeProvider(program, calls), delayMs: 0 })
    expect((await ask(base, 'Is BTC leverage crowded?')).events.at(-1).data.mode).toBe('live')
    const { res, events } = await ask(base, 'Is BTC leverage crowded?')
    expect(res.headers.get('x-mode')).toBe('replay')
    const second = events.at(-1).data
    expect(second).toMatchObject({ mode: 'replay', fallback: 'live_cap_reached' })
    expect(calls).toHaveLength(1)
  })

  it('treats only loopback clients as local', () => {
    expect(['127.0.0.1', '::1', '::ffff:127.0.0.1'].every(isLoopback)).toBe(true)
    expect(['192.168.1.20', '::ffff:10.0.0.5', '', undefined].some(isLoopback)).toBe(false)
  })

  it('serves the code-built screen, not the model, to a client from the network', async () => {
    const calls = []
    const base = await start({ env: LIVE_ENV, fetch: fakeProvider('x', calls), delayMs: 0, isLocal: () => false })
    const { res, events } = await ask(base, 'Is BTC leverage crowded?')
    expect(res.headers.get('x-mode')).toBe('replay')
    expect(events.at(-1).data).toMatchObject({ mode: 'replay', fallback: 'live_local_only' })
    expect(calls).toHaveLength(0)
  })

  it('rate limits each client', async () => {
    const base = await start({ env: {}, delayMs: 0, perMinute: 2 })
    await ask(base, 'a')
    await ask(base, 'b')
    expect((await ask(base, 'c')).res.status).toBe(429)
  })
})
