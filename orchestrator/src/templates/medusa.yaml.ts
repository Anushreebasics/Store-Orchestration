import {
	V1Deployment,
	V1Ingress,
	V1PersistentVolumeClaim,
	V1Secret,
	V1Service,
	V1StatefulSet,
} from "@kubernetes/client-node";

export interface MedusaResources {
	deployment: V1Deployment;
	database: V1StatefulSet;
	service: V1Service;
	ingress: V1Ingress;
	secrets: V1Secret;
	persistentVolumeClaim: V1PersistentVolumeClaim;
}

export interface MedusaSecretValues {
	postgresUser: string;
	postgresPassword: string;
	postgresDatabase: string;
}

export function generateMedusaResources(
	storeId: string,
	namespace: string,
	domain: string,
	secretsInput: MedusaSecretValues
): MedusaResources {
	const appLabels = { app: "medusa", "store-id": storeId };

	const secrets: V1Secret = {
		metadata: { name: "store-secrets", namespace },
		type: "Opaque",
		stringData: {
			postgres_user: secretsInput.postgresUser,
			postgres_password: secretsInput.postgresPassword,
			postgres_db: secretsInput.postgresDatabase,
		},
	};

	const persistentVolumeClaim: V1PersistentVolumeClaim = {
		metadata: { name: "postgres-pvc", namespace },
		spec: {
			accessModes: ["ReadWriteOnce"],
			resources: { requests: { storage: "5Gi" } },
		},
	};

	const database: V1StatefulSet = {
		metadata: { name: "postgres", namespace, labels: { app: "postgres", "store-id": storeId } },
		spec: {
			serviceName: "postgres",
			replicas: 1,
			selector: { matchLabels: { app: "postgres" } },
			template: {
				metadata: { labels: { app: "postgres" } },
				spec: {
					containers: [
						{
							name: "postgres",
							image: "postgres:14",
							env: [
								{ name: "POSTGRES_USER", valueFrom: { secretKeyRef: { name: "store-secrets", key: "postgres_user" } } },
								{ name: "POSTGRES_PASSWORD", valueFrom: { secretKeyRef: { name: "store-secrets", key: "postgres_password" } } },
								{ name: "POSTGRES_DB", value: secretsInput.postgresDatabase },
							],
							ports: [{ containerPort: 5432 }],
							volumeMounts: [{ name: "postgres-data", mountPath: "/var/lib/postgresql/data" }],
						},
					],
				},
			},
			volumeClaimTemplates: [
				{
					metadata: { name: "postgres-data" },
					spec: {
						accessModes: ["ReadWriteOnce"],
						resources: { requests: { storage: "5Gi" } },
					},
				},
			],
		},
	};

	const deployment: V1Deployment = {
		metadata: { name: "medusa", namespace, labels: appLabels },
		spec: {
			replicas: 1,
			selector: { matchLabels: appLabels },
			template: {
				metadata: { labels: appLabels },
				spec: {
					containers: [
						{
							name: "medusa",
							image: "medusa-store:latest",
							imagePullPolicy: "Never",
							ports: [{ containerPort: 9000 }],
							env: [
								{ name: "DATABASE_URL", value: `postgres://${secretsInput.postgresUser}:${secretsInput.postgresPassword}@postgres:5432/${secretsInput.postgresDatabase}` },
								{ name: "REDIS_URL", value: "redis://store-platform-redis:6379" },
								{ name: "PORT", value: "9000" },
								{ name: "JWT_SECRET", value: "supersecret" },
								{ name: "COOKIE_SECRET", value: "supersecret" },
								{ name: "STORE_CORS", value: `http://store-${storeId}.${domain}` },
								{ name: "ADMIN_CORS", value: `http://store-${storeId}.${domain}` },
								{ name: "AUTH_CORS", value: `http://store-${storeId}.${domain}` }
							],
							resources: {
								requests: { cpu: "100m", memory: "256Mi" },
								limits: { cpu: "800m", memory: "1Gi" },
							},
							startupProbe: { tcpSocket: { port: 9000 }, initialDelaySeconds: 10, periodSeconds: 5, failureThreshold: 30 },
							readinessProbe: { tcpSocket: { port: 9000 }, initialDelaySeconds: 10, periodSeconds: 5, failureThreshold: 6 },
							livenessProbe: { tcpSocket: { port: 9000 }, initialDelaySeconds: 60, periodSeconds: 10, failureThreshold: 6 },
						},
					],
				},
			},
		},
	};

	const service: V1Service = {
		metadata: { name: "medusa", namespace, labels: appLabels },
		spec: {
			type: "ClusterIP",
			selector: appLabels,
			ports: [{ name: "http", port: 9000, targetPort: 9000 }],
		},
	};

	const ingress: V1Ingress = {
		metadata: { name: "store-ingress", namespace },
		spec: {
			rules: [
				{
					host: `store-${storeId}.${domain}`,
					http: {
						paths: [
							{
								path: "/",
								pathType: "Prefix",
								backend: { service: { name: "medusa", port: { number: 9000 } } },
							},
						],
					},
				},
			],
		},
	};

	return {
		deployment,
		database,
		service,
		ingress,
		secrets,
		persistentVolumeClaim,
	};
}
