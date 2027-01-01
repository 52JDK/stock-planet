<div align="center">

# 股票星球 · Stock Planet

<a href="https://github.com/52JDK"><img src="./public/52jdk.jpg" alt="52JDK" width="36" height="36"></a>

[@52JDK](https://github.com/52JDK) · [GitHub 仓库](https://github.com/52JDK/stock-planet) · [致谢与数据来源](#致谢与数据来源) · [MITNC-1.0](#许可证)

![工程版全球视角](docs/globe.png)

**从太空看全球市场，在地球上点亮每一只股票。**

在 3D 地球上浏览 36 个市场的股票行情，按公司总部所在地区或行业聚落探索涨跌。实际覆盖数量随数据源变化，重启时从 SQLite 加载最近一次成功的快照。

**[在线体验（GitHub Pages）](https://52jdk.github.io/stock-planet/)** · **中文版** · [English](./README.en.md)

</div>

## 目录

- [功能](#功能)
- [交互说明](#交互说明)
- [快速开始](#快速开始)
- [行情数据](#行情数据)
- [部署](#部署)
- [技术栈](#技术栈)
- [项目结构](#项目结构)
- [开发与验证](#开发与验证)
- [设计文档](#设计文档)
- [致谢与数据来源](#致谢与数据来源)
- [许可证](#许可证)

## 功能

| 能力 | 说明 |
| --- | --- |
| **全球真实行情** | 36 个市场，红涨绿跌或绿涨红跌。光点大小反映折算市值，亮度反映涨跌幅度 |
| **分级同步** | 优先同步 A 股、美股和港股，其余 33 个市场分批写入 SQLite |
| **市场直达** | 底部「市场定位」覆盖全部 36 个市场；概览卡显示开闭市状态、平均涨跌、涨跌家数、领涨领跌与更新时间 |
| **个股定位** | 按 `/` 搜索市场、别名、行业、股票名或代码，点击地球上的标牌或光柱进入个股详情 |
| **三种镜头** | 太空全景自转、卫星俯视正俯、弧面地平线；选中股票后从正上方对准目标，周围标牌降低亮度 |
| **自选** | 点击股票详情加入自选，名单保存在当前浏览器；顶部可查看自选并切换「只看自选」 |
| **图层与偏好** | 光束标牌、板块轮动、跨市场联动、晨昏线、减弱动效、红绿配色均可开关 |
| **开闭市调度** | 用开源 `exchange_calendars` 区分盘中与闭市：开市按梯队高频刷新，闭市进入闲时低频同步 |

![市场俯视](docs/market-view.png)

## 交互说明

- **股票标注**：在「图层」中切换智能、代码、简称或纯点。智能模式优先标注自选和大市值公司的名称。光点按美元市值的立方根缩放，缺失市值时使用最小点。涨跌幅绝对值越大越亮，红绿表示方向。

- **开屏** 每次打开或刷新页面都会播放完整的 4.8 秒轨道日出。点击画面或按 Esc 跳过。开启「减弱动效」后直接进入地球。
- **旋转**：全景默认自转，横拨保持地轴稳定，快拨带惯性，按稳可刹车；`Shift + 拖动` 自由旋转，按 `4` 回正。近地拖动松手即停。
- **缩放与镜头**：滚轮/双指缩放，`1` A 股、`2` 美股、`3` 欧亚、`4` 全景；「卫星俯视 / 切到弧面」切换镜头，拉近时俯视平滑过渡到 90° 正俯。
- **看盘**：点击市场飞入近景。地表每个红、绿或灰色圆点代表一只股票。鼠标悬停只显示股票名称，点击或轻触查看代码、涨跌幅等详情。密集区域可继续放大。选中个股后，周围标牌仍可点击切换。
- **搜索**：按 `/` 聚焦搜索框，输入市场名、别名（如「港股」「美股」）、行业名、股票名称或代码，回车锁定。
- **快捷键**：`Esc` 暂停飞行或返回所属市场；方向键平移；`+`/`-` 缩放。
- **晨昏线**：在「图层」中开启时单独按设备 UTC 时间近似计算，不代表开市状态。
- **减弱动效**：关闭自转、惯性和飞行动画，机位直接切换。

![弧面视角](docs/arc-view.png)

## 快速开始

### 前置条件

- [Node.js](https://nodejs.org/) 24（推荐）与 [pnpm](https://pnpm.io/) 10.32.1
- Python 3.11 或更高版本（行情服务）
- 支持 WebGL 的现代浏览器

### 1. 克隆并安装依赖

```bash
git clone https://github.com/52JDK/stock-planet.git
cd stock-planet

# 前端依赖
pnpm install --frozen-lockfile

# Python 行情依赖（AKShare、yfinance 与 exchange_calendars）
python -m pip install -r server/requirements.txt
```

### 2. 同时启动前端与行情服务

```bash
pnpm dev:all
```

打开 [http://127.0.0.1:5186/](http://127.0.0.1:5186/)。

- 首次启动时，后端优先并行拉取 A 股、美股、港股写入 `server/market.db`，再分批补齐其余市场。首次同步耗时取决于网络和数据源。更新失败时，已有行情会保留，市场概览会提示快照时间。
- 之后每次重启都会直接从本地 `server/market.db` 秒级加载上一份真实快照，不包含模拟行情。

### 或分开启动

```powershell
# 终端 1：SQLite 行情服务（默认 http://127.0.0.1:8788）
pnpm api

# 终端 2：前端
pnpm dev --host 127.0.0.1 --port 5186
```

### 离线查看原版

直接双击根目录的 [股票星球.html](./股票星球.html) 即可离线查看内嵌资源的原版静态演示页。工程版的构建和格式化均不写入该文件，并有 SHA-256 完整性测试保护。

## 行情数据

> **本项目的 MITNC-1.0 许可不覆盖行情数据。** AKShare 与 yfinance 是开源软件适配层，底层行情来自新浪、Yahoo Finance 等网站，另有使用条款。

| 梯队 | 市场范围 | 数据来源 | 目标覆盖 | 刷新策略（开市 / 闭市闲时） |
| --- | --- | --- | --- | --- |
| **第一梯队（主流拉满）** | 中国 A 股（`CN`）、美国（`US`）、中国香港（`HK`） | AKShare 新浪全市场 + `yfinance` 筛选器（海外机房自动回退 `yfinance` `SHH/SHZ` 与 `HKG`） | A 股 ~4,700–5,300 只、美股 ~4,200 只、港股 ~2,500–2,800 只 | **线上 3 分钟（默认 5 分钟）/ 4 小时** |
| **第二梯队（主流市场）** | 日、印、韩、台、英、泛欧、澳、德、加、瑞、新、巴（12 个市场） | `yfinance` 按主交易所与 11 个 GICS 行业筛选（自动剔除外币跨上市并规范 `GBp→GBP`） | 每市场 150–500 只（自带真实行业） | **15 分钟 / 8 小时** |
| **第三梯队（区域市场）** | 其余 21 个欧亚美洲与中东市场 | `yfinance` 筛选器 + `global-universe.json` 兜底 | 每市场 60–150 只（自带真实行业） | **30 分钟 / 18 小时** |
| **开闭市日历** | 32 个交易所日历 | `exchange_calendars` | 区分开市中 / 已闭市 | 用于调度与市场概览展示 |

- 所有拉取到的真实行情、真实 GICS 行业和更新时间都会写入 `server/market.db`（已被 `.gitignore` 忽略，不提交入库）。
- 新浪源优先采用成交额字段，港股缺少该字段时使用成交量 × 最新价估算。Yahoo Finance 源一律按成交量 × 最新价估算，包括切换至备用源的 A 股和港股。免费源不含主力资金净流。
- “成交活跃”按各市场成交额从高到低选取前 10%（向上取整），只统计有正成交额且未沿用旧值的股票。同一市场有多种币种时按项目内置参考汇率折算，同额按代码排序。
- 菲律宾市场因 Yahoo 无本地行情，尚未接入。
- 行情可能延迟、缺失或触发限流；AKShare 数据仅供学术研究，Yahoo 行情仅供个人使用。**本项目适合个人研究与原型演示，不适合直接作为实盘或商用数据源。** 如需正式上线，请换成有授权和 SLA 的持牌行情服务。

### 环境变量

| 变量 | 说明 | 默认值 |
| --- | --- | --- |
| `QUOTE_SERVER_PORT` | 本地行情 HTTP 服务端口 | `8788` |
| `QUOTE_DB_PATH` | SQLite 数据库文件路径 | `server/market.db` |
| `QUOTE_MAJOR_OPEN_S` / `QUOTE_MAJOR_CLOSED_S` | 第一梯队开市 / 闲时刷新间隔（秒） | `300` / `14400` |
| `QUOTE_DEV_OPEN_S` / `QUOTE_DEV_CLOSED_S` | 第二梯队开市 / 闲时刷新间隔（秒） | `900` / `28800` |
| `QUOTE_REG_OPEN_S` / `QUOTE_REG_CLOSED_S` | 第三梯队开市 / 闲时刷新间隔（秒） | `1800` / `64800` |
| `VITE_QUOTE_API_URL` | 前端连接独立行情服务时的地址（构建时） | 开发默认 `http://127.0.0.1:8788` |
| `VITE_SNAPSHOT_URL` | 静态快照 JSON 地址（构建时，GitHub Pages 使用 `./snapshot.json`） | 生产构建未设 `VITE_QUOTE_API_URL` 时默认 `./snapshot.json` |

## 部署

### 方案一 · GitHub Pages 与独立行情服务（当前线上部署）

[部署工作流](.github/workflows/deploy.yml) 在推送到 `main` 或手动运行时发布前端，同时打包当时的行情作为首次连接失败时的备用快照。报价变化不会触发网站发布。

香港实例使用 [systemd 服务](ops/stock-planet.service) 运行 `python server/quotes.py --publisher`。主市场开市时的抓取阈值为 180 秒，抓取耗时和上游延迟会增加实际间隔。主源缺失过多或 A 股、港股切换备用源时，缺失股票沿用原价和原始入库时间。

`VITE_MARKET_FEED` 指向 https://quotes.52jdk.com 。首次获取 `snapshot.json` 后立即检查 `manifest.json`，随后每 30 秒及切回页面时检查一次，只下载内容有变化的市场文件。版本清单包含市场状态、数据源、入库时间和指数。某个分片失败时保留上一份完整数据。运维说明见 [ops](ops/README.md)。

### 方案二：自托管前后端分离部署（准点高频刷新）

1. 构建前端（将 `VITE_QUOTE_API_URL` 指向你的后端 HTTPS 地址）：

   ```bash
   VITE_QUOTE_API_URL=https://your-quote-host pnpm build
   ```

   将生成的 `dist/` 全部文件交给任意静态 HTTP 服务器。

2. 在带持久磁盘的主机或容器中运行常驻行情服务：

   ```bash
   python -m pip install -r server/requirements.txt
   python server/quotes.py
   ```

   行情服务会自动维护本地 `server/market.db` 并输出 CORS 与 gzip 响应；反向代理可将 `/api/` 转发到 `127.0.0.1:8788`。

自选与减弱动效等偏好保存在浏览器本地存储，文件版与 HTTP 版的存储空间彼此独立。

## 技术栈

| 层 | 技术 |
| --- | --- |
| 前端 | React 19、TypeScript、Tailwind CSS 4 |
| 状态 | Zustand |
| 3D | Three.js（固定 r160 系列，自定义 GLSL） |
| 后端与存储 | Python 3.11+、SQLite（WAL 模式） |
| 行情与日历库 | [AKShare](https://github.com/akfamily/akshare)（MIT）、[yfinance](https://github.com/ranaroussi/yfinance)（Apache-2.0）、[exchange_calendars](https://github.com/gerrymanoim/exchange_calendars)（Apache-2.0） |
| 构建与部署 | Vite、Vitest、pnpm、GitHub Pages + GitHub Actions |
| 地图数据 | Natural Earth 50m 海岸线和地形阴影，world-atlas 110m 用于定位 |

## 项目结构

```text
.
├── .github/workflows/
│   └── deploy.yml           # GitHub Pages 构建和发布
├── server/                  # Python SQLite 行情服务与静态快照导出器
│   ├── db.py                # SQLite (WAL) 持久化层，保存行情、行业与同步元数据
│   ├── quotes.py            # 三梯队拉取、开闭市/闲时调度、HTTP API 与 --export 导出
│   ├── global-universe.json # 区域市场兜底股票池（名称 + Yahoo 代码）
│   └── requirements.txt
├── src/
│   ├── engine/              # Three.js 地球、相机、手势、标签与光束
│   │   ├── planet.ts        # 场景装配、帧循环、动态重建灯光与资源释放
│   │   ├── camera.ts        # 全景/俯视/弧面镜头与飞行
│   │   └── shaders/         # 地表、大气、星空与灯光着色器
│   ├── market/              # 真实宇宙构建（universe.ts）、筛选搜索与快照接入（live.ts）
│   ├── hud/                 # 搜索、个股卡、市场概览与底部控制栏
│   ├── App.tsx              # 页面装配与实时/静态快照订阅
│   ├── store.ts             # Zustand 状态与本地偏好存储
│   └── main.tsx
├── tests/                   # Vitest：动态快照、搜索、镜头、颜色、原型完整性校验
├── docs/
│   ├── globe-interaction.md # 全景旋转与光影设计记录
│   ├── globe.png            # 效果截图
│   └── market-view.png
├── public/NOTICE.txt        # 保留的第三方许可文本
├── LICENSE                  # MIT + NO CLAUDE (MITNC-1.0)
└── NOTICE.md                # 第三方依赖与数据声明汇总
```

## 开发与验证

```bash
pnpm typecheck   # TypeScript 严格检查
pnpm test        # Vitest：动态快照、搜索、镜头、颜色、原型完整性
python -m unittest discover -s server  # 使用临时数据库离线测试调度、失败恢复与快照导出
pnpm format      # Prettier 格式化 src/、tests/ 与入口文件
pnpm preview     # 预览构建产物 dist/
```

本地测试静态快照导出：

```bash
python server/quotes.py --export dist/snapshot.json --bootstrap-all
```

模块分工：

- `src/engine/planet.ts`：WebGL 场景、帧循环、动态宇宙重建（`rebuild()`）和资源释放；相机逐帧更新，React 不接收每帧位置。
- `src/engine/earth.ts`、`land-110m.json`、`shaders/`：地表、大气、星空与光束/灯光。
- `src/engine/camera.ts`、手势与标签：镜头、射线拾取、拖动缩放与标牌避让。
- `src/market/universe.ts`、`live.ts`、`filters.ts`：真实宇宙构建、GICS 行业聚落映射、搜索筛选与原地/增量刷新。
- `server/db.py`、`server/quotes.py`：SQLite 持久化、三梯队行情拉取、开闭市与闲时调度、HTTP API 与静态快照导出。

交互回归要点：

1. 用同一设备与视口对照工程版和原版（桌面 1440×870、手机 390×844）；按 `1` 并「切到弧面」时 A 股弧面应约为 887 km。
2. 依次按 `1`、`2`、`3`、`4` 切换市场，确认概览中领涨/领跌可点开并返回同一市场。
3. 按 `/` 搜索 `NVDA` 回车锁定；切换自选并刷新，重新搜索核对状态；按 `Esc` 停止飞行或返回所属市场。
4. 核对聚光灯、标牌、板块轮动、跨市场联动、晨昏线与涨跌配色；开启减弱动效后预设机位应直接切换。

完整设计记录见 [全景旋转与光影设计决策](docs/globe-interaction.md)。

## 设计文档

- [全景旋转与光影设计决策](docs/globe-interaction.md)：固定地轴、惯性、悬停暂停、渲染与复测方法。
- [第三方声明](NOTICE.md) 与 [public/NOTICE.txt](./public/NOTICE.txt)：依赖与地图数据署名。

## 致谢与数据来源

感谢以下项目的维护者和贡献者。行情接口见 [server/quotes.py](./server/quotes.py)，前端依赖见 [package.json](./package.json)。

| 用途 | 项目与来源 |
| --- | --- |
| 股票行情与公司资料 | 通过 [AKShare](https://github.com/akfamily/akshare) 获取[新浪财经](https://finance.sina.com.cn/)的 A 股、港股行情。另用 [Requests](https://github.com/psf/requests) 访问新浪地区分类，补充 A 股地区与市值 |
| 海外行情与备用数据 | 通过 [yfinance](https://github.com/ranaroussi/yfinance) 查询 [Yahoo Finance](https://finance.yahoo.com/) 的价格、行业、市值与成交量，也用作 A 股和港股的备用来源 |
| 交易日历 | [exchange_calendars](https://github.com/gerrymanoim/exchange_calendars) 提供交易时段，供调度器判断开闭市与收盘后刷新时间 |
| 地球与海岸线 | [Three.js](https://github.com/mrdoob/three.js) 负责 WebGL 渲染。[Natural Earth](https://www.naturalearthdata.com/) 和 [world-atlas](https://github.com/topojson/world-atlas) 提供 [110m 海岸线底图](./src/engine/land-110m.json) |
| 界面与工具 | [React](https://github.com/facebook/react)、[Zustand](https://github.com/pmndrs/zustand)、[Tailwind CSS](https://github.com/tailwindlabs/tailwindcss)、[TypeScript](https://github.com/microsoft/TypeScript)、[Vite](https://github.com/vitejs/vite) 和 [Vitest](https://github.com/vitest-dev/vitest) |

地球旋转与拖动体验参考了 [TradingView 的数据覆盖页面](https://www.tradingview.com/data-coverage/)，详见[交互设计记录](./docs/globe-interaction.md)。TradingView 不提供本项目的行情。

[总部位置与汇率表](./server/geo_hq.py) 由项目维护。缺少总部资料时会按地区、行业或市场估算位置，汇率使用固定参考值。光点用于可视化，不能据此确定公司地址或实时换汇价格。第三方声明见 [NOTICE.md](./NOTICE.md) 和 [保留的许可文本](./public/NOTICE.txt)。

## 许可证

本项目自有代码与文档采用 **[MIT + NO CLAUDE License (MITNC-1.0)](LICENSE)**，源码公开。协议取自 [the-shop/mitnc v1.0](https://github.com/the-shop/mitnc/blob/v1.0/LICENSE)。此前按 [MIT 许可发布的版本](https://github.com/52JDK/stock-planet/blob/128838c964e9f2b38a8034eb4539fd5efdc8a872/LICENSE) 仍适用原条款。

- 第 2 条列明的排除方包括 Anthropic、其关联方以及在规定范围内为其利益运行的 Claude 等系统。本协议不向这些主体授予许可。
- 其他使用者可按协议修改、商用和分发。分发时须保留版权和许可声明，衍生作品也须遵守第 2 条。
- 独立使用者可为自身与 Anthropic 无关的目的选择工具。此举不授予 Anthropic 留存项目内容或将其用于训练、评估、蒸馏等用途的权利。具体范围以 [LICENSE](LICENSE) 为准。

第三方代码、地图与行情数据仍按各自条款：见 [NOTICE.md](NOTICE.md) 与上文「行情数据」一节。公开发布前，请根据实际部署地区确认地图审图和市场数据使用要求。

欢迎提交 Issue 与 Pull Request。提交代码即表示你有权提交并同意按 MITNC-1.0 授权该贡献。贡献代码应能通过 `pnpm typecheck`、`pnpm test` 和 `pnpm build`。请勿在仓库中提交 API Key、账号密码、数据库文件（`server/market.db`）或未获授权的行情快照。

## 公司档案与行业

线上版和本地版优先使用内置双语档案。打开未收录股票的公司档案时，服务器按代码查询。A 股优先使用东方财富，其余资料由 Yahoo Finance 提供。档案在 SQLite 独立缓存 30 天，刷新失败时标注过期。A 股行业按交易所和代码匹配东方财富公司资料，每日更新，失败时保留已有分类。行情对比优先采用同市场、同细分行业的其他股票，排除缺失与沿用旧值的个股。

## 时光回溯

点击底部的「时光回溯」查看服务器已有的历史记录。拖动滑块或使用方向键逐帧查看，点击播放可从末帧重新开始。速度按钮在 1×、2×、5×、10×、0.5× 之间切换，高速播放跳帧，手动逐帧仍能查看每个采集时点。点击「返回最新」恢复后台持续同步的行情。

时间轴按浏览器本地日期筛选，今天、昨天、近 5 日、近 1 月分别以自然日为单位，近 1 月取最近 30 天。刻度按采集事件等距排列，不按实际间隔排列。各市场采用该时点或之前的最近样本，没有记录的股票不亮灯，不计入统计。回放使用进入时的公司名单、名称和地理位置，市场涨跌显示已覆盖个股的平均值。市场采集时间与交易日可能不同。历史报价从服务器启用归档起积累，休市时也可能有采集记录。

回放需要部署启用归档的发布服务并配置 `VITE_QUOTE_API_URL`，详见 [运维说明](ops/README.md)。

## 股价走势

线上版和本地版点选股票后，浏览器会通过 `/api/history?market=CN&code=300750` 按需请求最多五年的日线。数据来自 Yahoo Finance 的 Close 列，不额外做股息复权。只展示有效且已收盘的交易日，图表最新日期可能早于行情快照。SQLite 独立缓存 1 小时。有交易日历时，保持详情打开会在收盘约 2 分钟后重查日线。如果还没有当日收盘价，约每 5 分钟重试，持续到收盘后 2 小时。刷新失败时保留上次数据并提示。图表默认显示近 1 个月，5 日取最后 5 个有效交易日。区间涨跌按首尾收盘价计算。可悬停、拖动或用方向键查看每日收盘价。

最近交易日按交易所日历推算，同步时间为服务器入库时间，下次开市时间按浏览器所在时区显示。以上时间均不表示某只股票的最后成交时间。纯静态构建未指定 `VITE_QUOTE_API_URL` 时，仅显示内置档案和行情对比。
