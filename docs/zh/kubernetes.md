# Kubernetes 部署

简体中文 | [English](../kubernetes.md)

> **仅适用于在本地 Docker Desktop 中启用了 Kubernetes 集群的情况**
> （Docker Desktop -> Settings -> Kubernetes -> Enable Kubernetes）。
> 其他集群类型不在本指南范围内。

前置条件：已启用 Kubernetes 的 Docker Desktop，且 `kubectl` 在 PATH 中可用。

命令均在仓库根目录执行。

## 部署

```powershell
# Windows / PowerShell
.\deploy-k8s.ps1
```

```bash
# Linux / macOS / Git Bash
./deploy-k8s.sh
```

脚本会构建后端与前端镜像，将它们（连同 `redis:7-alpine`）加载到 Docker Desktop 的 Kubernetes 节点，
应用 `k8s/` 清单，重启 Deployment 并等待滚动更新完成。

## 打开应用

每个端口转发命令单独在一个终端中执行（端口来自根目录 `.env`）：

```bash
kubectl -n homework port-forward svc/frontend 3000:80      # UI  -> http://localhost:3000
kubectl -n homework port-forward svc/backend 8080:8080     # API -> http://localhost:8080
```

## 清理

```bash
kubectl delete -f k8s/
```
