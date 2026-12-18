# 项目手册

简体中文 | [English](../manual.md)

作业应用（银行交易管理）的完整命令参考与目录说明。[README.zh-CN.md](../../README.zh-CN.md)
是快速开始概览；本手册是运行、测试、部署和排障时的日常参考。

> **Shell 说明：** 除非标注 **PowerShell**，命令均以类 bash 的 shell（Linux、macOS、Git Bash、WSL）为准。
> Windows PowerShell 5.1 不支持 `&&` —— 请将命令分行执行，或用 `;` 分隔。

## 目录

1. [前置条件](#1-前置条件)
2. [目录说明](#2-目录说明)
3. [端口配置（.env）](#3-端口配置env)
4. [本地开发](#4-本地开发)
5. [Docker Compose](#5-docker-compose)
6. [Kubernetes](#6-kubernetes)
7. [压力测试（k6）](#7-压力测试k6)
8. [REST API 参考与 curl 命令](#8-rest-api-参考与-curl-命令)
9. [排障命令](#9-排障命令)

---

## 1. 前置条件

| 工具 | 版本 | 用途 |
| --- | --- | --- |
| Java (JDK) | 21 | 后端构建、运行与测试（`pom.xml` 将 `java.version` 设为 21；项目基于 Spring Boot 4.x） |
| Maven | 3.9+ | 后端构建、测试、打包 |
| Node.js + npm | 22 LTS | 前端开发/构建/测试，以及 `loadtest/run.mjs` 运行器（运行器只需 Node 18+） |
| Redis | 7 | 不使用 Docker 的本地后端运行（`localhost:6379`） |
| Docker + Compose 插件 | 较新版本 | Docker Compose 部署、镜像构建、k6 运行器 |
| kubectl + Kubernetes 集群 | 任意（kind、minikube、Docker Desktop） | Kubernetes 部署 |
| k6 | 最新版 | 在 Docker 之外直接运行压测 |

---

## 2. 目录说明

```text
homework/
├── backend/                  # Spring Boot 4 REST API（Java 21，Maven）
│   ├── src/main/java/com/example/homework/
│   │   ├── advices/          # 全局异常处理器
│   │   ├── configurations/   # Spring MVC 配置（CORS）
│   │   ├── controllers/      # REST 控制器（/transactions）
│   │   ├── exceptions/       # 自定义运行时异常
│   │   ├── mappers/          # MapStruct DTO <-> 实体映射
│   │   ├── models/
│   │   │   ├── dto/request/  # 请求体
│   │   │   ├── dto/response/ # 响应体
│   │   │   ├── entity/       # 存储在 Redis 中的 Transaction 实体
│   │   │   └── enums/        # TransactionType、TransactionStatus
│   │   ├── services/         # 业务逻辑 + Redis 持久化
│   │   ├── validations/      # Bean Validation 约束（targetAccount 规则）
│   │   └── HomeworkApplication.java
│   ├── src/main/resources/   # application.yml
│   ├── src/test/java/com/example/homework/  # JUnit + MockMvc 测试
│   ├── target/               # Maven 构建输出（生成）
│   ├── Dockerfile
│   ├── .dockerignore
│   └── pom.xml
├── frontend/                 # React 19 + TypeScript SPA（Vite、Vitest）
│   ├── src/
│   │   ├── api/              # fetch 客户端 + 测试
│   │   ├── components/       # UI 组件 + 测试
│   │   ├── hooks/            # 数据加载 hook
│   │   ├── test/             # Vitest 初始化
│   │   ├── utils/            # 格式化与校验辅助函数
│   │   ├── App.tsx           # 根组件（+ App.test.tsx）
│   │   ├── main.tsx
│   │   ├── styles.css
│   │   ├── types.ts
│   │   └── vite-env.d.ts
│   ├── dist/                 # 生产构建输出（生成）
│   ├── node_modules/         # npm 依赖（生成）
│   ├── index.html
│   ├── vite.config.ts
│   ├── tsconfig.json
│   ├── package.json
│   ├── package-lock.json
│   ├── nginx.conf
│   ├── Dockerfile
│   └── .dockerignore
├── docs/                     # 文档（英文）
│   ├── manual.md             # 本命令手册与目录说明（英文）
│   ├── kubernetes.md         # 本地 Docker Desktop Kubernetes 部署指南（英文）
│   ├── load-testing.md       # k6 压测快速开始（英文）
│   ├── docker-pull-troubleshooting.md  # 镜像源拉取排障（英文）
│   └── zh/                   # 中文文档（以此为准）
│       ├── manual.md         # 本命令手册与目录说明
│       ├── kubernetes.md     # 本地 Docker Desktop Kubernetes 部署指南
│       ├── load-testing.md   # k6 压测快速开始
│       └── docker-pull-troubleshooting.md
├── k8s/                      # 原生 Kubernetes 清单
├── loadtest/                 # k6 压测场景 + Node.js 运行器
├── .env                      # 共享的宿主机端口配置
├── .env example              # .env 的模板副本（文件名带空格）
├── docker-compose.yml        # 一键容器化部署
├── deploy-k8s.ps1            # Windows/PowerShell Kubernetes 部署脚本
├── deploy-k8s.sh             # Linux/macOS/Git Bash Kubernetes 部署脚本
├── README.md                 # 英文概览
├── README.zh-CN.md           # 中文概览
└── .gitignore
```

### 2.1 仓库根目录

| 路径 | 说明 |
| --- | --- |
| `.env` | 宿主机对外端口的唯一配置来源（`FRONTEND_PORT=3000`，`BACKEND_PORT=8080`）。由 Vite、Spring Boot（`application.yml` 导入它）、Docker Compose 和两个部署脚本读取。注释必须独占一行。 |
| `.env example` | `.env` 的模板副本。注意文件名用空格，不是点。 |
| `docker-compose.yml` | 定义三个服务：`redis`（7-alpine，禁用持久化，`/data` 挂载在 tmpfs）、`backend`（从 `./backend` 构建，映射 `${BACKEND_PORT}`，等待 Redis 健康）、`frontend`（从 `./frontend` 构建，映射 `${FRONTEND_PORT}`，等待后端健康）。 |
| `deploy-k8s.ps1` | PowerShell 一键构建 + 镜像分发 + 部署脚本。参数：`-SkipBuild`、`-Registry`、`-Tag`。 |
| `deploy-k8s.sh` | Bash 等价脚本。选项：`--skip-build`、`--registry`、`--tag`、`-h/--help`。 |
| `README.md` | 英文快速开始概览（运行、测试、压测）。 |
| `README.zh-CN.md` | 中文快速开始概览。 |
| `.gitignore` | 忽略 `target/`、`node_modules/`、`dist/`、`.idea/`、日志、操作系统文件。`.env` 有意不忽略：它只保存共享端口默认值，随仓库提交。 |

### 2.2 `backend/`

Spring Boot REST API。

| 路径 | 说明 |
| --- | --- |
| `pom.xml` | Maven 项目（Spring Boot 4.2.0 父 POM，Java 21）。依赖：Spring Web MVC、Spring Boot Validation（Bean Validation / Hibernate Validator）、Actuator、Spring Boot Test、Lombok、MyBatis-Plus（提供雪花 `Sequence` ID 生成器）、Redisson、MapStruct。编译插件按顺序运行注解处理器：Lombok、Lombok-MapStruct 绑定、MapStruct。 |
| `Dockerfile` | 多阶段构建：`maven:3.9-eclipse-temurin-21` 在缓存层解析依赖并跳过测试打包 jar；`eclipse-temurin:21-jre` 以非 root 用户 `appuser` 在 8080 端口运行 `/app/app.jar`。 |
| `.dockerignore` | 从 Docker 构建上下文中排除 `target/`、`.idea/`、`*.iml`。 |
| `target/` | Maven 构建输出（生成，已 gitignore；可用 `mvn clean` 安全删除）。 |
| `HomeworkApplication.java` | Spring Boot 入口。 |

`src/main/java/com/example/homework/` 内部：

| 路径 | 说明 |
| --- | --- |
| `advices/GlobalExceptionHandler.java` | `@RestControllerAdvice`，把异常转换为统一的 `ErrorResDTO` 响应体：重复的 referenceNo → 409，交易不存在 → 404，JSON/枚举格式错误或参数类型非法 → 400，请求体和查询参数的 Bean Validation 失败 → 400，并将所有违规信息拼接进 `message`（例如 `amount: must be greater than 0; referenceNo: must not be blank`），其他异常 → 500。 |
| `configurations/WebConfig.java` | CORS 配置；允许的来源来自 `app.cors.allowed-origins`（由 `FRONTEND_PORT` 构建），方法 GET/POST/PATCH/DELETE/OPTIONS，预检缓存 3600 秒。 |
| `controllers/TransactionController.java` | `/transactions` 下的端点：`POST` 创建、`PATCH` 修改、`DELETE /{id}` 删除、`GET` 分页列表。 |
| `exceptions/DuplicatedOperationException.java` | `referenceNo` 已存在时抛出（映射为 409 Conflict）。 |
| `exceptions/TransactionNotFoundException.java` | 修改/删除时 id 不存在时抛出（映射为 404 Not Found）。 |
| `mappers/TransactionMapper.java` | MapStruct 映射器：创建/修改 DTO → 实体，以及实体 → 响应行 DTO。 |
| `models/dto/request/TransactionRequest.java` | 暴露 `type` 和 `targetAccount` 的接口，供创建与修改 DTO 共用跨字段约束。 |
| `models/dto/request/CreateTransactionDTO.java` | `POST /transactions` 请求体：`referenceNo`、`sourceAccount`、`targetAccount`、`amount`、`type`、`status`；除 `targetAccount` 外均必填（TRANSFER/PAYMENT 时 `targetAccount` 必填），`referenceNo` 最长 128 字符，其他字符串最长 64 字符，amount > 0 且最多 2 位小数。 |
| `models/dto/request/ModifyTransactionDTO.java` | `PATCH /transactions` 请求体：`id` 加上可变字段（`referenceNo` 不可变且不接受）；与创建相同的 Bean Validation 规则且所有字段必填。 |
| `models/dto/request/ListTransactionDTO.java` | `GET /transactions` 查询参数：`pageSize`（0–100，`MAX_PAGE_SIZE`）、`start`（负值由服务层归零）。 |
| `models/dto/response/ListTransactionResDTO.java` | 列表响应 `{ "data": [...], "total": n }`；行中的 `id` 序列化为 JSON 字符串，因为 64 位雪花 ID 超出 JavaScript 安全整数范围。 |
| `models/dto/response/ErrorResDTO.java` | 统一错误响应体：`status`、`error`、`message`、`timestamp`。 |
| `models/entity/Transaction.java` | 存储在 Redis hash 中的实体：`id`、`referenceNo`、`sourceAccount`、`targetAccount`、`amount`、`type`、`status`、`createdAt`、`updatedAt`、`version`。 |
| `models/enums/TransactionType.java` | `DEPOSIT`、`WITHDRAWAL`、`TRANSFER`、`PAYMENT`。 |
| `models/enums/TransactionStatus.java` | `PENDING`、`COMPLETED`、`FAILED`、`REVERSED`。 |
| `services/TransactionService.java` | 基于 Redisson 的核心逻辑：Redis hash `transactions`（id → transaction），通过 Redis bucket `referenceNo_<referenceNo>` 以原子 `SET NX`（`trySet`）预占实现重复检测，雪花 ID，修改时 `version + 1` 并保持 `referenceNo` 不变，分页时按每批 100 条扫描 hash 并跳过前 `start` 条。 |
| `validations/ValidTargetAccount.java` | 类级别 Bean Validation 注解，要求 TRANSFER 和 PAYMENT 交易提供非空 `targetAccount`。 |
| `validations/TargetAccountValidator.java` | `@ValidTargetAccount` 对应的约束校验器。 |

资源与测试：

| 路径 | 说明 |
| --- | --- |
| `src/main/resources/application.yml` | 应用名；可选导入仓库根目录的 `.env`；排除 JDBC 自动配置；Redis 位于 `localhost:6379` 数据库 0；HTTP 端口来自 `BACKEND_PORT`（默认 8080）；启用 `/actuator/health/liveness` 和 `/actuator/health/readiness`；CORS 来源来自 `FRONTEND_PORT`。 |
| `src/test/java/com/example/homework/TransactionApiTest.java` | 通过 MockMvc 和基于内存集合的 Mock Redisson 客户端运行的 23 个 API 测试（无需 Redis 服务）：覆盖全部四个端点、重复/并发重复创建（409）、请求校验失败（缺失/空白字段、非法金额、targetAccount 规则、PATCH 缺少 id、`pageSize` 边界）（400）、畸形请求体（400）、行不存在（404）、非数字 id（400）、分页边界情况、字符串 id 序列化、CORS 预检允许/拒绝。 |
| `src/test/java/com/example/homework/HomeworkApplicationTests.java` | 使用 Mock `RedissonClient` 的上下文加载冒烟测试。 |
| `src/test/java/com/example/homework/controllers/`、`services/` | 空的占位目录，预留用于后续控制器/服务层单元测试。 |

### 2.3 `frontend/`

React 19 + TypeScript 单页应用。

| 路径 | 说明 |
| --- | --- |
| `package.json` / `package-lock.json` | 脚本（`dev`、`build`、`preview`、`test`、`test:watch`）与依赖（React、Vite、Vitest、Testing Library）。 |
| `index.html` | Vite HTML 入口页。 |
| `vite.config.ts` | Vite + Vitest 配置：读取仓库根目录 `.env`；开发服务器监听 `FRONTEND_PORT` 并启用 `strictPort`；将 `/transactions` 代理到 `http://localhost:<BACKEND_PORT>`；jsdom 测试环境加载 `src/test/setup.ts`。 |
| `tsconfig.json` | 严格 TypeScript 配置（`noEmit`、bundler 模块解析、Vitest 全局类型）。 |
| `Dockerfile` | 多阶段：`node:22-alpine` 执行 `npm ci` 和 `npm run build`；`nginx:alpine` 在 80 端口提供 `dist/`。设置 `NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1` 和默认 `BACKEND_URL=http://backend:8080`。 |
| `nginx.conf` | 容器启动时渲染到 `/etc/nginx/conf.d/default.conf`。提供静态文件及 SPA 回退（`try_files ... /index.html`），并将 `/transactions` 反向代理到 `${BACKEND_URL}`（动态解析），同时保留原始 Host/端口头。 |
| `.dockerignore` | 从 Docker 构建上下文中排除 `node_modules/`、`dist/`、`.idea/`。 |
| `dist/` | 生产构建输出（由 `npm run build` 生成，已 gitignore）。 |
| `node_modules/` | 已安装的 npm 依赖（生成，已 gitignore）。 |
| `src/main.tsx` | React 启动入口。 |
| `src/App.tsx` | 根组件：交易表格、创建/编辑弹窗、删除确认对话框、分页控件、toast 提示、错误横幅。 |
| `src/App.test.tsx` | 应用级组件测试。 |
| `src/types.ts` | 共享 TypeScript 类型（`Transaction`、枚举、表单值、API 响应）。 |
| `src/styles.css` | 全局样式表。 |
| `src/vite-env.d.ts` | Vite 类型引用。 |
| `src/api/transactions.ts` | fetch 客户端：`listTransactions`、`createTransaction`、`modifyTransaction`、`deleteTransaction`；抛出携带状态码和后端错误信息的 `ApiError`。 |
| `src/api/transactions.test.ts` | API 客户端测试。 |
| `src/components/TransactionTable.tsx` | 当前页的只读表格，带编辑/删除操作。 |
| `src/components/TransactionFormModal.tsx` | 带字段校验的创建/编辑表单弹窗（+ `TransactionFormModal.test.tsx`）。 |
| `src/components/ConfirmDialog.tsx` | 删除操作使用的通用确认对话框。 |
| `src/components/Pagination.tsx` | 匹配后端 `start`/`pageSize` 契约的偏移分页控件（+ `Pagination.test.tsx`）。 |
| `src/components/Toast.tsx` | 成功/错误 toast 提示。 |
| `src/hooks/useTransactions.ts` | 加载一页交易，保持 `page`/`pageSize`/`total` 同步，当前页变空时自动回退，并提供 `reload`。 |
| `src/utils/format.ts` | `formatAmount`（2 位小数）和 `formatDateTime` 辅助函数。 |
| `src/utils/validation.ts` | 前端表单校验，对应核心后端规则（必填字段、TRANSFER/PAYMENT 必填 targetAccount、金额为正且最多 2 位小数）；长度上限和整数位数限制由后端校验。 |
| `src/test/setup.ts` | Vitest 初始化（加载 `@testing-library/jest-dom`）。 |

### 2.4 `k8s/`

命名空间 `homework` 的原生 Kubernetes 清单。文件名带前缀，因此
`kubectl apply -f k8s/` 会先创建命名空间，再创建命名空间内资源。

| 文件 | 内容 |
| --- | --- |
| `00-namespace.yaml` | 命名空间 `homework`。 |
| `10-redis.yaml` | Redis Deployment（1 副本，`redis:7-alpine`，禁用持久化，`/data` 挂载在基于内存的 `emptyDir`，`redis-cli ping` 探针，CPU/内存 requests 与 limits）+ 端口 6379 的 ClusterIP Service `redis`。 |
| `20-backend.yaml` | 后端 Deployment（1 副本，`homework-backend:latest`，`imagePullPolicy: IfNotPresent`，环境变量 `SPRING_DATA_REDIS_HOST=redis`，startup/readiness 探针 `/actuator/health`，liveness 探针 `/actuator/health/liveness`，资源配置）+ 端口 8080 的 ClusterIP Service `backend`。 |
| `30-frontend.yaml` | 前端 Deployment（1 副本，`homework-frontend:latest`，`imagePullPolicy: IfNotPresent`，环境变量 `BACKEND_URL=http://backend.homework.svc.cluster.local:8080`，`/` 上的 HTTP 探针，资源配置）+ 端口 80 的 ClusterIP Service `frontend`。 |

### 2.5 `loadtest/`

k6 压测场景与跨平台 Node.js 运行器。

| 路径 | 说明 |
| --- | --- |
| `run.mjs` | 零依赖 Node.js 运行器，在 Docker 中启动 `grafana/k6`，把 `loadtest/` 挂载到 `/scripts`，传入 `BASE_URL` 和 `-e` 参数，并透传 k6 退出码。 |
| `lib/common.js` | 共享辅助函数：`getBaseUrl`、递增并发配置读取（`VUS`、`DURATION`）、生成唯一 referenceNo 的请求体构造器、四个端点的 HTTP 辅助函数、共享 check、thresholds，以及 `qps` 峰值速率采样器。 |
| `create-vu.js` | `POST /transactions` 的 ramping-vus 压测，使用唯一 referenceNo。参数：`VUS`、`DURATION`。 |
| `list-vu.js` | `GET /transactions` 的 ramping-vus 压测，`start` 在 `[0, 200]` 内随机。参数：`VUS`、`DURATION`、`PAGE_SIZE`（默认 20，范围 1–100）。 |
| `modify-vu.js` | ramping-vus 批量测试：先列出前 100 行，再逐行 `PATCH`。需要 ≥ 100 条现有数据。参数：`VUS`、`DURATION`。 |
| `delete-vu.js` | ramping-vus 批量测试：先列出前 100 行，再逐行 `DELETE`（接受 200 或 404）。需要 ≥ 100 条现有数据；破坏性。参数：`VUS`、`DURATION`。 |
| `mixed-vu.js` | ramping-vus 混合负载：80% 列表，create/modify/delete 各 6.67%。需要现有数据（`setup()` 会列出 100 行的一页，为空则中止）。参数：`VUS`、`DURATION`。 |

### 2.6 `docs/`

所有文档均同时提供英文版（`docs/`）和中文版（`docs/zh/`），内容以中文版为准。

| 路径 | 说明 |
| --- | --- |
| `manual.md` | 本命令手册与目录说明（英文）。 |
| `kubernetes.md` | 本地 Docker Desktop Kubernetes 部署快速指南（部署、端口转发、清理）（英文）。 |
| `load-testing.md` | k6 压测快速开始（英文）：本地运行 vs Docker Compose、场景、参数、阈值、造数/重置。 |
| `docker-pull-troubleshooting.md` | 中文镜像源下 `docker pull` 卡住的诊断与修复（英文）：`registry-mirrors` 中的失效镜像源、探测镜像源、从可用镜像源拉取并重新打标签。 |
| `zh/manual.md` | 本手册的中文版本。 |
| `zh/kubernetes.md` | `kubernetes.md` 的中文版本。 |
| `zh/load-testing.md` | `load-testing.md` 的中文版本。 |
| `zh/docker-pull-troubleshooting.md` | `docker-pull-troubleshooting.md` 的中文版本。 |

---

## 3. 端口配置（.env）

仓库根目录 `.env` 中的默认值：

| 变量 | 默认值 | 使用方 |
| --- | --- | --- |
| `FRONTEND_PORT` | `3000` | Vite 开发服务器、Docker Compose 宿主机端口映射、UI 的 `kubectl port-forward`、后端 CORS 允许列表 |
| `BACKEND_PORT` | `8080` | Spring Boot 本地服务、Vite 开发代理、Docker Compose 宿主机端口映射、API 的 `kubectl port-forward` |

容器内端口固定：nginx `80`、backend `8080`、Redis `6379`。

编辑 `.env`（纯 `KEY=VALUE` 行，注释独占一行）后，重启正在运行的进程以使用新值。

---

## 4. 本地开发

### 4.1 Redis 前置条件

本地开发需要 Redis 已在 `localhost:6379` 运行；如何安装或启动由你决定（无需 Docker）。验证其可访问：

```bash
redis-cli ping        # 预期：PONG
```

### 4.2 后端命令（Maven）

在 `backend/` 目录执行：

```bash
cd backend
mvn spring-boot:run                              # 在 BACKEND_PORT（默认 8080）启动
mvn test                                         # 运行全部测试（23 个 API 测试 + 1 个上下文测试）
mvn -Dtest=TransactionApiTest test               # 只运行 API 测试
mvn -Dtest=HomeworkApplicationTests test         # 只运行上下文加载测试
mvn "-Dtest=TransactionApiTest#deleteTransaction_shouldRemoveTransaction" test   # 单个测试方法
mvn clean package                                # 编译、测试并构建 target/homework-backend-0.0.1-SNAPSHOT.jar
mvn -DskipTests package                          # 跳过测试打包（与 Docker 构建相同）
mvn clean                                        # 删除 target/
java -jar target/homework-backend-0.0.1-SNAPSHOT.jar   # 运行打包后的 jar（需要 localhost:6379 的 Redis）
```

> PowerShell 中请给 `-Dtest=Class#method` 加引号 —— 未加引号的 `#` 在 PowerShell 中会开始注释。

健康检查：

```bash
curl http://localhost:8080/actuator/health
curl http://localhost:8080/actuator/health/liveness
curl http://localhost:8080/actuator/health/readiness
```

后端会导入仓库根目录的 `.env`（`server.port=${BACKEND_PORT:8080}`），因此修改 `.env` 中的
`BACKEND_PORT` 也会改变本地端口。

### 4.3 前端命令（npm）

直接进入 `frontend/` 目录执行（不要在仓库根目录用 `npm --prefix`）：

```bash
cd frontend
npm install                                      # 安装依赖
npm ci                                           # 干净、严格按 lockfile 安装（Docker 构建使用）
npm run dev                                      # Vite 开发服务器运行在 FRONTEND_PORT（默认 3000），/transactions 代理到后端
npm run build                                    # tsc --noEmit 类型检查 + vite build 输出到 frontend/dist
npm run preview                                  # 本地预览生产构建（静态检查；无 API 代理）
npm test                                         # Vitest：运行一次全部测试
npm run test:watch                               # Vitest 监听模式
```

运行单个测试文件：

```bash
npx vitest run src/App.test.tsx
npx vitest run src/api/transactions.test.ts
npx vitest run src/components/Pagination.test.tsx
npx vitest run src/components/TransactionFormModal.test.tsx
```

当 Redis、后端和开发服务器都运行时，打开 `http://localhost:3000`（或你配置的 `FRONTEND_PORT`）。

---

## 5. Docker Compose

在仓库根目录执行。前置条件：Docker 及 Compose 插件。

### 5.1 生命周期命令

| 命令 | 用途 |
| --- | --- |
| `docker compose up --build -d` | 构建镜像并在后台启动 `redis`、`backend`、`frontend` |
| `docker compose up --build -d redis backend` | 只启动 Redis 和后端（足够用于 API 客户端和压测） |
| `docker compose build` | 重新构建全部镜像但不启动容器 |
| `docker compose build backend` | 重新构建单个服务（`backend` 或 `frontend`） |
| `docker compose ps` | 查看容器状态与健康状态 |
| `docker compose logs -f` | 跟踪所有服务日志 |
| `docker compose logs -f backend` | 跟踪单个服务日志（`redis`、`backend`、`frontend`） |
| `docker compose restart backend` | 重启单个服务 |
| `docker compose stop` | 停止容器但不删除 |
| `docker compose start` | 启动已停止的容器 |
| `docker compose down` | 停止并删除容器（所有内存数据被清空） |
| `docker compose down -v` | 同时删除匿名卷 |
| `docker compose config` | 渲染应用 `.env` 替换后的最终 Compose 文件（用于核对映射端口） |

### 5.2 数据查看与重置

Redis 将所有数据保存在内存中，RDB/AOF 持久化已禁用，因此 Redis 容器被删除或重启后所有交易数据都会丢失。

```bash
docker compose exec redis redis-cli FLUSHALL     # 立即删除全部交易和 referenceNo
docker compose exec redis redis-cli DBSIZE       # 当前存储的 key 数量
```

### 5.3 `docker compose up --build -d` 后的访问地址

| URL | 说明 |
| --- | --- |
| `http://localhost:3000` | UI（nginx 提供 SPA 并将 `/transactions` 代理到后端） |
| `http://localhost:8080/transactions` | REST API 直连 |
| `http://localhost:8080/actuator/health` | 健康检查（包含 Redis 连通性） |

端口来自 `.env`（`FRONTEND_PORT`、`BACKEND_PORT`）。Redis 仅在 Compose 网络内部使用，不发布到宿主机。

---

## 6. Kubernetes

命名空间：`homework`。Service 均为 `ClusterIP`，需通过 `kubectl port-forward` 访问。

### 6.1 自动部署脚本

**PowerShell（Windows）：**

```powershell
.\deploy-k8s.ps1                                       # 构建镜像、加载到集群、部署并等待 rollout
.\deploy-k8s.ps1 -SkipBuild                            # 复用已有的本地镜像
.\deploy-k8s.ps1 -Registry registry.example.com/team   # 打标签并推送到镜像仓库，更新 Deployment
.\deploy-k8s.ps1 -Registry registry.example.com/team -Tag v1.0.0
```

| 参数 | 说明 |
| --- | --- |
| `-SkipBuild` | 复用本地已有的 `homework-backend:latest` / `homework-frontend:latest` 镜像，不重新构建 |
| `-Registry <prefix>` | 集群可访问的镜像仓库前缀；镜像会被标记为 `<prefix>/homework-backend:<tag>` 和 `<prefix>/homework-frontend:<tag>`，推送后更新 Deployment 使用它们 |
| `-Tag <tag>` | 与 `-Registry` 配合使用的镜像标签（默认：当前时间戳 `yyyyMMdd-HHmmss`）；仅可与 `-Registry` 一起使用 |

**Bash（Linux、macOS、Git Bash、WSL）：**

```bash
./deploy-k8s.sh                                        # 构建、加载、部署并等待
./deploy-k8s.sh --skip-build
./deploy-k8s.sh --registry registry.example.com/team
./deploy-k8s.sh --registry registry.example.com/team --tag v1.0.0
./deploy-k8s.sh --help                                 # 用法
```

| 选项 | 说明 |
| --- | --- |
| `--skip-build` | 复用本地镜像，不重新构建 |
| `--registry <prefix>` | 集群可访问的镜像仓库前缀（也支持 `--registry=<prefix>`） |
| `--tag <tag>` | 与 `--registry` 配合使用的镜像标签（也支持 `--tag=<tag>`） |
| `-h`、`--help` | 显示用法 |

两个脚本的执行顺序：

1. 检查 `docker` 和 `kubectl`；读取当前 kubectl 上下文和节点名称。
2. 构建 `homework-backend:latest` 和 `homework-frontend:latest`（除非指定 `-SkipBuild` / `--skip-build`）。
3. 将镜像交付到集群：
   - 指定 `-Registry` / `--registry` 时：打标签并 `docker push`；通过 `kubectl set image` 更新 Deployment。
   - 否则，如果每个节点都是带 `ctr` 的 Docker 容器（Docker Desktop 内置 kind 节点、kind、k3d）：`docker save` → `docker cp` 到每个节点 → `ctr -n k8s.io images import`（同时加载 `redis:7-alpine`）。
   - 否则在存在相应 CLI 时回退到 `kind load docker-image` 或 `minikube image load`。
4. 应用 `k8s/`，然后更新 Deployment 镜像（registry 模式）或执行 `kubectl rollout restart` backend 和 frontend（本地模式，使 `:latest` Pod 使用新镜像）。
5. 等待 `deployment/redis`、`deployment/backend`、`deployment/frontend` rollout 完成（每个超时 180 秒）。
6. 使用 `.env` 中的端口打印 UI 和 API 的端口转发命令。

### 6.2 手动部署

```bash
# 1. 构建镜像
docker build -t homework-backend:latest ./backend
docker build -t homework-frontend:latest ./frontend

# 2. 让集群可用这些镜像（按集群类型选一种）
kind load docker-image homework-backend:latest homework-frontend:latest
minikube image load homework-backend:latest
minikube image load homework-frontend:latest

# Docker Desktop 内置 kind 节点（无 kind CLI）：导出、复制并逐节点导入
docker save -o homework-k8s-images.tar homework-backend:latest homework-frontend:latest redis:7-alpine
docker cp homework-k8s-images.tar <node-container>:/root/homework-k8s-images.tar
docker exec <node-container> ctr -n k8s.io images import /root/homework-k8s-images.tar

# 3. 部署
kubectl apply -f k8s/
kubectl -n homework get pods

# 4. 访问应用（每个端口转发单独一个终端）
kubectl -n homework port-forward svc/frontend 3000:80      # UI  -> http://localhost:3000
kubectl -n homework port-forward svc/backend 8080:8080     # API -> http://localhost:8080/transactions

# 5. 清理
kubectl delete -f k8s/
```

### 6.3 运维命令

| 命令 | 用途 |
| --- | --- |
| `kubectl config current-context` | 显示当前集群上下文 |
| `kubectl get nodes` | 列出集群节点 |
| `kubectl apply -f k8s/` | 重新应用全部清单 |
| `kubectl -n homework get pods -o wide` | 查看 Pod 状态、IP 与节点分布 |
| `kubectl -n homework get services` | 列出 Service 与 ClusterIP |
| `kubectl -n homework logs -f deployment/backend` | 跟踪后端日志 |
| `kubectl -n homework logs -f deployment/frontend` | 跟踪前端（nginx）日志 |
| `kubectl -n homework logs -f deployment/redis` | 跟踪 Redis 日志 |
| `kubectl -n homework rollout status deployment/backend --timeout=180s` | 等待 rollout 完成（`frontend`、`redis` 同理） |
| `kubectl -n homework rollout restart deployment/backend` | 重建后端 Pod（加载新的 `:latest` 镜像后需要） |
| `kubectl -n homework rollout restart deployment/frontend` | 重建前端 Pod |
| `kubectl -n homework set image deployment/backend backend=<registry>/homework-backend:<tag>` | 将后端 Deployment 指向已推送的镜像 |
| `kubectl -n homework set image deployment/frontend frontend=<registry>/homework-frontend:<tag>` | 将前端 Deployment 指向已推送的镜像 |
| `kubectl -n homework exec deployment/redis -- redis-cli FLUSHALL` | 清空全部交易 |
| `kubectl -n homework exec deployment/redis -- redis-cli DBSIZE` | 统计 Redis key 数量 |
| `kubectl -n homework delete pod -l app=redis` | 重启 Redis Pod（其基于内存的 `emptyDir` 数据会被清空） |
| `kubectl delete -f k8s/` | 删除清单创建的全部资源 |

> 前端 nginx 会解析 `BACKEND_URL`（默认 `http://backend:8080`，在 `k8s/30-frontend.yaml`
> 中覆盖为 `http://backend.homework.svc.cluster.local:8080`）。重命名后端 Service 时需要同步
> 更新该值。

---

## 7. 压力测试（k6）

压测场景在 `grafana/k6` Docker 镜像中针对正在运行的部署执行。

### 7.1 目标后端

压测场景在 `grafana/k6` Docker 镜像中运行，因此两种方式都需要 Node.js 和 Docker。请选择与后端
运行方式匹配的命令。

**本地运行**（`mvn spring-boot:run`，第 4 节）：无需额外启动。运行器默认指向
`http://host.docker.internal:8080`，k6 容器可通过该地址访问宿主机上的后端。不要传
`--network homework_default` —— 该 Docker 网络仅在 Compose 栈中存在。使用 `redis-cli FLUSHALL` 重置数据。

**Docker Compose**（第 5 节）：启动 API 栈并等待其健康：

```bash
# 在仓库根目录执行
docker compose up --build -d redis backend
docker compose ps                              # 等待 backend 变为 healthy
curl http://localhost:8080/actuator/health
```

默认目标会经过 Docker Desktop 的宿主机端口转发；加上 `--network homework_default`
会加入 Compose 网络并直接访问 `http://backend:8080`。使用
`docker compose exec redis redis-cli FLUSHALL` 重置数据。

### 7.2 运行器选项（`loadtest/run.mjs`）

```bash
node loadtest/run.mjs --help
```

| 选项 | 别名 | 默认值 | 含义 |
| --- | --- | --- | --- |
| `SCENARIO`（位置参数） | — | —（必填） | 与 `loadtest/<name>.js` 匹配的场景名 |
| `--scenario NAME` | `-s` | —（必填） | 与位置参数相同 |
| `--base-url URL` | `-b` | `http://host.docker.internal:8080`（使用 `--network` 时为 `http://backend:8080`） | 目标 API 基础地址，以 `BASE_URL` 传给 k6 |
| `--env KEY=VALUE` | `-e` | — | 场景参数（例如 `VUS=50`）；可重复 |
| `--network NAME` | `-n` | — | 将 k6 容器接入已有 Docker 网络（例如 `homework_default`），并把默认目标切换为 `http://backend:8080` |
| `--image IMAGE` | `-i` | `grafana/k6:latest` | 要运行的 k6 Docker 镜像 |
| `--help` | `-h` | — | 打印用法以及 `loadtest/` 中找到的场景列表 |

说明：

- 运行器需要 Node.js 和 Docker；在 Windows、macOS、Linux 上行为一致。
- k6 退出码会被透传：阈值失败时运行器以非零状态退出。
- `--network homework_default` 绕过 Docker Desktop 宿主机端口转发。高并发运行时如果通过
  `host.docker.internal` 出现偶发 `dial: i/o timeout`，请使用它。它只适用于 Compose 栈
  （本地运行的后端不在该网络中）。网络名称为 `<compose-project>_default` —— 在项目目录下运行
  Compose 时为 `homework_default`。显式传入 `--base-url` 会覆盖两个默认值。
- 如果 `BACKEND_PORT` 不是 `8080`，请传
  `--base-url http://host.docker.internal:<BACKEND_PORT>`。

### 7.3 场景参考

共享递增参数（所有 `*-vu` 场景）：

| 变量 | 默认值 | 含义 |
| --- | --- | --- |
| `VUS` | `10` | 在 0 → VUS 线性递增结束时达到的虚拟用户数 |
| `DURATION` | `30s` | 线性递增的时长 |

| 场景 | 目标流程 | 数据要求 | 额外参数 |
| --- | --- | --- | --- |
| `create-vu` | 使用唯一 referenceNo 调用 `POST /transactions`；只期望 200 | 无；每次运行都会在 Redis 中累积行和 reference key（无过期时间） | `VUS`、`DURATION` |
| `list-vu` | `GET /transactions?start=<随机 0–200>&pageSize=<PAGE_SIZE>`；期望 200、`data` 数组和数字类型 `total` | 先造数据以获得真实结果 | `VUS`、`DURATION`、`PAGE_SIZE`（默认 `20`，范围 `1–100`） |
| `modify-vu` | 先列出前 100 行，然后用新随机值逐行 `PATCH`；只期望 200 | ≥ 100 条现有数据（不负责造数） | `VUS`、`DURATION` |
| `delete-vu` | 先列出前 100 行，然后逐行 `DELETE`；接受 200 和 404 | ≥ 100 条现有数据；**破坏性** —— 重跑前需重新造数 | `VUS`、`DURATION` |
| `mixed-vu` | 80% 列表（随机 start 0–200，pageSize 20），create/modify/delete 各约 6.67%；modify/delete 接受 200 或 404 | 需要现有数据 —— `setup()` 会列出 100 行的一页，为空则中止 | `VUS`、`DURATION` |

阈值：`checks rate==1`、`http_req_failed rate<0.01`、
`http_req_duration p(95)<100ms`、`p(99)<200ms`。

k6 汇总中的关键指标：

| 指标 | 含义 |
| --- | --- |
| `qps` | 自定义 Trend，大约每秒从全测试的完成迭代速率采样一次；**`qps` max 即递增过程中的峰值 QPS** |
| `iterations/s` | 整个运行期间平均每秒完成的迭代数 |
| `http_reqs/s` | 场景中所有端点的总 HTTP 请求速率 |
| `mixed_list_ops`、`mixed_create_ops`、`mixed_modify_ops`、`mixed_delete_ops` | `mixed-vu` 中实际的操作占比 |

对于 `modify-vu`、`delete-vu` 和 `mixed-vu`，写请求是 `qps` 的计数单位（`modify-vu`/`delete-vu`
为完成的批次数 × 100 行页大小）；`iterations/s` 统计的是批次数。

### 7.4 运行器示例

不带 `--network` 的命令在两种方式下都可用；`--network homework_default` 的示例仅适用于
Compose 栈。

```bash
# 在仓库根目录执行（或 `cd loadtest` 后运行 `node run.mjs ...`）

# 创建递增压测
node loadtest/run.mjs create-vu
node loadtest/run.mjs create-vu -e VUS=50
node loadtest/run.mjs create-vu -e VUS=100 -e DURATION=60s
node loadtest/run.mjs create-vu --network homework_default -e VUS=50

# 列表递增压测
node loadtest/run.mjs list-vu
node loadtest/run.mjs list-vu -e VUS=50 -e PAGE_SIZE=100
node loadtest/run.mjs list-vu --network homework_default -e VUS=50

# 修改批量压测
node loadtest/run.mjs modify-vu
node loadtest/run.mjs modify-vu -e VUS=50 -e DURATION=60s
node loadtest/run.mjs modify-vu --network homework_default -e VUS=50

# 删除批量压测
node loadtest/run.mjs delete-vu
node loadtest/run.mjs delete-vu -e VUS=20

# 混合负载压测
node loadtest/run.mjs mixed-vu
node loadtest/run.mjs mixed-vu -e VUS=100 -e DURATION=60s
node loadtest/run.mjs mixed-vu --network homework_default -e VUS=100
```

### 7.5 推荐完整流程

```bash
# 仅 Docker Compose 方式；后端本地运行时可跳过
docker compose up --build -d redis backend

# 先重置数据（本地运行：redis-cli FLUSHALL）
docker compose exec redis redis-cli FLUSHALL

# 造数据：create-vu 每次成功创建会写入一行；运行足够久以造出 >= 100 行
node loadtest/run.mjs create-vu -e VUS=20 -e DURATION=20s

node loadtest/run.mjs modify-vu -e VUS=30 -e DURATION=30s
node loadtest/run.mjs list-vu -e VUS=50 -e DURATION=30s
node loadtest/run.mjs mixed-vu -e VUS=50 -e DURATION=30s
node loadtest/run.mjs delete-vu -e VUS=20 -e DURATION=20s   # 破坏性：会删除行

# 再次重置数据（本地运行：redis-cli FLUSHALL）
docker compose exec redis redis-cli FLUSHALL
```

### 7.6 直接运行 k6（不使用运行器）

`host.docker.internal` 形式适用于本地运行或 Compose；`--network homework_default`
形式仅适用于 Compose 栈。

Bash / Git Bash / WSL：

```bash
cd loadtest

# 通过 Docker Desktop 宿主机端口转发访问后端
docker run --rm --add-host=host.docker.internal:host-gateway \
  -v "$(pwd):/scripts" -w /scripts \
  -e BASE_URL=http://host.docker.internal:8080 \
  grafana/k6 run list-vu.js

# 加入 Compose 网络直接访问后端容器
docker run --rm --network homework_default \
  -v "$(pwd):/scripts" -w /scripts \
  -e BASE_URL=http://backend:8080 \
  grafana/k6 run list-vu.js

# 场景参数用同样方式传入
docker run --rm --add-host=host.docker.internal:host-gateway \
  -v "$(pwd):/scripts" -w /scripts \
  -e BASE_URL=http://host.docker.internal:8080 \
  -e VUS=50 -e DURATION=60s \
  grafana/k6 run create-vu.js
```

PowerShell：

```powershell
cd loadtest

docker run --rm --add-host=host.docker.internal:host-gateway `
  -v "${PWD}:/scripts" -w /scripts `
  -e BASE_URL=http://host.docker.internal:8080 `
  grafana/k6 run list-vu.js

docker run --rm --network homework_default `
  -v "${PWD}:/scripts" -w /scripts `
  -e BASE_URL=http://backend:8080 `
  grafana/k6 run list-vu.js
```

本地安装的 k6 也可以直接使用 —— 目标地址用 `http://localhost:8080`：

```bash
cd loadtest
BASE_URL=http://localhost:8080 k6 run list-vu.js
```

---

## 8. REST API 参考与 curl 命令

Base URL：`http://localhost:8080`（来自 `.env` 的 `BACKEND_PORT`）。

### 8.1 端点

| 方法 | 路径 | 说明 | 成功 | 错误响应 |
| --- | --- | --- | --- | --- |
| `POST` | `/transactions` | 创建交易；原子预占 `referenceNo`（`SET NX`），分配雪花 id，`version = 0`，`createdAt = updatedAt = now` | `200`，空响应体 | `400` Bean Validation 失败、畸形请求体或未知枚举；`409` `referenceNo` 重复 |
| `GET` | `/transactions?start=&pageSize=` | 查询一页（`data`）及总数（`total`） | `200`，JSON | `400` `pageSize` 超出 0–100 或参数非数字 |
| `PATCH` | `/transactions` | 修改已有交易（请求体包含 `id`）；保留 `createdAt` 和 `referenceNo`（不可变），更新 `updatedAt`，递增 `version` | `200`，空响应体 | `400` Bean Validation 失败或畸形请求体；`404` id 不存在 |
| `DELETE` | `/transactions/{id}` | 删除交易 | `200`，空响应体 | `400` id 非数字；`404` id 不存在 |
| `GET` | `/actuator/health` | 健康检查（包含 Redis 连通性；DOWN 时返回 `503`） | `200` UP | `503` DOWN |
| `GET` | `/actuator/health/liveness` | Liveness 分组 | `200` | — |
| `GET` | `/actuator/health/readiness` | Readiness 分组 | `200` | — |

请求体字段（`POST`；`PATCH` 发送 `id` 加可变字段，不发送 `referenceNo`）：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | number 或 string | 仅 `PATCH`，必填；与 `GET` 返回的字符串 id 匹配 |
| `referenceNo` | string | 仅 `POST`，必填；1–128 个字符；唯一（重复返回 409），创建后不可变 |
| `sourceAccount` | string | 必填；1–64 个字符 |
| `targetAccount` | string / null | 可选，最多 64 个字符；`TRANSFER` 和 `PAYMENT` 时必填（非空白） |
| `amount` | number（小数） | 必填；大于 0，最多 15 位整数和 2 位小数 |
| `type` | string | 必填；`DEPOSIT` \| `WITHDRAWAL` \| `TRANSFER` \| `PAYMENT` |
| `status` | string | 必填；`PENDING` \| `COMPLETED` \| `FAILED` \| `REVERSED` |

`PATCH` 会替换所有可变字段，因此除 `targetAccount` 外，即使值未变化也必须提供每个字段。

列表响应行字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 64 位 id 序列化为字符串 |
| `referenceNo`、`sourceAccount`、`targetAccount` | string | 按存储值返回 |
| `amount` | number | 按存储值返回 |
| `type`、`status` | string | 枚举名 |
| `createdAt`、`updatedAt` | string（ISO-8601 Instant） | 时间戳 |
| `version` | number | 从 0 开始，每次修改 +1 |

错误响应体结构（所有错误响应）：

```json
{
  "status": 409,
  "error": "Conflict",
  "message": "Transaction with the same reference number already exists",
  "timestamp": "2026-12-18T08:00:00Z"
}
```

| 状态码 | 错误 | 消息示例 |
| --- | --- | --- |
| `400` | `Bad Request` | `Malformed request body`，校验消息如 `amount: must be greater than 0; referenceNo: must not be blank` 或 `targetAccount must not be blank for TRANSFER and PAYMENT transactions`，以及参数类型非法时的标准原因短语 |
| `404` | `Not Found` | `Transaction not found` |
| `409` | `Conflict` | `Transaction with the same reference number already exists` |
| `500` | `Internal Server Error` | `Unexpected server error` |

### 8.2 curl 示例

```bash
# 创建交易（200，空响应体）
curl -i -X POST http://localhost:8080/transactions \
  -H "Content-Type: application/json" \
  -d '{"referenceNo":"REF-20261218-0001","sourceAccount":"ACC-001","targetAccount":"ACC-002","amount":250.75,"type":"TRANSFER","status":"PENDING"}'

# 重复创建（409 Conflict，JSON 错误响应体）
curl -i -X POST http://localhost:8080/transactions \
  -H "Content-Type: application/json" \
  -d '{"referenceNo":"REF-20261218-0001","sourceAccount":"ACC-001","targetAccount":"ACC-002","amount":250.75,"type":"TRANSFER","status":"PENDING"}'

# 查询一页（200）：{"data":[...],"total":N}
curl "http://localhost:8080/transactions?start=0&pageSize=10"
curl "http://localhost:8080/transactions?start=10&pageSize=10"

# 不带分页参数：返回 total，data 为空
curl "http://localhost:8080/transactions"

# 修改交易（200，空响应体）；id 可以是数字或字符串。
# referenceNo 不可变：PATCH 不接受它（请求体中的 referenceNo 会被忽略）。
curl -i -X PATCH http://localhost:8080/transactions \
  -H "Content-Type: application/json" \
  -d '{"id":"<id-from-list>","sourceAccount":"ACC-010","targetAccount":"ACC-020","amount":99.99,"type":"PAYMENT","status":"REVERSED"}'

# 修改不存在的交易（404）
curl -i -X PATCH http://localhost:8080/transactions \
  -H "Content-Type: application/json" \
  -d '{"id":999,"sourceAccount":"ACC-010","targetAccount":"ACC-020","amount":10,"type":"PAYMENT","status":"PENDING"}'

# 删除存在的交易（200，空响应体）
curl -i -X DELETE "http://localhost:8080/transactions/<id>"

# 删除不存在的交易（404）/ 非数字 id（400）
curl -i -X DELETE http://localhost:8080/transactions/999
curl -i -X DELETE http://localhost:8080/transactions/not-a-number

# 畸形请求体，例如未知枚举值（400）
curl -i -X POST http://localhost:8080/transactions \
  -H "Content-Type: application/json" \
  -d '{"referenceNo":"REF-BAD","type":"UNKNOWN_TYPE"}'

# Bean Validation 失败，例如非正金额且 TRANSFER 缺少 targetAccount（400）
curl -i -X POST http://localhost:8080/transactions \
  -H "Content-Type: application/json" \
  -d '{"referenceNo":"REF-INVALID","sourceAccount":"ACC-001","amount":-5,"type":"TRANSFER","status":"PENDING"}'
```

**PowerShell 等价写法**（Windows PowerShell 中 `curl` 是 `Invoke-WebRequest` 的别名）：

```powershell
# 创建
Invoke-RestMethod -Method Post -Uri http://localhost:8080/transactions `
  -ContentType 'application/json' `
  -Body '{"referenceNo":"REF-20261218-0001","sourceAccount":"ACC-001","targetAccount":"ACC-002","amount":250.75,"type":"TRANSFER","status":"PENDING"}'

# 查询
Invoke-RestMethod -Uri 'http://localhost:8080/transactions?start=0&pageSize=10' |
  ConvertTo-Json -Depth 5

# 删除
Invoke-RestMethod -Method Delete -Uri 'http://localhost:8080/transactions/<id>'
```

---

## 9. 排障命令

### 9.1 镜像源环境下 `docker pull` 卡住

完整分析见 [docker-pull-troubleshooting.md](docker-pull-troubleshooting.md)。常用命令：

```powershell
# 查看守护进程配置的镜像源
docker info --format "{{json .RegistryConfig}}"

# 探测各镜像源的 v2 接口（401 = 可用，403/超时 = 失效）
foreach ($m in @("https://docker.1ms.run/","https://docker.m.daocloud.io/","https://docker.xuanyuan.me/","https://public.ecr.aws/")) {
  $code = curl.exe -sS -m 8 -o NUL -w "%{http_code}" "$($m)v2/" 2>&1
  Write-Output "$m -> $code"
}

# 通过可用镜像源显式拉取并重新打标签为标准名称
docker pull docker.1ms.run/library/redis:7-alpine
docker tag docker.1ms.run/library/redis:7-alpine redis:7-alpine
docker image ls redis
docker run --rm redis:7-alpine redis-server --version
```

如果压测运行器拉取 `grafana/k6:latest` 卡住，可先通过可用镜像源拉取，
再用 `--image` 传入（或重新打标签为 `grafana/k6:latest`）：

```bash
docker pull docker.1ms.run/grafana/k6:latest
node loadtest/run.mjs list-vu --image docker.1ms.run/grafana/k6:latest
```

### 9.2 常见问题

| 现象 | 原因 / 解决 |
| --- | --- |
| 本地启动后端时出现 Redis 连接错误 | `localhost:6379` 没有 Redis。启动可访问 6379 端口的本地 Redis（4.1 节）；注意 Compose 的 `redis` 服务未发布到宿主机 |
| `/actuator/health` 返回 503 / DOWN | 后端无法连接 Redis。检查 `docker compose ps`、容器日志以及 `SPRING_DATA_REDIS_HOST` |
| Vite 开发服务器立即退出 | `FRONTEND_PORT` 已被占用；已启用 `strictPort`，因此不会自动换端口而是直接失败。释放端口或修改 `.env` |
| `docker compose` 发布了意外的端口 | 检查 `.env` 并运行 `docker compose config` |
| Kubernetes 中看不到前端改动 | 清单使用 `:latest` 和 `imagePullPolicy: IfNotPresent`。重新运行 `deploy-k8s.ps1` / `deploy-k8s.sh`，或加载新镜像后执行 `kubectl -n homework rollout restart deployment/frontend`（`backend` 同理） |
| `npm run preview` 中前端请求失败 | Preview 仅提供静态构建；API 代理只在 Vite 开发服务器和 nginx 容器中配置，preview 没有 |
| `delete-vu` 或 `modify-vu` 在小数据集上 check 失败 | Redis 中不足 100 行。先用 `create-vu`（或 UI/API）造数；delete-vu 运行时会不断减少数据 |
| `mixed-vu` 在 setup 阶段报 "Setup list returned no rows" 中止 | Redis 为空。先造数据 |
| `node run.mjs ... --network homework_default` 提示找不到网络 | Compose 栈未运行，或项目目录/网络名不同；运行 `docker network ls` 并传入实际名称 |
| `node run.mjs` 在高负载下无法通过 `host.docker.internal` 访问 API | 使用 `--network homework_default` 运行，让 k6 直接访问 `http://backend:8080` |
| 压测之间数据残留 | 用 `docker compose exec redis redis-cli FLUSHALL` 重置 Redis |
| Kubernetes 资源残留 | `kubectl delete -f k8s/` |
