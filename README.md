# VANTAGE

Minimalist, local-first portfolio tracker, trade journal, and daily P&L calendar.  
Single-file frontend, zero external runtime dependencies, portable JSON state.

![UI](https://img.shields.io/badge/Interface-HTML%20%2F%20CSS%20%2F%20JS-0c0c0f?style=flat-square&logoColor=white)
![Dependencies](https://img.shields.io/badge/Dependencies-Zero-0c0c0f?style=flat-square)
![Storage](https://img.shields.io/badge/Storage-LocalStorage%20%2F%20JSON-0c0c0f?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-0c0c0f?style=flat-square)

![VANTAGE Terminal Interface](./assets/preview.png)

## Overview

VANTAGE is designed for discretionary traders and investors who want an institutional-grade, distraction-free workspace without SaaS subscriptions, broker API lock-in, or bloated dashboards.

- **Local-First & Private** — Starts at `$0.00`. All state is persisted in `localStorage` and can be exported/imported anytime as a portable `vantage_data.json` file.
- **Swiss-Grid Terminal UI** — Matte obsidian palette (`#060608`), hairline `1px` borders, `JetBrains Mono` tabular numerals, and semantic P&L accents only where data demands it.
- **Zero-Dependency SVG Charts** — Custom interactive Cumulative Realized P&L and Equity Curve charts with hover crosshair and monospace tooltips.
- **Daily P&L Calendar** — 8-column monthly grid (`MON`–`SUN` + `WEEK`) with win/loss day metrics and click-to-inspect day breakdowns.
- **Full Trade Lifecycle** — Track open holdings with entry theses, mark-to-market values, and one-click position closing into the closed trade journal.

## Architecture & Data Flow

```mermaid
flowchart LR
    A[Capital Flows] -->|Deposits / Withdrawals| B[Available Cash]
    B -->|Open Position| C[Open Holdings]
    C -->|Mark-to-Market| D[Net Equity & Unrealized P&L]
    C -->|Close Position| E[Closed Trade Journal]
    E -->|Realized P&L| B
    E --> F[Daily P&L Calendar]
    E --> G[SVG Equity & P&L Curves]
    H[(localStorage / vantage_data.json)] <--> A & C & E