import { describe, expect, it } from 'vitest'
import { getMockData } from '../src/lib/nansenApi.js'
import { fmt } from '../src/lib/api.js'
import { DEMO_WALLET, buildAskFacts, perp, smNetflow, tokenScreener, walletProfile } from '../src/openui/facts.js'

// Facts test: each Query tool returns the same numbers the existing UI shows (same demo fixtures).
describe('query tools', () => {
  it('smNetflow returns the fixture net flow the scanner and briefing show', () => {
    const raw = getMockData('sm-netflow', { chain: 'ethereum', timeframe: '24h' }).data
    const f = smNetflow('ethereum')
    expect(f.id).toBe('flow-ethereum')
    expect(f.netFlowUsd).toBe(raw.net_flow_usd)
    expect(f.inflowUsd).toBe(raw.inflow_usd)
    expect(f.outflowUsd).toBe(raw.outflow_usd)
    expect(f.smWalletsActive).toBe(raw.sm_wallets_active)
    expect(fmt.usd(f.netFlowUsd)).toBe('$142.80M')
  })

  it('tokenScreener returns the fixture rows in order', () => {
    const raw = getMockData('token-screener', { chain: 'solana' }).data.tokens
    const f = tokenScreener('solana')
    expect(f.id).toBe('screener-solana')
    expect(f.tokens.map((t) => t.symbol)).toEqual(raw.map((t) => t.symbol))
    expect(f.tokens[0]).toMatchObject({ priceUsd: raw[0].price_usd, change24h: raw[0].change_24h, smScore: raw[0].sm_score })
  })

  it('perp returns the fixture positioning and flags crowded longs in code', () => {
    const raw = getMockData('perp', { symbol: 'BTC' }).data
    const f = perp('BTC')
    expect(f).toMatchObject({
      id: 'perp-BTC',
      symbol: 'BTC',
      openInterestUsd: raw.open_interest_usd,
      fundingRate: raw.funding_rate,
      longRatio: raw.long_ratio,
      price: raw.price,
    })
    expect(f.crowdedLong).toBe(true)
  })

  it('walletProfile returns the same figures the Wallet Roaster shows for that address', () => {
    const bal = getMockData('profiler-balance', { address: DEMO_WALLET }).data
    const pnl = getMockData('profiler-pnl', { address: DEMO_WALLET }).data
    const f = walletProfile(DEMO_WALLET)
    expect(f.id).toBe('wallet-demo')
    expect(f.balanceUsd).toBe(bal.balance_usd)
    expect(f.pnl30d).toBe(pnl.pnl_30d)
    expect(f.winRate).toBe(pnl.win_rate)
    expect(f.totalTrades).toBe(pnl.total_trades)
  })

  it('buildAskFacts is marked as demo data and is deterministic', () => {
    const a = buildAskFacts()
    expect(a.demo).toBe(true)
    expect(a.flows.map((f) => f.id)).toEqual(['flow-ethereum', 'flow-solana', 'flow-base'])
    expect(a.perps.map((p) => p.id)).toEqual(['perp-BTC', 'perp-ETH', 'perp-SOL'])
    expect(a.alerts.some((x) => x.id === 'alert-crowded-BTC')).toBe(true)
    expect(a.alerts.some((x) => x.kind === 'sm_outflow')).toBe(true)
    expect(a.cli.every((c) => c.command.startsWith('nansen research '))).toBe(true)
    expect(JSON.stringify(buildAskFacts())).toBe(JSON.stringify(a))
  })
})
