import './privateRenderer.js'
import React, { createContext, useContext } from 'react'
import { createLibrary, defineComponent, useTriggerAction } from '@openuidev/react-lang'
import {
  ASK_ACTIONS,
  DESCRIPTIONS,
  alertCardProps,
  cliLogLineProps,
  flowTileProps,
  noteProps,
  perpPanelProps,
  reportProps,
  tokenTableProps,
  walletProfileProps,
} from './spec.js'
import { Card, CardHeader, StatCard, TD, TR, Table, Tag } from '../components/UI.jsx'
import { fmt } from '../lib/api.js'

/*
 * React renderers for the OpenUI report spec (src/openui/spec.js). Generated programs carry ids only;
 * every component looks its figures up in AskFactsContext, which the ask route computed from the demo
 * fixtures. Components reuse the app's existing Card, StatCard, Table and Tag.
 */

export const AskFactsContext = createContext(null)
const useFacts = () => useContext(AskFactsContext)

/** Formatters shared with the existing tabs (fmt from src/lib/api.js) plus the briefing's ratio style. */
export const share = (ratio) => `${Math.round(ratio * 100)}%`
export const funding = (rate) => `${(rate * 100).toFixed(3)}%`
export const price = (n) => (n < 0.01 ? `$${n.toPrecision(2)}` : `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`)

const TAB_LABEL = { scanner: 'SM Scanner', wallet: 'Wallet Roaster', briefing: 'Alpha Briefing', cli: 'CLI Feed' }

function OpenButton({ tab, action }) {
  const trigger = useTriggerAction()
  if (!action) return null
  return (
    <button
      type="button"
      onClick={() => trigger('OpenTab', undefined, action)}
      style={{
        margin: '0 14px 12px', padding: '5px 10px', background: 'transparent',
        border: '1px solid var(--bd2)', color: 'var(--c)', fontFamily: 'var(--mono)',
        fontSize: 10, letterSpacing: 1, cursor: 'pointer', borderRadius: 2,
      }}
    >
      Open the {TAB_LABEL[tab]} tab
    </button>
  )
}

const block = (label, title, dot, children, extra) => (
  <section aria-label={label}>
    <Card>
      <CardHeader title={title} dotColor={dot}>
        <Tag type="vc">demo fixture</Tag>
      </CardHeader>
      {children}
      {extra}
    </Card>
  </section>
)

const Report = defineComponent({
  name: 'Report',
  description: DESCRIPTIONS.Report,
  props: reportProps,
  component: function ReportView({ props, renderNode }) {
    return (
      <section aria-label={props.title} style={{ display: 'grid', gap: 12 }}>
        <h3 style={{ fontFamily: 'var(--orb)', fontSize: 15, color: 'var(--g)', letterSpacing: 1.5, margin: 0 }}>{props.title}</h3>
        {renderNode(props.blocks)}
      </section>
    )
  },
})

const Note = defineComponent({
  name: 'Note',
  description: DESCRIPTIONS.Note,
  props: noteProps,
  component: function NoteView({ props }) {
    const warn = props.tone === 'warn'
    return (
      <p style={{
        margin: 0, padding: '10px 12px', fontSize: 11, lineHeight: 1.6, color: 'var(--t2)',
        borderLeft: `3px solid ${warn ? 'var(--a)' : 'var(--g2)'}`, background: 'var(--s1)',
      }}>
        <span aria-hidden style={{ color: warn ? 'var(--a)' : 'var(--g2)', marginRight: 8 }}>{warn ? '!' : 'i'}</span>
        {props.text}
      </p>
    )
  },
})

const FlowTile = defineComponent({
  name: 'FlowTile',
  description: DESCRIPTIONS.FlowTile,
  props: flowTileProps,
  component: function FlowTileView({ props }) {
    const f = useFacts()?.flows.find((x) => x.id === props.flowId)
    if (!f) return null
    return block(
      `Smart money net flow on ${f.chain}`,
      `SM net flow · ${f.chain} · ${f.timeframe}`,
      f.netFlowUsd >= 0 ? 'var(--g)' : 'var(--r)',
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8, padding: 12 }}>
        <StatCard label="Net flow" value={fmt.usd(f.netFlowUsd)} color={f.netFlowUsd >= 0 ? 'var(--g)' : 'var(--r)'} />
        <StatCard label="Inflow" value={fmt.usd(f.inflowUsd)} />
        <StatCard label="Outflow" value={fmt.usd(f.outflowUsd)} />
        <StatCard label="SM wallets active" value={f.smWalletsActive.toLocaleString('en-US')} />
      </div>,
      <OpenButton tab="scanner" action={props.onOpen} />,
    )
  },
})

const TokenTable = defineComponent({
  name: 'TokenTable',
  description: DESCRIPTIONS.TokenTable,
  props: tokenTableProps,
  component: function TokenTableView({ props }) {
    const s = useFacts()?.screener
    if (!s || s.id !== props.screenerId) return null
    return block(
      `Token screener on ${s.chain}`,
      `Token screener · ${s.chain}`,
      'var(--c)',
      <div style={{ overflowX: 'auto' }}>
        <Table headers={['Token', 'Price', '24h', 'SM score', 'Volume']}>
          {s.tokens.map((t) => (
            <TR key={t.symbol}>
              <TD><span style={{ color: 'var(--c)' }}>{t.symbol}</span></TD>
              <TD>{price(t.priceUsd)}</TD>
              <TD><span className={t.change24h >= 0 ? 'pos' : 'neg'}>{fmt.pct(t.change24h)}</span></TD>
              <TD>{t.smScore}</TD>
              <TD>{fmt.usd(t.volumeUsd)}</TD>
            </TR>
          ))}
        </Table>
      </div>,
      <OpenButton tab="scanner" action={props.onOpen} />,
    )
  },
})

const PerpPanel = defineComponent({
  name: 'PerpPanel',
  description: DESCRIPTIONS.PerpPanel,
  props: perpPanelProps,
  component: function PerpPanelView({ props }) {
    const all = useFacts()?.perps ?? []
    const perps = props.perpIds.map((id) => all.find((p) => p.id === id)).filter(Boolean)
    if (!perps.length) return null
    return block(
      'Perpetual positioning',
      `Perp positioning · ${perps[0].exchange}`,
      'var(--a)',
      <div style={{ overflowX: 'auto' }}>
        <Table headers={['Market', 'Open interest', 'Funding', 'Long share', 'Price', '']}>
          {perps.map((p) => (
            <TR key={p.id}>
              <TD><span style={{ color: 'var(--c)' }}>{p.symbol}-PERP</span></TD>
              <TD>{fmt.usd(p.openInterestUsd)}</TD>
              <TD>{funding(p.fundingRate)}</TD>
              <TD>{share(p.longRatio)}</TD>
              <TD>{price(p.price)}</TD>
              <TD>{p.crowdedLong ? <Tag type="degen">crowded longs</Tag> : <Tag type="sm">balanced</Tag>}</TD>
            </TR>
          ))}
        </Table>
      </div>,
      <OpenButton tab="briefing" action={props.onOpen} />,
    )
  },
})

const WalletProfile = defineComponent({
  name: 'WalletProfile',
  description: DESCRIPTIONS.WalletProfile,
  props: walletProfileProps,
  component: function WalletProfileView({ props }) {
    const w = useFacts()?.wallet
    if (!w || w.id !== props.walletId) return null
    return block(
      'Demo wallet profile',
      `Wallet profile · ${w.address}`,
      'var(--p)',
      <div style={{ padding: 12, display: 'grid', gap: 10 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {w.labels.map((l) => <Tag key={l} type="fund">{l}</Tag>)}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8 }}>
          <StatCard label="Portfolio value" value={fmt.usd(w.balanceUsd)} color="var(--g)" />
          <StatCard label="30d PnL" value={fmt.usd(w.pnl30d)} color={w.pnl30d >= 0 ? 'var(--g)' : 'var(--r)'} />
          <StatCard label="Win rate" value={share(w.winRate)} color="var(--a)" />
          <StatCard label="Total trades" value={w.totalTrades.toLocaleString('en-US')} />
        </div>
        <div style={{ fontSize: 10, color: 'var(--tm)' }}>
          Top holdings: {w.topTokens.map((t) => `${t.symbol} ${fmt.usd(t.valueUsd)}`).join(' · ')}
        </div>
      </div>,
      <OpenButton tab="wallet" action={props.onOpen} />,
    )
  },
})

function alertText(a) {
  if (a.kind === 'crowded_long') {
    return `${a.subject} perps: ${share(a.longRatio)} of open interest is long and longs pay ${funding(a.fundingRate)} funding.`
  }
  return `${a.subject} on ${a.chain}: smart money net outflow of ${fmt.usd(a.netFlowUsd)} across ${a.smWallets} wallets.`
}

const AlertCard = defineComponent({
  name: 'AlertCard',
  description: DESCRIPTIONS.AlertCard,
  props: alertCardProps,
  component: function AlertCardView({ props }) {
    const a = useFacts()?.alerts.find((x) => x.id === props.alertId)
    if (!a) return null
    const title = a.kind === 'crowded_long' ? 'Crowded longs' : 'Smart money outflow'
    return (
      <section aria-label="Alert" style={{
        border: '1px solid var(--r)', background: 'rgba(255,51,85,0.06)', padding: '10px 12px', borderRadius: 2,
      }}>
        <div style={{ fontFamily: 'var(--mono)', fontSize: 10, letterSpacing: 1.5, color: 'var(--r)', marginBottom: 4 }}>
          ⚠ {title.toUpperCase()} · RAISED BY CODE FROM DEMO DATA
        </div>
        <div style={{ fontSize: 11, color: 'var(--t2)' }}>{alertText(a)}</div>
      </section>
    )
  },
})

const CliLogLine = defineComponent({
  name: 'CliLogLine',
  description: DESCRIPTIONS.CliLogLine,
  props: cliLogLineProps,
  component: function CliLogLineView({ props }) {
    const c = useFacts()?.cli.find((x) => x.id === props.cliId)
    if (!c) return null
    return (
      <section aria-label="Nansen CLI source" style={{ background: 'var(--g4)', border: '1px solid var(--g3)', borderRadius: 2 }}>
        <div style={{ padding: '8px 12px', fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--t2)', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ color: 'var(--g)' }}>&gt;_</span>
          <code>{c.command}</code>
          <Tag type="vc">demo fixture</Tag>
        </div>
        <OpenButton tab="cli" action={props.onOpen} />
      </section>
    )
  },
})

export const askLibrary = createLibrary({
  root: 'Report',
  components: [Report, Note, FlowTile, TokenTable, PerpPanel, WalletProfile, AlertCard, CliLogLine],
  actions: ASK_ACTIONS,
})
