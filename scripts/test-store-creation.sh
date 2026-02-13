#!/bin/bash

set -e

API_URL="http://api.127.0.0.1.nip.io"

echo "=== Store Provisioning E2E Test ==="

# 1. Create store
echo "1. Creating WooCommerce store..."
RESPONSE=$(curl -s -X POST "$API_URL/api/stores" \
  -H "Content-Type: application/json" \
  -d '{"name":"test-store","engine":"woocommerce"}')

STORE_ID=$(echo "$RESPONSE" | jq -r '.id')
echo "   Store ID: $STORE_ID"

# 2. Wait for provisioning
echo "2. Waiting for store to be ready..."
for i in {1..60}; do
  STATUS=$(curl -s "$API_URL/api/stores/$STORE_ID" | jq -r '.status')
  echo "   Status: $STATUS (attempt $i/60)"

  if [ "$STATUS" == "ready" ]; then
    break
  elif [ "$STATUS" == "failed" ]; then
    echo "   ERROR: Store provisioning failed!"
    exit 1
  fi

  sleep 10
done

# 3. Get store URL
STORE_URL=$(curl -s "$API_URL/api/stores/$STORE_ID" | jq -r '.storefrontUrl')
echo "3. Store URL: $STORE_URL"

# 4. Test storefront access
echo "4. Testing storefront accessibility..."
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" "$STORE_URL")
if [ "$HTTP_CODE" == "200" ]; then
  echo "   ✓ Storefront accessible"
else
  echo "   ✗ Storefront returned $HTTP_CODE"
  exit 1
fi

# 5. Test product page
echo "5. Testing product page..."
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" "$STORE_URL/shop")
if [ "$HTTP_CODE" == "200" ]; then
  echo "   ✓ Shop page accessible"
else
  echo "   ✗ Shop page returned $HTTP_CODE"
fi

# 6. Delete store
echo "6. Deleting store..."
curl -s -X DELETE "$API_URL/api/stores/$STORE_ID"

# 7. Verify cleanup
echo "7. Verifying cleanup..."
sleep 10
kubectl get namespace store-$STORE_ID 2>/dev/null && echo "   ✗ Namespace still exists" || echo "   ✓ Namespace deleted"

echo ""
echo "=== Test Complete ==="
