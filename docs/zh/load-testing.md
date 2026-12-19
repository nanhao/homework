# 压力测试

简体中文 | [English](../load-testing.md)

压力测试使用 [k6](https://k6.io) 编写，脚本位于 `loadtest/`。Node.js 运行器
（`loadtest/run.mjs`）会在 Docker 中启动 k6，因此需要 Node.js 和 Docker。以下命令均在仓库根目录执行。

压测针对 Docker Compose 启动的后端：运行器通过 `--network homework_default` 加入 Compose 网络，
k6 直接调用 `http://backend:8080`，不经过 Docker 宿主机端口转发。Windows、macOS、Linux 行为一致。

## 1. 启动后端

启动服务（首次启动需要build镜像会比较久）：

```bash
docker compose up -d
```

## 2. 造数据

直接用压测脚本造数据：

```bash
node loadtest/run.mjs create-vu --network homework_default -e VUS=30 -e DURATION=60s
```

- `VUS=30`：虚拟用户数峰值，并发从 0 线性递增到 30
- `DURATION=60s`：升压时长，即并发在 60 秒内从 0 递增到 30

该命令期间持续调用 `POST /transactions` 创建交易，通常可造出几十万行数据（实际数量取决于机器
性能；直接看前端页面显示的总条数即可，不足时调大 `VUS` 或 `DURATION` 再跑一次）。

## 3. 运行压测场景

```bash
node loadtest/run.mjs create-vu --network homework_default -e VUS=30 -e DURATION=60s    # POST /transactions 递增并发压测
node loadtest/run.mjs list-vu --network homework_default -e VUS=30 -e DURATION=60s      # GET /transactions 递增并发压测
node loadtest/run.mjs modify-vu --network homework_default -e VUS=30 -e DURATION=60s    # 先 list 再逐个 PATCH 100 行，需 >= 100 行
node loadtest/run.mjs delete-vu --network homework_default -e VUS=30 -e DURATION=60s    # 先 list 再逐个 DELETE 100 行，破坏性，需 >= 100 行
node loadtest/run.mjs mixed-vu --network homework_default -e VUS=30 -e DURATION=60s     # 80% 读 / 20% 写，需已有数据
```

所有 `*-vu` 场景还支持 `-e HOLD=30s`：递增到 `VUS` 后按指定时长保持该并发，使结果包含
稳态窗口，而不仅仅是递增过程。

第一次运行会拉取 k6 镜像 `grafana/k6:latest`；如果拉不下来，可以用 `--image` 换源，
例如 `--image docker.1ms.run/grafana/k6:latest`。

压测之间如需清空数据，可重启后端容器：`docker compose restart backend`（内存 H2 数据库位于容器内，重启即清空）。

压测结束后执行 `docker compose down` 关闭服务即可。

本机实测（`mixed-vu` 递增并发）：

```bash
node loadtest/run.mjs mixed-vu --network homework_default -e VUS=100 -e DURATION=60s
```

并发递增到约 `qps` 8000 左右时 CPU 已跑满，性能达到瓶颈（压测机与目标服务共用同一台机器的 CPU）。实际项目中压测机与目标服务应分属不同机器，并针对特定资源（如 CPU、内存、网络）观察性能表现。

## 4. 报告

除非传入 `--no-report`，每次压测都会在仓库根目录的 `reports/` 下生成两个文件：

- `reports/<scenario>-<timestamp>.json` —— k6 原生的 `--summary-export` 输出：原始指标、checks 与阈值结果。
- `reports/<scenario>-<timestamp>.html` —— 运行器根据该 JSON 渲染的自包含 HTML 报告：PASS/FAIL 结论、关键指标卡片、Timeline 曲线图（每秒请求速率、延迟 avg/p95/p99，`mixed-vu` 另有按操作的请求速率曲线）、`mixed-vu` 的分操作明细（耗时来自 `mixed_<op>_duration` Trend）、阈值结果、checks 与全部 k6 指标。

HTML 文件可直接用浏览器打开，不加载任何外部资源。曲线图的数据来自压测过程中按秒桶记录的 `timeline_*` 指标（`lib/timeline.js`）；若 summary 不含这些指标，报告会自动省略 Timeline 区块。若 k6 在写出 summary 之前就退出（例如 `setup()` 中止），运行器会打印警告并跳过 HTML 报告，同时仍透传 k6 的退出码。

完整选项与场景说明：[manual.md](manual.md#7-压力测试k6)。
