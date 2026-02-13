# System Design & Architecture

## High-Level Architecture

The Store Provisioning Platform follows a **microservices architecture** with Kubernetes-native provisioning:

```
┌──────────────────────────────────────────────────────────────────┐
│                         User Layer                                │
│  - Web Browser (React Dashboard)                                  │
│  - API Clients (curl, Postman, etc.)                             │
└────────────────────────────┬─────────────────────────────────────┘
                             │
                             │ HTTPS/Ingress
                             ▼
┌──────────────────────────────────────────────────────────────────┐
│                     Platform Layer                                │
│  ┌──────────────────┐  ┌──────────────────┐  ┌────────────────┐ │
│  │  React Dashboard │  │   Backend API    │  │  Orchestrator  │ │
│  │   (Nginx/Vite)   │  │ (Express/TypeORM)│  │  (Controller)  │ │
│  │                  │  │                  │  │                │ │
│  │  - Store list    │  │  - Store CRUD    │  │  - Reconciler  │ │
│  │  - Create/Delete │  │  - Validation    │  │  - K8s client  │ │
│  │  - Status view   │  │  - Rate limiting │  │  - Status sync │ │
│  └──────────────────┘  └──────────────────┘  └────────────────┘ │
│           │                      │                     │          │
│           └──────────────────────┼─────────────────────┘          │
│                                  ▼                                │
│                        ┌──────────────────┐                       │
│                        │   PostgreSQL     │                       │
│                        │  (Metadata DB)   │                       │
│                        │                  │                       │
│                        │  - Store records │                       │
│                        │  - Audit logs    │                       │
│                        │  - User data     │                       │
│                        └──────────────────┘                       │
└──────────────────────────────────────────────────────────────────┘
                             │
                             │ Kubernetes API
                             ▼
┌──────────────────────────────────────────────────────────────────┐
│                    Kubernetes Cluster                             │
│                                                                   │
│  ┌─────────────────────────────────────────────────────────────┐│
│  │  Store Namespace: store-abc123                             ││
│  │  ┌─────────────┐  ┌──────────────┐  ┌──────────────────┐  ││
│  │  │  WordPress  │  │    MySQL     │  │  Service/Ingress │  ││
│  │  │ + WooCommerce│  │  StatefulSet │  │                  │  ││
│  │  │  Deployment │  │              │  │  External Access │  ││
│  │  │             │  │  PVC: 5Gi    │  │                  │  ││
│  │  └─────────────┘  └──────────────┘  └──────────────────┘  ││
│  │  ResourceQuota: CPU 2, Mem 4Gi                             ││
│  └─────────────────────────────────────────────────────────────┘│
│                                                                   │
│  ┌─────────────────────────────────────────────────────────────┐│
│  │  Store Namespace: store-xyz789 (🚧 Infrastructure-Only)     ││
│  │  ┌──────────────────────────────┐  ┌──────────────┐  ┌────┐ ││
│  │  │   MedusaJS (Won't Start)     │  │  PostgreSQL  │  │Srv │ ││
│  │  │   + Redis                    │  │  StatefulSet │  │Ing │ ││
│  │  │   No Init Job / No Image     │  │  PVC: 5Gi    │  │    │ ││
│  │  └──────────────────────────────┘  └──────────────┘  └────┘ ││
│  │  ResourceQuota: CPU 2, Mem 4Gi                             ││
│  └─────────────────────────────────────────────────────────────┘│
│                                                                   │
│  ... (more store namespaces) ...                                 │
└──────────────────────────────────────────────────────────────────┘
```

## Component Details

### 1. Backend API (Node.js + Express + TypeORM)

**Purpose:** Central API for all platform operations

**Responsibilities:**
- Store CRUD operations
- Request validation & sanitization
- Rate limiting (5 stores/hour per IP)
- Authentication & authorization
- Audit logging
- Database operations (PostgreSQL)

**Key Endpoints:**
```
POST   /api/stores              Create new store
GET    /api/stores              List all stores
GET    /api/stores/:id          Get store details
DELETE /api/stores/:id          Delete store
GET    /api/stores/:id/status   Get provisioning status
GET    /health                  Health check
GET    /ready                   Readiness check
GET    /metrics                 Prometheus metrics
```

**Database Schema:**
```sql
CREATE TABLE stores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(255) NOT NULL,
  engine VARCHAR(50) NOT NULL CHECK (engine IN ('woocommerce', 'medusa')),
  status VARCHAR(50) NOT NULL CHECK (status IN ('provisioning', 'ready', 'failed')),
  namespace VARCHAR(255),
  storefront_url TEXT,
  admin_url TEXT,
  error_message TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE audit_logs (
  id SERIAL PRIMARY KEY,
  store_id UUID REFERENCES stores(id) ON DELETE CASCADE,
  action VARCHAR(50) NOT NULL,
  user_ip VARCHAR(45),
  metadata JSONB,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_stores_status ON stores(status);
CREATE INDEX idx_stores_created ON stores(created_at DESC);
CREATE INDEX idx_audit_store_id ON audit_logs(store_id);
```

**Scaling Strategy:**
- ✅ Horizontal Pod Autoscaling: 1-10 replicas (CPU 70%, Memory 80%)
- Stateless design → horizontal scaling
- Database connection pooling
- Caching with Redis (available)
- Load balanced via Kubernetes Service

### 2. Provisioning Orchestrator (Kubernetes Controller)

**Purpose:** Kubernetes-native controller that provisions store resources

**Responsibilities:**
- Watch for new store creation requests (poll database or message queue)
- Generate Kubernetes manifests from templates
- Apply resources using Kubernetes API
- Monitor provisioning progress
- Update store status in database
- Handle failures & cleanup

**Provisioning Flow:**
```
1. Poll database for stores with status='provisioning' (every 10s)
2. For each store:
   a. Generate unique namespace: store-{uuid}
   b. Create namespace with labels
   c. Apply ResourceQuota & LimitRange
   d. Generate & apply secrets (DB credentials)
   e. Create PVC for database
   f. Deploy database (MySQL for WC, PostgreSQL for Medusa)
   g. Wait for database pod to be Ready (max 5 min)
   h. Create PVC for application data
   i. Deploy application (WordPress/Medusa)
   j. Create Service for internal routing
   k. Create Ingress for external access
   l. Wait for application pod to be Ready (max 5 min)
   m. Run init Job (install plugins, seed data)
   n. Update store status to 'ready' or 'failed'
3. Sleep 10s, repeat
```

**Idempotency:**
- Check if resources exist before creating
- Use `kubectl apply` semantics (create or update)
- Store UUID assigned before K8s operations
- Reentrant: controller restart doesn't duplicate resources

**Failure Handling:**
- Timeout: 10 minutes total per store
- Max retries: 3 attempts
- Exponential backoff: 30s, 60s, 120s
- Failed stores marked with error message
- Partial resources cleaned up on failure

**Kubernetes Permissions (RBAC):**
```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRole
metadata:
  name: store-provisioner
rules:
- apiGroups: [""]
  resources: ["namespaces", "secrets", "services", "persistentvolumeclaims"]
  verbs: ["create", "get", "list", "delete", "watch"]
- apiGroups: ["apps"]
  resources: ["deployments", "statefulsets"]
  verbs: ["create", "get", "list", "delete", "watch"]
- apiGroups: ["networking.k8s.io"]
  resources: ["ingresses"]
  verbs: ["create", "get", "list", "delete", "watch"]
- apiGroups: [""]
  resources: ["resourcequotas", "limitranges"]
  verbs: ["create", "get", "list"]
- apiGroups: ["batch"]
  resources: ["jobs"]
  verbs: ["create", "get", "list", "delete"]
```

**Scaling Strategy:**
- ✅ Horizontal Pod Autoscaling: 1-5 replicas (CPU 70%, Memory 80%)
- ✅ Queue-based concurrency: Bull + Redis
- ✅ Current: Max 3 concurrent provisions (MAX_CONCURRENT_PROVISIONS)
- Single active instance with worker pool pattern
- Can scale to multiple pods with leader election (future)

### 3. React Dashboard (Vite + React + TailwindCSS)

**Purpose:** User-facing web interface

**Features:**
- Store list with status indicators
- Create store modal (name + engine selection)
- Real-time status updates (polling every 5s)
- Store URLs with direct links
- Delete confirmation dialog
- Responsive design

**State Management:**
- React Query for server state
- Local state for UI (modals, forms)

**Scaling Strategy:**
- ✅ Horizontal Pod Autoscaling: 1-5 replicas (CPU 70%, Memory 80%)
- Static files served via Nginx
- Can use CDN for assets
- Horizontal scaling via multiple pods

### 4. PostgreSQL Database (Platform Metadata)

**Purpose:** Store platform metadata

**Data:**
- Store records
- Audit logs
- User data (future)

**Persistence:**
- PVC with 20Gi (production)
- Backup via Velero (future)

**Scaling Strategy:**
- Primary-replica setup (future)
- Read replicas for dashboards (future)

## Multi-Store Isolation

### Namespace-per-Store Strategy

Each store gets its own namespace: `store-{uuid}`

**Benefits:**
1. **Resource Isolation:** ResourceQuota & LimitRange per namespace
2. **Security Boundary:** NetworkPolicies limit traffic
3. **Easy Cleanup:** Delete namespace → cascade delete all resources
4. **RBAC:** Can assign per-namespace permissions
5. **Naming:** Avoid resource name collisions

**ResourceQuota per Store:**
```yaml
apiVersion: v1
kind: ResourceQuota
metadata:
  name: store-quota
  namespace: store-abc123
spec:
  hard:
    requests.cpu: "2"
    requests.memory: "4Gi"
    limits.cpu: "4"
    limits.memory: "8Gi"
    persistentvolumeclaims: "5"
```

**LimitRange per Store:**
```yaml
apiVersion: v1
kind: LimitRange
metadata:
  name: store-limits
  namespace: store-abc123
spec:
  limits:
  - max:
      cpu: "2"
      memory: "2Gi"
    min:
      cpu: "100m"
      memory: "128Mi"
    type: Container
```

**NetworkPolicy (Optional):**
```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: default-deny
  namespace: store-abc123
spec:
  podSelector: {}
  policyTypes:
  - Ingress
  - Egress
  egress:
  - to:
    - namespaceSelector: {}
  ingress:
  - from:
    - namespaceSelector:
        matchLabels:
          name: ingress-nginx
```

## Store Engine Specifications

### WooCommerce (WordPress + MySQL) - ✅ FULLY IMPLEMENTED

**Status:** Production-ready, tested with real products and checkout

**Components:**
1. **WordPress + WooCommerce Deployment**
   - Image: `wordpress:6.4-php8.1-apache` + WooCommerce plugin
   - Replicas: 1
   - Resources: 1 CPU, 1Gi memory
   - PVC: 5Gi for wp-content

2. **MySQL StatefulSet**
   - Image: `mysql:8.0`
   - Replicas: 1
   - Resources: 500m CPU, 512Mi memory
   - PVC: 5Gi for data

3. **Init Job (woocommerce-init)**
   - Install & activate WooCommerce plugin
   - Create admin user (username: admin, password: admin)
   - Create sample products: Blue Shirt ($29.99), Red Hat ($14.99)
   - Configure product metadata (_price, _visibility, _catalog_visibility, _purchasable)
   - Configure payment gateway (Cash on Delivery - enabled)
   - Setup shop page (automatic via woocommerce_shop_page_id)

**URLs:**
- Storefront: `http://store-{id}.127.0.0.1.nip.io`
- Admin: `http://store-{id}.127.0.0.1.nip.io/wp-admin`

### MedusaJS (Node.js + PostgreSQL + Redis) - 🚧 INFRASTRUCTURE-ONLY

**Status:** Kubernetes resources template implemented but **NOT FUNCTIONAL**. Store infrastructure would be created but application won't start.

**What's Implemented:**
- ✅ Template file: `/orchestrator/src/templates/medusa.yaml.ts`
- ✅ Backend support: `StoreEngine` type validated
- ✅ Dashboard UI: "Medusa" option in store creation modal
- ✅ Kubernetes resources: Deployment, PostgreSQL StatefulSet, Service, Ingress, Secrets

**What's MISSING (Blocking Implementation):**
- ❌ **Init Job**: No database migrations or initialization
- ❌ **Product Seeding**: No sample products created
- ❌ **Docker Image**: Uses `medusa-store:latest` (doesn't exist locally)
- ❌ **Admin User Setup**: Not created in init
- ❌ **Testing**: No verification stores actually work

**Kubernetes Resources** (Created but non-functional):
1. **MedusaJS Deployment**
   - Image: `medusa-store:latest` ❌ (placeholder, doesn't exist)
   - Replicas: 1
   - Resources: 1 CPU, 1Gi memory
   - Will fail to start (no DB schema, no admin user)

2. **PostgreSQL StatefulSet**
   - Image: `postgres:14`
   - Replicas: 1
   - Resources: 500m CPU, 512Mi memory
   - PVC: 5Gi for data

3. **Redis Deployment**
   - Image: `redis:7-alpine`
   - Replicas: 1
   - Resources: 200m CPU, 256Mi memory

**To Complete Implementation:**
1. Build Docker image: `medusa-store:latest` or use official `medusajs/medusa`
2. Create init job: `/orchestrator/src/templates/medusa-init.yaml.ts`
   - Run MedusaJS CLI migrations: `medusa migrations run`
   - Seed sample products
   - Create admin user with password
   - Set up payment methods
3. Update template to include init job in provisioning flow
4. Test end-to-end store creation and checkout
5. Update dashboard to mark MedusaJS as "Ready"

**URLs** (Once fully implemented):
- Storefront: `http://store-{id}.127.0.0.1.nip.io`
- Admin: `http://store-{id}.127.0.0.1.nip.io/admin`

## Engine Architecture Design

### Multi-Engine Support (Extensible)

The platform is designed to support multiple store engines with minimal code changes:

**Engine Selection Flow:**
```
1. Dashboard: User selects engine (WooCommerce, MedusaJS, etc.)
2. Backend: Store record created with engine type
3. Orchestrator: Loads appropriate template based on engine
   - WooCommerce → /orchestrator/src/templates/woocommerce.yaml.ts
   - MedusaJS → /orchestrator/src/templates/medusa.yaml.ts (stubbed)
   - Future engine → /orchestrator/src/templates/{engine}.yaml.ts
4. Template generates Kubernetes manifests
5. Orchestrator applies resources to cluster
```

**Adding a New Engine:**
1. Create template: `src/templates/{engine}.yaml.ts` with same interface
2. Implement init job (database setup, seeding, admin user creation)
3. Add engine option to dashboard dropdown
4. Engine automatically available for store provisioning

## Helm Chart Strategy

### Two-Tier Helm Structure

1. **Platform Chart** (`helm/store-platform/`)
   - Deploys: Backend, Orchestrator, Dashboard, PostgreSQL, Redis
   - Values: `values-local.yaml`, `values-prod.yaml`
   
2. **Store Instance Chart** (`helm/store-instance/`)
   - Used by Orchestrator to deploy individual stores
   - Not installed via Helm CLI (templates used programmatically)
   - Supports all configured engines through template abstraction

### Values Files: Local vs Production

| Configuration | Local (values-local.yaml) | Production (values-prod.yaml) |
|---------------|---------------------------|-------------------------------|
| **Domain** | `127.0.0.1.nip.io` | `yourdomain.com` |
| **TLS** | Disabled | Enabled (cert-manager) |
| **Replicas** | 1 | 2-3 (HA) |
| **Resources** | Minimal (dev machine) | Production-grade |
| **Storage Class** | `standard` (hostPath) | `longhorn` or cloud PV |
| **Image Pull Policy** | `Never` (local build) | `Always` (registry) |
| **Ingress** | HTTP only | HTTPS with Let's Encrypt |
| **Monitoring** | Disabled | Prometheus + Grafana |
| **Backup** | None | Velero/Restic |
| **External Secrets** | K8s Secrets | AWS Secrets Manager |

**Example: values-local.yaml**
```yaml
domain: "127.0.0.1.nip.io"
replicaCount: 1

backend:
  image:
    repository: store-platform-backend
    tag: latest
    pullPolicy: Never
  resources:
    limits:
      cpu: 500m
      memory: 512Mi

ingress:
  tls:
    enabled: false

postgresql:
  persistence:
    storageClass: standard
    size: 8Gi
```

**Example: values-prod.yaml**
```yaml
domain: "yourdomain.com"
replicaCount: 2

backend:
  image:
    repository: ghcr.io/yourorg/store-platform-backend
    tag: v1.0.0
    pullPolicy: Always
  resources:
    limits:
      cpu: 2000m
      memory: 2Gi

ingress:
  tls:
    enabled: true
    issuer: letsencrypt-prod

postgresql:
  persistence:
    storageClass: longhorn
    size: 50Gi
```

## Security Considerations

### 1. Secret Management

**Local:**
- Secrets auto-generated and stored in Kubernetes Secrets
- Use `kubectl create secret` or Helm templates

**Production:**
- Use external secret manager (AWS Secrets Manager, Vault)
- Kubernetes External Secrets Operator
- Never commit secrets to Git

### 2. RBAC (Role-Based Access Control)

**✅ Implemented:**
- ✅ Orchestrator ClusterRole with least-privilege permissions
- Permissions: deployments, statefulsets, jobs, ingresses, networkpolicies, namespaces
- ServiceAccount binding for orchestrator

**Future:**
- User authentication via OAuth2/JWT (dashboard/API)
- Per-namespace RBAC for store resources

### 3. Network Security

**✅ Implemented:**
- ✅ NetworkPolicies: Deny-by-default for all components
  - Backend: Ingress from nginx, egress to PostgreSQL/Redis/DNS
  - Dashboard: Ingress from nginx, egress to DNS
  - Orchestrator: Ingress from backend, egress to K8s API/Redis/DNS
- Fixed DNS egress: Using correct namespace label (kubernetes.io/metadata.name: kube-system)
- Ingress with TLS support (cert-manager ready)
- Internal services not exposed externally

**Future:**
- mTLS for service-to-service
- Service mesh (Istio/Linkerd)

### 4. Container Security

**✅ Implemented:**
- ✅ Run as non-root user (UID 1000 for backend/orchestrator, UID 101 for dashboard)
- ✅ Read-only root filesystem (dashboard with tmpfs volumes for /var/cache/nginx, /var/run)
- ✅ Security context: Dropped all capabilities (NET_RAW, etc.)
- ✅ Seccomp profile: RuntimeDefault
- Running official images (wordpress:6.0, mysql:8.0, redis:7.2-alpine, nginx)

**Future:**
- Image scanning (Trivy/Snyk)
- Image signing & verification
- Pod Security Standards enforcement

### 5. Input Validation

**✅ Implemented:**
- ✅ Rate limiting: 5 stores/hour per IP (configurable)
- ✅ Max concurrent stores per user: 3 (configurable via MAX_CONCURRENT_PROVISIONS)
- ✅ Timeout: 10 minutes per provisioning
- Store name validation: UUID-based naming (collision-free)

**Future:**
- Enhanced validation for custom domain names
- SQL injection prevention (using TypeORM for parameterized queries)
- XSS protection in dashboard
- CSRF tokens in forms

## Abuse Prevention

### Rate Limiting

**API Level:**
```typescript
import rateLimit from 'express-rate-limit';

const createStoreLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 5, // 5 requests per hour
  message: 'Too many stores created from this IP, please try again later'
});

app.post('/api/stores', createStoreLimiter, storeController.create);
```

### Resource Quotas

**Per Store:**
- Max CPU: 2 cores
- Max Memory: 4Gi
- Max Storage: 10Gi
- Max PVCs: 5

**Per User (future):**
- Max stores: 10
- Max total CPU: 20 cores
- Max total memory: 40Gi

### Timeouts

- Provisioning timeout: 10 minutes
- Store idle timeout: 7 days (auto-delete, optional)
- Database connection timeout: 30s

### Audit Trail

All actions logged to `audit_logs` table:
```sql
INSERT INTO audit_logs (store_id, action, user_ip, metadata)
VALUES ('abc-123', 'create', '192.168.1.1', '{"engine": "woocommerce"}');
```

## Scaling Strategy

### Horizontal Scaling

**Backend API:**
- Stateless → scale to N replicas
- Load balanced via K8s Service
- Session: none (JWT tokens)

**Dashboard:**
- Static files → CDN or multiple pods
- No backend state

**Orchestrator:**
- Leader election pattern (future)
- Single active instance processes stores
- Worker pool: N concurrent provisioning jobs

### Vertical Scaling

**Database:**
- Increase CPU/memory for PostgreSQL
- Add read replicas for queries

**Store Resources:**
- Adjust ResourceQuota per namespace
- Larger PVCs for high-traffic stores

### Provisioning Throughput

**Current:** Single orchestrator processes 1-3 stores concurrently

**Future:**
- Queue-based architecture (BullMQ/Redis)
- Multiple worker pods processing queue
- Auto-scaling based on queue depth

## Failure Handling & Recovery

### Idempotency

- Store creation assigns UUID first
- Resources created with deterministic names
- Check existence before creating
- Use `kubectl apply` semantics

### Reconciliation Loop

Orchestrator continuously reconciles desired state:
```
1. Fetch stores with status='provisioning' from DB
2. For each store:
   - Check if namespace exists
   - Check if all resources exist
   - Check pod status (Ready/Failed)
   - Update store status accordingly
3. Sleep 10s, repeat
```

### Orphan Resource Cleanup

- On store deletion: `kubectl delete namespace store-{id}`
- Kubernetes cascading delete removes all resources
- Finalizers ensure PVCs deleted
- Cron job: cleanup orphaned resources (future)

### Partial Failure Recovery

If provisioning fails partway:
1. Mark store as 'failed' with error message
2. Keep namespace & resources (for debugging)
3. User can delete and retry
4. Optional: auto-cleanup failed stores after 24h

## Monitoring & Observability

### Metrics (Prometheus)

**Platform Metrics:**
- `stores_created_total{engine="woocommerce"}` (Counter)
- `stores_active{status="ready"}` (Gauge)
- `provisioning_duration_seconds{engine="woocommerce"}` (Histogram)
- `provisioning_failures_total{engine="woocommerce"}` (Counter)
- `api_requests_total{method="POST", path="/api/stores"}` (Counter)

**Resource Metrics:**
- CPU/memory usage per namespace
- PVC usage per store
- Ingress request rate per store

### Logging

**Structured Logging (JSON):**
```json
{
  "timestamp": "2026-02-06T12:34:56Z",
  "level": "info",
  "component": "orchestrator",
  "message": "Store provisioning started",
  "store_id": "abc-123",
  "engine": "woocommerce"
}
```

**Log Aggregation:**
- Fluent Bit → Elasticsearch → Kibana (future)
- Or: Loki + Grafana

### Tracing (OpenTelemetry)

- End-to-end tracing: API → Orchestrator → K8s
- Distributed tracing for debugging

### Alerting

**Critical Alerts:**
- Provisioning failures > 50% in 10 min
- API error rate > 10% in 5 min
- Database connection failures
- Disk usage > 90%

## Upgrades & Rollback

### Helm-Based Upgrades

**Upgrade Platform:**
```bash
helm upgrade store-platform ./helm/store-platform \
  -f ./helm/store-platform/values-prod.yaml \
  --namespace platform
```

**Rollback Platform:**
```bash
helm rollback store-platform --namespace platform
```

### Zero-Downtime Strategy

1. Use `RollingUpdate` deployment strategy
2. Configure readiness & liveness probes
3. Set `maxUnavailable: 1`, `maxSurge: 1`
4. Test upgrades in staging first
5. Blue-green deployment (future)

### Store Version Upgrades

**Scenario:** Upgrade WooCommerce version for all stores

**Options:**
1. **In-place upgrade:** Update image tag in running stores
2. **Recreate:** Delete & recreate stores with new version
3. **Gradual rollout:** Update 10% of stores, verify, continue

**Challenge:** Stateful stores (database migrations)

**Solution:** 
- Use init containers for migrations
- Backup before upgrade
- Rollback script available

## Production Deployment (k3s on VPS)

### VPS Requirements

- Ubuntu 22.04 LTS (or similar)
- 4+ CPU cores
- 8+ GB RAM
- 100+ GB disk
- Public IP address
- Domain name (for DNS)

### Installation Steps

1. **Install k3s:**
   ```bash
   curl -sfL https://get.k3s.io | sh -
   ```

2. **Configure kubectl:**
   ```bash
   sudo cat /etc/rancher/k3s/k3s.yaml > ~/.kube/config
   ```

3. **Install cert-manager:**
   ```bash
   kubectl apply -f https://github.com/cert-manager/cert-manager/releases/download/v1.14.0/cert-manager.yaml
   ```

4. **Configure DNS:**
   - Add A record: `*.yourdomain.com` → VPS IP
   - Add A record: `yourdomain.com` → VPS IP

5. **Install platform:**
   ```bash
   helm install store-platform ./helm/store-platform \
     -f ./helm/store-platform/values-prod.yaml \
     --namespace platform \
     --create-namespace \
     --set domain=yourdomain.com
   ```

6. **Verify:**
   ```bash
   kubectl get pods -n platform
   kubectl get ingress -n platform
   ```

7. **Access:**
   - Dashboard: `https://dashboard.yourdomain.com`
   - API: `https://api.yourdomain.com`

### Production Checklist

- [ ] TLS/SSL configured (cert-manager)
- [ ] Backups enabled (Velero)
- [ ] Monitoring enabled (Prometheus + Grafana)
- [ ] Alerting configured (Alertmanager)
- [ ] Log aggregation (Loki/Elasticsearch)
- [ ] Resource quotas set
- [ ] RBAC configured
- [ ] NetworkPolicies applied
- [ ] External secret management
- [ ] Disaster recovery plan
- [ ] Update/patch strategy
- [ ] Load testing completed
- [ ] Security audit performed

## Trade-offs & Design Decisions

### 1. Namespace-per-Store vs Single Namespace

**Chosen:** ✅ Namespace-per-store (IMPLEMENTED)

**Rationale:**
- Strong isolation (resources, security, NetworkPolicies)
- Easy cleanup (cascade delete via `kubectl delete namespace`)
- ResourceQuota per store (2 CPU, 4Gi memory max)
- NetworkPolicy per store possible (future)
- Clear blast radius (one failed store doesn't affect others)

**Pros:**
- Perfect isolation for multi-tenant scenarios
- Simple resource cleanup
- Independent resource limits

**Cons:**
- More namespaces to manage
- Kubernetes API overhead (manageable at current scale)
- RBAC complexity (minimal due to least-privilege approach)

**Alternative Considered:** Single namespace with label-based isolation
- Would reduce API overhead
- Makes cleanup harder (manual filtering)
- Less security isolation

### 2. Polling vs Queue-Based (Orchestrator)

**Chosen:** ✅ Queue-based with Redis + Bull (IMPLEMENTED)

**Implementation:**
- Redis queue for provisioning requests
- Bull for job queue management
- Max 3 concurrent provisions (MAX_CONCURRENT_PROVISIONS)
- Worker pool pattern

**Pros:**
- Instant provisioning (no polling delay)
- Better scalability
- Decouples API from provisioning
- Can track job progress

**Cons:**
- Adds Redis dependency
- Slightly more complex

**Alternative Considered:** Polling database every 10s
- Simpler but slower
- Would cause ~10s delay before provisioning starts
- Lower throughput

### 3. Single vs Multi-Orchestrator

**Chosen:** ✅ Single orchestrator with HPA (IMPLEMENTED)

**Current Implementation:**
- 1-5 replicas via HPA (CPU 70%, Memory 80%)
- Single active worker (orchestrator-0)
- Bull queue ensures distributed processing
- Graceful shutdown on pod termination

**Pros:**
- Simpler than leader election
- No split-brain issues
- HPA handles scale-down when needed
- Queue ensures work isn't lost

**Cons:**
- No true HA (pod loss = provisioning pause)
- Single bottleneck for large-scale

**Future Enhancement:** Multiple orchestrators with leader election
- Would provide true HA
- Uses etcd/Redis for leader election
- Better for 1000+ concurrent stores

### 4. Helm Templates vs Operators

**Chosen:** Orchestrator uses Helm-like templates (YAML generation)

**Pros:**
- Full control over resources
- No Helm CLI dependency in orchestrator
- Easier to customize per store

**Cons:**
- More code to maintain
- Not using Helm's full features

**Alternative:** Kubernetes Operator (Custom Resource Definition)
- More "Kubernetes-native"
- Complex to implement
- Overkill for this use case

### 5. Local DNS Strategy

**Chosen:** ✅ nip.io wildcard DNS (IMPLEMENTED)

**Implementation:**
- Using `127.0.0.1.nip.io` for local development
- Automatically resolves `*.127.0.0.1.nip.io` to `127.0.0.1`
- No /etc/hosts configuration needed
- Works for both platform and per-store URLs

**Pros:**
- Zero configuration needed
- Works with wildcard subscripts
- No local DNS server required
- Works across all network interfaces

**Cons:**
- Depends on external service (nip.io)
- Slightly slower (external DNS lookup)

**Alternatives Considered:**
- Local DNS server (dnsmasq): More setup, fully local
- /etc/hosts entries: Simple but can't do wildcard (need per-store entry)

**Production:** Uses actual domain with cert-manager for HTTPS

## Future Enhancements

### Short-Term (1-3 months)
- [x] ✅ WooCommerce fully implemented and tested
- [ ] Complete MedusaJS implementation:
  - [ ] Build/push Docker image
  - [ ] Implement init job with migrations & seeding
  - [ ] End-to-end testing
- [ ] Implement TLS with cert-manager
- [ ] Add user authentication (JWT)
- [ ] WebSocket for real-time status updates
- [ ] Basic monitoring dashboard

### Medium-Term (3-6 months)
- [ ] Multi-orchestrator with leader election
- [ ] Queue-based provisioning (BullMQ)
- [ ] Store version upgrades
- [ ] Backup & restore (Velero)
- [ ] Custom domain per store
- [ ] NetworkPolicies enforcement
- [ ] Cost estimation per store

### Long-Term (6+ months)
- [ ] Multi-tenancy with user isolation
- [ ] Store templates marketplace
- [ ] Auto-scaling per store (HPA)
- [ ] Multi-region support
- [ ] Advanced analytics dashboard
- [ ] Plugin marketplace for stores
- [ ] Store migration between clusters

## Conclusion

This architecture balances **simplicity** (easy to understand and implement) with **production-readiness** (scalable, secure, maintainable). The namespace-per-store approach provides strong isolation, while Helm enables seamless local-to-production deployment with configuration changes only.

Key strengths:
- Kubernetes-native (no external orchestration)
- Clean separation of concerns
- Easy to test locally
- Production-ready with minimal changes
- Extensible for future features
