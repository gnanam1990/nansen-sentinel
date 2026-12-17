import { describe, expect, it } from 'vitest'
import {
  COMPONENT_NAMES,
  alertCardProps,
  askSpec,
  cliLogLineProps,
  flowTileProps,
  noteProps,
  perpPanelProps,
  tokenTableProps,
  walletProfileProps,
} from '../src/openui/spec.js'

// Spec test: each component's zod schema parses a valid fixture and rejects a bad one.
const CASES = [
  ['FlowTile', flowTileProps, { flowId: 'flow-ethereum' }, { flowId: 42 }],
  ['TokenTable', tokenTableProps, { screenerId: 'screener-solana' }, {}],
  ['PerpPanel', perpPanelProps, { perpIds: ['perp-BTC'] }, { perpIds: 'perp-BTC' }],
  ['WalletProfile', walletProfileProps, { walletId: 'wallet-demo' }, { walletId: null }],
  ['AlertCard', alertCardProps, { alertId: 'alert-crowded-BTC' }, { alertId: ['a'] }],
  ['CliLogLine', cliLogLineProps, { cliId: 'cli-perp-BTC' }, {}],
  ['Note', noteProps, { text: 'Demo data only.', tone: 'warn' }, { text: 'x', tone: 'shout' }],
]

describe('openui spec', () => {
  it.each(CASES)('%s accepts a valid fixture and rejects a bad one', (_name, schema, good, bad) => {
    expect(schema.safeParse(good).success).toBe(true)
    expect(schema.safeParse(bad).success).toBe(false)
  })

  it('lists the card components with Report as the root', () => {
    expect(COMPONENT_NAMES).toEqual(
      expect.arrayContaining(['Report', 'FlowTile', 'TokenTable', 'PerpPanel', 'WalletProfile', 'AlertCard', 'CliLogLine']),
    )
    expect(askSpec.root).toBe('Report')
  })

  it('offers no money, swap, sign or post action in the prompt', () => {
    const prompt = askSpec.prompt({ preamble: 'test' })
    expect(prompt).toContain('OpenTab')
    expect(prompt).not.toMatch(/@(Swap|Trade|Buy|Sell|Sign|Send|Post)\b/)
  })
})
