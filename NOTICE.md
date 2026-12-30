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

- **Natural Earth / world-atlas land outlines** — public-domain / permissive
  datasets. The processed coastline is bundled in `src/engine/land-110m.json`.
  See [NOTICE](./public/NOTICE.txt) for the retained notices for Three.js,
  world-atlas and Tailwind CSS.
- [Natural Earth shaded relief](https://www.naturalearthdata.com/downloads/50m-raster-data/50m-shaded-relief/)
  is public-domain terrain data derived from SRTM Plus. The bundled
  `src/engine/relief.webp` is a 4096 × 2048 grayscale conversion of
  [SR_50M.tif](https://naturalearth.s3.amazonaws.com/50m_raster/SR_50M.zip).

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
