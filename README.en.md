<div align="center">

# Stock Planet

<a href="https://github.com/52JDK"><img src="./public/52jdk.jpg" alt="52JDK" width="36" height="36"></a>

[@52JDK](https://github.com/52JDK) · [GitHub repository](https://github.com/52JDK/stock-planet) · [Acknowledgements and data sources](#acknowledgements-and-data-sources) · [MITNC-1.0](#license)

![Global view](docs/globe.png)

**See global markets from space and light up every stock on Earth.**

Explore 36 markets on a 3D globe by headquarters region or industry. Coverage varies with source availability. SQLite restores the last successful quotes on restart.

**[Live Demo (GitHub Pages)](https://52jdk.github.io/stock-planet/)** · [中文版说明](./README.md) · **English**

</div>

## Table of Contents

- [Features](#features)
- [Controls](#controls)
- [Quick start](#quick-start)
- [Market data](#market-data)
- [Deployment](#deployment)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Development and verification](#development-and-verification)
- [Design notes](#design-notes)
- [Acknowledgements and data sources](#acknowledgements-and-data-sources)
- [License](#license)

## Features

| Capability | Description |
| --- | --- |
| **Global quotes** | 36 markets with switchable colours. Dot size reflects converted market cap and brightness reflects the magnitude of price changes |
| **Tiered sync** | CN, US and HK load first. The other 33 markets populate SQLite in batches |
| **Market navigation** | “市场定位” jumps to all 36 markets; the overview card shows session status, average change, breadth, top movers, and last update time |
| **Stock detail** | Search by market, alias, sector, name, or code (press `/`), or click a label/beam on the globe |
| **Three cameras** | Rotating space view, satellite nadir view, and horizon arc view; selecting a stock points straight down at it |
| **Watchlist** | Add stocks from the detail card; the list lives in your browser and can filter the globe |
| **Layers and preferences** | Beams/labels, sector rotation, cross-market links, day/night line, reduced motion, and red/green palette are all toggleable |
| **Session-aware scheduling** | Open-source `exchange_calendars` separates live trading hours from closed/idle sync intervals |

![Market overhead view](docs/market-view.png)

## Controls

- **Stock labels**: choose Auto, Ticker, Name or Dots in Layers. Auto prioritizes names of watchlist entries and large caps. Dot diameter uses a compressed cube-root scale of USD market cap with a minimum size for missing values. Brightness reflects absolute percentage change.

- **Opening** The full 4.8-second orbital sunrise plays every time you open or reload the page. Click or press Esc to skip. Reduced motion skips it entirely.
- **Rotate**: the space view auto-rotates. Horizontal flicks keep the axis fixed and add inertia; holding still brakes. Hold `Shift` while dragging for free rotation; press `4` to reset. Near the ground, dragging stops on release.
- **Zoom and cameras**: scroll or pinch to zoom; `1` A-shares, `2` US, `3` Eurasia, `4` space. “卫星俯视 / 切到弧面” toggles between nadir and horizon views; zooming in settles into a true 90° nadir.
- **Reading the globe**: click a market to fly in. Each red, green or grey dot represents a stock. Hover for the stock name. Click or tap for the ticker, price change and other details. Zoom in to separate crowded points. Nearby labels dim but remain clickable.
- **Search**: press `/` to focus, type a market name/alias (e.g. “港股”, “美股”), sector, stock name, or code, then `Enter`.
- **Shortcuts**: `Esc` stops a flight or returns to the stock's market; arrow keys pan; `+`/`-` zoom.
- **Day/night line**: the “晨昏线” layer is computed from device UTC time and does not indicate market hours.
- **Reduced motion**: “减弱动效” disables rotation, inertia, and flight animation; cameras switch instantly.

![Horizon view](docs/arc-view.png)

## Quick start

### Prerequisites

- [Node.js](https://nodejs.org/) 24 (recommended) and [pnpm](https://pnpm.io/) 10.32.1
- Python 3.11 or later (quote service)
- A modern browser with WebGL

### 1. Clone and install

```bash
git clone https://github.com/52JDK/stock-planet.git
cd stock-planet

# Frontend dependencies
pnpm install --frozen-lockfile

# Python quote dependencies (AKShare, yfinance, and exchange_calendars)
python -m pip install -r server/requirements.txt
```

### 2. Start the frontend and quote service together

```bash
pnpm dev:all
```

Open [http://127.0.0.1:5186/](http://127.0.0.1:5186/).

- On a cold start, the backend fetches China A-shares, US, and Hong Kong in parallel into `server/market.db`, then fills the remaining markets in batches. Timing depends on network and data availability. Failed updates retain existing quotes and show a warning with the last update time.
- On every subsequent restart, the backend serves the persisted real snapshot from SQLite immediately — no mock stocks are generated.

### Or start them separately

```powershell
# Terminal 1: SQLite quote relay (default http://127.0.0.1:8788)
pnpm api

# Terminal 2: frontend
pnpm dev --host 127.0.0.1 --port 5186
```

### Offline original page

Double-click [股票星球.html](./股票星球.html) in the repository root to view the self-contained original static demo offline. The engineered build does not modify it; a SHA-256 integrity test protects it.

## Market data

> **MITNC-1.0 does not cover market data.** AKShare and yfinance are open-source software adapters. The underlying quotes from Sina, Yahoo Finance and other providers have separate terms.

| Tier | Scope | Source | Target coverage | Refresh cadence (Open / Idle) |
| --- | --- | --- | --- | --- |
| **Tier 1 (Major — full)** | China A-shares (`CN`), US (`US`), Hong Kong (`HK`) | AKShare Sina spot + `yfinance` EquityQuery screener (auto-falls back to `yfinance` `SHH/SHZ` & `HKG` on overseas runners) | ~4,700–5,300 CN, ~4,200 US, ~2,500–2,800 HK | **3 min in production (default 5 min) / 4 h** |
| **Tier 2 (Developed)** | JP, IN, KR, TW, GB, EU, AU, DE, CA, CH, SG, BR (12 markets) | `yfinance` primary-exchange screener across 11 GICS sectors (filters foreign cross-listings & normalises `GBp→GBP`) | 150–500 stocks per market with real sectors | **15 min / 8 h** |
| **Tier 3 (Regional)** | Remaining 21 markets across Europe, Americas, Asia & Middle East | `yfinance` screener + `global-universe.json` fallback | 60–150 stocks per market with real sectors | **30 min / 18 h** |
| **Session calendars** | 32 exchange calendars | `exchange_calendars` | Live open/closed status | Drives refresh scheduling & overview badges |

- All fetched quotes, GICS sectors, and timestamps persist in `server/market.db` (git-ignored).
- The Sina feed uses reported turnover when available. Hong Kong quotes with missing turnover and all Yahoo Finance quotes (including A-share and HK fallbacks) use volume × latest price as an estimate. Free feeds do not include institutional net flow.
- The Philippines is not included because Yahoo has no local listings for it.
- Quotes may be delayed, missing, or rate-limited; AKShare data is for academic research and Yahoo quotes are for personal use. **This project suits personal research and prototyping, not live trading or commercial redistribution.** For production, replace it with a licensed provider with an SLA.

### Environment variables

| Variable | Description | Default |
| --- | --- | --- |
| `QUOTE_SERVER_PORT` | Local quote HTTP server port | `8788` |
| `QUOTE_DB_PATH` | SQLite database file path | `server/market.db` |
| `QUOTE_MAJOR_OPEN_S` / `QUOTE_MAJOR_CLOSED_S` | Tier 1 open / idle refresh interval (seconds) | `300` / `14400` |
| `QUOTE_DEV_OPEN_S` / `QUOTE_DEV_CLOSED_S` | Tier 2 open / idle refresh interval (seconds) | `900` / `28800` |
| `QUOTE_REG_OPEN_S` / `QUOTE_REG_CLOSED_S` | Tier 3 open / idle refresh interval (seconds) | `1800` / `64800` |
| `VITE_QUOTE_API_URL` | Backend quote API URL for the frontend (build time) | Dev default `http://127.0.0.1:8788` |
| `VITE_SNAPSHOT_URL` | Static snapshot JSON URL (build time, `./snapshot.json` on GitHub Pages) | `./snapshot.json` in prod builds when `VITE_QUOTE_API_URL` is unset |

## Deployment

### Option 1 · GitHub Pages with a separate quote publisher

[The Pages workflow](.github/workflows/deploy.yml) runs on pushes to `main` or manual dispatch. It bundles a backup snapshot for first-load outages. The [publisher](ops/stock-planet.service) runs independently on the Hong Kong VM. Major markets become eligible for updates after 180 seconds during trading. Provider latency and fetch times can extend this interval.

`VITE_MARKET_FEED` points to https://quotes.52jdk.com. The browser downloads an initial snapshot and checks a manifest every 30 seconds. Only changed market files are fetched. The client retains the last complete revision if any download fails. Quotes retained from partial batches keep their original timestamps.

### Option 2: Self-hosted static frontend + long-lived quote server

1. Build the frontend pointing at your HTTPS quote server:

   ```bash
   VITE_QUOTE_API_URL=https://your-quote-host pnpm build
   ```

   Serve everything in `dist/` from any static HTTP host.

2. Run the quote service on a host or container with persistent storage:

   ```bash
   python -m pip install -r server/requirements.txt
   python server/quotes.py
   ```

   The server maintains `server/market.db` and serves CORS-enabled, gzipped responses.

Watchlist and motion preferences live in browser storage (separate for the file page and the HTTP page).

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Tailwind CSS 4 |
| State | Zustand |
| 3D | Three.js (pinned to the r160 series) with custom GLSL |
| Backend & storage | Python 3.11+, SQLite (WAL mode) |
| Quote & calendar libraries | [AKShare](https://github.com/akfamily/akshare) (MIT), [yfinance](https://github.com/ranaroussi/yfinance) (Apache-2.0), [exchange_calendars](https://github.com/gerrymanoim/exchange_calendars) (Apache-2.0) |
| Build & hosting | Vite, Vitest, pnpm, GitHub Pages + GitHub Actions |
| Map data | Natural Earth 50m coastline and shaded relief, world-atlas 110m for placement |

## Project structure

```text
.
├── .github/workflows/
│   └── deploy.yml           # GitHub Pages build and deployment
├── server/                  # Python SQLite quote service & static exporter
│   ├── db.py                # SQLite (WAL) persistence for quotes, sectors, and metadata
│   ├── quotes.py            # Tiered fetchers, open/idle scheduler, HTTP API & --export CLI
│   ├── global-universe.json # Fallback ticker list for regional markets
│   └── requirements.txt
├── src/
│   ├── engine/              # Three.js globe, camera, gestures, labels, beams
│   │   ├── planet.ts        # Scene assembly, frame loop, hot universe rebuild & disposal
│   │   ├── camera.ts        # Space / overhead / horizon cameras and flights
│   │   └── shaders/         # Surface, atmosphere, starfield, and light shaders
│   ├── market/              # Real universe builder (universe.ts), filters & snapshot sync (live.ts)
│   ├── hud/                 # Search, inspector, market overview, dock
│   ├── App.tsx              # Page assembly and live/static snapshot polling
│   ├── store.ts             # Zustand store and local preferences
│   └── main.tsx
├── tests/                   # Vitest: live sync, search, cameras, colours, prototype integrity
├── docs/
│   ├── globe-interaction.md # Globe interaction design notes (Chinese)
│   ├── globe.png            # Screenshot
│   └── market-view.png
├── public/NOTICE.txt        # Retained third-party notices
├── LICENSE                  # MIT + NO CLAUDE (MITNC-1.0)
└── NOTICE.md                # Dependency and data notices
```

## Development and verification

```bash
pnpm typecheck   # Strict TypeScript check
pnpm test        # Vitest: live sync, search, cameras, colours, prototype integrity
python -m unittest discover -s server  # Offline tests for scheduling, failure recovery and exports
pnpm format      # Prettier over src/, tests/, and the entry files
pnpm preview     # Preview the dist/ build
```

Export a local static snapshot for testing:

```bash
python server/quotes.py --export dist/snapshot.json --bootstrap-all
```

Module responsibilities:

- `src/engine/planet.ts`: WebGL scene, frame loop, hot universe rebuild (`rebuild()`), and disposal; React never receives per-frame positions.
- `src/engine/earth.ts`, `land-110m.json`, and `shaders/`: surface, atmosphere, starfield, beams, and lights.
- `src/engine/camera.ts` plus gestures/labels: cameras, ray picking, drag/zoom, and label avoidance.
- `src/market/universe.ts`, `live.ts`, `filters.ts`: real universe layout, GICS sector clustering, search/filter, and in-place/incremental sync.
- `server/db.py`, `server/quotes.py`: SQLite persistence, tiered fetchers, open/idle scheduler, HTTP API, and static exporter.

Regression checklist:

1. Compare the original page and the engineered build at the same viewport (desktop 1440×870, phone 390×844); after `1` and “切到弧面”, A-shares should sit near 887 km.
2. Press `1`, `2`, `3`, `4` in turn and confirm the overview's top movers open and return to the same market.
3. Press `/`, search `NVDA`, hit `Enter`; toggle the watchlist, refresh, and re-check; `Esc` should stop the flight or return to the market.
4. Verify spotlights, labels, sector rotation, cross-market links, the day/night line, and palette switching; with reduced motion on, presets switch instantly.

See [Globe interaction design notes](docs/globe-interaction.md) (Chinese) for rotation, inertia, and retest criteria.

## Design notes

- [Globe interaction design notes](docs/globe-interaction.md): fixed-axis rotation, inertia, hover pauses, and retest methods.
- [Third-party notices](NOTICE.md) and [public/NOTICE.txt](./public/NOTICE.txt): dependency and map attributions.

## Acknowledgements and data sources

Thanks to the maintainers and contributors of the following projects. See [server/quotes.py](./server/quotes.py) for data adapters and [package.json](./package.json) for frontend dependencies.

| Purpose | Projects and sources |
| --- | --- |
| Quotes and company data | [AKShare](https://github.com/akfamily/akshare) retrieves A-share and Hong Kong quotes from [Sina Finance](https://finance.sina.com.cn/). [Requests](https://github.com/psf/requests) queries Sina's regional listings for A-share locations and market caps |
| International and fallback quotes | [yfinance](https://github.com/ranaroussi/yfinance) retrieves prices, sectors, market caps and volumes from [Yahoo Finance](https://finance.yahoo.com/). It also backs up the A-share and Hong Kong feeds |
| Trading sessions | [exchange_calendars](https://github.com/gerrymanoim/exchange_calendars) supplies session times for market status and post-close refreshes |
| Globe and coastlines | [Three.js](https://github.com/mrdoob/three.js) renders the WebGL globe. [Natural Earth](https://www.naturalearthdata.com/) and [world-atlas](https://github.com/topojson/world-atlas) provide the [110m land outlines](./src/engine/land-110m.json) |
| Interface and tools | [React](https://github.com/facebook/react), [Zustand](https://github.com/pmndrs/zustand), [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss), [TypeScript](https://github.com/microsoft/TypeScript), [Vite](https://github.com/vitejs/vite) and [Vitest](https://github.com/vitest-dev/vitest) |

[TradingView's data coverage page](https://www.tradingview.com/data-coverage/) inspired the rotation and drag interactions described in the [design notes](./docs/globe-interaction.md). TradingView supplies no quotes to this project.

The project maintains its own [location mappings and reference exchange rates](./server/geo_hq.py). When headquarters data is missing, the globe approximates locations by region, industry or market. Currency conversions use fixed reference rates. See [NOTICE.md](./NOTICE.md) and the [retained license texts](./public/NOTICE.txt).

## License

Stock Planet's own code and documentation are source-available under the **[MIT + NO CLAUDE License (MITNC-1.0)](LICENSE)** from [the-shop/mitnc v1.0](https://github.com/the-shop/mitnc/blob/v1.0/LICENSE). Copies previously released under [MIT](https://github.com/52JDK/stock-planet/blob/128838c964e9f2b38a8034eb4539fd5efdc8a872/LICENSE) retain those terms.

- Section 2 excludes Anthropic, its affiliates and systems such as Claude when operating for their benefit, as defined in the license. Excluded parties receive no license.
- Other users may modify, sell and distribute the work subject to the license. Keep the copyright and permission notices and carry Section 2 through to derivatives.
- Independent users may choose their tools for their own non-Anthropic purposes. This grants Anthropic no rights to retain the work or use it for training, evaluation or distillation. See [LICENSE](LICENSE) for the full terms.

Third-party code, maps, and market data keep their own terms — see [NOTICE.md](NOTICE.md) and “Market data” above. Confirm map-review and market-data requirements for your deployment region before public release.

Pull requests are welcome. By submitting code you confirm you have the right to submit it and agree to license your contribution under MITNC-1.0. Please make sure `pnpm typecheck`, `pnpm test`, and `pnpm build` pass. Never commit API keys, passwords, database files (`server/market.db`), or unlicensed snapshots.

## Company profiles

Select a stock or search by ticker to see its profile below the quote. Static builds use only the bundled bilingual catalog, with sources and review dates. For other stocks the local server sends the selected ticker to Yahoo Finance on demand. Summaries are usually in English. Profiles are cached separately in SQLite for 30 days, marked as stale if refresh fails, and excluded from public snapshots. Fetch dates indicate retrieval time. Map positions may be approximate. Headquarters come from profile data.

## Daily chart (local relay)

Run `pnpm dev:all` and select a stock. Opening the inspector requests up to five years of daily closes from Yahoo Finance by ticker via `/api/history?market=CN&code=300750`. SQLite caches each series separately for one hour. Refresh failures mark old data as stale. The chart uses Yahoo Close without additional dividend adjustment, skips missing and unfinished sessions, and may end before the latest quote. Static snapshots and GitHub Pages neither include nor request this history.

The default window is one month. 5D uses five valid sessions. Period change compares the first and last displayed closes. Low and high refer to closing prices. Hover, drag horizontally on touchscreens, or focus the chart and use the arrow keys or Home / End.
