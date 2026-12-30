<div align="center">

# 股票星球 · Stock Planet

![工程版全球视角](docs/globe.png)

**从太空看全球市场，在地球上点亮每一只股票。**

36 个全球市场、6,053 只股票的交互式 3D 地球：拉远看 16 个主要市场的涨跌轮动，拉近看行业聚落和个股灯光。

**中文版** · [English](./README.en.md)

</div>

## 目录

- [快速开始](#快速开始)
- [功能](#功能)
- [项目结构](#项目结构)
- [技术栈](#技术栈)
- [行情数据](#行情数据)
- [交互说明](#交互说明)
- [部署](#部署)
- [开发与验证](#开发与验证)
- [设计文档](#设计文档)
- [许可证](#许可证)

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

# Python 行情依赖（AKShare 与 yfinance）
python -m pip install -r server/requirements.txt
```

### 2. 同时启动前端与行情服务

```bash
pnpm dev:all
```

打开 [http://127.0.0.1:5186/](http://127.0.0.1:5186/)。行情服务第一次拉取约需 20–30 秒，期间页面显示「模拟行情」，就绪后变为「全球行情」。

### 或分开启动

```powershell
# 终端 1：行情中转服务（默认 http://127.0.0.1:8788）
pnpm api

# 终端 2：前端
pnpm dev --host 127.0.0.1 --port 5186
```

### 离线查看原版

直接双击根目录的 [股票星球.html](./股票星球.html) 即可离线查看内嵌资源的原版页面。工程版的构建和格式化均不写入该文件，并有完整性测试保护。

## 功能

| 能力 | 说明 |
| --- | --- |
| **全球视图** | 36 个市场、6,053 只股票以红涨/绿跌（可切换为绿涨/红跌）灯光展示，悬停市场查看平均涨跌 |
| **市场直达** | 底部「市场定位」覆盖全部 36 个市场；概览卡显示平均涨跌、涨跌家数与领涨领跌 |
| **个股定位** | 搜索市场、股票或代码（按 `/`），点击地球上的标牌或光柱进入个股详情 |
| **三种镜头** | 太空全景自转、卫星俯视正俯、弧面地平线；选中股票后从正上方对准目标，周围标牌虚化 |
| **自选** | 点击股票详情加入自选，名单保存在当前浏览器；顶部可查看自选并切换“只看自选” |
| **图层与偏好** | 光束标牌、板块轮动、跨市场联动、晨昏线、减弱动效、红绿配色均可开关 |
| **盘后处理** | 用开源 `exchange_calendars` 区分开市与盘后：盘后沿用上一交易日收盘，不冒充当日行情 |

![市场俯视](docs/market-view.png)

## 项目结构

```text
.
├── server/                  # Python 行情中转服务（AKShare + yfinance）
│   ├── quotes.py            # 定时刷新、清洗、缓存与交易状态
│   ├── global-universe.json # 其他 35 个市场的股票池（名称 + Yahoo 代码）
│   └── requirements.txt
├── src/
│   ├── engine/              # Three.js 地球、相机、手势、标签与光束
│   │   ├── planet.ts        # 场景装配、帧循环、资源释放
│   │   ├── camera.ts        # 全景/俯视/弧面镜头与飞行
│   │   └── shaders/         # 地表、大气、星空与灯光着色器
│   ├── market/              # 展示位、搜索筛选与实时快照映射
│   ├── hud/                 # 搜索、个股卡、市场概览与底部控制栏
│   ├── App.tsx              # 页面装配与行情订阅
│   ├── store.ts             # Zustand 状态与本地偏好存储
│   └── main.tsx
├── tests/                   # Vitest：搜索、镜头、颜色、原型文件校验
├── docs/
│   ├── globe-interaction.md # 全景旋转与光影设计记录
│   ├── globe.png            # 效果截图
│   └── market-view.png
├── public/NOTICE.txt        # 保留的第三方许可文本
├── LICENSE                  # MIT License
└── NOTICE.md                # 第三方依赖与数据声明汇总
```

## 技术栈

| 层 | 技术 |
| --- | --- |
| 前端 | React 19、TypeScript、Tailwind CSS 4 |
| 状态 | Zustand |
| 3D | Three.js（固定 r160 系列，自定义 GLSL） |
| 行情库（Python） | [AKShare](https://github.com/akfamily/akshare)（MIT）、[yfinance](https://github.com/ranaroussi/yfinance)（Apache-2.0）、[exchange_calendars](https://github.com/gerrymanoim/exchange_calendars)（Apache-2.0） |
| 构建 | Vite、Vitest、pnpm |
| 地图数据 | Natural Earth / world-atlas 110m 海岸线（保留原许可与署名） |

## 行情数据

> **本项目的 MIT License 只覆盖项目自身源代码，不覆盖行情数据。** AKShare 与 yfinance 是开源软件适配层，底层行情来自公开网站（新浪、Yahoo Finance 等），不是开放授权的数据集。

| 市场范围 | 数据来源 | 覆盖 | 说明 |
| --- | --- | --- | --- |
| 中国 A 股 | AKShare `stock_zh_a_spot`（新浪） | 约 5,200 只 | 全市场快照，保留最活跃的 5,200 只 |
| 其余 35 个市场 | yfinance（Yahoo Finance 公开页面） | 每市场约 15–25 只主要标的 | 代码表见 `server/global-universe.json` |
| 交易状态 | `exchange_calendars` | 32 个市场 | 盘后沿用上一交易日数据，不反复拉取也不冒充当日 |

- 行情服务默认每 5 分钟刷新一次（[server/quotes.py](./server/quotes.py)），前端每 30 秒同步最新快照；服务离线时仅显示「模拟行情」占位。
- 其他市场成交额由成交量 × 最新价估算；免费源不含主力净流与行业分类。
- 菲律宾市场因 Yahoo 无本地行情，尚未接入。
- 行情可能延迟、缺失或触发限流；AKShare 数据仅供学术研究，Yahoo 行情仅供个人使用。**本项目适合个人研究与原型演示，不适合直接作为实盘或商用数据源。** 如需正式上线，请换成有授权和 SLA 的持牌行情服务。

### 环境变量

| 变量 | 说明 | 默认值 |
| --- | --- | --- |
| `QUOTE_SERVER_PORT` | 行情服务端口 | `8788` |
| `QUOTE_REFRESH_MS` | 刷新间隔（毫秒） | `300000` |
| `VITE_QUOTE_API_URL` | 前端连接的行情服务地址（构建时） | `http://127.0.0.1:8788` |

## 交互说明

- **旋转**：全景默认自转，横拨保持地轴稳定，快拨带惯性，按稳可刹车；`Shift + 拖动` 自由旋转，按 `4` 回正。近地拖动松手即停。
- **缩放与镜头**：滚轮/双指缩放，`1` A 股、`2` 美股、`3` 欧亚、`4` 全景；「卫星俯视 / 切到弧面」切换镜头，拉近时俯视平滑过渡到 90° 正俯。
- **看盘**：悬停市场光点查看行情，点击飞入市场；点击个股打开详情卡（价格、涨跌、成交额），附近标牌虚化但仍可点击切换。
- **搜索**：按 `/` 聚焦搜索框，输入市场名、别名（如「港股」「美股」）、股票名称或代码，回车锁定。
- **快捷键**：`Esc` 暂停飞行或返回所属市场；方向键平移；`+`/`-` 缩放。
- **晨昏线**：在「图层」中开启时单独按设备 UTC 时间近似计算，不代表开市状态。
- **减弱动效**：关闭自转、惯性和飞行动画，机位直接切换。

![弧面视角](docs/arc-view.png)

## 部署

生产环境是将**静态前端**与**行情服务**分开部署：

1. 构建前端：

   ```bash
   pnpm build
   ```

   生成的 `dist/` 全部文件交给任意静态 HTTP 服务器。构建使用相对资源路径，跨目录部署也能正常加载资源。

2. 在长期运行的进程（systemd、容器或云主机）中运行行情服务：

   ```bash
   python -m pip install -r server/requirements.txt
   QUOTE_REFRESH_MS=300000 VITE_QUOTE_API_URL=https://your-quote-host python server/quotes.py
   ```

   生产构建时通过环境变量 `VITE_QUOTE_API_URL` 把地址指到该服务；页面需要能直接访问它，行情服务已输出 CORS 头。

3. 配置反向代理（可选）：把 `/api/` 转发到 `127.0.0.1:8788`，并缓存 `/api/snapshot` 数秒；不要把行情快照长期缓存到 CDN。

自选与减弱动效等偏好保存在浏览器本地存储，文件版与 HTTP 版的存储空间彼此独立。

## 开发与验证

```bash
pnpm typecheck   # TypeScript 严格检查
pnpm test        # Vitest：市场映射、搜索、镜头、颜色、原型完整性
pnpm format      # Prettier 格式化 src/、tests/ 与入口文件
pnpm preview     # 预览构建产物 dist/
```

模块分工：

- `src/engine/planet.ts`：WebGL 场景、帧循环、状态订阅和资源释放；相机逐帧更新，React 不接收每帧位置。
- `src/engine/earth.ts`、`land-110m.json`、`shaders/`：地表、大气、星空与光束/灯光。
- `src/engine/camera.ts`、手势与标签：镜头、射线拾取、拖动缩放与标牌避让。
- `src/market/`：展示位生成、搜索筛选与实时快照映射；行情更新通过 store 的 `revision` 触发灯光同步。
- `server/quotes.py`：定时拉取 AKShare 与 yfinance、清洗、按交易状态缓存与压缩响应。

交互回归要点：

1. 用同一设备与视口对照工程版和原版（桌面 1440×870、手机 390×844）；按 `1` 并「切到弧面」时 A 股弧面应约为 887 km。
2. 依次按 `1`、`2`、`3`、`4` 切换市场，确认概览中领涨/领跌可点开并返回同一市场。
3. 按 `/` 搜索 `NVDA` 回车锁定；切换自选并刷新，重新搜索核对状态；按 `Esc` 停止飞行或返回所属市场。
4. 核对聚光灯、标牌、板块轮动、跨市场联动、晨昏线与涨跌配色；开启减弱动效后预设机位应直接切换。

完整设计记录见 [全景旋转与光影设计决策](docs/globe-interaction.md)。

## 设计文档

- [全景旋转与光影设计决策](docs/globe-interaction.md)：固定地轴、惯性、悬停暂停、渲染与复测方法。
- [第三方声明](NOTICE.md) 与 [public/NOTICE.txt](./public/NOTICE.txt)：依赖与地图数据署名。

## 许可证

本项目的源代码采用 **[MIT License](LICENSE)**：允许任何人出于学习、修改、商用或分发目的使用、复制、修改、合并、出版、分发、转授权和销售副本，但必须保留原版权与许可声明，不得借此主张专利权或暗示作者背书。

第三方代码、地图与行情数据仍按各自条款：见 [NOTICE.md](NOTICE.md) 与上文「行情数据」一节。公开发布前，请根据实际部署地区确认地图审图和市场数据使用要求。

欢迎提交 Issue 与 Pull Request；贡献代码应能通过 `pnpm typecheck`、`pnpm test` 和 `pnpm build`。请勿在仓库中提交 API Key、账号密码、数据库文件或未获授权的行情快照。
