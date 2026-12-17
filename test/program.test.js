import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildAskFacts } from '../src/openui/facts.js'
import {
  classifyIntent,
  extractProgram,
  modelInput,
  replayProgram,
  scrubQuestion,
  systemPrompt,
  validateProgram,
} from '../src/openui/program.js'

const facts = buildAskFacts()
const recorded = (name) => readFileSync(new URL(`../fixtures/replay/${name}.oui`, import.meta.url), 'utf8')

describe('intent and replay programs', () => {
  it('maps the three demo questions to three different screens', () => {
    expect(classifyIntent('Morning brief for ETH, SOL and Base')).toBe('brief')
    expect(classifyIntent('Is BTC leverage crowded?')).toBe('leverage')
    expect(classifyIntent('Profile this wallet')).toBe('wallet')
    expect(classifyIntent('hello')).toBe('overview')
  })

  it.each(['brief', 'leverage', 'wallet', 'tokens', 'overview'])('the %s replay program passes the validator', (intent) => {
    const program = replayProgram(intent, facts, 'Morning brief for ETH, SOL and Base')
    expect(validateProgram(program, facts)).toEqual({ ok: true, errors: [] })
  })

  it('picks components from the question, not one fixed layout', () => {
    const brief = replayProgram('brief', facts, 'Morning brief for ETH, SOL and Base')
    const lev = replayProgram('leverage', facts, 'Is BTC leverage crowded?')
    const wallet = replayProgram('wallet', facts, 'Profile this wallet')
    expect(brief).toContain('FlowTile("flow-base"')
    expect(lev).toContain('PerpPanel(["perp-BTC"]')
    expect(lev).not.toContain('perp-ETH')
    expect(wallet).toContain('WalletProfile("wallet-demo"')
    expect(new Set([brief, lev, wallet]).size).toBe(3)
  })

  it('carries ids only: no figures from the facts appear in a program', () => {
    for (const intent of ['brief', 'leverage', 'wallet']) {
      expect(replayProgram(intent, facts, 'x')).not.toMatch(/\d{3,}|\$/)
    }
  })
})

describe('validator', () => {
  it('accepts a recorded model program built from the facts', () => {
    expect(validateProgram(recorded('leverage-btc'), facts).ok).toBe(true)
  })

  it('rejects an unknown id', () => {
    const r = validateProgram(recorded('bad-unknown-id'), facts)
    expect(r.ok).toBe(false)
    expect(r.errors).toContain('perpIds references an unknown id')
  })

  it('rejects a swap action and any action outside the allowed tab', () => {
    expect(validateProgram(recorded('bad-trade-action'), facts).ok).toBe(false)
    const wrongTab = 'root = Report("Wallet", [w])\nw = WalletProfile("wallet-demo", @OpenTab("cli"))'
    expect(validateProgram(wrongTab, facts).errors).toContain('action OpenTab must open the wallet tab here')
  })

  it('rejects digits, links and trade advice in model text', () => {
    const digits = 'root = Report("BTC funding at four bps", [n])\nn = Note("Funding is 0.42 percent.")'
    const link = 'root = Report("See more", [n])\nn = Note("Read https://example.com now.")'
    const advice = 'root = Report("BTC", [n])\nn = Note("Buy the dip and go long.")'
    expect(validateProgram(digits, facts).errors).toContain('note text must not contain digits')
    expect(validateProgram(link, facts).errors).toContain('note text contains a link or markup')
    expect(validateProgram(advice, facts).errors).toContain('note text reads as trade advice')
  })

  it('rejects oversize programs, queries, mutations and state', () => {
    expect(validateProgram('x'.repeat(12_001), facts).ok).toBe(false)
    const query = 'root = Report("Flows", [f])\nf = FlowTile("flow-base")\ndata = Query("nansen", {})'
    expect(validateProgram(query, facts).ok).toBe(false)
  })

  it('rejects the same block twice', () => {
    const dup = 'root = Report("Flows", [a, b])\na = FlowTile("flow-base")\nb = FlowTile("flow-base")'
    expect(validateProgram(dup, facts).errors).toContain('FlowTile shows the same id twice')
  })
})

describe('validator hardening', () => {
  it.each([
    'Accumulate and long it.',
    'Consider shorting ETH here.',
    'Load up on SOL.',
    'Add exposure before the move.',
    'Time to dump BONK.',
    'Set a price target and take profits.',
  ])('rejects trade advice: %s', (text) => {
    const program = `root = Report("Brief", [n])\nn = Note(${JSON.stringify(text)})`
    expect(validateProgram(program, facts).errors).toContain('note text reads as trade advice')
  })

  it('rejects the same perp in two panels', () => {
    const p = 'root = Report("Perps", [a, b])\na = PerpPanel(["perp-BTC"])\nb = PerpPanel(["perp-BTC", "perp-ETH"])'
    expect(validateProgram(p, facts).errors).toContain('PerpPanel shows the same id twice')
  })

  it('rejects an action hidden in a list and a second Report', () => {
    const hidden = 'root = Report("Perps", [a])\na = PerpPanel(["perp-BTC"], [@OpenTab("briefing")])'
    expect(validateProgram(hidden, facts).ok).toBe(false)
    const nested = 'root = Report("Outer", [inner])\ninner = Report("Inner", [n])\nn = Note("Hello there.")'
    expect(validateProgram(nested, facts).ok).toBe(false)
  })

  it('rejects digits in other scripts', () => {
    const p = 'root = Report("Funding at ٤ bps", [n])\nn = Note("Hello there.")'
    expect(validateProgram(p, facts).errors).toContain('title text must not contain digits')
  })
})

describe('model input', () => {
  it('fences the question as untrusted and strips wallet addresses, ENS names and emails', () => {
    const q = 'Profile 0x3f4a9b2c3f4a9b2c3f4a9b2c3f4a9b2c3f4a9b2c and vitalik.eth, mail me at a@b.co <script>'
    expect(scrubQuestion(q)).not.toMatch(/0x3f4a|vitalik\.eth|a@b\.co|<script>/)
    const input = modelInput(q, 'wallet', facts)
    expect(input.startsWith('<untrusted>')).toBe(true)
    expect(input).not.toContain('0x3f4a')
  })

  it.each([
    ['upper-case hex', 'Profile 0X3F4A9B2C3F4A9B2C3F4A9B2C3F4A9B2C3F4A9B2C', '3F4A9B2C'],
    ['bare hex key', 'my key is 4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318', '4c0883a6'],
    ['sub-name', 'Profile foo.base.eth please', 'foo.'],
    ['sol name', 'Profile toly.sol please', 'toly'],
    ['unicode name', 'Profile café.eth please', 'café'],
    ['decomposed name', 'Profile cafe\u0301.eth please', 'cafe'],
    ['emoji name', 'Profile 🚀.eth please', '🚀'],
    ['name before Japanese', 'toly.solのウォレット', 'toly'],
  ])('scrubs %s', (_kind, q, leak) => {
    expect(scrubQuestion(q)).not.toContain(leak)
  })

  it('keeps the plain demo questions readable', () => {
    expect(scrubQuestion('Morning brief for ETH, SOL and Base')).toBe('Morning brief for ETH, SOL and Base')
  })

  it('sends references only, never amounts or the wallet address', () => {
    const input = modelInput('Morning brief', 'brief', facts)
    expect(input).toContain('flow-ethereum')
    expect(input).not.toContain(String(facts.flows[0].netFlowUsd))
    expect(input).not.toContain(facts.wallet.address)
  })

  it('builds a prompt that forbids chat and URL actions and names the one navigation action', () => {
    const prompt = systemPrompt()
    expect(prompt).toContain('@OpenTab')
    expect(prompt).toMatch(/Never use @ToAssistant or @OpenUrl/)
    expect(prompt).toMatch(/trade advice/)
  })

  it('extracts a fenced program', () => {
    expect(extractProgram('```openui\nroot = X()\n```')).toBe('root = X()')
  })
})
