# homework

[English](README.md) | 简体中文

银行交易管理应用：React 前端界面 + Spring Boot REST API，交易数据保存在内存型 H2 数据库中。

## 技术栈

| 部分 | 技术 |
| --- | --- |
| 后端 | Java 21、Spring Boot 4.2、H2（内存模式）、MyBatis-Plus、MapStruct、Bean Validation、Maven |
| 前端 | React 19、TypeScript、Vite、Vitest |
| 部署 | Docker、Docker Compose、Kubernetes（原生 YAML 清单） |
| 压力测试 | k6，通过 `loadtest/` 下的 Node.js 运行器驱动 |

对外端口统一在根目录 `.env` 中配置（`FRONTEND_PORT=3000`，`BACKEND_PORT=8080`）。

## 作业说明

1. 作业要求使用内存数据库，因此后端采用 H2 的内嵌内存模式（`jdbc:h2:mem:homework;DB_CLOSE_DELAY=-1`），无需任何外部服务，启动时由 `schema.sql` 创建 `transactions` 表。
2. 分页直接使用 SQL：`ORDER BY id DESC LIMIT pageSize OFFSET start` 取当前页，`COUNT(*)` 取 `total`，列表顺序确定（最新的在前）。
3. 使用 `version` 字段实现了乐观锁：列表响应返回每行的 `version`，PATCH 必须带上该 `version`，更新语句为 `UPDATE ... SET ..., version = version + 1 WHERE id = ? AND version = ?`。若期间已有其他请求修改过该行，则更新不到任何行，接口返回 409 Conflict；前端会提示错误并保持编辑弹窗打开。
4. 防重入由数据库约束兜底：`UNIQUE(reference_no)` 在插入时原子地拦截重复的 `referenceNo`，接口将其映射为 409 Conflict。
5. ID 由 MyBatis-Plus（`@TableId(type = IdType.ASSIGN_ID)`）在插入时生成雪花 ID。注意：MyBatis-Plus 默认的雪花 ID 生成器只适用于单实例场景，在 Kubernetes 集群环境下不适用，实际项目需要替换成针对集群环境改造过的版本（例如统一分配 workerId 的自定义实现）。
6. 内存数据库的数据位于后端进程内部，因此 Kubernetes 部署保持单副本，后端重启后数据即清空。同时 H2 本身就是进程内内存，无需再额外引入缓存层。

## 运行

以下三种运行方式**任选其一**即可（三选一，不需要全部执行）。

### 1. 本地运行

前置条件：JDK 21、Maven 3.9+、Node.js 22。

```bash
# 终端 1 - 后端 -> http://localhost:8080
cd backend
mvn spring-boot:run

# 终端 2 - 前端 -> http://localhost:3000
cd frontend
npm install
npm run dev
```

如果 Maven Central 较慢，可在后端 Maven 命令中加上 `-s maven-settings.xml`，通过仓库内置的阿里云镜像下载（例如 `mvn -s maven-settings.xml spring-boot:run`）。

### 2. Docker Compose

前置条件：安装 Docker 及 Compose 插件。

```bash
docker compose up -d
```

首次启动会先构建镜像，会比较久。

后端镜像构建同样通过内置的 `backend/maven-settings.xml` 走阿里云镜像下载 Maven 依赖。

| 地址 | 说明 |
| --- | --- |
| `http://localhost:3000` | 前端界面 |
| `http://localhost:8080/transactions` | REST API |

停止并清空全部数据（内存数据库位于后端容器的内存中）：

```bash
docker compose down
```

### 3. Kubernetes

见 [docs/zh/kubernetes.md](docs/zh/kubernetes.md)。仅适用于在本地 Docker Desktop 中启用了 Kubernetes 集群的情况。

## 测试

```bash
# 后端：API 测试（MockMvc 直连真实内存 H2 数据库，无 Mock）+ 上下文加载测试
cd backend
mvn test

# 前端：Vitest 单元与组件测试
cd frontend
npm test
```

## 压力测试

见 [docs/zh/load-testing.md](docs/zh/load-testing.md)。除非传入 `--no-report`，每次压测都会在
`reports/` 下生成自包含的 HTML 报告和 k6 原始 summary JSON。

## API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `POST` | `/transactions` | 创建（校验失败返回 400，`referenceNo` 重复返回 409） |
| `GET` | `/transactions?start=0&pageSize=10` | 分页查询并返回 `total`（`pageSize` 超出 0–100 返回 400） |
| `PATCH` | `/transactions` | 修改（必须携带该行 `version`；校验失败返回 400，不存在返回 404，版本过期返回 409） |
| `DELETE` | `/transactions/{id}` | 删除（不存在返回 404） |

```bash
curl -X POST http://localhost:8080/transactions -H "Content-Type: application/json" \
  -d '{"referenceNo":"REF-0001","sourceAccount":"ACC-001","targetAccount":"ACC-002","amount":250.75,"type":"TRANSFER","status":"PENDING"}'

# PATCH 需携带 GET /transactions 返回的 id 与 version，version 过期返回 409
curl -X PATCH http://localhost:8080/transactions -H "Content-Type: application/json" \
  -d '{"id":1,"version":0,"sourceAccount":"ACC-001","targetAccount":"ACC-002","amount":300.00,"type":"TRANSFER","status":"COMPLETED"}'
```

完整命令手册与目录说明：[docs/zh/manual.md](docs/zh/manual.md)。
