# 股票星球旧版行情调度（已停用）

2026-12-31 起线上行情由香港服务器独立更新，见 [行情服务运维说明](../ops/README.md)。
Cloudflare Cron 已停用。以下为历史方案，当前 Pages 工作流已移除 force_all 参数及行情同步步骤。

Cloudflare Worker 每 5 分钟检查一次公开快照。它没有 HTTP 入口，只会触发
`52JDK/stock-planet` 的 `main` 分支上已有的 `deploy.yml`，使用增量模式。
GitHub 原有的定时任务和手动刷新入口继续生效。

## 判断规则

- 仅读取快照开头的市场元数据。对开市市场分别检查 `lastUpdated`，
  主要、发达和区域市场的阈值分别为 5、15 和 30 分钟。
- 工作日额外检查 A 股、港股和美股的交易时段，避免上轮快照仍显示闭市。
  最终交易日历和实际抓取范围由 Python 行情服务决定。
- 最近 5 次工作流中有未完成任务时跳过。两次触发至少间隔 9 分钟，
  按 5 分钟检查周期通常约为 10 分钟。部署和 CDN 缓存还会带来额外延迟。
- 快照无法读取时至少间隔 29 分钟再触发。GitHub 执行记录查询失败时停止本轮，
  下一轮重新检查。无活跃市场时按全局快照时间检查，工作日 30 分钟，周末 120 分钟。
- 数据时间为入库时间。上游返回延迟行情时，调度本身无法判断每笔成交时间。

## 维护

Worker 使用加密 Secret `GITHUB_TOKEN`。仅授权目标仓库，赋予 Actions 读写和
GitHub 自动要求的 Metadata 读取权限。不要将令牌写入源码、配置文件或日志。
在令牌到期前，用 Cloudflare 控制台的加密变量或以下命令轮换。

```sh
wrangler secret put GITHUB_TOKEN --config scheduler/wrangler.toml
```

在仓库根目录运行以下命令验证变更和部署。首次创建时先配置 Secret，再启用定时触发器。

```sh
pnpm exec vitest run tests/scheduler.test.ts
wrangler deploy --config scheduler/wrangler.toml --dry-run
wrangler deploy --config scheduler/wrangler.toml
```

在 Cloudflare 定时任务日志中检查 `fresh`、`busy`、`cooldown` 或 `dispatched`。
触发成功后，核对 [Actions 执行记录](https://github.com/52JDK/stock-planet/actions/workflows/deploy.yml)
和[线上快照](https://52jdk.github.io/stock-planet/snapshot.json)中对应市场的时间。
要暂停自动补刷，移除该 Worker 的 Cron 触发器即可，GitHub 的原始调度仍然保留。
