# 在中文镜像源环境下拉取 `redis:7-alpine` 卡住

简体中文 | [English](../docker-pull-troubleshooting.md)

- 日期：2026-12-18
- 环境：Windows + Docker Desktop（Linux 容器），PowerShell 中的 Docker CLI

## 现象

在 Docker Desktop 中配置了国内镜像源（`Settings -> Docker Engine`）：

```json
"registry-mirrors": [
  "https://docker.1ms.run/",
  "https://docker.m.daocloud.io/",
  "https://docker.xuanyuan.me/"
]
```

- `docker pull redis:6-alpine` 成功完成（该镜像本地已存在，因此不能证明镜像源可用）。
- `docker pull redis:7-alpine` 卡住且没有进度。
- `docker manifest inspect redis:7-alpine` 同样卡住（25 秒后超时）。

## 排查

1. 查看守护进程实际使用的镜像源：

   ```powershell
   docker info --format "{{json .RegistryConfig}}"
   ```

2. 探测各镜像源的 v2 接口：

   ```powershell
   foreach ($m in @("https://docker.1ms.run/","https://docker.m.daocloud.io/","https://docker.xuanyuan.me/","https://public.ecr.aws/")) {
     $code = curl.exe -sS -m 8 -o NUL -w "%{http_code}" "$($m)v2/" 2>&1
     Write-Output "$m -> $code"
   }
   ```

   结果：

   | 镜像源                     | 结果   | 状态                       |
   | -------------------------- | ------ | -------------------------- |
   | `docker.1ms.run`           | `401`  | 可用（正常的鉴权质询）     |
   | `docker.m.daocloud.io`     | `401`  | 可用                       |
   | `docker.xuanyuan.me`       | `403`  | 失效 / 被拦截              |
   | `public.ecr.aws`           | `401`  | 可用                       |

3. 直接从第一个镜像源以显式仓库地址拉取可立即成功：

   ```powershell
   docker pull docker.1ms.run/library/redis:7-alpine
   ```

结论：镜像源列表中存在已失效的镜像源（`docker.xuanyuan.me`，返回 403），而默认拉取路径
（镜像源链 + 回退到 Docker Hub / Docker CDN）在失败切换时会卡住，而不是干净地回落。
在镜像引用中直接指定一个已知可用的镜像源绕过该链后，即可正常拉取。

## 解决方案

1. 从可用镜像源显式拉取：

   ```powershell
   docker pull docker.1ms.run/library/redis:7-alpine
   ```

2. 将镜像重新打标签为标准短名，使引用 `redis:7-alpine` 的 compose 文件 / 清单直接使用
   本地镜像而不再拉取：

   ```powershell
   docker tag docker.1ms.run/library/redis:7-alpine redis:7-alpine
   ```

3. 验证：

   ```powershell
   docker image ls redis
   # redis:6-alpine  3f9c6e23ed6b  42.4MB
   # redis:7-alpine  7f7d30b7fdd0  58.5MB

   docker run --rm redis:7-alpine redis-server --version
   # Redis server v=7.4.12
   ```

4. 可选：清理多余的别名标签：

   ```powershell
   docker rmi docker.1ms.run/library/redis:7-alpine
   ```

## 预防

- 从 Docker Desktop -> Settings -> Docker Engine 的 `registry-mirrors` 中移除失效镜像源
  （例如 `https://docker.xuanyuan.me/`），然后点击 Apply & restart；失效镜像源会让默认
  拉取在等待它时卡住。
- 要测试镜像源是否真正可用，直接执行 `docker pull <mirror-host>/library/<image>:<tag>`，
  而不是依赖 `docker pull <image>:<tag>`。
- 对已经下载过的标签，`docker pull` 成功并不能说明任何问题；先检查 `docker image ls`
  （输出 `Image is up to date` 表示它来自本地缓存）。
- 其他可镜像 Docker Hub 官方镜像的仓库（绕过镜像源配置）：
  `docker pull public.ecr.aws/docker/library/redis:7-alpine` 或
  `docker pull mirror.gcr.io/library/redis:7-alpine`。
