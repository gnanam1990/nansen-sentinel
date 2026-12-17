import { getMockData } from '../lib/nansenApi.js'

/*
 * The Query tools for the OpenUI report. Each is a thin call into the existing demo fixtures
 * (getMockData in src/lib/nansenApi.js, the same data every tab shows in Demo Mode) and returns plain
 * JSON with an id. Code computes every number and every alert here; the model only sees the ids.
 *
 * These tools never call the paid Nansen API and never read a key. The report is demo data, always.
 */

export const DEMO_WALLET = '0x3f4a...9b2c' // a "Smart Money" wallet from the sm-holdings fixture
export const BRIEF_CHAINS = ['ethereum', 'solana', 'base']
export const PERP_SYMBOLS = ['BTC', 'ETH', 'SOL']
export const SCREENER_CHAIN = 'solana'

/** A perp counts as crowded long when most open interest is long and longs pay funding. */
export const CROWDED_LONG_RATIO = 0.6
const MAX_OUTFLOW_ALERTS = 2

const data = (command, params) => getMockData(command, params).data

export function smNetflow(chain) {
  const d = data('sm-netflow', { chain, timeframe: '24h' })
  return {
    id: `flow-${chain}`,
    chain,
    timeframe: d.timeframe,
    netFlowUsd: d.net_flow_usd,
    inflowUsd: d.inflow_usd,
    outflowUsd: d.outflow_usd,
    smWalletsActive: d.sm_wallets_active,
    tokens: d.tokens.map((t) => ({ symbol: t.symbol, netFlowUsd: t.net_flow_usd, smWallets: t.sm_wallets })),
    command: `nansen research sm netflow --chain ${chain} --timeframe 24h`,
  }
}

export function tokenScreener(chain) {
  const d = data('token-screener', { chain })
  return {
    id: `screener-${chain}`,
    chain,
    tokens: d.tokens.map((t) => ({
      symbol: t.symbol,
      priceUsd: t.price_usd,
      change24h: t.change_24h,
      smScore: t.sm_score,
      volumeUsd: t.volume_usd,
    })),
    command: `nansen research token screener --chain ${chain} --limit 10`,
  }
}

export function perp(symbol) {
  const d = data('perp', { symbol })
  return {
    id: `perp-${symbol}`,
    symbol,
    exchange: d.exchange,
    openInterestUsd: d.open_interest_usd,
    fundingRate: d.funding_rate,
    longRatio: d.long_ratio,
    shortRatio: d.short_ratio,
    volume24hUsd: d.volume_24h,
    price: d.price,
    crowdedLong: d.long_ratio >= CROWDED_LONG_RATIO && d.funding_rate > 0,
    command: `nansen research perp --symbol ${symbol}`,
  }
}

export function walletProfile(address) {
  const bal = data('profiler-balance', { address })
  const pnl = data('profiler-pnl', { address })
  const tags = data('profiler-tags', { address })
  return {
    id: 'wallet-demo',
    address,
    balanceUsd: bal.balance_usd,
    tokenCount: bal.token_count,
    chainCount: bal.chain_count,
    topTokens: bal.top_tokens.map((t) => ({ symbol: t.symbol, valueUsd: t.value_usd, pct: t.pct })),
    pnl30d: pnl.pnl_30d,
    pnlAllTime: pnl.pnl_all_time,
    winRate: pnl.win_rate,
    totalTrades: pnl.total_trades,
    avgHoldDays: pnl.avg_hold_days,
    labels: tags.labels,
    riskScore: tags.risk_score,
    command: `nansen research profiler balance --address ${address}`,
  }
}

/** Alerts raised by code from the facts. The model can only point at them. */
function alertsFrom(flows, perps) {
  const crowded = perps
    .filter((p) => p.crowdedLong)
    .map((p) => ({
      id: `alert-crowded-${p.symbol}`,
      kind: 'crowded_long',
      subject: p.symbol,
      perpId: p.id,
      longRatio: p.longRatio,
      fundingRate: p.fundingRate,
    }))
  const sol = flows.find((f) => f.chain === SCREENER_CHAIN)
  const outflows = (sol?.tokens ?? [])
    .filter((t) => t.netFlowUsd < 0)
    .sort((a, b) => a.netFlowUsd - b.netFlowUsd)
    .slice(0, MAX_OUTFLOW_ALERTS)
    .map((t) => ({
      id: `alert-outflow-${t.symbol}`,
      kind: 'sm_outflow',
      subject: t.symbol,
      chain: sol.chain,
      netFlowUsd: t.netFlowUsd,
      smWallets: t.smWallets,
    }))
  return [...crowded, ...outflows]
}

function cliLines(flows, screener, perps, wallet) {
  return [
    ...flows.map((f) => ({ id: `cli-netflow-${f.chain}`, command: f.command })),
    { id: `cli-screener-${screener.chain}`, command: screener.command },
    ...perps.map((p) => ({ id: `cli-perp-${p.symbol}`, command: p.command })),
    { id: 'cli-wallet', command: wallet.command },
  ]
}

/** Every fact an answer may show. Deterministic: the same fixtures give the same facts. */
export function buildAskFacts() {
  const flows = BRIEF_CHAINS.map(smNetflow)
  const screener = tokenScreener(SCREENER_CHAIN)
  const perps = PERP_SYMBOLS.map(perp)
  const wallet = walletProfile(DEMO_WALLET)
  return {
    demo: true,
    source: 'Nansen CLI demo fixtures (no live data)',
    flows,
    screener,
    perps,
    wallet,
    alerts: alertsFrom(flows, perps),
    cli: cliLines(flows, screener, perps, wallet),
  }
}
