#!/usr/bin/env bash
# Builds the homework images and deploys the app to the current Kubernetes cluster.
#
# Only docker and kubectl are required. Image delivery adapts to the cluster:
#   * Local Docker-based clusters (Docker Desktop's kind node, kind, k3d, ...): when every
#     Kubernetes node is a running Docker container with `ctr`, images are exported with
#     `docker save`, copied into each node container and imported directly into containerd.
#   * kind / minikube CLI fallbacks are used when available.
#   * Any other cluster (remote, cloud, VM-based): pass --registry so images are pushed to a
#     registry that the cluster can pull from.
#
# Usage:
#   ./deploy-k8s.sh
#   ./deploy-k8s.sh --skip-build
#   ./deploy-k8s.sh --registry registry.example.com/team [--tag TAG]

set -euo pipefail

SKIP_BUILD=0
REGISTRY=""
TAG=""

usage() {
  cat <<'EOF'
Usage: ./deploy-k8s.sh [options]

Options:
  --skip-build            Reuse the local Docker images instead of rebuilding them.
  --registry <prefix>     Registry prefix reachable by the cluster (e.g. registry.example.com/team).
                          Images are tagged as <prefix>/homework-backend:<tag> and
                          <prefix>/homework-frontend:<tag>, pushed, and used by the Deployments.
  --tag <tag>             Image tag used with --registry (default: current timestamp).
  -h, --help              Show this help.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --skip-build)
      SKIP_BUILD=1
      shift
      ;;
    --registry)
      [[ $# -ge 2 ]] || { echo "Error: --registry requires a value." >&2; exit 1; }
      REGISTRY="$2"
      shift 2
      ;;
    --registry=*)
      REGISTRY="${1#*=}"
      shift
      ;;
    --tag)
      [[ $# -ge 2 ]] || { echo "Error: --tag requires a value." >&2; exit 1; }
      TAG="$2"
      shift 2
      ;;
    --tag=*)
      TAG="${1#*=}"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Error: unknown argument: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

if [[ -n "$REGISTRY" ]]; then
  while [[ "$REGISTRY" == */ ]]; do
    REGISTRY="${REGISTRY%/}"
  done
  if [[ -z "$REGISTRY" ]]; then
    echo "Error: --registry must not be empty." >&2
    exit 1
  fi
fi
if [[ -n "$TAG" && -z "$REGISTRY" ]]; then
  echo "Error: --tag can only be used together with --registry." >&2
  exit 1
fi

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
NAMESPACE="homework"
LOCAL_BACKEND_IMAGE="homework-backend:latest"
LOCAL_FRONTEND_IMAGE="homework-frontend:latest"
REDIS_IMAGE="redis:7-alpine"
REMOTE_ARCHIVE="/root/homework-k8s-images.tar"

# Host-facing ports come from the repo-root .env (single source shared with Vite, Spring and
# Docker Compose); fall back to the same defaults when the file or a value is missing.
FRONTEND_PORT=3000
BACKEND_PORT=8080
if [[ -f "$REPO_ROOT/.env" ]]; then
  while IFS='=' read -r key value; do
    key="${key//[[:space:]]/}"
    value="${value//[[:space:]]/}"
    case "$key" in
      FRONTEND_PORT)
        if [[ "$value" =~ ^[0-9]+$ ]]; then FRONTEND_PORT="$value"; fi
        ;;
      BACKEND_PORT)
        if [[ "$value" =~ ^[0-9]+$ ]]; then BACKEND_PORT="$value"; fi
        ;;
      *) ;;
    esac
  done < "$REPO_ROOT/.env"
fi

require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Error: $1 is required but was not found in PATH." >&2
    exit 1
  fi
}

image_exists() {
  [[ -n "$(docker images -q "$1")" ]]
}

node_has_ctr() {
  docker exec "$1" ctr --version >/dev/null 2>&1
}

require_cmd docker
require_cmd kubectl

CONTEXT="$(kubectl config current-context)"
NODE_OUTPUT="$(kubectl get nodes -o jsonpath='{range .items[*]}{.metadata.name}{"\n"}{end}')"
NODES=()
while IFS= read -r node; do
  if [[ -n "$node" ]]; then
    NODES+=("$node")
  fi
done <<< "$NODE_OUTPUT"
if [[ ${#NODES[@]} -eq 0 ]]; then
  echo "Error: No Kubernetes nodes found in the current context." >&2
  exit 1
fi
echo "==> Context '$CONTEXT', node(s): ${NODES[*]}"

if [[ "$SKIP_BUILD" -eq 0 ]]; then
  echo "==> Building $LOCAL_BACKEND_IMAGE"
  docker build -t "$LOCAL_BACKEND_IMAGE" "$REPO_ROOT/backend"
  echo "==> Building $LOCAL_FRONTEND_IMAGE"
  docker build -t "$LOCAL_FRONTEND_IMAGE" "$REPO_ROOT/frontend"
fi

for image in "$LOCAL_BACKEND_IMAGE" "$LOCAL_FRONTEND_IMAGE"; do
  if ! image_exists "$image"; then
    echo "Error: Image $image was not found locally. Run the script without --skip-build." >&2
    exit 1
  fi
done

BACKEND_REF="$LOCAL_BACKEND_IMAGE"
FRONTEND_REF="$LOCAL_FRONTEND_IMAGE"

if [[ -n "$REGISTRY" ]]; then
  if [[ -z "$TAG" ]]; then
    TAG="$(date +%Y%m%d-%H%M%S)"
  fi
  BACKEND_REF="$REGISTRY/homework-backend:$TAG"
  FRONTEND_REF="$REGISTRY/homework-frontend:$TAG"

  echo "==> Pushing images to $REGISTRY (tag: $TAG)"
  docker tag "$LOCAL_BACKEND_IMAGE" "$BACKEND_REF"
  docker tag "$LOCAL_FRONTEND_IMAGE" "$FRONTEND_REF"
  docker push "$BACKEND_REF"
  docker push "$FRONTEND_REF"
else
  if ! image_exists "$REDIS_IMAGE"; then
    echo "==> Pulling $REDIS_IMAGE"
    docker pull "$REDIS_IMAGE"
  fi

  ALL_NODES_ARE_DOCKER_CONTAINERS=1
  for node in "${NODES[@]}"; do
    if ! node_has_ctr "$node"; then
      ALL_NODES_ARE_DOCKER_CONTAINERS=0
      break
    fi
  done

  if [[ "$ALL_NODES_ARE_DOCKER_CONTAINERS" -eq 1 ]]; then
    IMAGE_ARCHIVE="$(mktemp "${TMPDIR:-/tmp}/homework-k8s-images.XXXXXX")"
    cleanup() {
      for node in "${NODES[@]}"; do
        docker exec "$node" rm -f "$REMOTE_ARCHIVE" >/dev/null 2>&1 || true
      done
      rm -f "$IMAGE_ARCHIVE"
    }
    trap cleanup EXIT

    echo "==> Exporting images to $IMAGE_ARCHIVE"
    docker save -o "$IMAGE_ARCHIVE" "$LOCAL_BACKEND_IMAGE" "$LOCAL_FRONTEND_IMAGE" "$REDIS_IMAGE"
    for node in "${NODES[@]}"; do
      echo "==> Importing images into node container '$node'"
      docker cp "$IMAGE_ARCHIVE" "$node:$REMOTE_ARCHIVE"
      docker exec "$node" ctr -n k8s.io images import "$REMOTE_ARCHIVE"
    done
    cleanup
    trap - EXIT
  elif [[ "$CONTEXT" == kind-* ]] && command -v kind >/dev/null 2>&1; then
    CLUSTER_NAME="${CONTEXT#kind-}"
    echo "==> Loading images with kind (cluster: $CLUSTER_NAME)"
    kind load docker-image --name "$CLUSTER_NAME" "$LOCAL_BACKEND_IMAGE" "$LOCAL_FRONTEND_IMAGE" "$REDIS_IMAGE"
  elif [[ "$CONTEXT" == "minikube" ]] && command -v minikube >/dev/null 2>&1; then
    for image in "$LOCAL_BACKEND_IMAGE" "$LOCAL_FRONTEND_IMAGE" "$REDIS_IMAGE"; do
      echo "==> Loading image with minikube: $image"
      minikube image load "$image"
    done
  else
    echo "Error: Cannot load images directly into the cluster nodes (they are not local Docker containers with ctr, and no kind/minikube CLI fallback applies). For a remote or generic cluster, re-run with --registry <registry-reachable-by-cluster>." >&2
    exit 1
  fi
fi

echo "==> Applying Kubernetes manifests"
kubectl apply -f "$REPO_ROOT/k8s"

if [[ -n "$REGISTRY" ]]; then
  echo "==> Updating Deployments to use the pushed images"
  kubectl -n "$NAMESPACE" set image deployment/backend "backend=$BACKEND_REF"
  kubectl -n "$NAMESPACE" set image deployment/frontend "frontend=$FRONTEND_REF"
else
  # The manifests use the :latest tag with imagePullPolicy: IfNotPresent, so existing pods would
  # keep the previously imported image until recreated.
  echo "==> Restarting backend and frontend to pick up the new images"
  kubectl -n "$NAMESPACE" rollout restart deployment/backend
  kubectl -n "$NAMESPACE" rollout restart deployment/frontend
fi

for deployment in redis backend frontend; do
  echo "==> Waiting for deployment/$deployment"
  kubectl -n "$NAMESPACE" rollout status "deployment/$deployment" --timeout=180s
done

echo
echo "Deployment complete."
kubectl -n "$NAMESPACE" get pods -o wide
echo
echo "Services are ClusterIP-only; use port-forwarding with the ports from .env:"
echo "  kubectl -n homework port-forward svc/frontend ${FRONTEND_PORT}:80    # UI -> http://localhost:${FRONTEND_PORT}"
echo "  kubectl -n homework port-forward svc/backend ${BACKEND_PORT}:8080   # API -> http://localhost:${BACKEND_PORT}/transactions"
