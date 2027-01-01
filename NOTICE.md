# Third-party notices

Stock Planet's own code and documentation use the [MIT + NO CLAUDE License (MITNC-1.0)](./LICENSE).
The license identifier is `LicenseRef-MITNC-1.0`.
The components below remain under their own licenses. Data is not covered by
the project license.

## Runtime code and data

- **Three.js** — MIT License. Copyright (c) 2010-2023 three.js authors.
- **React / React DOM** — MIT License. Copyright (c) Meta Platforms, Inc. and affiliates.
- **Zustand** — MIT License. Copyright (c) Pooya Parsa (pmndrs).
- **yfinance** — Apache License 2.0. Copyright (c) Ran Aroussi and contributors.
  Yahoo finance data is intended for personal use; see the library README for details.
- **AKShare** — MIT License. Copyright (c) AKShare contributors.
  Its data is provided for academic research; see the AKShare README and data-source terms.
- **exchange_calendars** — Apache License 2.0. Copyright (c) gerrymanoim/exchange_calendars contributors.
  Trade calendars only; not a market-data feed.
- **[Requests](https://github.com/psf/requests)** — Apache License 2.0.
  HTTP client used for Sina regional listings.

## Build and development dependencies

- **Tailwind CSS** — MIT License. Copyright (c) Tailwind Labs, Inc.
- **Vite** — MIT License. Copyright (c) Vite contributors / Evan You.
- **TypeScript** — Apache License 2.0. Copyright (c) Microsoft Corporation.
- **Vitest** — MIT License. Copyright (c) Vitest contributors.
- **Prettier** — MIT License. Copyright (c) Prettier contributors.
- **concurrently** — MIT License. Copyright (c) Kimmo Brunfeldt and contributors.
- React, Vite, Tailwind and other packages are listed in `package.json` and
  `pnpm-lock.yaml`; their package metadata governs use. Run
  `pnpm licenses list --long` for a generated list from the installed tree.

## Maps and datasets

- **Chinese stock names** — `src/market/stockNames.zh.json` contains ticker and
  short-name pairs only (2026-12-31). Sources include CNINFO's
  [mainland](https://www.cninfo.com.cn/new/data/szse_stock.json) and
  [Hong Kong](https://www.cninfo.com.cn/new/data/hke_stock.json) directories,
  the [HKEX securities list](https://www.hkex.com.hk/chi/services/trading/securities/securitieslists/ListOfSecurities_c.xlsx),
  [TWSE](https://openapi.twse.com.tw/v1/opendata/t187ap03_L),
  [TPEx](https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O) and the
  [ISIN directory](https://isin.twse.com.tw/isin/C_public.jsp?strMode=2).
  Traditional Chinese entries are converted to simplified characters. The
  directory is a fallback for feeds without Chinese names. Source terms apply.

- **Natural Earth / world-atlas land outlines** — public-domain / permissive
  datasets. The 110m outlines in `src/engine/land-110m.json` support geographic placement.
  `src/engine/terrain.webp` packs [50m land](https://www.naturalearthdata.com/downloads/50m-physical-vectors/50m-land/)
  and [50m shaded relief](https://www.naturalearthdata.com/downloads/50m-raster-data/50m-shaded-relief/)
  from Natural Earth (public domain) into a 4096 × 2048 texture.
  See [NOTICE](./public/NOTICE.txt) for the retained notices for Three.js,
  world-atlas and Tailwind CSS.

## Project identity

The [52JDK profile image](./public/52jdk.jpg) comes from the
[repository owner's GitHub avatar](https://avatars.githubusercontent.com/u/59632331?v=4&s=96).
It identifies the maintainer and is separate from the source code license.

## Market data

AKShare and yfinance are open-source *software*, but the market data and
websites they access are **not** open data. They may be delayed, incomplete, or
subject to source-site terms and personal-use restrictions. See the
[data source credits](./README.en.md#acknowledgements-and-data-sources). Do not redistribute a
snapshot of market data as if it were covered by the project license.

### Company and industry data

A-share industries and on-demand company facts use [Eastmoney](https://data.eastmoney.com/). The detail endpoints also use Yahoo Finance via yfinance. These data sources retain their own terms.

### Company icons

The stock detail panel uses site icons to identify the corresponding issuers. These marks belong to their respective owners and are excluded from the project license. Icon sources are [CATL](https://www.catl.com/favicon.ico), [Tencent](https://www.tencent.com/wp-content/themes/tencent-web/assets/favicon/apple-touch-icon.png), [Kweichow Moutai](https://www.moutaichina.com/mtgf/imageDir/siteIcon.ico), [SMIC](https://www.smics.com/images/title-logo.png), [BYD](https://www.byd.com/static_material/byd/cn/images/favicon.ico), [NVIDIA](https://www.nvidia.com/favicon.ico), [Apple](https://www.apple.com/apple-touch-icon.png), [Microsoft](https://www.microsoft.com/favicon.ico?v2).

Additional issuer icons use [TradingView symbol logos](https://www.tradingview.com/markets/stocks-usa/), loaded from its image CDN on selection. Local additions include company site icons from issuer websites and [Google's favicon service](https://www.google.com/s2/favicons?domain=apple.com), with selected images from [Financial Modeling Prep](https://site.financialmodelingprep.com/). The [local image source list](public/marks/sources.json) records the original domain or asset URL. Company website metadata comes from Eastmoney and Yahoo Finance. When a listing has no indexed icon or the image fails, the client may request the issuer domain's favicon from Google. No market data or third-party logo rights are granted by the project license.
