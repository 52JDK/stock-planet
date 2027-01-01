# 股票星球行情服务

生产环境用 systemd 运行独立的 Python 发布进程。Nginx 提供只读行情 JSON，并将 `/api/history`、`/api/company` 和 `/api/replay` 限流后转发至 127.0.0.1:8788。数据库存放在站点目录之外。前端部署和行情服务部署分开进行。

## 更新服务

1. 核对代码版本，执行 `python -m unittest discover -s server`。将 `server` 下的运行时代码、`global-universe.json` 和 `requirements.txt` 更新到服务器的 `/opt/stock-planet/server`，保留原版本以便回退。不要复制开发数据库或环境文件。
2. 使用 `/opt/stock-planet/venv` 虚拟环境。安装依赖时使用 `pip install -r server/requirements.txt`。服务由无登录权限的 `stockplanet` 用户运行，可写目录为 `/var/lib/stock-planet` 和 `/srv/stock-planet`。
3. 更新服务配置时安装 `stock-planet.service` 至 `/etc/systemd/system/`，运行 `sudo systemctl daemon-reload`。用 `sudo systemctl restart stock-planet` 重启，并通过 `sudo journalctl -u stock-planet -n 40` 检查启动和同步结果。代码回退后同样重启，保留数据库。
4. 变更站点配置时检查证书路径、域名与允许的网页来源。先执行 `sudo nginx -t`，通过后再执行 `sudo systemctl reload nginx`。Certbot 定时续期并重新加载 Nginx。
5. 核对 [版本清单](https://quotes.52jdk.com/manifest.json) 和 [完整快照](https://quotes.52jdk.com/snapshot.json) 的 revision、marketMeta、staleMarkets 和市场数量。入库时间不代表交易所成交时间。主源中断后重点看 retained 和 lastError。

新实例上线前用同一服务用户和数据库路径执行一次 `server/quotes.py --bootstrap-all --export /var/lib/stock-planet/seed.json` 初始化所有市场。不要在后台发布进程运行时并行初始化。域名使用 A 记录，公网 IP 变更后需更新解析。

## 采集心跳和历史快照

行情调度循环正常完成后，约每 30 秒更新清单的 `heartbeatAt`，不改变行情版本和入库时间。耗时采集可能延长间隔。网页发现心跳缺失或超过 3 分钟时提示采集延迟。盘中从最近开市、午休结束或成功同步起算，超过两个刷新周期未更新会标记该市场。收盘 7 分钟后仍缺少收盘 2 分钟后采集的记录时也会标记。以上检查无法识别上游成功返回的陈旧报价。

发布时一并安装 `server/archive.py`。此模块在 `market.db` 同目录创建独立的 `archive.db`，不要放进站点目录。首次保存已有成功样本，随后按市场去重，只保存有效行，成交额单位为亿本币。保存近 7 天的变化记录，之后每个交易日保留最后一份至 90 天。没有可靠交易日历时，交易日为空，仅按 UTC 采集日清理。单库上限 1 GiB，接近上限提前淘汰旧记录，磁盘剩余不足 2 GiB 时跳过归档。定期查看 `journalctl -u stock-planet` 中的 `[archive]` 日志。

在服务器端按时间读取最近一份 A 股记录（使用含时区的 ISO 时间）：

```sh
cd /opt/stock-planet/server
sudo -u stockplanet ../venv/bin/python -B - <<'PY'
from datetime import datetime, timezone
from pathlib import Path
from archive import replay
sample = replay(Path("/var/lib/stock-planet/archive.db"), "CN", datetime.now(timezone.utc).isoformat())
if sample:
    print(sample["session"], sample["captured"], len(sample["quotes"]))
PY
```

## 回放接口

仅将 `GET /api/replay` 代理到本地详情服务，与其他只读接口共用限流规则。默认返回可用的 `[UTC 采集时间, 市场代码]` 列表。指定 `at`（列表中的精确 UTC 时间）和 `markets`（逗号分隔的市场代码）后，返回各市场截至该时点的最后一份样本，`fields` 标明 `rows` 的列顺序。目标样本已被清理时返回 404，重新读取时间轴即可。接口不提供数据库文件或任意 SQL 查询。

## 详情服务

`QUOTE_DETAILS_PORT` 控制本机监听端口。只允许查询当前行情名单中的股票。升级时一并安装 `cn_companies.py`、`profiles.py`、`price_history.py` 和对应的数据库模块。线上前端使用 `VITE_QUOTE_API_URL` 读取详情，行情仍使用 `VITE_MARKET_FEED`。部署后核对行业匹配数量、日线和档案响应，并确认 Nginx 未代理健康检查或数据库路径。
