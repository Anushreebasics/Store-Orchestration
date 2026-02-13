#!/bin/bash

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo -e "${BLUE}=== Store Image Upgrade Script ===${NC}"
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

# Check arguments
if [ "$#" -lt 3 ]; then
  print_error "Usage: $0 <store-namespace> <deployment-name> <new-image>"
  echo ""
  echo "Examples:"
  echo "  # Upgrade WordPress version"
  echo "  $0 store-abc123 wordpress wordpress:6.5-php8.2-apache"
  echo ""
  echo "  # Upgrade WooCommerce (via plugin update)"
  echo "  # This requires running WP-CLI commands inside the pod"
  echo ""
  echo "Available deployments in a WooCommerce store:"
  echo "  - wordpress (WordPress + Apache)"
  echo "  - mysql (MySQL database - use caution!)"
  exit 1
fi

NAMESPACE="$1"
DEPLOYMENT="$2"
NEW_IMAGE="$3"

# Verify namespace exists
if ! kubectl get namespace "$NAMESPACE" > /dev/null 2>&1; then
  print_error "Namespace '$NAMESPACE' does not exist"
  exit 1
fi

# Verify deployment exists
if ! kubectl get deployment "$DEPLOYMENT" -n "$NAMESPACE" > /dev/null 2>&1; then
  print_error "Deployment '$DEPLOYMENT' not found in namespace '$NAMESPACE'"
  echo ""
  print_info "Available deployments:"
  kubectl get deployments -n "$NAMESPACE" -o name
  exit 1
fi

print_step "1. Current deployment status"
kubectl get deployment "$DEPLOYMENT" -n "$NAMESPACE" -o wide
echo ""

CURRENT_IMAGE=$(kubectl get deployment "$DEPLOYMENT" -n "$NAMESPACE" -o jsonpath='{.spec.template.spec.containers[0].image}')
print_info "Current image: $CURRENT_IMAGE"
print_info "New image: $NEW_IMAGE"
echo ""

print_step "2. Creating backup of current deployment"
BACKUP_FILE="/tmp/deployment-${NAMESPACE}-${DEPLOYMENT}-backup.yaml"
kubectl get deployment "$DEPLOYMENT" -n "$NAMESPACE" -o yaml > "$BACKUP_FILE"
print_info "Backup saved to: $BACKUP_FILE"
echo ""

print_step "3. Upgrade confirmation"
echo -e "${YELLOW}This will upgrade the deployment image${NC}"
echo ""
echo "  Namespace: $NAMESPACE"
echo "  Deployment: $DEPLOYMENT"
echo "  From: $CURRENT_IMAGE"
echo "  To: $NEW_IMAGE"
echo ""
echo "⚠️  WARNING:"
echo "  - The pod will be recreated (brief downtime)"
echo "  - Store will be unavailable during pod restart (~30-60s)"
echo "  - Database schema migrations may be required"
echo "  - Backup saved to: $BACKUP_FILE"
echo ""
read -p "Continue with upgrade? (y/N): " -n 1 -r
echo
if [[ ! $REPLY =~ ^[Yy]$ ]]; then
  print_warning "Upgrade cancelled"
  exit 0
fi

print_step "4. Applying image update"
kubectl set image deployment/"$DEPLOYMENT" \
  "${DEPLOYMENT}=${NEW_IMAGE}" \
  -n "$NAMESPACE" \
  --record

print_info "Image update applied"
echo ""

print_step "5. Watching rollout status"
kubectl rollout status deployment/"$DEPLOYMENT" -n "$NAMESPACE" --timeout=300s

echo ""
print_step "6. Verifying upgrade"
NEW_IMAGE_ACTUAL=$(kubectl get deployment "$DEPLOYMENT" -n "$NAMESPACE" -o jsonpath='{.spec.template.spec.containers[0].image}')
print_info "Deployed image: $NEW_IMAGE_ACTUAL"

if [ "$NEW_IMAGE_ACTUAL" = "$NEW_IMAGE" ]; then
  print_info "${GREEN}✓ Image upgrade successful${NC}"
else
  print_error "✗ Image mismatch!"
  print_error "Expected: $NEW_IMAGE"
  print_error "Actual: $NEW_IMAGE_ACTUAL"
  exit 1
fi

echo ""
print_info "Pod status:"
kubectl get pods -n "$NAMESPACE" -l app="$DEPLOYMENT" -o wide
echo ""

print_step "7. Rollback instructions (if needed)"
echo "If the upgrade caused issues, you can rollback using:"
echo ""
echo -e "${BLUE}# Option 1: Rollback to previous image${NC}"
echo "kubectl rollout undo deployment/$DEPLOYMENT -n $NAMESPACE"
echo ""
echo -e "${BLUE}# Option 2: Restore from backup${NC}"
echo "kubectl apply -f $BACKUP_FILE"
echo ""
echo -e "${BLUE}# Option 3: Set specific image${NC}"
echo "kubectl set image deployment/$DEPLOYMENT ${DEPLOYMENT}=${CURRENT_IMAGE} -n $NAMESPACE"
echo ""

print_info "${GREEN}Upgrade completed!${NC}"
