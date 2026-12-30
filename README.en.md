<div align="center">

# Stock Planet

![Global view](docs/globe.png)

**See global markets from space and light up every stock on Earth.**

An interactive 3D globe covering 36 markets and 6,053 stocks: zoom out for market breadth, zoom in for sector clusters and individual stocks.

[中文版说明](./README.md) · **English**

</div>

## Table of Contents

- [Quick start](#quick-start)
- [Features](#features)
- [Project structure](#project-structure)
- [Tech stack](#tech-stack)
- [Market data](#market-data)
- [Controls](#controls)
- [Deployment](#deployment)
- [Development and verification](#development-and-verification)
- [Design notes](#design-notes)
- [License](#license)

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

# Python quote dependencies (AKShare and yfinance)
python -m pip install -r server/requirements.txt
```

### 2. Start the frontend and quote service together

```bash
pnpm dev:all
```

Open [http://127.0.0.1:5186/](http://127.0.0.1:5186/). The first quote pull takes about 20–30 seconds; the page shows “模拟行情” (simulated) until the snapshot is ready, then switches to “全球行情” (live global quotes).

### Or start them separately

```powershell
# Terminal 1: quote relay (default http://127.0.0.1:8788)
pnpm api

# Terminal 2: frontend
pnpm dev --host 127.0.0.1 --port 5186
```

### Offline original page

Double-click [股票星球.html](./股票星球.html) in the repository root to view the self-contained original page offline. The engineered build does not modify it; an integrity test protects it.

## Features

| Capability | Description |
| --- | --- |
| **Global view** | 36 markets and 6,053 stocks shown as red-up/green-down lights (switchable), with market hover previews |
| **Market navigation** | “市场定位” jumps to all 36 markets; the overview card shows average change, breadth, and top movers |
| **Stock detail** | Search by market, name, or code (press `/`), or click a label/beam on the globe |
| **Three cameras** | Rotating space view, satellite nadir view, and horizon arc view; selecting a stock points straight down at it |
| **Watchlist** | Add stocks from the detail card; the list lives in your browser and can filter the globe |
| **Layers and preferences** | Beams/labels, sector rotation, cross-market links, day/night line, reduced motion, and red/green palette are all toggleable |
| **After-hours handling** | Open-source `exchange_calendars` separates trading hours from after-hours snapshots |

![Market overhead view](docs/market-view.png)

## Project structure

```text
.
├── server/                  # Python quote relay (AKShare + yfinance)
│   ├── quotes.py            # Refresh, cleaning, cache, and market-session state
│   ├── global-universe.json # Ticker pool for the other 35 markets
│   └── requirements.txt
├── src/
│   ├── engine/              # Three.js globe, camera, gestures, labels, beams
│   │   ├── planet.ts        # Scene assembly, frame loop, and disposal
│   │   ├── camera.ts        # Space / overhead / horizon cameras and flights
│   │   └── shaders/         # Surface, atmosphere, starfield, and light shaders
│   ├── market/              # Slots, search/filter, and live snapshot mapping
│   ├── hud/                 # Search, inspector, market overview, dock
│   ├── App.tsx              # Page assembly and quote subscription
│   ├── store.ts             # Zustand store and local preferences
│   └── main.tsx
├── tests/                   # Vitest: search, cameras, colours, prototype integrity
├── docs/
│   ├── globe-interaction.md # Globe interaction design notes (Chinese)
│   ├── globe.png            # Screenshot
│   └── market-view.png
├── public/NOTICE.txt        # Retained third-party notices
├── LICENSE                  # MIT License
└── NOTICE.md                # Dependency and data notices
```

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Tailwind CSS 4 |
| State | Zustand |
| 3D | Three.js (pinned to the r160 series) with custom GLSL |
| Quote libraries (Python) | [AKShare](https://github.com/akfamily/akshare) (MIT), [yfinance](https://github.com/ranaroussi/yfinance) (Apache-2.0), [exchange_calendars](https://github.com/gerrymanoim/exchange_calendars) (Apache-2.0) |
| Build | Vite, Vitest, pnpm |
| Map data | Natural Earth / world-atlas 110m coastlines (original licences preserved) |

## Market data

> **This project's MIT License covers only its own source code, not market data.** AKShare and yfinance are open-source software adapters; the underlying quotes come from public websites (Sina, Yahoo Finance, etc.) and are not open-licensed datasets.

| Scope | Source | Coverage | Notes |
| --- | --- | --- | --- |
| China A-shares | AKShare `stock_zh_a_spot` (Sina) | ~5,200 | Whole-market snapshot; most-traded names kept |
| Other 35 markets | yfinance (Yahoo Finance public pages) | ~15–25 leading names per market | Tickers in `server/global-universe.json` |
| Session state | `exchange_calendars` | 32 markets | After hours, the previous close is shown instead of pretending it is today |

- The quote service refreshes every 5 minutes by default ([server/quotes.py](./server/quotes.py)); the frontend polls every 30 seconds. If the service is offline the page falls back to simulated placeholders.
- Turnover outside A-shares is estimated from volume × latest price; free sources do not provide net inflow or industry classification.
- The Philippines is not included because Yahoo has no local listings for it.
- Quotes may be delayed, missing, or rate-limited; AKShare data is for academic research and Yahoo quotes are for personal use. **This project suits personal research and prototyping, not live trading or commercial redistribution.** For production, replace it with a licensed provider with an SLA.

### Environment variables

| Variable | Description | Default |
| --- | --- | --- |
| `QUOTE_SERVER_PORT` | Quote service port | `8788` |
| `QUOTE_REFRESH_MS` | Refresh interval in milliseconds | `300000` |
| `VITE_QUOTE_API_URL` | Quote service URL for the frontend (build time) | `http://127.0.0.1:8788` |

## Controls

- **Rotate**: the space view auto-rotates. Horizontal flicks keep the axis fixed and add inertia; holding still brakes. Hold `Shift` while dragging for free rotation; press `4` to reset. Near the ground, dragging stops on release.
- **Zoom and cameras**: scroll or pinch to zoom; `1` A-shares, `2` US, `3` Eurasia, `4` space. “卫星俯视 / 切到弧面” toggles between nadir and horizon views; zooming in settles into a true 90° nadir.
- **Reading the globe**: hover a market light or label for a preview, click to fly in; click a stock for its detail card. Nearby labels blur when a stock is focused but stay clickable.
- **Search**: press `/` to focus, type a market name/alias (e.g. “港股”, “美股”), stock name, or code, then `Enter`.
- **Shortcuts**: `Esc` stops a flight or returns to the stock's market; arrow keys pan; `+`/`-` zoom.
- **Day/night line**: the “晨昏线” layer is computed from device UTC time and does not indicate market hours.
- **Reduced motion**: “减弱动效” disables rotation, inertia, and flight animation; cameras switch instantly.

![Horizon view](docs/arc-view.png)

## Deployment

Deploy the static frontend and the quote service separately:

1. Build the frontend:

   ```bash
   pnpm build
   ```

   Serve everything in `dist/` from any static HTTP host. Relative asset paths make nested deployments work.

2. Run the quote service as a long-lived process (systemd, container, or cloud host):

   ```bash
   python -m pip install -r server/requirements.txt
   QUOTE_REFRESH_MS=300000 VITE_QUOTE_API_URL=https://your-quote-host python server/quotes.py
   ```

   At build time, point `VITE_QUOTE_API_URL` at that service; the browser must be able to reach it, and the service emits CORS headers.

3. Optional reverse proxy: forward `/api/` to `127.0.0.1:8788` and cache `/api/snapshot` for a few seconds only; never cache snapshots long-term at a CDN.

Watchlist and motion preferences live in browser storage (separate for the file page and the HTTP page).

## Development and verification

```bash
pnpm typecheck   # Strict TypeScript check
pnpm test        # Vitest: mapping, search, cameras, colours, prototype integrity
pnpm format      # Prettier over src/, tests/, and the entry files
pnpm preview     # Preview the dist/ build
```

Module responsibilities:

- `src/engine/planet.ts`: WebGL scene, frame loop, subscriptions, and disposal; React never receives per-frame positions.
- `src/engine/earth.ts`, `land-110m.json`, and `shaders/`: surface, atmosphere, starfield, beams, and lights.
- `src/engine/camera.ts` plus gestures/labels: cameras, ray picking, drag/zoom, and label avoidance.
- `src/market/`: display slots, search/filter, and live snapshot mapping; updates bump the store `revision` to resync lights.
- `server/quotes.py`: scheduled AKShare/yfinance pulls, cleaning, session-aware caching, and gzipped responses.

Regression checklist:

1. Compare the original page and the engineered build at the same viewport (desktop 1440×870, phone 390×844); after `1` and “切到弧面”, A-shares should sit near 887 km.
2. Press `1`, `2`, `3`, `4` in turn and confirm the overview's top movers open and return to the same market.
3. Press `/`, search `NVDA`, hit `Enter`; toggle the watchlist, refresh, and re-check; `Esc` should stop the flight or return to the market.
4. Verify spotlights, labels, sector rotation, cross-market links, the day/night line, and palette switching; with reduced motion on, presets switch instantly.

See [Globe interaction design notes](docs/globe-interaction.md) (Chinese) for rotation, inertia, and retest criteria.

## Design notes

- [Globe interaction design notes](docs/globe-interaction.md): fixed-axis rotation, inertia, hover pauses, and retest methods.
- [Third-party notices](NOTICE.md) and [public/NOTICE.txt](./public/NOTICE.txt): dependency and map attributions.

## License

This project's source code is released under the **[MIT License](LICENSE)**: anyone may use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies, provided the copyright and permission notices are kept. It grants no patent rights and does not imply endorsement.

Third-party code, maps, and market data keep their own terms — see [NOTICE.md](NOTICE.md) and “Market data” above. Confirm map-review and market-data requirements for your deployment region before public release.

Pull requests are welcome. By submitting code you agree it is released under MIT and that you have the right to submit it; please make sure `pnpm typecheck`, `pnpm test`, and `pnpm build` pass, and never commit API keys, passwords, databases, or unlicensed snapshots.
