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
| Docker + Compose 插件 | 较新版本 | Docker Compose 部署、镜像构建、k6 运行器 |
| kubectl + Kubernetes 集群 | 任意（kind、minikube、Docker Desktop） | Kubernetes 部署 |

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
│   │   ├── mappers/          # MapStruct DTO <-> 实体映射 + MyBatis-Plus 数据库映射器
│   │   ├── models/
│   │   │   ├── dto/request/  # 请求体
│   │   │   ├── dto/response/ # 响应体
│   │   │   ├── entity/       # 映射到 transactions 表的 Transaction 实体
│   │   │   └── enums/        # TransactionType、TransactionStatus
│   │   ├── services/         # 业务逻辑 + H2 持久化
│   │   ├── validations/      # Bean Validation 约束（targetAccount 规则）
│   │   └── HomeworkApplication.java
│   ├── src/main/resources/   # application.yml、schema.sql
│   ├── src/test/java/com/example/homework/  # JUnit + MockMvc 测试
│   ├── target/               # Maven 构建输出（生成）
│   ├── Dockerfile
│   ├── .dockerignore
│   ├── maven-settings.xml    # 通过阿里云镜像访问 Maven Central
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
│   └── zh/                   # 中文文档（以此为准）
│       ├── manual.md         # 本命令手册与目录说明
│       ├── kubernetes.md     # 本地 Docker Desktop Kubernetes 部署指南
│       └── load-testing.md   # k6 压测快速开始
├── k8s/                      # 原生 Kubernetes 清单
├── loadtest/                 # k6 压测场景 + Node.js 运行器
├── reports/                  # 生成的压测报告（HTML + k6 summary JSON）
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
| `docker-compose.yml` | 定义两个服务：`backend`（从 `./backend` 构建，映射 `${BACKEND_PORT}`，内存 H2 数据库位于容器内，通过 `/actuator/health` 做健康检查）、`frontend`（从 `./frontend` 构建，映射 `${FRONTEND_PORT}`，等待后端健康）。 |
| `deploy-k8s.ps1` | PowerShell 一键构建 + 镜像分发 + 部署脚本。参数：`-SkipBuild`、`-Registry`、`-Tag`。 |
| `deploy-k8s.sh` | Bash 等价脚本。选项：`--skip-build`、`--registry`、`--tag`、`-h/--help`。 |
| `README.md` | 英文快速开始概览（运行、测试、压测）。 |
| `README.zh-CN.md` | 中文快速开始概览。 |
| `.gitignore` | 忽略 `target/`、`node_modules/`、`dist/`、`.idea/`、日志、操作系统文件。`.env` 有意不忽略：它只保存共享端口默认值，随仓库提交。 |

### 2.2 `backend/`

Spring Boot REST API。

| 路径 | 说明 |
| --- | --- |
| `pom.xml` | Maven 项目（Spring Boot 4.2.0 父 POM，Java 21）。依赖：Spring Web MVC、Spring Boot Validation（Bean Validation / Hibernate Validator）、Actuator、Spring Boot Test、Lombok、MyBatis-Plus（数据访问 + 雪花 `ASSIGN_ID` ID 生成器）、H2（runtime）、MapStruct。编译插件按顺序运行注解处理器：Lombok、Lombok-MapStruct 绑定、MapStruct。 |
| `maven-settings.xml` | Maven 配置，将 Maven Central 指向阿里云公共镜像（`https://maven.aliyun.com/repository/public`）。`backend/Dockerfile` 通过 `-s maven-settings.xml` 使用它；本地 Maven 命令也可以用同样方式启用。 |
| `Dockerfile` | 多阶段构建：`maven:3.9-eclipse-temurin-21` 在缓存层通过 `maven-settings.xml` 解析依赖并跳过测试打包 jar；`eclipse-temurin:21-jre` 以非 root 用户 `appuser` 在 8080 端口运行 `/app/app.jar`。 |
| `.dockerignore` | 从 Docker 构建上下文中排除 `target/`、`.idea/`、`*.iml`。 |
| `target/` | Maven 构建输出（生成，已 gitignore；可用 `mvn clean` 安全删除）。 |
| `HomeworkApplication.java` | Spring Boot 入口。 |

`src/main/java/com/example/homework/` 内部：

| 路径 | 说明 |
| --- | --- |
| `advices/GlobalExceptionHandler.java` | `@RestControllerAdvice`，把异常转换为统一的 `ErrorResDTO` 响应体：重复的 referenceNo → 409，修改时版本过期 → 409（`Transaction was modified by another request; reload and retry`），交易不存在 → 404，JSON/枚举格式错误或参数类型非法 → 400，请求体和查询参数的 Bean Validation 失败 → 400，并将所有违规信息拼接进 `message`（例如 `amount: must be greater than 0; referenceNo: must not be blank`），其他异常 → 500。 |
| `configurations/WebConfig.java` | CORS 配置；允许的来源来自 `app.cors.allowed-origins`（由 `FRONTEND_PORT` 构建），方法 GET/POST/PATCH/DELETE/OPTIONS，预检缓存 3600 秒。 |
| `controllers/TransactionController.java` | `/transactions` 下的端点：`POST` 创建、`PATCH` 修改、`DELETE /{id}` 删除、`GET` 分页列表。 |
| `exceptions/DuplicatedOperationException.java` | `referenceNo` 已存在时抛出（映射为 409 Conflict）。 |
| `exceptions/TransactionNotFoundException.java` | 修改/删除时 id 不存在时抛出（映射为 404 Not Found）。 |
| `exceptions/VersionConflictException.java` | 修改请求携带的 version 与存储行不再匹配时抛出（映射为 409 Conflict）。 |
| `mappers/TransactionMapper.java` | MapStruct 映射器：创建/修改 DTO → 实体，以及实体 → 响应行 DTO。 |
| `mappers/TransactionDbMapper.java` | `transactions` 表的 MyBatis-Plus 映射器：`BaseMapper` 通用 CRUD（`insert` 时用 `ASSIGN_ID` 生成 id、`selectById`、`deleteById`、`selectOne`、`selectCount`），以及显式 SQL 的最新在前分页查询（`ORDER BY id DESC LIMIT #{pageSize} OFFSET #{start}`）、`COUNT(*)` 和乐观锁更新（`... version = version + 1 WHERE id = #{id} AND version = #{version}`）。 |
| `models/dto/request/TransactionRequest.java` | 暴露 `type` 和 `targetAccount` 的接口，供创建与修改 DTO 共用跨字段约束。 |
| `models/dto/request/CreateTransactionDTO.java` | `POST /transactions` 请求体：`referenceNo`、`sourceAccount`、`targetAccount`、`amount`、`type`、`status`；除 `targetAccount` 外均必填（TRANSFER/PAYMENT 时 `targetAccount` 必填），`referenceNo` 最长 128 字符，其他字符串最长 64 字符，amount > 0 且最多 2 位小数。 |
| `models/dto/request/ModifyTransactionDTO.java` | `PATCH /transactions` 请求体：`id` 和 `version`（必填，取列表返回的版本号作为乐观锁）加上可变字段（`referenceNo` 不可变且不接受）；与创建相同的 Bean Validation 规则且所有字段必填。 |
| `models/dto/request/ListTransactionDTO.java` | `GET /transactions` 查询参数：`pageSize`（0–100，`MAX_PAGE_SIZE`）、`start`（负值由服务层归零）。 |
| `models/dto/response/ListTransactionResDTO.java` | 列表响应 `{ "data": [...], "total": n }`；行中的 `id` 序列化为 JSON 字符串，因为 64 位雪花 ID 超出 JavaScript 安全整数范围。 |
| `models/dto/response/ErrorResDTO.java` | 统一错误响应体：`status`、`error`、`message`、`timestamp`。 |
| `models/entity/Transaction.java` | 映射到 `transactions` 表的实体（`@TableName`、`@TableId(type = IdType.ASSIGN_ID)`）：`id`、`referenceNo`、`sourceAccount`、`targetAccount`、`amount`、`type`、`status`、`createdAt`、`updatedAt`、`version`。 |
| `models/enums/TransactionType.java` | `DEPOSIT`、`WITHDRAWAL`、`TRANSFER`、`PAYMENT`。 |
| `models/enums/TransactionStatus.java` | `PENDING`、`COMPLETED`、`FAILED`、`REVERSED`。 |
| `services/TransactionService.java` | 通过 `TransactionDbMapper` 基于 H2 的核心逻辑：插入时由 `UNIQUE(reference_no)` 约束拦截重复（`DuplicateKeyException` 映射为 409），`ASSIGN_ID` 生成雪花 ID，按影响行数判断删除是否命中，乐观锁修改（`UPDATE ... WHERE id = ? AND version = ?`；0 行时 id 不存在 → 404，否则为版本过期 → 409）并保持 `referenceNo` 不变，分页用 `COUNT(*)` 加 `ORDER BY id DESC LIMIT/OFFSET`（最新的在前）。 |
| `validations/ValidTargetAccount.java` | 类级别 Bean Validation 注解，要求 TRANSFER 和 PAYMENT 交易提供非空 `targetAccount`。 |
| `validations/TargetAccountValidator.java` | `@ValidTargetAccount` 对应的约束校验器。 |

资源与测试：

| 路径 | 说明 |
| --- | --- |
| `src/main/resources/application.yml` | 应用名；可选导入仓库根目录的 `.env`；H2 内存数据源（`jdbc:h2:mem:homework;DB_CLOSE_DELAY=-1`，用户 `sa`，空密码）并设置 `spring.sql.init.mode: always`；HTTP 端口来自 `BACKEND_PORT`（默认 8080）；启用 `/actuator/health/liveness` 和 `/actuator/health/readiness`；CORS 来源来自 `FRONTEND_PORT`。 |
| `src/main/resources/schema.sql` | 每次启动时创建 `transactions` 表（`CREATE TABLE IF NOT EXISTS`）：每个实体字段一列，`version` 默认 0，并用 `UNIQUE(reference_no)` 约束支撑重复检测。 |
| `src/test/java/com/example/homework/TransactionApiTest.java` | 通过 MockMvc 直连真实内存 H2 数据库运行的 27 个 API 测试（无 Mock、无需外部服务；每个测试前清空表）：覆盖全部四个端点、重复/并发重复创建（409）、请求校验失败（缺失/空白字段、非法金额、targetAccount 规则、PATCH 缺少 id 或 version、`pageSize` 边界）（400）、畸形请求体（400）、行不存在（404）、非数字 id（400）、版本过期的 PATCH（409）、版本依次递增、相同版本的并发 PATCH（一个 200、一个 409）、分页边界与最新在前顺序、字符串 id 序列化、CORS 预检允许/拒绝。 |
| `src/test/java/com/example/homework/HomeworkApplicationTests.java` | 直连真实内存 H2 数据库的上下文加载冒烟测试。 |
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
| `20-backend.yaml` | 后端 Deployment（1 副本 —— 内存 H2 数据库位于 Pod 内，`homework-backend:latest`，`imagePullPolicy: IfNotPresent`，startup/readiness 探针 `/actuator/health`，liveness 探针 `/actuator/health/liveness`，资源配置）+ 端口 8080 的 ClusterIP Service `backend`。 |
| `30-frontend.yaml` | 前端 Deployment（1 副本，`homework-frontend:latest`，`imagePullPolicy: IfNotPresent`，环境变量 `BACKEND_URL=http://backend.homework.svc.cluster.local:8080`，`/` 上的 HTTP 探针，资源配置）+ 端口 80 的 ClusterIP Service `frontend`。 |

### 2.5 `loadtest/`

k6 压测场景与跨平台 Node.js 运行器。

| 路径 | 说明 |
| --- | --- |
| `run.mjs` | 零依赖 Node.js 运行器，在 Docker 中启动 `grafana/k6`，把 `loadtest/` 挂载到 `/scripts`、`reports/` 挂载到 `/report`，传入 `BASE_URL` 和 `-e` 参数，让 k6 把 `--summary-export` JSON 写入 `reports/`，在其旁边渲染自包含 HTML 报告（除非传入 `--no-report`），并透传 k6 退出码。 |
| `lib/common.js` | 共享辅助函数：`getBaseUrl`、递增并发配置读取（`VUS`、`DURATION`、`HOLD`）、生成唯一 referenceNo 的请求体构造器、四个端点的 HTTP 辅助函数（同时记录每秒时间桶数据）、共享 check、thresholds，以及 `qps` 峰值速率采样器。 |
| `lib/report.mjs` | 根据 k6 summary export 渲染自包含的 HTML 压测报告（结论、关键指标卡片、Timeline 曲线图、分操作明细、阈值、checks、全部指标），同时兼容 legacy `--summary-export` 扁平结构和 `values` 包装结构；`lib/report-charts.mjs` 解析每秒桶数据并生成内联 SVG 曲线图，`lib/report-format.mjs` 负责指标值格式化，`lib/report-styles.mjs` 保存内联样式表。 |
| `lib/timeline.js` | 按秒桶记录每个请求的操作与耗时（`timeline_requests_<op>_b<n>`、`timeline_latency_b<n>`），为报告曲线图提供时间序列；桶数量按 `DURATION`+`HOLD` 生成，且不显示在“全部指标”表中。 |
| `create-vu.js` | `POST /transactions` 的 ramping-vus 压测，使用唯一 referenceNo。参数：`VUS`、`DURATION`、`HOLD`。 |
| `list-vu.js` | `GET /transactions` 的 ramping-vus 压测，`start` 在 `[0, 200]` 内随机。参数：`VUS`、`DURATION`、`HOLD`、`PAGE_SIZE`（默认 20，范围 1–100）。 |
| `modify-vu.js` | ramping-vus 批量测试：先列出前 100 行，再用新随机值和列表返回的 `version` 逐行 `PATCH`（接受 200 更新成功或 409 版本过期）。需要 ≥ 100 条现有数据。参数：`VUS`、`DURATION`、`HOLD`。 |
| `delete-vu.js` | ramping-vus 批量测试：先列出前 100 行，再逐行 `DELETE`（接受 200 或 404）。需要 ≥ 100 条现有数据；破坏性。参数：`VUS`、`DURATION`、`HOLD`。 |
| `mixed-vu.js` | ramping-vus 混合负载：80% 列表，create/modify/delete 各 6.67%；modify 接受 200/404/409，delete 接受 200/404。记录分操作计数器 `mixed_*_ops` 和耗时 Trend `mixed_*_duration`。需要现有数据（`setup()` 会列出 100 行的一页，为空则中止）。参数：`VUS`、`DURATION`、`HOLD`。 |

### 2.6 `docs/`

所有文档均同时提供英文版（`docs/`）和中文版（`docs/zh/`），内容以中文版为准。

| 路径 | 说明 |
| --- | --- |
| `manual.md` | 本命令手册与目录说明（英文）。 |
| `kubernetes.md` | 本地 Docker Desktop Kubernetes 部署快速指南（部署、端口转发、清理）（英文）。 |
| `load-testing.md` | k6 压测快速开始（英文）：基于 Docker Compose 的流程、场景、参数、阈值、造数/重置。 |
| `zh/manual.md` | 本手册的中文版本。 |
| `zh/kubernetes.md` | `kubernetes.md` 的中文版本。 |
| `zh/load-testing.md` | `load-testing.md` 的中文版本。 |

---

## 3. 端口配置（.env）

仓库根目录 `.env` 中的默认值：

| 变量 | 默认值 | 使用方 |
| --- | --- | --- |
| `FRONTEND_PORT` | `3000` | Vite 开发服务器、Docker Compose 宿主机端口映射、UI 的 `kubectl port-forward`、后端 CORS 允许列表 |
| `BACKEND_PORT` | `8080` | Spring Boot 本地服务、Vite 开发代理、Docker Compose 宿主机端口映射、API 的 `kubectl port-forward` |

容器内端口固定：nginx `80`、backend `8080`。

编辑 `.env`（纯 `KEY=VALUE` 行，注释独占一行）后，重启正在运行的进程以使用新值。

---

## 4. 本地开发

### 4.1 后端命令（Maven）

在 `backend/` 目录执行：

```bash
cd backend
mvn spring-boot:run                              # 在 BACKEND_PORT（默认 8080）启动
mvn -s maven-settings.xml spring-boot:run        # 同上，但通过内置阿里云镜像下载依赖
mvn test                                         # 运行全部测试（27 个 API 测试 + 1 个上下文测试）
mvn -Dtest=TransactionApiTest test               # 只运行 API 测试
mvn -Dtest=HomeworkApplicationTests test         # 只运行上下文加载测试
mvn "-Dtest=TransactionApiTest#deleteTransaction_shouldRemoveTransaction" test   # 单个测试方法
mvn clean package                                # 编译、测试并构建 target/homework-backend-0.0.1-SNAPSHOT.jar
mvn -DskipTests package                          # 跳过测试打包（与 Docker 构建相同）
mvn clean                                        # 删除 target/
java -jar target/homework-backend-0.0.1-SNAPSHOT.jar   # 运行打包后的 jar（内置内存 H2，无需外部服务）
```

> PowerShell 中请给 `-Dtest=Class#method` 加引号 —— 未加引号的 `#` 在 PowerShell 中会开始注释。

`maven-settings.xml` 将 Maven Central 指向阿里云公共镜像；从 Central 下载较慢时，可在任意 Maven
命令中加上 `-s maven-settings.xml`。依赖缓存到 `~/.m2` 之后，该参数就不再影响速度。

健康检查：

```bash
curl http://localhost:8080/actuator/health
curl http://localhost:8080/actuator/health/liveness
curl http://localhost:8080/actuator/health/readiness
```

后端会导入仓库根目录的 `.env`（`server.port=${BACKEND_PORT:8080}`），因此修改 `.env` 中的
`BACKEND_PORT` 也会改变本地端口。

### 4.2 前端命令（npm）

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

当后端和开发服务器都运行时，打开 `http://localhost:3000`（或你配置的 `FRONTEND_PORT`）。

---

## 5. Docker Compose

在仓库根目录执行。前置条件：Docker 及 Compose 插件。

### 5.1 生命周期命令

| 命令 | 用途 |
| --- | --- |
| `docker compose up --build -d` | 构建镜像并在后台启动 `backend`、`frontend` |
| `docker compose up --build -d backend` | 只启动后端（足够用于 API 客户端和压测） |
| `docker compose build` | 重新构建全部镜像但不启动容器 |
| `docker compose build backend` | 重新构建单个服务（`backend` 或 `frontend`） |
| `docker compose ps` | 查看容器状态与健康状态 |
| `docker compose logs -f` | 跟踪所有服务日志 |
| `docker compose logs -f backend` | 跟踪单个服务日志（`backend`、`frontend`） |
| `docker compose restart backend` | 重启单个服务 |
| `docker compose stop` | 停止容器但不删除 |
| `docker compose start` | 启动已停止的容器 |
| `docker compose down` | 停止并删除容器（所有内存数据被清空） |
| `docker compose down -v` | 同时删除匿名卷 |
| `docker compose config` | 渲染应用 `.env` 替换后的最终 Compose 文件（用于核对映射端口） |

### 5.2 数据重置

内存 H2 数据库位于后端容器的内存中且不做持久化，因此后端容器被删除或重启后所有交易数据都会丢失。

```bash
docker compose restart backend                   # 立即清空全部交易（内存 H2 数据重置）
curl "http://localhost:8080/transactions"        # 重启后 total 为 0
```

### 5.3 `docker compose up --build -d` 后的访问地址

| URL | 说明 |
| --- | --- |
| `http://localhost:3000` | UI（nginx 提供 SPA 并将 `/transactions` 代理到后端） |
| `http://localhost:8080/transactions` | REST API 直连 |
| `http://localhost:8080/actuator/health` | 健康检查 |

端口来自 `.env`（`FRONTEND_PORT`、`BACKEND_PORT`）。只有前端和后端发布端口到宿主机；内存 H2 数据库无需单独的服务。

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
   - 否则，如果每个节点都是带 `ctr` 的 Docker 容器（Docker Desktop 内置 kind 节点、kind、k3d）：`docker save` → `docker cp` 到每个节点 → `ctr -n k8s.io images import`。
   - 否则在存在相应 CLI 时回退到 `kind load docker-image` 或 `minikube image load`。
4. 应用 `k8s/`，然后更新 Deployment 镜像（registry 模式）或执行 `kubectl rollout restart` backend 和 frontend（本地模式，使 `:latest` Pod 使用新镜像）。
5. 等待 `deployment/backend` 和 `deployment/frontend` rollout 完成（每个超时 180 秒）。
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
docker save -o homework-k8s-images.tar homework-backend:latest homework-frontend:latest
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
| `kubectl -n homework rollout status deployment/backend --timeout=180s` | 等待 rollout 完成（`frontend` 同理） |
| `kubectl -n homework rollout restart deployment/backend` | 重建后端 Pod（加载新的 `:latest` 镜像后需要；同时会清空内存 H2 数据） |
| `kubectl -n homework rollout restart deployment/frontend` | 重建前端 Pod |
| `kubectl -n homework set image deployment/backend backend=<registry>/homework-backend:<tag>` | 将后端 Deployment 指向已推送的镜像 |
| `kubectl -n homework set image deployment/frontend frontend=<registry>/homework-frontend:<tag>` | 将前端 Deployment 指向已推送的镜像 |
| `kubectl -n homework delete pod -l app=backend` | 重启后端 Pod（其内存 H2 数据会被清空） |
| `kubectl delete -f k8s/` | 删除清单创建的全部资源 |

> 前端 nginx 会解析 `BACKEND_URL`（默认 `http://backend:8080`，在 `k8s/30-frontend.yaml`
> 中覆盖为 `http://backend.homework.svc.cluster.local:8080`）。重命名后端 Service 时需要同步
> 更新该值。

---

## 7. 压力测试（k6）

压测场景在 `grafana/k6` Docker 镜像中针对 Docker Compose 栈执行。

### 7.1 目标后端

压测场景在 `grafana/k6` Docker 镜像中运行，因此需要 Node.js 和 Docker。压测统一针对
Docker Compose 栈（第 5 节）：启动并等待其健康：

```bash
# 在仓库根目录执行
docker compose up --build -d backend
docker compose ps                              # 等待 backend 变为 healthy
curl http://localhost:8080/actuator/health
```

所有运行器命令都带 `--network homework_default`：k6 加入 Compose 网络并直接访问
`http://backend:8080`，不经过 Docker 宿主机端口转发，Windows、macOS、Linux 行为一致。
使用 `docker compose restart backend` 重置数据。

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
| `--host` | — | — | 以 host 网络模式运行 k6 容器，让宿主机直接运行的后端通过 `http://localhost:8080` 访问；不能与 `--network` 同时使用 |
| `--no-report` | — | — | 跳过 k6 summary export 和 HTML 报告 |
| `--image IMAGE` | `-i` | `grafana/k6:latest` | 要运行的 k6 Docker 镜像 |
| `--help` | `-h` | — | 打印用法以及 `loadtest/` 中找到的场景列表 |

说明：

- 运行器需要 Node.js 和 Docker；在 Windows、macOS、Linux 上行为一致。
- k6 退出码会被透传：阈值失败时运行器以非零状态退出。
- `--network homework_default` 加入 Compose 网络并直接访问 `http://backend:8080`，绕过 Docker
  宿主机端口转发（避免高并发时偶发 `dial: i/o timeout`）。网络名称为 `<compose-project>_default`
  —— 在项目目录下运行 Compose 时为 `homework_default`；本章所有命令都带该参数。
- 显式传入 `--base-url` 会覆盖默认目标。
- 后端容器在 Compose 网络内始终监听 `8080`，因此 `.env` 中的 `BACKEND_PORT` 不影响
  `--network homework_default` 的运行。
- 除非传入 `--no-report`，k6 会把原生 summary export 写入
  `reports/<scenario>-<timestamp>.json`，运行器据此渲染
  `reports/<scenario>-<timestamp>.html`（自包含，可直接用浏览器打开）。
  报告生成失败只打印警告，仍会透传 k6 的退出码。

### 7.3 场景参考

共享递增参数（所有 `*-vu` 场景）：

| 变量 | 默认值 | 含义 |
| --- | --- | --- |
| `VUS` | `10` | 在 0 → VUS 线性递增结束时达到的虚拟用户数 |
| `DURATION` | `30s` | 线性递增的时长 |
| `HOLD` | 无 | 可选的稳态平台期：线性递增结束后按该时长保持 `VUS` 并发（例如 `HOLD=30s`） |

| 场景 | 目标流程 | 数据要求 | 额外参数 |
| --- | --- | --- | --- |
| `create-vu` | 使用唯一 referenceNo 调用 `POST /transactions`；只期望 200 | 无；每次运行都会累积数据行（每个请求都有唯一的 `referenceNo`） | `VUS`、`DURATION`、`HOLD` |
| `list-vu` | `GET /transactions?start=<随机 0–200>&pageSize=<PAGE_SIZE>`；期望 200、`data` 数组和数字类型 `total` | 先造数据以获得真实结果 | `VUS`、`DURATION`、`HOLD`、`PAGE_SIZE`（默认 `20`，范围 `1–100`） |
| `modify-vu` | 先列出前 100 行，然后用新随机值和列表返回的 `version` 逐行 `PATCH`；接受 200（更新成功）和 409（并发 VU 导致的版本过期） | ≥ 100 条现有数据（不负责造数） | `VUS`、`DURATION`、`HOLD` |
| `delete-vu` | 先列出前 100 行，然后逐行 `DELETE`；接受 200 和 404 | ≥ 100 条现有数据；**破坏性** —— 重跑前需重新造数 | `VUS`、`DURATION`、`HOLD` |
| `mixed-vu` | 80% 列表（随机 start 0–200，pageSize 20），create/modify/delete 各约 6.67%；modify 接受 200、404 或 409，delete 接受 200 或 404 | 需要现有数据 —— `setup()` 会列出 100 行的一页，为空则中止 | `VUS`、`DURATION`、`HOLD` |

阈值：`checks rate==1`、`http_req_failed rate<0.01`、
`http_req_duration p(95)<100ms`、`p(99)<200ms`。

k6 汇总中的关键指标：

| 指标 | 含义 |
| --- | --- |
| `qps` | 自定义 Trend，大约每秒从全测试的完成迭代速率采样一次；**`qps` max 即递增过程中的峰值 QPS** |
| `iterations/s` | 整个运行期间平均每秒完成的迭代数 |
| `http_reqs/s` | 场景中所有端点的总 HTTP 请求速率 |
| `mixed_list_ops`、`mixed_create_ops`、`mixed_modify_ops`、`mixed_delete_ops` | `mixed-vu` 中实际的操作占比 |
| `mixed_list_duration`、`mixed_create_duration`、`mixed_modify_duration`、`mixed_delete_duration` | `mixed-vu` 分操作耗时 Trend（每个采样请求的毫秒数）；在 HTML 报告中渲染为分操作明细 |
| `timeline_requests_<op>_b<n>`、`timeline_latency_b<n>` | 每秒时间桶的请求计数与延迟 Trend（`lib/timeline.js` 记录，供 HTML 报告绘制曲线图；无请求的桶不会出现在 summary 中，也不算入“全部指标”表） |

对于 `modify-vu`、`delete-vu` 和 `mixed-vu`，写请求是 `qps` 的计数单位（`modify-vu`/`delete-vu`
为完成的批次数 × 100 行页大小）；`iterations/s` 统计的是批次数。

### 7.4 运行器示例

在仓库根目录针对 Compose 栈（7.1 节）执行，所有命令都带 `--network homework_default`。

```bash
# 在仓库根目录执行（或 `cd loadtest` 后运行 `node run.mjs ...`）

# 创建递增压测
node loadtest/run.mjs create-vu --network homework_default
node loadtest/run.mjs create-vu --network homework_default -e VUS=50
node loadtest/run.mjs create-vu --network homework_default -e VUS=100 -e DURATION=60s

# 列表递增压测
node loadtest/run.mjs list-vu --network homework_default
node loadtest/run.mjs list-vu --network homework_default -e VUS=50 -e PAGE_SIZE=100

# 修改批量压测
node loadtest/run.mjs modify-vu --network homework_default
node loadtest/run.mjs modify-vu --network homework_default -e VUS=50 -e DURATION=60s

# 删除批量压测
node loadtest/run.mjs delete-vu --network homework_default
node loadtest/run.mjs delete-vu --network homework_default -e VUS=20

# 混合负载压测（HOLD 会在目标并发处追加一段稳态平台期）
node loadtest/run.mjs mixed-vu --network homework_default
node loadtest/run.mjs mixed-vu --network homework_default -e VUS=100 -e DURATION=60s
node loadtest/run.mjs mixed-vu --network homework_default -e VUS=100 -e DURATION=60s -e HOLD=30s
```

### 7.5 推荐完整流程

```bash
docker compose up --build -d backend

# 先重置数据
docker compose restart backend

# 造数据：create-vu 每次成功创建会写入一行；运行足够久以造出 >= 100 行
node loadtest/run.mjs create-vu --network homework_default -e VUS=20 -e DURATION=20s

node loadtest/run.mjs modify-vu --network homework_default -e VUS=30 -e DURATION=30s
node loadtest/run.mjs list-vu --network homework_default -e VUS=50 -e DURATION=30s
node loadtest/run.mjs mixed-vu --network homework_default -e VUS=50 -e DURATION=30s
node loadtest/run.mjs delete-vu --network homework_default -e VUS=20 -e DURATION=20s   # 破坏性：会删除行

# 再次重置数据
docker compose restart backend
```

### 7.6 直接运行 k6（不使用运行器）

加入 Compose 网络，直接访问后端容器。

Bash / Git Bash / WSL：

```bash
cd loadtest

docker run --rm --network homework_default \
  -v "$(pwd):/scripts" -w /scripts \
  -e BASE_URL=http://backend:8080 \
  grafana/k6 run list-vu.js

# 场景参数用同样方式传入
docker run --rm --network homework_default \
  -v "$(pwd):/scripts" -w /scripts \
  -e BASE_URL=http://backend:8080 \
  -e VUS=50 -e DURATION=60s \
  grafana/k6 run create-vu.js
```

PowerShell：

```powershell
cd loadtest

docker run --rm --network homework_default `
  -v "${PWD}:/scripts" -w /scripts `
  -e BASE_URL=http://backend:8080 `
  grafana/k6 run list-vu.js
```

---

## 8. REST API 参考与 curl 命令

Base URL：`http://localhost:8080`（来自 `.env` 的 `BACKEND_PORT`）。

### 8.1 端点

| 方法 | 路径 | 说明 | 成功 | 错误响应 |
| --- | --- | --- | --- | --- |
| `POST` | `/transactions` | 创建交易；直接插入行，由 `UNIQUE(reference_no)` 约束原子地拒绝重复，分配雪花 id（`ASSIGN_ID`），`version = 0`，`createdAt = updatedAt = now` | `200`，空响应体 | `400` Bean Validation 失败、畸形请求体或未知枚举；`409` `referenceNo` 重复 |
| `GET` | `/transactions?start=&pageSize=` | 查询一页（`data`）及总数（`total`）；按 id 降序排列（最新的在前） | `200`，JSON | `400` `pageSize` 超出 0–100 或参数非数字 |
| `PATCH` | `/transactions` | 修改已有交易（请求体包含 `id` 和当前 `version`）；保留 `createdAt` 和 `referenceNo`（不可变），更新 `updatedAt`，仅当存储的版本仍匹配时递增 `version` | `200`，空响应体 | `400` Bean Validation 失败、缺少 `version` 或畸形请求体；`404` id 不存在；`409` 版本过期 |
| `DELETE` | `/transactions/{id}` | 删除交易 | `200`，空响应体 | `400` id 非数字；`404` id 不存在 |
| `GET` | `/actuator/health` | 健康检查（包含数据库检查；DOWN 时返回 `503`） | `200` UP | `503` DOWN |
| `GET` | `/actuator/health/liveness` | Liveness 分组 | `200` | — |
| `GET` | `/actuator/health/readiness` | Readiness 分组 | `200` | — |

请求体字段（`POST`；`PATCH` 发送 `id`、`version` 加可变字段，不发送 `referenceNo`）：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | number 或 string | 仅 `PATCH`，必填；与 `GET` 返回的字符串 id 匹配 |
| `version` | number | 仅 `PATCH`，必填；取 `GET` 返回的行 `version`；过期值返回 409 |
| `referenceNo` | string | 仅 `POST`，必填；1–128 个字符；唯一（重复返回 409），创建后不可变 |
| `sourceAccount` | string | 必填；1–64 个字符 |
| `targetAccount` | string / null | 可选，最多 64 个字符；`TRANSFER` 和 `PAYMENT` 时必填（非空白） |
| `amount` | number（小数） | 必填；大于 0，最多 15 位整数和 2 位小数 |
| `type` | string | 必填；`DEPOSIT` \| `WITHDRAWAL` \| `TRANSFER` \| `PAYMENT` |
| `status` | string | 必填；`PENDING` \| `COMPLETED` \| `FAILED` \| `REVERSED` |

`PATCH` 会替换所有可变字段，因此除 `targetAccount` 外，即使值未变化也必须提供每个字段，且 `version` 必须与存储的版本一致。

列表响应行字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 64 位 id 序列化为字符串 |
| `referenceNo`、`sourceAccount`、`targetAccount` | string | 按存储值返回 |
| `amount` | number | 按存储值返回 |
| `type`、`status` | string | 枚举名 |
| `createdAt`、`updatedAt` | string（ISO-8601 Instant） | 时间戳 |
| `version` | number | 从 0 开始，每次成功修改 +1；在 `PATCH` 中回传该值 |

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
| `409` | `Conflict` | `Transaction with the same reference number already exists`；`Transaction was modified by another request; reload and retry`（`PATCH` 时 `version` 过期） |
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
# version 必填：取列表返回的行 version。
# referenceNo 不可变：PATCH 不接受它（请求体中的 referenceNo 会被忽略）。
curl -i -X PATCH http://localhost:8080/transactions \
  -H "Content-Type: application/json" \
  -d '{"id":"<id-from-list>","version":0,"sourceAccount":"ACC-010","targetAccount":"ACC-020","amount":99.99,"type":"PAYMENT","status":"REVERSED"}'

# 使用过期的 version 修改（409 Conflict：该行在此期间已被修改）
curl -i -X PATCH http://localhost:8080/transactions \
  -H "Content-Type: application/json" \
  -d '{"id":"<id-from-list>","version":0,"sourceAccount":"ACC-010","targetAccount":"ACC-020","amount":99.99,"type":"PAYMENT","status":"REVERSED"}'

# 修改不存在的交易（404）
curl -i -X PATCH http://localhost:8080/transactions \
  -H "Content-Type: application/json" \
  -d '{"id":999,"version":0,"sourceAccount":"ACC-010","targetAccount":"ACC-020","amount":10,"type":"PAYMENT","status":"PENDING"}'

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

如果拉取镜像（Dockerfile 基础镜像或压测运行器的 `grafana/k6:latest`）卡住，先探测配置的镜像源：

```powershell
# 查看守护进程配置的镜像源
docker info --format "{{json .RegistryConfig}}"

# 探测各镜像源的 v2 接口（401 = 可用，403/超时 = 失效）
foreach ($m in @("https://docker.1ms.run/","https://docker.m.daocloud.io/","https://docker.xuanyuan.me/","https://public.ecr.aws/")) {
  $code = curl.exe -sS -m 8 -o NUL -w "%{http_code}" "$($m)v2/" 2>&1
  Write-Output "$m -> $code"
}
```

通过可用镜像源拉取后，压测运行器可用 `--image` 传入，或重新打标签为 `grafana/k6:latest`：

```bash
docker pull docker.1ms.run/grafana/k6:latest
node loadtest/run.mjs list-vu --image docker.1ms.run/grafana/k6:latest

docker tag docker.1ms.run/grafana/k6:latest grafana/k6:latest
docker image ls grafana/k6
```

### 9.2 常见问题

| 现象 | 原因 / 解决 |
| --- | --- |
| 本地启动后端时 `8080` 端口已被占用 | 另一个进程占用了 `BACKEND_PORT`。停止该进程或修改 `.env` 中的 `BACKEND_PORT`（后端、Vite 代理和 Compose 都会读取它） |
| `/actuator/health` 返回 503 / DOWN | 健康分组包含数据库检查。检查 `docker compose ps` 和后端日志；`spring.datasource.url` 配置错误或缺少 `schema.sql` 会使应用持续 DOWN |
| Vite 开发服务器立即退出 | `FRONTEND_PORT` 已被占用；已启用 `strictPort`，因此不会自动换端口而是直接失败。释放端口或修改 `.env` |
| `docker compose` 发布了意外的端口 | 检查 `.env` 并运行 `docker compose config` |
| Kubernetes 中看不到前端改动 | 清单使用 `:latest` 和 `imagePullPolicy: IfNotPresent`。重新运行 `deploy-k8s.ps1` / `deploy-k8s.sh`，或加载新镜像后执行 `kubectl -n homework rollout restart deployment/frontend`（`backend` 同理） |
| `npm run preview` 中前端请求失败 | Preview 仅提供静态构建；API 代理只在 Vite 开发服务器和 nginx 容器中配置，preview 没有 |
| `PATCH` 或前端编辑表单报 409 `Transaction was modified by another request; reload and retry` | 该行在读取后已被修改（乐观锁）。刷新列表后用最新的 `version` 重新提交 |
| `delete-vu` 或 `modify-vu` 在小数据集上 check 失败 | 表中不足 100 行。先用 `create-vu`（或 UI/API）造数；delete-vu 运行时会不断减少数据 |
| `mixed-vu` 在 setup 阶段报 "Setup list returned no rows" 中止 | 表为空。先用 `create-vu` 造数 |
| `node run.mjs ... --network homework_default` 提示找不到网络 | Compose 栈未运行，或项目目录/网络名不同；运行 `docker network ls` 并传入实际名称 |
| `node run.mjs` 连接 API 报错或超时 | 确认 Compose 栈已启动，并使用 `--network homework_default` 运行，让 k6 直接访问 `http://backend:8080`，绕过 Docker 宿主机端口转发 |
| 压测之间数据残留 | 重启后端即可重置内存 H2 数据：`docker compose restart backend` |
| Kubernetes 资源残留 | `kubectl delete -f k8s/` |
