# homework

[English](README.md) | 简体中文

银行交易管理应用：React 前端界面 + Spring Boot REST API，交易数据保存在内存型 Redis 存储中。

## 技术栈

| 部分 | 技术 |
| --- | --- |
| 后端 | Java 21、Spring Boot 4.2、Redisson（Redis）、MapStruct、Bean Validation、Maven |
| 前端 | React 19、TypeScript、Vite、Vitest |
| 部署 | Docker、Docker Compose、Kubernetes（原生 YAML 清单） |
| 压力测试 | k6，通过 `loadtest/` 下的 Node.js 运行器驱动 |

对外端口统一在根目录 `.env` 中配置（`FRONTEND_PORT=3000`，`BACKEND_PORT=8080`）。

## 作业说明

1. 作业要求使用内存数据库，因此存储层选用了 Redis（Redisson）。
2. 未使用关系型数据库，分页无法做基于 SQL 的优化，只能借助 Redis 的游标（HSCAN）逐页扫描，跳过前 `start` 条后取 `pageSize` 条。
3. 同样由于未使用关系型数据库，没有实现乐观锁：`version` 字段会递增，但更新时并不校验版本（代码中已注释说明）。
4. 同样因为无关系型数据库，幂等与防重入也是将就方案：用 `referenceNo_<referenceNo>` 的原子 `SET NX` 拦截重复创建（key 未设置过期时间）。实际项目中通常用带过期时间的 Redis key 做去重，并以唯一索引兜底。
5. 作业里使用到了 mybatis-plus 版本的雪花id生成器，仅作为示例。该生成器在 k8s 集群环境中不可用，实际项目中需使用特定改造版本。

## 运行

以下三种运行方式**任选其一**即可（三选一，不需要全部执行）。

### 1. 本地运行

前置条件：JDK 21、Maven 3.9+、Node.js 22，且 Redis 已在本地 `6379` 端口运行。

```bash
# 终端 1 - 后端 -> http://localhost:8080
cd backend
mvn spring-boot:run

# 终端 2 - 前端 -> http://localhost:3000
cd frontend
npm install
npm run dev
```

### 2. Docker Compose

前置条件：安装 Docker 及 Compose 插件。

```bash
docker compose up --build -d
```

若卡住，通常是 Redis 镜像拉不下来：`docker-compose.yml` 中 Redis 镜像写死了
`docker.1ms.run/library/redis:7-alpine`（`docker.1ms.run` 源），换源直接修改该 `image` 字段即可
（参见 [docs/zh/docker-pull-troubleshooting.md](docs/zh/docker-pull-troubleshooting.md)）。

| 地址 | 说明 |
| --- | --- |
| `http://localhost:3000` | 前端界面 |
| `http://localhost:8080/transactions` | REST API |

停止并清空全部数据（Redis 仅内存存储）：

```bash
docker compose down
```

### 3. Kubernetes

见 [docs/zh/kubernetes.md](docs/zh/kubernetes.md)。仅适用于在本地 Docker Desktop 中启用了 Kubernetes 集群的情况。

## 测试

```bash
# 后端：API 测试（MockMvc + Mock Redis，无需真实 Redis 服务）+ 上下文加载测试
cd backend
mvn test

# 前端：Vitest 单元与组件测试
cd frontend
npm test
```

## 压力测试

见 [docs/zh/load-testing.md](docs/zh/load-testing.md)。

## API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `POST` | `/transactions` | 创建（校验失败返回 400，`referenceNo` 重复返回 409） |
| `GET` | `/transactions?start=0&pageSize=10` | 分页查询并返回 `total`（`pageSize` 超出 0–100 返回 400） |
| `PATCH` | `/transactions` | 修改（校验失败返回 400，不存在返回 404） |
| `DELETE` | `/transactions/{id}` | 删除（不存在返回 404） |

```bash
curl -X POST http://localhost:8080/transactions -H "Content-Type: application/json" \
  -d '{"referenceNo":"REF-0001","sourceAccount":"ACC-001","targetAccount":"ACC-002","amount":250.75,"type":"TRANSFER","status":"PENDING"}'
```

完整命令手册与目录说明：[docs/zh/manual.md](docs/zh/manual.md)。
