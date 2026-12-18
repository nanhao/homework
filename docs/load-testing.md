# 压力测试

简体中文 | [English](load-testing.en.md)

压力测试使用 [k6](https://k6.io) 编写，脚本位于 `loadtest/`。Node.js 运行器
（`loadtest/run.mjs`）会在 Docker 中启动 k6，因此无论应用以何种方式运行，都需要 Node.js 和
Docker。以下命令均在仓库根目录执行。

请按后端的运行方式选择对应章节。

## 1. 本地运行

如果项目是本地运行方式启动的，按下面两步直接运行即可。

### 第一步：造数据

直接造约 50 万行：

```bash
node loadtest/run.mjs create-vu -e VUS=30 -e DURATION=60s
```

- `VUS=30`：虚拟用户数峰值，并发从 0 线性递增到 30
- `DURATION=60s`：升压时长，即并发在 60 秒内从 0 递增到 30

该命令期间持续调用 `POST /transactions` 创建交易，通常可造出约 50 万行数据（实际数量取决于机器
性能；直接看前端页面显示的总条数即可，不足时调大 `VUS` 或 `DURATION` 再跑一次）。

注意：本地运行时 k6 经由 Docker 转发访问后端，会限制 k6 的并发数；建议使用 Docker Compose 方式
启动，并加上 `--network homework_default` 参数。

### 第二步：运行压测场景

```bash
node loadtest/run.mjs create-vu -e VUS=30 -e DURATION=60s    # POST /transactions 递增并发压测
node loadtest/run.mjs list-vu -e VUS=30 -e DURATION=60s      # GET /transactions 递增并发压测
node loadtest/run.mjs modify-vu -e VUS=30 -e DURATION=60s    # 先 list 再逐个 PATCH 100 行，需 >= 100 行
node loadtest/run.mjs delete-vu -e VUS=30 -e DURATION=60s    # 先 list 再逐个 DELETE 100 行，破坏性，需 >= 100 行
node loadtest/run.mjs mixed-vu -e VUS=30 -e DURATION=60s     # 80% 读 / 20% 写，需已有数据
```

第一次运行会拉取 k6 镜像 `grafana/k6:latest`；如果拉不下来，可以用 `--image` 换源，
例如 `--image docker.1ms.run/grafana/k6:latest`。

重置本地 Redis 用 `redis-cli FLUSHALL`。

## 2. Docker Compose

先启动 API 栈（或直接 `docker compose up --build -d` 启动完整栈）：

```bash
docker compose up --build -d redis backend
```

如果这里卡住，通常是 Redis 镜像拉不下来：`docker-compose.yml` 中 Redis 的镜像写死了
`docker.1ms.run/library/redis:7-alpine`（`docker.1ms.run` 源），换源直接修改该 `image` 字段即可
（参见 [docker-pull-troubleshooting.md](docker-pull-troubleshooting.md)）。

然后执行与上文相同的 `node loadtest/run.mjs ...` 命令。默认压测目标是
`http://host.docker.internal:8080`，会先打到本机 Docker 再转发到后端，可能限制性能；
可以加上 `--network homework_default` 参数直接访问后端：

```bash
node loadtest/run.mjs create-vu --network homework_default -e VUS=30 -e DURATION=60s
node loadtest/run.mjs list-vu --network homework_default -e VUS=30 -e DURATION=60s
node loadtest/run.mjs modify-vu --network homework_default -e VUS=30 -e DURATION=60s
node loadtest/run.mjs delete-vu --network homework_default -e VUS=30 -e DURATION=60s
node loadtest/run.mjs mixed-vu --network homework_default -e VUS=30 -e DURATION=60s
```

压测结束后执行 `docker compose down` 关闭服务即可。

完整选项与场景说明：[manual.md](manual.md#7-load-testing-k6)。
