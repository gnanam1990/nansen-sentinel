import { action, createLibrary, defineAction, defineComponent } from '@openuidev/lang-core'
import { z } from 'zod'

/*
 * The "OpenUI report" vocabulary without renderers. The ask route (prompt, parser, validator) and the
 * browser (React renderers in src/openui/library.jsx) both import this one file, so the model, the
 * validator and the screen share one contract.
 *
 * Generated programs carry references only (a flow id, a perp id, the demo wallet id). Every figure is
 * looked up by the host from facts that existing code computed from the demo fixtures. No action trades,
 * swaps, signs or sends anything: the one action only switches to a fixed tab that already exists.
 */

/** Tabs a generated screen may open. They are existing read-only screens of the app. */
export const OPEN_TABS = ['scanner', 'wallet', 'briefing', 'cli']

export const openTabAction = defineAction({
  name: 'OpenTab',
  description: 'Switch to one fixed tab of the app. Never trades, swaps, signs or sends anything.',
  params: z.object({ tab: z.enum(OPEN_TABS).describe('scanner, wallet, briefing or cli') }),
})

export const ASK_ACTIONS = [openTabAction]
export const ACTION_NAMES = ['OpenTab']

/** Which tab each component may open. A component that is not listed takes no action. */
export const ACTION_TABS = {
  FlowTile: 'scanner',
  TokenTable: 'scanner',
  PerpPanel: 'briefing',
  WalletProfile: 'wallet',
  CliLogLine: 'cli',
}

export const NOTE_TONES = ['info', 'warn']
export const MAX_NOTE_CHARS = 160
export const MAX_TITLE_CHARS = 80
export const MAX_BLOCKS = 8

export const noteProps = z.object({
  text: z.string().describe('One plain sentence, at most 160 characters, no digits, amounts, links or trade advice'),
  tone: z.enum(NOTE_TONES).optional().describe('info or warn'),
})

export const flowTileProps = z.object({
  flowId: z.string().describe('A smart money net flow reference from the request'),
  onOpen: action().optional().describe('@OpenTab("scanner")'),
})

export const tokenTableProps = z.object({
  screenerId: z.string().describe('The token screener reference from the request'),
  onOpen: action().optional().describe('@OpenTab("scanner")'),
})

export const perpPanelProps = z.object({
  perpIds: z.array(z.string()).describe('Perpetual market references from the request, most relevant first'),
  onOpen: action().optional().describe('@OpenTab("briefing")'),
})

export const walletProfileProps = z.object({
  walletId: z.string().describe('The demo wallet reference from the request'),
  onOpen: action().optional().describe('@OpenTab("wallet")'),
})

export const alertCardProps = z.object({
  alertId: z.string().describe('An alert reference from the request'),
})

export const cliLogLineProps = z.object({
  cliId: z.string().describe('A Nansen CLI command reference from the request'),
  onOpen: action().optional().describe('@OpenTab("cli")'),
})

export const DESCRIPTIONS = {
  Report: 'The single root of a report. Holds one to eight blocks, the most useful one first.',
  Note: 'One short plain sentence of context. Never repeats figures and never gives trade advice.',
  FlowTile: 'Smart money net flow for one chain over the last day. The host supplies every amount.',
  TokenTable: 'Token screener rows with price, change and smart money score. The host supplies every figure.',
  PerpPanel: 'Perpetual futures positioning: open interest, funding and long share. The host supplies every figure.',
  WalletProfile: 'Profile of the demo wallet: value, profit and loss, win rate and labels. The host supplies every figure.',
  AlertCard: 'One alert that code raised from the facts, such as crowded longs or smart money outflow.',
  CliLogLine: 'The Nansen CLI command behind a fact, so the reader can trace where it came from.',
}

export const COMPONENT_NAMES = Object.keys(DESCRIPTIONS)

const spec = (name, props) => defineComponent({ name, description: DESCRIPTIONS[name], props, component: null })

const NoteSpec = spec('Note', noteProps)
const FlowTileSpec = spec('FlowTile', flowTileProps)
const TokenTableSpec = spec('TokenTable', tokenTableProps)
const PerpPanelSpec = spec('PerpPanel', perpPanelProps)
const WalletProfileSpec = spec('WalletProfile', walletProfileProps)
const AlertCardSpec = spec('AlertCard', alertCardProps)
const CliLogLineSpec = spec('CliLogLine', cliLogLineProps)

export const reportProps = z.object({
  title: z.string().describe('A short heading that answers the question, no digits, amounts or advice'),
  blocks: z
    .array(
      z.union([
        NoteSpec.ref,
        FlowTileSpec.ref,
        TokenTableSpec.ref,
        PerpPanelSpec.ref,
        WalletProfileSpec.ref,
        AlertCardSpec.ref,
        CliLogLineSpec.ref,
      ]),
    )
    .describe('One to eight blocks in reading order, the most useful first'),
})

const ReportSpec = spec('Report', reportProps)

/** Renderer-free library: prompt generation and the JSON schema for the parser. */
export const askSpec = createLibrary({
  root: 'Report',
  components: [ReportSpec, NoteSpec, FlowTileSpec, TokenTableSpec, PerpPanelSpec, WalletProfileSpec, AlertCardSpec, CliLogLineSpec],
  actions: ASK_ACTIONS,
})
