#!/bin/bash

set -e

echo "=== Store Provisioning Platform - Local Setup ==="
echo ""

# Check prerequisites
echo "Checking prerequisites..."
command -v docker >/dev/null 2>&1 || { echo "❌ Docker required but not installed"; exit 1; }
echo "✓ Docker found"

if ! command -v kind >/dev/null 2>&1; then
  echo "❌ Kind not found. Installing..."
  echo "Visit: https://kind.sigs.k8s.io/docs/user/quick-start/#installation"
  exit 1
fi
echo "✓ Kind found"

command -v kubectl >/dev/null 2>&1 || { echo "❌ kubectl required but not installed"; exit 1; }
echo "✓ kubectl found"

command -v helm >/dev/null 2>&1 || { echo "❌ Helm required but not installed"; exit 1; }
echo "✓ Helm found"

echo ""

# Check if cluster exists
if kind get clusters 2>/dev/null | grep -q "^store-platform$"; then
  echo "⚠️  Cluster 'store-platform' already exists"
  read -p "Delete and recreate? (y/N): " -n 1 -r
  echo
  if [[ $REPLY =~ ^[Yy]$ ]]; then
    kind delete cluster --name store-platform
  else
    echo "Using existing cluster"
    exit 0
  fi
fi

# Create Kind cluster
echo "Creating Kind cluster..."
cat <<EOF | kind create cluster --name store-platform --config=-
kind: Cluster
apiVersion: kind.x-k8s.io/v1alpha4
nodes:
- role: control-plane
  extraPortMappings:
  - containerPort: 80
    hostPort: 80
    protocol: TCP
  - containerPort: 443
    hostPort: 443
    protocol: TCP
EOF

echo "✓ Cluster created"
echo ""

# Set kubectl context
kubectl cluster-info --context kind-store-platform
echo ""

# Install NGINX Ingress Controller
echo "Installing NGINX Ingress Controller..."
kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/main/deploy/static/provider/kind/deploy.yaml

echo "Waiting for Ingress Controller to be ready..."
kubectl wait --namespace ingress-nginx \
  --for=condition=ready pod \
  --selector=app.kubernetes.io/component=controller \
  --timeout=180s

echo "✓ Ingress Controller ready"
echo ""

echo "=== Setup Complete ==="
echo ""
echo "Next steps:"
echo "1. Build Docker images: ./scripts/build-images.sh"
echo "2. Deploy platform: ./scripts/deploy-local.sh"
echo ""
echo "Or follow the manual steps in GETTING_STARTED.md"
