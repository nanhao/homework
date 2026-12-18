# Kubernetes deployment

English | [简体中文](zh/kubernetes.md)

> **Applies only when a local Kubernetes cluster is enabled in Docker Desktop**
> (Docker Desktop -> Settings -> Kubernetes -> Enable Kubernetes).
> Other cluster types are out of scope for this guide.

Prerequisites: Docker Desktop with Kubernetes enabled, and `kubectl` on PATH.

Run the commands from the repository root.

## Deploy

```powershell
# Windows / PowerShell
.\deploy-k8s.ps1
```

```bash
# Linux / macOS / Git Bash
./deploy-k8s.sh
```

The script builds the backend and frontend images, loads them (together with `redis:7-alpine`)
into the Docker Desktop Kubernetes node, applies `k8s/`, restarts the Deployments and waits for
the rollouts.

## Open the app

Run each port-forward in its own terminal (ports come from the root `.env`):

```bash
kubectl -n homework port-forward svc/frontend 3000:80      # UI  -> http://localhost:3000
kubectl -n homework port-forward svc/backend 8080:8080     # API -> http://localhost:8080
```

## Tear down

```bash
kubectl delete -f k8s/
```
