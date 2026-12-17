# Burn The Chat entry: Nansen Sentinel screens

- **Name:** Nansen Sentinel screens
- **One line:** Ask an on-chain question and get a screen, not a chat reply: OpenUI picks the panels, Sentinel's code supplies every number.
- **Track:** Application
- **Repo:** https://github.com/gnanam1990/nansen-sentinel
- **Video:** [VIDEO LINK]
- **Team:** [TEAMMATES: names and handles, or "solo"]

## What OpenUI does

Sentinel's existing code computes the facts from its demo fixtures: smart money net flow, the token screener, perp positioning, a demo wallet profile and code-raised alerts. The model only sees ids for those facts. It picks and orders OpenUI components (FlowTile, TokenTable, PerpPanel, WalletProfile, AlertCard, CliLogLine). The browser fills in every number from the facts. The only action switches tabs. Nothing trades, swaps or signs.

All data in the demo is demo fixture data and is labelled DEMO DATA on screen. Not trade advice.

## Video script (about 1 minute)

**0–5 s.** "Dashboards show everything. I just want the panels that answer my question."

**5–45 s.** Open the OPENUI REPORT tab.
1. Click "Morning brief for ETH, SOL and Base". Flow tiles for three chains, the token screener and an outflow alert stream in.
2. Click "Is BTC leverage crowded?". A different screen: the BTC perp panel, a crowded-longs alert and a warning note.
3. Click "Profile this wallet". The demo wallet profile and the CLI command behind it.

Say: "Same data, three different screens. OpenUI chose the layout; every number comes from Sentinel's code."

**45–55 s.** Point at the DEMO DATA banner and the "Replay layout" label. Open "View OpenUI Lang" to show the program holds only ids, no numbers. Click "Open the Alpha Briefing tab": it only switches tabs. "The model cannot trade, swap or change a figure."

**55–60 s.** "github.com/gnanam1990/nansen-sentinel. OpenUI does the layout; the code does the numbers."

## Post text

Nansen Sentinel screens: ask an on-chain question, get a screen. OpenUI picks and orders the panels (flows, screener, perps, wallet, alerts) and Sentinel's code supplies every number from demo fixtures. Read-only, no trade advice, no wallet actions. Replay mode runs with no key.

Repo: https://github.com/gnanam1990/nansen-sentinel
Video: [VIDEO LINK]
Team: [TEAMMATES]
