#!/bin/bash

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

NAMESPACE="platform"
RELEASE_NAME="store-platform"
CHART_PATH="./helm/store-platform"

echo -e "${BLUE}=== Platform Upgrade Script ===${NC}"
echo ""

# Function to print step
print_step() {
  echo -e "${GREEN}[STEP]${NC} $1"
}

# Function to print info
print_info() {
  echo -e "${BLUE}[INFO]${NC} $1"
}

# Function to print warning
print_warning() {
  echo -e "${YELLOW}[WARN]${NC} $1"
}

# Function to print error
print_error() {
  echo -e "${RED}[ERROR]${NC} $1"
}

# Check if namespace exists
if ! kubectl get namespace "$NAMESPACE" > /dev/null 2>&1; then
  print_error "Namespace '$NAMESPACE' does not exist. Install the platform first."
  exit 1
fi

# Check if release exists
if ! helm list -n "$NAMESPACE" | grep -q "$RELEASE_NAME"; then
  print_error "Release '$RELEASE_NAME' not found in namespace '$NAMESPACE'"
  exit 1
fi

print_step "1. Checking current release status"
CURRENT_REVISION=$(helm list -n "$NAMESPACE" -o json | jq -r ".[] | select(.name==\"$RELEASE_NAME\") | .revision")
CURRENT_STATUS=$(helm list -n "$NAMESPACE" -o json | jq -r ".[] | select(.name==\"$RELEASE_NAME\") | .status")
print_info "Current revision: $CURRENT_REVISION"
print_info "Current status: $CURRENT_STATUS"
echo ""

print_step "2. Showing release history"
helm history "$RELEASE_NAME" -n "$NAMESPACE"
echo ""

print_step "3. Running pre-upgrade checks"

# Check if all pods are running
print_info "Checking pod status..."
FAILED_PODS=$(kubectl get pods -n "$NAMESPACE" -o json | jq -r '.items[] | select(.status.phase != "Running") | .metadata.name' | wc -l)
if [ "$FAILED_PODS" -gt 0 ]; then
  print_warning "Some pods are not in Running state. Proceed with caution."
  kubectl get pods -n "$NAMESPACE" --no-headers | grep -v Running || true
else
  print_info "All platform pods are running ✓"
fi
echo ""

# Check if there are any provisioning stores
print_info "Checking for in-progress store provisioning..."
PROVISIONING_COUNT=$(kubectl get namespaces -l app=store -o json | jq -r '.items | length')
if [ "$PROVISIONING_COUNT" -gt 0 ]; then
  print_warning "There are $PROVISIONING_COUNT store namespaces. Stores may experience brief downtime during upgrade."
fi
echo ""

print_step "4. Performing dry-run upgrade"
print_info "Testing upgrade without applying changes..."

VALUES_FILE=""
if [ "$1" == "--prod" ]; then
  VALUES_FILE="-f $CHART_PATH/values-prod.yaml"
  print_info "Using production values"
elif [ "$1" == "--local" ]; then
  VALUES_FILE="-f $CHART_PATH/values-local.yaml"
  print_info "Using local values"
fi

if helm upgrade "$RELEASE_NAME" "$CHART_PATH" \
  $VALUES_FILE \
  --namespace "$NAMESPACE" \
  --dry-run --debug > /tmp/helm-upgrade-dry-run.log 2>&1; then
  print_info "Dry-run successful ✓"
else
  print_error "Dry-run failed. Check /tmp/helm-upgrade-dry-run.log for details"
  tail -n 50 /tmp/helm-upgrade-dry-run.log
  exit 1
fi
echo ""

print_step "5. Ready to upgrade"
echo -e "${YELLOW}This will upgrade the platform to the latest chart version.${NC}"
echo ""
echo "Current revision: $CURRENT_REVISION"
echo "New revision will be: $((CURRENT_REVISION + 1))"
echo ""
read -p "Continue with upgrade? (y/N): " -n 1 -r
echo
if [[ ! $REPLY =~ ^[Yy]$ ]]; then
  print_warning "Upgrade cancelled"
  exit 0
fi

print_step "6. Applying upgrade"
helm upgrade "$RELEASE_NAME" "$CHART_PATH" \
  $VALUES_FILE \
  --namespace "$NAMESPACE" \
  --timeout 10m \
  --wait \
  --wait-for-jobs

print_info "Upgrade command completed"
echo ""

print_step "7. Verifying upgrade"
NEW_REVISION=$(helm list -n "$NAMESPACE" -o json | jq -r ".[] | select(.name==\"$RELEASE_NAME\") | .revision")
NEW_STATUS=$(helm list -n "$NAMESPACE" -o json | jq -r ".[] | select(.name==\"$RELEASE_NAME\") | .status")

print_info "New revision: $NEW_REVISION"
print_info "New status: $NEW_STATUS"
echo ""

print_info "Checking pod status after upgrade..."
kubectl wait --for=condition=ready pod \
  -l app=backend \
  -n "$NAMESPACE" \
  --timeout=300s || print_warning "Backend pods may still be starting"

kubectl wait --for=condition=ready pod \
  -l app=orchestrator \
  -n "$NAMESPACE" \
  --timeout=300s || print_warning "Orchestrator pods may still be starting"

kubectl wait --for=condition=ready pod \
  -l app=store-platform-dashboard \
  -n "$NAMESPACE" \
  --timeout=300s || print_warning "Dashboard pods may still be starting"

echo ""
print_info "Final pod status:"
kubectl get pods -n "$NAMESPACE" -o wide
echo ""

print_step "8. Testing API connectivity"
API_URL="http://api.127.0.0.1.nip.io"

# Try to hit health endpoint
if curl -sf "$API_URL/health" > /dev/null 2>&1; then
  print_info "API health check: ✓ PASS"
else
  print_warning "API health check: ✗ FAIL (this may be normal if using different domain)"
fi

echo ""
print_info "${GREEN}Upgrade completed!${NC}"
print_info "Old revision: $CURRENT_REVISION"
print_info "New revision: $NEW_REVISION"
echo ""
print_info "To rollback if needed, run:"
echo -e "${BLUE}  ./scripts/rollback-platform.sh${NC}"
echo ""
