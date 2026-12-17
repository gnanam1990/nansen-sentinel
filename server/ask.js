import { createHash } from 'node:crypto'
import { z } from 'zod'
import { buildAskFacts } from '../src/openui/facts.js'
import { classifyIntent, extractProgram, modelInput, replayProgram, systemPrompt, validateProgram } from '../src/openui/program.js'
import { streamCompletion } from './live.js'

/*
 * POST /api/ask — the OPENUI REPORT tab. Streams server-sent events:
 *   facts  { facts, digest, mode }   every figure the report may show, computed by code from demo fixtures
 *   delta  { text }                  pieces of the OpenUI Lang program as they arrive
 *   done   { mode, intent, program, fallback?, errors? }   the validated program to render
 * Live mode (ASK_MODE=live with THESYS_API_KEY and MODEL_NAME) asks the model to pick and order
 * components. Replay mode (the default, no key) streams the code-built program. A provider failure or
 * an invalid program falls back to the code-built program, labelled with the reason.
 */

const AskBody = z.object({ question: z.string().trim().min(1).max(500) })
const MINUTE_MS = 60_000
const DEFAULT_PER_MINUTE = 20
const DEFAULT_DELAY_MS = 60
const DEFAULT_TIMEOUT_MS = 20_000
const DEFAULT_BASE_URL = 'https://api.thesys.dev/v1'
const DEFAULT_LIVE_DAILY_CAP = 200
const DAY_MS = 24 * 60 * MINUTE_MS
/** Browser origins allowed to call the route: the Vite dev server. Requests with no Origin (curl, tests) pass. */
const DEFAULT_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173']

const digestOf = (facts) => createHash('sha256').update(JSON.stringify(facts)).digest('hex')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Splits a program into lines (newlines kept) so the screen streams in statement by statement. */
const pieces = (program) => program.split(/(?<=\n)/)

function rateLimiter(perMinute) {
  const hits = new Map()
  return (key) => {
    const now = Date.now()
    // Drop clients with no recent hits so the map cannot grow without bound.
    for (const [k, times] of hits) if (now - times[times.length - 1] >= MINUTE_MS) hits.delete(k)
    const recent = (hits.get(key) ?? []).filter((t) => now - t < MINUTE_MS)
    if (recent.length >= perMinute) return false
    hits.set(key, [...recent, now])
    return true
  }
}

/** True for a client on this machine (the Vite proxy, curl). Live mode serves only these. */
export function isLoopback(address) {
  return typeof address === 'string' && /^(127\.\d+\.\d+\.\d+|::1|::ffff:127\.\d+\.\d+\.\d+)$/.test(address)
}

/** A global cap on live model calls per day, so an open tab or a loop cannot run up the bill. */
function dailyCap(max) {
  let windowStart = Date.now()
  let used = 0
  return () => {
    if (Date.now() - windowStart >= DAY_MS) {
      windowStart = Date.now()
      used = 0
    }
    if (used >= max) return false
    used += 1
    return true
  }
}

/** Reads the route settings from the environment. Live mode needs an explicit opt-in and a key. */
export function askConfig(env) {
  const live = env.ASK_MODE === 'live' && !!env.THESYS_API_KEY && !!env.MODEL_NAME
  return {
    live,
    baseUrl: env.MODEL_BASE_URL || DEFAULT_BASE_URL,
    model: env.MODEL_NAME ?? '',
    apiKey: env.THESYS_API_KEY ?? '',
    timeoutMs: Number(env.MODEL_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS,
    liveDailyCap: Number(env.ASK_LIVE_DAILY_CAP) || DEFAULT_LIVE_DAILY_CAP,
    origins: env.ASK_ALLOWED_ORIGINS ? env.ASK_ALLOWED_ORIGINS.split(',').map((o) => o.trim()) : DEFAULT_ORIGINS,
  }
}

function sse(res, event, data) {
  if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
}

async function streamReplay(res, program, delayMs, gone) {
  for (const text of pieces(program)) {
    if (gone()) return
    sse(res, 'delta', { text })
    if (delayMs > 0) await sleep(delayMs)
  }
}

/** Streams the model's pieces through, then validates the whole program against the facts. */
async function streamLive(res, cfg, fetchImpl, question, intent, facts, signal) {
  const fallback = replayProgram(intent, facts, question)
  let text = ''
  try {
    const live = streamCompletion(
      { ...cfg, fetch: fetchImpl, signal },
      systemPrompt(),
      modelInput(question, intent, facts),
    )
    for await (const piece of live) {
      if (signal.aborted) break
      text += piece
      sse(res, 'delta', { text: piece })
    }
  } catch (e) {
    // The user left: nobody will read a fallback, and this is not a provider failure.
    if (signal.aborted) return { mode: 'replay', intent, program: fallback, fallback: 'provider_unavailable' }
    console.error('[ask] provider failed:', e instanceof Error ? e.message : 'unknown')
    return { mode: 'replay', intent, program: fallback, fallback: 'provider_unavailable' }
  }
  const program = extractProgram(text)
  const check = validateProgram(program, facts)
  return check.ok
    ? { mode: 'live', intent, program }
    : { mode: 'replay', intent, program: fallback, fallback: 'invalid_output', errors: [...check.errors] }
}

/**
 * Mounts POST /api/ask on an Express app. Options: env (defaults to process.env), fetch (the provider
 * fetch; tests pass a fake), delayMs (replay pacing), perMinute (questions per client per minute).
 */
export function mountAsk(app, options = {}) {
  const cfg = askConfig(options.env ?? process.env)
  const fetchImpl = options.fetch ?? fetch
  const delayMs = options.delayMs ?? DEFAULT_DELAY_MS
  const allow = rateLimiter(options.perMinute ?? DEFAULT_PER_MINUTE)
  const liveBudget = dailyCap(cfg.liveDailyCap)
  // The server listens on every interface, so a key-spending call is kept to clients on this machine.
  const isLocal = options.isLocal ?? ((req) => isLoopback(req.socket.remoteAddress))

  app.post('/api/ask', async (req, res) => {
    // The app allows every origin for its other routes; this one can spend a model key, so it does not.
    const origin = req.get('origin')
    if (origin && !cfg.origins.includes(origin)) return res.status(403).json({ error: 'origin_not_allowed' })
    const body = AskBody.safeParse(req.body ?? {})
    if (!body.success) return res.status(400).json({ error: 'bad_question', hint: 'Ask a question of 1 to 500 characters.' })
    if (!allow(req.ip ?? 'local')) return res.status(429).json({ error: 'rate_limited', hint: 'Too many questions. Wait a minute.' })

    const question = body.data.question
    const facts = buildAskFacts()
    const intent = classifyIntent(question)
    const digest = digestOf(facts)
    // Live only when configured and inside today's budget; otherwise the code-built screen, labelled.
    const local = isLocal(req)
    const useLive = cfg.live && local && liveBudget()
    const mode = useLive ? 'live' : 'replay'

    res.status(200)
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Facts-Digest', digest)
    res.setHeader('X-Mode', mode)
    res.flushHeaders?.()

    const upstream = new AbortController()
    res.on('close', () => upstream.abort())
    const gone = () => upstream.signal.aborted

    try {
      sse(res, 'facts', { facts, digest, mode })
      let done
      if (useLive) {
        done = await streamLive(res, cfg, fetchImpl, question, intent, facts, upstream.signal)
      } else {
        done = { mode: 'replay', intent, program: replayProgram(intent, facts, question) }
        if (cfg.live) done.fallback = local ? 'live_cap_reached' : 'live_local_only'
        await streamReplay(res, done.program, delayMs, gone)
      }
      if (!gone()) sse(res, 'done', done)
    } catch (e) {
      console.error('[ask] failed:', e instanceof Error ? e.message : 'unknown')
    } finally {
      res.end()
    }
  })
}
