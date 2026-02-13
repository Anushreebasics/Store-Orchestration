import * as k8s from "@kubernetes/client-node";

export class KubernetesService {
	private kc: k8s.KubeConfig;
	private coreApi: k8s.CoreV1Api;
	private appsApi: k8s.AppsV1Api;
	private networkingApi: k8s.NetworkingV1Api;
	private batchApi: k8s.BatchV1Api;

	constructor() {
		this.kc = new k8s.KubeConfig();
		this.kc.loadFromDefault();
		this.coreApi = this.kc.makeApiClient(k8s.CoreV1Api);
		this.appsApi = this.kc.makeApiClient(k8s.AppsV1Api);
		this.networkingApi = this.kc.makeApiClient(k8s.NetworkingV1Api);
		this.batchApi = this.kc.makeApiClient(k8s.BatchV1Api);
	}

	private isAlreadyExists(error: unknown): boolean {
		const anyError = error as any;
		return (
			anyError?.statusCode === 409 ||
			anyError?.body?.reason === "AlreadyExists" ||
			anyError?.response?.statusCode === 409 ||
			anyError?.message?.includes("already exists") ||
			(anyError?.isAxiosError && anyError?.response?.status === 409)
		);
	}

	private getResourceName(resource: { metadata?: { name?: string } }): string {
		const name = resource.metadata?.name;
		if (!name) {
			throw new Error("Resource metadata.name is required for idempotent apply");
		}
		return name;
	}

	private async replaceWithResourceVersion<T extends { metadata?: { name?: string; resourceVersion?: string } }>(
		namespace: string,
		resource: T,
		readFn: (params: { name: string; namespace: string }) => Promise<any>,
		replaceFn: (params: { name: string; namespace: string; body: T }) => Promise<any>
	): Promise<void> {
		const name = this.getResourceName(resource);
		const existing = await readFn({ name, namespace });
		const resourceVersion = existing?.body?.metadata?.resourceVersion;
		const body = {
			...resource,
			metadata: {
				...resource.metadata,
				resourceVersion,
			},
		};
		await replaceFn({ name, namespace, body });
	}

	async ensureNamespace(name: string, labels: Record<string, string>) {
		const body: k8s.V1Namespace = {
			metadata: { name, labels },
		};

		try {
			const result = await this.coreApi.createNamespace({ body });
			console.log(`✓ Created namespace: ${name}`);
			return result;
		} catch (error) {
			const anyError = error as any;
			// Check if namespace already exists (409 Conflict)
			if (anyError?.response?.status === 409 || anyError?.statusCode === 409 || 
			    anyError?.body?.reason === "AlreadyExists" || 
			    anyError?.message?.includes("already exists")) {
				console.log(`✓ Namespace already exists: ${name}`);
				return;
			}
			// Re-throw actual errors
			throw error;
		}
	}

	async ensureResourceQuota(namespace: string, quota: k8s.V1ResourceQuota) {
		try {
			await this.coreApi.createNamespacedResourceQuota({ namespace, body: quota });
		} catch (error) {
			if (!this.isAlreadyExists(error)) {
				throw error;
			}
			await this.replaceWithResourceVersion(
				namespace,
				quota,
				(params) => this.coreApi.readNamespacedResourceQuota(params),
				(params) => this.coreApi.replaceNamespacedResourceQuota(params)
			);
		}
	}

	async ensureLimitRange(namespace: string, limitRange: k8s.V1LimitRange) {
		try {
			await this.coreApi.createNamespacedLimitRange({ namespace, body: limitRange });
		} catch (error) {
			if (!this.isAlreadyExists(error)) {
				throw error;
			}
			await this.replaceWithResourceVersion(
				namespace,
				limitRange,
				(params) => this.coreApi.readNamespacedLimitRange(params),
				(params) => this.coreApi.replaceNamespacedLimitRange(params)
			);
		}
	}

	async ensureSecret(namespace: string, secret: k8s.V1Secret) {
		try {
			await this.coreApi.createNamespacedSecret({ namespace, body: secret });
		} catch (error) {
			if (!this.isAlreadyExists(error)) {
				throw error;
			}
			await this.replaceWithResourceVersion(
				namespace,
				secret,
				(params) => this.coreApi.readNamespacedSecret(params),
				(params) => this.coreApi.replaceNamespacedSecret(params)
			);
		}
	}

	async ensurePVC(namespace: string, pvc: k8s.V1PersistentVolumeClaim) {
		const pvcName = this.getResourceName(pvc);
		// Check if PVC already exists before creating to avoid quota errors
		try {
			await this.coreApi.readNamespacedPersistentVolumeClaim({ namespace, name: pvcName });
			console.log(`✓ PVC already exists: ${pvcName}`);
			return; // PVC exists, no need to create
		} catch (error) {
			// PVC doesn't exist, continue to create
		}

		try {
			await this.coreApi.createNamespacedPersistentVolumeClaim({ namespace, body: pvc });
			console.log(`✓ Created PVC: ${pvcName}`);
		} catch (error) {
			if (!this.isAlreadyExists(error)) {
				throw error;
			}
		}
	}

	async ensureDeployment(namespace: string, deployment: k8s.V1Deployment) {
		try {
			await this.appsApi.createNamespacedDeployment({ namespace, body: deployment });
		} catch (error) {
			if (!this.isAlreadyExists(error)) {
				throw error;
			}
			await this.replaceWithResourceVersion(
				namespace,
				deployment,
				(params) => this.appsApi.readNamespacedDeployment(params),
				(params) => this.appsApi.replaceNamespacedDeployment(params)
			);
		}
	}

	async ensureStatefulSet(namespace: string, statefulSet: k8s.V1StatefulSet) {
		try {
			await this.appsApi.createNamespacedStatefulSet({ namespace, body: statefulSet });
		} catch (error) {
			if (!this.isAlreadyExists(error)) {
				throw error;
			}
			await this.replaceWithResourceVersion(
				namespace,
				statefulSet,
				(params) => this.appsApi.readNamespacedStatefulSet(params),
				(params) => this.appsApi.replaceNamespacedStatefulSet(params)
			);
		}
	}

	async ensureService(namespace: string, service: k8s.V1Service) {
		try {
			await this.coreApi.createNamespacedService({ namespace, body: service });
		} catch (error) {
			if (!this.isAlreadyExists(error)) {
				throw error;
			}
		}
	}

	async ensureIngress(namespace: string, ingress: k8s.V1Ingress) {
		try {
			await this.networkingApi.createNamespacedIngress({ namespace, body: ingress });
		} catch (error) {
			if (!this.isAlreadyExists(error)) {
				throw error;
			}
			await this.replaceWithResourceVersion(
				namespace,
				ingress,
				(params) => this.networkingApi.readNamespacedIngress(params),
				(params) => this.networkingApi.replaceNamespacedIngress(params)
			);
		}
	}

	async ensureJob(namespace: string, job: k8s.V1Job) {
		const name = this.getResourceName(job);
		try {
			await this.batchApi.createNamespacedJob({ namespace, body: job });
		} catch (error) {
			if (!this.isAlreadyExists(error)) {
				throw error;
			}

			const existing = await this.batchApi.readNamespacedJob({ name, namespace });
			const existingJob = (existing as any).body ?? existing;
			const status = existingJob?.status;
			if (status?.succeeded && status.succeeded > 0) {
				return;
			}
			if (status?.active && status.active > 0) {
				return;
			}

			await this.batchApi.deleteNamespacedJob({ name, namespace });
			await this.batchApi.createNamespacedJob({ namespace, body: job });
		}
	}

	async deleteNamespace(name: string) {
		return this.coreApi.deleteNamespace({ name });
	}

	async getNamespace(name: string): Promise<k8s.V1Namespace> {
		try {
			const response = await this.coreApi.readNamespace({ name });
			return (response as any).body ?? response;
		} catch (error) {
			const anyError = error as any;
			if (anyError?.statusCode === 404 || anyError?.response?.status === 404) {
				throw new Error(`Namespace ${name} not found`);
			}
			throw error;
		}
	}

	async patchNamespace(name: string, namespace: k8s.V1Namespace): Promise<void> {
		try {
			await this.coreApi.patchNamespace({
				name,
				body: namespace,
			});
		} catch (error) {
			console.warn(`Failed to patch namespace ${name}:`, error);
			// Non-critical - don't throw
		}
	}

	async checkPodStatus(namespace: string, selector: string): Promise<boolean> {
		const response = await this.coreApi.listNamespacedPod({ namespace, labelSelector: selector });

		const pods = (response as any).items || [];
		if (pods.length === 0) {
			return false;
		}

		return pods.every((pod: any) =>
			(pod.status?.conditions ?? []).some(
				(condition: any) => condition.type === "Ready" && condition.status === "True"
			)
		);
	}

	async checkJobStatus(namespace: string, jobName: string): Promise<boolean> {
		try {
			const response = await this.batchApi.readNamespacedJob({ name: jobName, namespace });
			const job = (response as any).body ?? response;
			const status = job?.status || {};
			const succeeded = status.succeeded || 0;
			const failed = status.failed || 0;

			if (succeeded > 0) {
				return true;
			}
			if (failed > 0) {
				throw new Error(`Job ${jobName} failed`);
			}
			return false;
		} catch (error) {
			if ((error as any)?.statusCode === 404) {
				return false;
			}
			throw error;
		}
	}
}
