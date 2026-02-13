#!/bin/bash

# Demo script showing upgrade and rollback workflow
# This script simulates a realistic upgrade scenario

set -e

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m'

print_header() {
  echo ""
  echo -e "${CYAN}╔════════════════════════════════════════════════════════════╗${NC}"
  echo -e "${CYAN}║${NC}  $1"
  echo -e "${CYAN}╚════════════════════════════════════════════════════════════╝${NC}"
  echo ""
}

print_step() {
  echo -e "${GREEN}▶${NC} $1"
}

print_info() {
  echo -e "${BLUE}ℹ${NC} $1"
}

print_warning() {
  echo -e "${YELLOW}⚠${NC} $1"
}

pause() {
  echo ""
  read -p "Press Enter to continue..." -r
  echo ""
}

# Check prerequisites
if ! command -v helm &> /dev/null; then
  echo -e "${RED}Error: helm not found. Please install Helm 3.${NC}"
  exit 1
fi

if ! kubectl get namespace platform &> /dev/null; then
  echo -e "${RED}Error: Platform not installed. Run setup-local-cluster.sh first.${NC}"
  exit 1
fi

print_header "Upgrade & Rollback Demo"

echo "This demo will:"
echo "  1. Show current platform state"
echo "  2. Simulate an upgrade (change backend image tag)"
echo "  3. Roll back to previous version"
echo "  4. Show upgrade/rollback history"
echo ""
pause

# ============================================================================
print_header "STEP 1: Current State"

print_step "Checking current release..."
helm list -n platform

echo ""
print_step "Current revision history..."
helm history store-platform -n platform

echo ""
print_step "Current backend image..."
CURRENT_IMAGE=$(kubectl get deployment -n platform -l app=backend -o jsonpath='{.items[0].spec.template.spec.containers[0].image}')
print_info "Backend image: $CURRENT_IMAGE"

echo ""
print_step "Current pod status..."
kubectl get pods -n platform -o wide

pause

# ============================================================================
print_header "STEP 2: Simulating Upgrade"

print_step "Scenario: Upgrading backend from 'latest' to 'v1.1.0'"
print_info "We'll modify the values file temporarily for this demo"

# Backup original values
cp helm/store-platform/values-local.yaml /tmp/values-local-backup.yaml

# Modify values file
print_step "Updating backend image tag in values file..."
sed -i.bak 's/tag: latest/tag: v1.1.0/' helm/store-platform/values-local.yaml

echo ""
print_step "Running helm upgrade (dry-run first)..."
helm upgrade store-platform ./helm/store-platform \
  -f ./helm/store-platform/values-local.yaml \
  --namespace platform \
  --dry-run > /dev/null 2>&1

if [ $? -eq 0 ]; then
  print_info "✓ Dry-run successful"
else
  print_warning "✗ Dry-run had warnings (this is normal for demo)"
fi

pause

print_step "Applying upgrade..."
print_warning "Note: This will fail because v1.1.0 image doesn't exist locally"
print_warning "This is intentional to demonstrate rollback!"

helm upgrade store-platform ./helm/store-platform \
  -f ./helm/store-platform/values-local.yaml \
  --namespace platform \
  --timeout 1m \
  --wait || print_warning "Upgrade failed as expected"

echo ""
print_step "Checking pod status after failed upgrade..."
kubectl get pods -n platform | grep backend || true

echo ""
print_step "New revision created (even though it failed)..."
helm history store-platform -n platform

pause

# ============================================================================
print_header "STEP 3: Rolling Back"

print_step "Rolling back to previous revision..."

CURRENT_REV=$(helm list -n platform -o json | jq -r '.[0].revision')
TARGET_REV=$((CURRENT_REV - 1))

print_info "Current revision: $CURRENT_REV"
print_info "Target revision: $TARGET_REV"

echo ""
helm rollback store-platform "$TARGET_REV" -n platform --wait --timeout 2m

print_info "✓ Rollback completed"

pause

# ============================================================================
print_header "STEP 4: Verification"

print_step "Final revision history..."
helm history store-platform -n platform

echo ""
print_step "Backend image after rollback..."
RESTORED_IMAGE=$(kubectl get deployment -n platform -l app=backend -o jsonpath='{.items[0].spec.template.spec.containers[0].image}')
print_info "Backend image: $RESTORED_IMAGE"

if [ "$RESTORED_IMAGE" = "$CURRENT_IMAGE" ]; then
  print_info "✓ Image successfully restored to original version"
else
  print_warning "Image differs from original (this may be normal)"
fi

echo ""
print_step "Final pod status..."
kubectl get pods -n platform

# Restore original values file
print_step "Restoring original values file..."
mv /tmp/values-local-backup.yaml helm/store-platform/values-local.yaml
rm -f helm/store-platform/values-local.yaml.bak

pause

# ============================================================================
print_header "Demo Complete!"

echo "Key Takeaways:"
echo ""
echo "  ✓ Helm tracks each change as a new revision"
echo "  ✓ Failed upgrades still create new revisions"
echo "  ✓ Rollback restores configuration from previous revision"
echo "  ✓ Rollback itself creates a new revision number"
echo "  ✓ Pods automatically restart with rolled-back configuration"
echo ""
echo "Production Usage:"
echo ""
echo -e "${BLUE}  # Upgrade with automated checks${NC}"
echo "  ./scripts/upgrade-platform.sh --local"
echo ""
echo -e "${BLUE}  # Rollback if needed${NC}"
echo "  ./scripts/rollback-platform.sh"
echo ""
echo -e "${BLUE}  # See full guide${NC}"
echo "  cat docs/UPGRADE_ROLLBACK_GUIDE.md"
echo ""
