import '../openui/privateRenderer.js'
import React, { useEffect, useRef, useState } from 'react'
import { Renderer } from '@openuidev/react-lang'
import { AskFactsContext, askLibrary } from '../openui/library.jsx'
import { askStream, AskError } from '../openui/askStream.js'
import { OPEN_TABS } from '../openui/spec.js'

/** The three demo questions from the build card; any other question works too. */
export const ASK_SUGGESTIONS = ['Morning brief for ETH, SOL and Base', 'Is BTC leverage crowded?', 'Profile this wallet']

const FALLBACK_LABEL = {
  provider_unavailable: 'model unavailable',
  invalid_output: 'model output rejected',
  live_cap_reached: 'daily model limit reached',
  live_local_only: 'live mode is for this computer only',
}

/** Strips a code fence the model may open with, so the streaming preview can still parse. */
const unfence = (text) => text.replace(/^\s*```[^\n]*\n?/, '').replace(/```\s*$/, '')

function modeLabel(done) {
  if (!done) return 'Streaming…'
  if (done.mode === 'live') return 'Generated live · every figure from demo fixtures'
  const why = done.fallback ? ` (${FALLBACK_LABEL[done.fallback]})` : ' · no model'
  return `Replay layout${why} · every figure from demo fixtures`
}

/** Narrows a renderer event to OpenTab with a known tab; anything else is dropped. */
function toTab(event) {
  const tab = event?.params?.tab
  return event?.type === 'OpenTab' && OPEN_TABS.includes(tab) ? tab : null
}

function DemoBanner() {
  return (
    <div role="note" style={{
      border: '1px solid var(--a)', background: 'rgba(255,183,0,0.08)', color: 'var(--a)',
      padding: '8px 12px', fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: 1, borderRadius: 2,
    }}>
      ▲ DEMO DATA — every figure comes from Sentinel's built-in demo fixtures, not live Nansen data. Read-only. Not trade advice.
    </div>
  )
}

const chip = {
  padding: '5px 10px', background: 'transparent', border: '1px solid var(--bd2)', color: 'var(--t2)',
  fontFamily: 'var(--mono)', fontSize: 10, cursor: 'pointer', borderRadius: 2,
}

export default function OpenUIReport({ onNavigate, askUrl = '/api/ask' }) {
  const [question, setQuestion] = useState('')
  const [asked, setAsked] = useState(null)
  const [facts, setFacts] = useState(null)
  const [mode, setMode] = useState(null)
  const [preview, setPreview] = useState('')
  const [done, setDone] = useState(null)
  const [error, setError] = useState(null)
  const abort = useRef(null)

  useEffect(() => () => abort.current?.abort(), [])

  async function ask(q) {
    const text = q.trim()
    if (!text) return
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    setAsked(text); setFacts(null); setMode(null); setPreview(''); setDone(null); setError(null)
    let gotDone = false
    try {
      await askStream(askUrl, text, (e) => {
        if (controller.signal.aborted) return
        if (e.event === 'facts') { setFacts(e.data.facts); setMode(e.data.mode) }
        else if (e.event === 'delta') setPreview((p) => p + e.data.text)
        else { gotDone = true; setDone(e.data) }
      }, controller.signal)
      // A stream that closes without its final event must not hang the tab.
      if (!gotDone && !controller.signal.aborted) setError('The report was cut off. Try again.')
    } catch (e) {
      // A reset after the final event must not hide a report that already arrived.
      if (controller.signal.aborted || gotDone) return
      setError(e instanceof AskError && e.status === 429
        ? 'Too many questions. Wait a minute and ask again.'
        : 'Could not reach the Sentinel server. Is `npm run dev` running?')
    }
  }

  function onAction(event) {
    // Actions work only on the final, validated program, and they only switch tabs.
    const tab = done ? toTab(event) : null
    if (tab) onNavigate(tab)
  }

  const streaming = asked !== null && done === null && error === null
  // Live deltas are unvalidated model text, so only replay (code-built) deltas render before done.
  const program = done ? done.program : mode === 'replay' ? unfence(preview) : ''

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <DemoBanner />
      <div style={{ fontSize: 10, color: 'var(--tm)' }}>
        OPENUI REPORT · ask a question, OpenUI picks and orders the panels, Sentinel's code supplies every number.
      </div>
      <form
        onSubmit={(e) => { e.preventDefault(); void ask(question) }}
        style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}
      >
        <label htmlFor="openui-question" style={{ position: 'absolute', left: -9999 }}>Ask Sentinel</label>
        <input
          id="openui-question"
          value={question}
          maxLength={500}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about smart money flows, leverage or the demo wallet"
          style={{
            flex: 1, minWidth: 240, height: 34, padding: '0 10px', background: 'var(--s1)',
            border: '1px solid var(--bd2)', color: 'var(--t2)', fontFamily: 'var(--mono)', fontSize: 11, borderRadius: 2,
          }}
        />
        <button type="submit" disabled={!question.trim() || streaming} style={{
          ...chip, height: 34, background: 'var(--g)', color: '#000', fontWeight: 700, border: '1px solid var(--g)',
          opacity: !question.trim() || streaming ? 0.6 : 1,
        }}>
          ASK
        </button>
      </form>
      <div aria-label="Example questions" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {ASK_SUGGESTIONS.map((s) => (
          <button key={s} type="button" style={chip} disabled={streaming} onClick={() => { setQuestion(s); void ask(s) }}>
            {s}
          </button>
        ))}
      </div>
      {error && <p role="alert" style={{ color: 'var(--r)', fontSize: 11, margin: 0 }}>{error}</p>}
      {asked && !error && (
        <div aria-live="polite" aria-busy={streaming} style={{ display: 'grid', gap: 10 }}>
          <div style={{ fontSize: 10, color: 'var(--tm)', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <span>You asked: “{asked}”</span>
            <span style={{ color: done?.mode === 'live' ? 'var(--g)' : 'var(--a)' }}>{modeLabel(done)}</span>
          </div>
          <div data-testid="ask-answer">
            <AskFactsContext.Provider value={facts}>
              {streaming && !program && <p style={{ fontSize: 11, color: 'var(--tm)' }}>Building the report…</p>}
              {facts && program && (
                <Renderer response={program} library={askLibrary} isStreaming={streaming} onAction={onAction} />
              )}
            </AskFactsContext.Provider>
          </div>
          {done && (
            <details style={{ fontSize: 10, color: 'var(--tm)' }}>
              <summary style={{ cursor: 'pointer' }}>View OpenUI Lang</summary>
              <pre style={{ whiteSpace: 'pre-wrap', background: 'var(--s1)', padding: 10, marginTop: 6 }}>{done.program}</pre>
            </details>
          )}
        </div>
      )}
    </div>
  )
}
