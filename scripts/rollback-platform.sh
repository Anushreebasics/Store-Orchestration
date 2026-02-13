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

echo -e "${RED}=== Platform Rollback Script ===${NC}"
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
  print_error "Namespace '$NAMESPACE' does not exist."
  exit 1
fi

# Check if release exists
if ! helm list -n "$NAMESPACE" | grep -q "$RELEASE_NAME"; then
  print_error "Release '$RELEASE_NAME' not found in namespace '$NAMESPACE'"
  exit 1
fi

print_step "1. Showing release history"
helm history "$RELEASE_NAME" -n "$NAMESPACE"
echo ""

CURRENT_REVISION=$(helm list -n "$NAMESPACE" -o json | jq -r ".[] | select(.name==\"$RELEASE_NAME\") | .revision")
print_info "Current revision: $CURRENT_REVISION"

if [ "$CURRENT_REVISION" -eq 1 ]; then
  print_error "Already at revision 1. Cannot rollback further."
  exit 1
fi

TARGET_REVISION=""
if [ -n "$1" ]; then
  TARGET_REVISION="$1"
  print_info "Target revision specified: $TARGET_REVISION"
else
  TARGET_REVISION=$((CURRENT_REVISION - 1))
  print_info "Auto-selecting previous revision: $TARGET_REVISION"
fi

print_step "2. Rollback confirmation"
echo -e "${YELLOW}This will rollback the platform from revision $CURRENT_REVISION to revision $TARGET_REVISION${NC}"
echo ""
echo "⚠️  WARNING: This operation will:"
echo "  - Restart all platform pods (backend, orchestrator, dashboard)"
echo "  - Revert to previous image versions and configurations"
echo "  - May cause brief downtime (typically 30-60 seconds)"
echo ""
read -p "Continue with rollback? (y/N): " -n 1 -r
echo
if [[ ! $REPLY =~ ^[Yy]$ ]]; then
  print_warning "Rollback cancelled"
  exit 0
fi

print_step "3. Performing rollback"
helm rollback "$RELEASE_NAME" "$TARGET_REVISION" \
  --namespace "$NAMESPACE" \
  --timeout 10m \
  --wait \
  --wait-for-jobs

print_info "Rollback command completed"
echo ""

print_step "4. Verifying rollback"
NEW_REVISION=$(helm list -n "$NAMESPACE" -o json | jq -r ".[] | select(.name==\"$RELEASE_NAME\") | .revision")
NEW_STATUS=$(helm list -n "$NAMESPACE" -o json | jq -r ".[] | select(.name==\"$RELEASE_NAME\") | .status")

print_info "New revision: $NEW_REVISION (restored config from revision $TARGET_REVISION)"
print_info "Status: $NEW_STATUS"
echo ""

print_info "Checking pod status after rollback..."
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

print_step "5. Testing API connectivity"
API_URL="http://api.127.0.0.1.nip.io"

if curl -sf "$API_URL/health" > /dev/null 2>&1; then
  print_info "API health check: ✓ PASS"
else
  print_warning "API health check: ✗ FAIL (this may be normal if using different domain)"
fi

echo ""
print_info "${GREEN}Rollback completed!${NC}"
print_info "Rolled back from revision $CURRENT_REVISION to config of revision $TARGET_REVISION"
print_info "Current revision number: $NEW_REVISION"
echo ""
print_info "To see full history:"
echo -e "${BLUE}  helm history $RELEASE_NAME -n $NAMESPACE${NC}"
echo ""
