#Requires -Version 5.1
<#
.SYNOPSIS
Builds the homework images and deploys the app to the current Kubernetes cluster.

.DESCRIPTION
Only Docker and kubectl are required. Image delivery adapts to the cluster:
  * Local Docker-based clusters (Docker Desktop's kind node, kind, k3d, ...): when every
    Kubernetes node is a running Docker container with `ctr`, images are exported with
    `docker save`, copied into each node container and imported directly into containerd.
    No local-specific node name is hardcoded.
  * kind / minikube CLI fallbacks are used when available.
  * Any other cluster (remote, cloud, VM-based): pass -Registry so images are pushed to a
    registry that the cluster can pull from.

.PARAMETER SkipBuild
Reuse the local Docker images instead of rebuilding them.

.PARAMETER Registry
Registry prefix reachable by the cluster, e.g. registry.example.com/team. When set, images
are tagged as <Registry>/homework-backend:<Tag> and <Registry>/homework-frontend:<Tag>,
pushed with `docker push`, and the Deployments are updated to use them.

.PARAMETER Tag
Image tag used with -Registry (default: current timestamp). A changing tag ensures nodes
with imagePullPolicy: IfNotPresent pull the new image instead of reusing a cached :latest.

.EXAMPLE
.\deploy-k8s.ps1

.EXAMPLE
.\deploy-k8s.ps1 -SkipBuild

.EXAMPLE
.\deploy-k8s.ps1 -Registry registry.example.com/team
#>
[CmdletBinding()]
param(
    [switch]$SkipBuild,
    [string]$Registry,
    [string]$Tag
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$RepoRoot = $PSScriptRoot
$Namespace = 'homework'
$LocalBackendImage = 'homework-backend:latest'
$LocalFrontendImage = 'homework-frontend:latest'
$RedisImage = 'redis:7-alpine'
$RemoteArchive = '/root/homework-k8s-images.tar'

# Host-facing ports come from the repo-root .env (single source shared with Vite, Spring and
# Docker Compose); fall back to the same defaults when the file or a value is missing.
$FrontendPort = '3000'
$BackendPort = '8080'
$EnvFile = Join-Path $RepoRoot '.env'
if (Test-Path -LiteralPath $EnvFile) {
    foreach ($line in Get-Content -LiteralPath $EnvFile) {
        if ($line -match '^\s*FRONTEND_PORT\s*=\s*(\d+)\s*$') {
            $FrontendPort = $Matches[1]
        }
        elseif ($line -match '^\s*BACKEND_PORT\s*=\s*(\d+)\s*$') {
            $BackendPort = $Matches[1]
        }
    }
}

function Assert-Success {
    param(
        [Parameter(Mandatory)][string]$Action,
        [Parameter(Mandatory)][int]$ExitCode
    )
    if ($ExitCode -ne 0) {
        throw "$Action failed (exit code $ExitCode)."
    }
}

function Get-LocalImageId {
    param([Parameter(Mandatory)][string]$Image)
    $id = & docker images -q $Image
    Assert-Success "docker images -q $Image" $LASTEXITCODE
    return ($id | Select-Object -First 1)
}

function Test-NodeCtr {
    param([Parameter(Mandatory)][string]$Node)
    try {
        & docker exec $Node ctr --version 2>&1 | Out-Null
        return $LASTEXITCODE -eq 0
    }
    catch {
        return $false
    }
}

if ($Registry) {
    $Registry = $Registry.Trim().TrimEnd('/')
    if (-not $Registry) {
        throw '-Registry must not be empty.'
    }
}
if ($Tag -and -not $Registry) {
    throw '-Tag can only be used together with -Registry.'
}

foreach ($tool in @('docker', 'kubectl')) {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        throw "$tool is required but was not found in PATH."
    }
}

$context = & kubectl config current-context
Assert-Success 'kubectl config current-context' $LASTEXITCODE
$context = "$context".Trim()

$nodeJson = & kubectl get nodes -o json
Assert-Success 'kubectl get nodes' $LASTEXITCODE
$nodeList = ConvertFrom-Json ($nodeJson -join "`n")
$nodeNames = @($nodeList.items | ForEach-Object { $_.metadata.name })
if ($nodeNames.Count -eq 0) {
    throw 'No Kubernetes nodes found in the current context.'
}
Write-Host "==> Context '$context', node(s): $($nodeNames -join ', ')" -ForegroundColor Cyan

if (-not $SkipBuild) {
    Write-Host "==> Building $LocalBackendImage" -ForegroundColor Cyan
    & docker build -t $LocalBackendImage (Join-Path $RepoRoot 'backend')
    Assert-Success "Building $LocalBackendImage" $LASTEXITCODE

    Write-Host "==> Building $LocalFrontendImage" -ForegroundColor Cyan
    & docker build -t $LocalFrontendImage (Join-Path $RepoRoot 'frontend')
    Assert-Success "Building $LocalFrontendImage" $LASTEXITCODE
}

foreach ($image in @($LocalBackendImage, $LocalFrontendImage)) {
    if (-not (Get-LocalImageId $image)) {
        throw "Image $image was not found locally. Run the script without -SkipBuild."
    }
}

$BackendRef = $LocalBackendImage
$FrontendRef = $LocalFrontendImage

if ($Registry) {
    if (-not $Tag) {
        $Tag = Get-Date -Format 'yyyyMMdd-HHmmss'
    }
    $BackendRef = "$Registry/homework-backend:$Tag"
    $FrontendRef = "$Registry/homework-frontend:$Tag"

    Write-Host "==> Pushing images to $Registry (tag: $Tag)" -ForegroundColor Cyan
    & docker tag $LocalBackendImage $BackendRef
    Assert-Success "Tagging $BackendRef" $LASTEXITCODE
    & docker tag $LocalFrontendImage $FrontendRef
    Assert-Success "Tagging $FrontendRef" $LASTEXITCODE
    & docker push $BackendRef
    Assert-Success "Pushing $BackendRef" $LASTEXITCODE
    & docker push $FrontendRef
    Assert-Success "Pushing $FrontendRef" $LASTEXITCODE
}
else {
    if (-not (Get-LocalImageId $RedisImage)) {
        Write-Host "==> Pulling $RedisImage" -ForegroundColor Cyan
        & docker pull $RedisImage
        Assert-Success "Pulling $RedisImage" $LASTEXITCODE
    }

    $allNodesAreDockerContainers = $true
    foreach ($node in $nodeNames) {
        if (-not (Test-NodeCtr $node)) {
            $allNodesAreDockerContainers = $false
            break
        }
    }

    if ($allNodesAreDockerContainers) {
        $imageArchive = Join-Path ([System.IO.Path]::GetTempPath()) 'homework-k8s-images.tar'
        try {
            Write-Host "==> Exporting images to $imageArchive" -ForegroundColor Cyan
            & docker save -o $imageArchive $LocalBackendImage $LocalFrontendImage $RedisImage
            Assert-Success 'docker save' $LASTEXITCODE

            foreach ($node in $nodeNames) {
                Write-Host "==> Importing images into node container '$node'" -ForegroundColor Cyan
                & docker cp $imageArchive "${node}:${RemoteArchive}"
                Assert-Success "docker cp to node $node" $LASTEXITCODE
                & docker exec $node ctr -n k8s.io images import $RemoteArchive
                Assert-Success "ctr images import on node $node" $LASTEXITCODE
            }
        }
        finally {
            foreach ($node in $nodeNames) {
                try {
                    & docker exec $node rm -f $RemoteArchive 2>&1 | Out-Null
                }
                catch {
                    # Best-effort cleanup of the temporary archive inside the node container.
                }
            }
            if (Test-Path -LiteralPath $imageArchive) {
                Remove-Item -LiteralPath $imageArchive -Force
            }
        }
    }
    elseif ($context -like 'kind-*' -and (Get-Command kind -ErrorAction SilentlyContinue)) {
        $clusterName = $context.Substring('kind-'.Length)
        Write-Host "==> Loading images with kind (cluster: $clusterName)" -ForegroundColor Cyan
        & kind load docker-image --name $clusterName $LocalBackendImage $LocalFrontendImage $RedisImage
        Assert-Success 'kind load docker-image' $LASTEXITCODE
    }
    elseif ($context -eq 'minikube' -and (Get-Command minikube -ErrorAction SilentlyContinue)) {
        foreach ($image in @($LocalBackendImage, $LocalFrontendImage, $RedisImage)) {
            Write-Host "==> Loading image with minikube: $image" -ForegroundColor Cyan
            & minikube image load $image
            Assert-Success "minikube image load $image" $LASTEXITCODE
        }
    }
    else {
        throw "Cannot load images directly into the cluster nodes (they are not local Docker containers with ctr, and no kind/minikube CLI fallback applies). For a remote or generic cluster, re-run with -Registry <registry-reachable-by-cluster>."
    }
}

Write-Host '==> Applying Kubernetes manifests' -ForegroundColor Cyan
& kubectl apply -f (Join-Path $RepoRoot 'k8s')
Assert-Success 'kubectl apply' $LASTEXITCODE

if ($Registry) {
    Write-Host '==> Updating Deployments to use the pushed images' -ForegroundColor Cyan
    & kubectl -n $Namespace set image deployment/backend "backend=$BackendRef"
    Assert-Success 'kubectl set image deployment/backend' $LASTEXITCODE
    & kubectl -n $Namespace set image deployment/frontend "frontend=$FrontendRef"
    Assert-Success 'kubectl set image deployment/frontend' $LASTEXITCODE
}
else {
    # The manifests use the :latest tag with imagePullPolicy: IfNotPresent, so existing pods would
    # keep the previously imported image until recreated.
    Write-Host '==> Restarting backend and frontend to pick up the new images' -ForegroundColor Cyan
    & kubectl -n $Namespace rollout restart deployment/backend
    Assert-Success 'kubectl rollout restart deployment/backend' $LASTEXITCODE
    & kubectl -n $Namespace rollout restart deployment/frontend
    Assert-Success 'kubectl rollout restart deployment/frontend' $LASTEXITCODE
}

foreach ($deployment in @('redis', 'backend', 'frontend')) {
    Write-Host "==> Waiting for deployment/$deployment" -ForegroundColor Cyan
    & kubectl -n $Namespace rollout status "deployment/$deployment" --timeout=180s
    Assert-Success "Waiting for deployment/$deployment" $LASTEXITCODE
}

Write-Host ''
Write-Host 'Deployment complete.' -ForegroundColor Green
& kubectl -n $Namespace get pods -o wide
Write-Host ''
Write-Host 'Services are ClusterIP-only; use port-forwarding with the ports from .env:'
Write-Host "  kubectl -n homework port-forward svc/frontend ${FrontendPort}:80    # UI -> http://localhost:${FrontendPort}"
Write-Host "  kubectl -n homework port-forward svc/backend ${BackendPort}:8080   # API -> http://localhost:${BackendPort}/transactions"
