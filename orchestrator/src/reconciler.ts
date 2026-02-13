import crypto from "crypto";
import { KubernetesService } from "./services/kubernetesService";
import { ProvisioningStateManager } from "./services/provisioningStateManager";
import { generateMedusaResources, MedusaSecretValues } from "./templates/medusa.yaml";
import { generateWooCommerceResources, WooCommerceSecretValues } from "./templates/woocommerce.yaml";
import { generateResourceQuota, StoreTier } from "./templates/resource-quota";
import { generateLimitRange, generateTieredLimitRange } from "./templates/limit-range";

export type StoreEngine = "medusa" | "woocommerce";

export interface ProvisionResult {
	success: boolean;
	url?: string;
	error?: string;
	recoveryHint?: string;
	isRecovery?: boolean;
}

export class ProvisioningReconciler {
	private k8sService: KubernetesService;
	private stateManager: ProvisioningStateManager;
	private domain: string;

	constructor() {
		this.k8sService = new KubernetesService();
		this.stateManager = new ProvisioningStateManager();
		this.domain = process.env.STORE_DOMAIN ?? "127.0.0.1.nip.io";
	}

	async reconcile(storeId: string, engine: StoreEngine, tier: StoreTier = "standard"): Promise<ProvisionResult> {
		const namespace = `store-${storeId}`;

		try {
			// Initialize or recover provisioning state
			const state = await this.stateManager.initializeOrRecoverState(storeId, namespace, engine);
			const isRecovery = state.recoveryAttempt > 0;

			// Check if provisioning is stuck
			if (isRecovery && this.stateManager.isStuck(state)) {
				const recoveryHint = this.stateManager.getRecoveryHint(state);
				return {
					success: false,
					error: `Provisioning stuck at stage: ${state.stage}. ${recoveryHint}`,
					recoveryHint: "Manual intervention may be required. Check logs for details.",
					isRecovery: true,
				};
			}

			// Proceed with reconciliation
			if (engine === "woocommerce") {
				return await this.provisionWooCommerce(storeId, namespace, tier, state);
			} else {
				return await this.provisionMedusa(storeId, namespace, tier, state);
			}
		} catch (error) {
			const message = error instanceof Error ? error.message : "Unknown provisioning error";
			const recoveryHint = error instanceof Error ? error.message : message;

			console.error(`❌ Provisioning failed: ${message}`);

			return {
				success: false,
				error: message,
				recoveryHint: `Attempt to restart provisioning. Error: ${recoveryHint}`,
				isRecovery: false,
			};
		}
	}

	private async provisionWooCommerce(
		storeId: string,
		namespace: string,
		tier: StoreTier,
		state: any
	): Promise<ProvisionResult> {
		const secrets: WooCommerceSecretValues = {
			mysqlRootPassword: this.generateSecret(),
			mysqlUser: "wordpress",
			mysqlPassword: this.generateSecret(),
			wordpressUser: "admin",
			wordpressPassword: "admin",
			wordpressEmail: "admin@example.com",
		};

		const resources = generateWooCommerceResources(storeId, namespace, this.domain, secrets);

		try {
			// Step 1: Ensure namespace and apply quotas
			await this.k8sService.ensureNamespace(namespace, {
				app: "store",
				"store-id": storeId,
			});
			const quota = generateResourceQuota(storeId, namespace, tier);
			const limitRange = generateTieredLimitRange(storeId, namespace, tier);
			await this.k8sService.ensureResourceQuota(namespace, quota);
			await this.k8sService.ensureLimitRange(namespace, limitRange);
			await this.stateManager.updateStage(state, "quotas-applied");

			// Step 2: Deploy database
			await this.k8sService.ensureSecret(namespace, resources.secrets);
			await this.k8sService.ensurePVC(namespace, resources.persistentVolumeClaim);
			await this.k8sService.ensureService(namespace, resources.mysqlService);
			await this.k8sService.ensureStatefulSet(namespace, resources.database);
			await this.stateManager.updateStage(state, "database-deployed");

			// Step 3: Wait for database ready
			await this.waitForPodReady(namespace, "app=mysql", 300);
			await this.stateManager.updateStage(state, "database-ready");

			// Step 4: Deploy WordPress
			await this.k8sService.ensureDeployment(namespace, resources.deployment);
			await this.k8sService.ensureService(namespace, resources.service);
			await this.k8sService.ensureIngress(namespace, resources.ingress);
			await this.stateManager.updateStage(state, "app-deployed");

			// Step 5: Run init job
			await this.k8sService.ensureJob(namespace, resources.initJob);
			await this.waitForJobCompletion(namespace, "woocommerce-init", 600);
			await this.stateManager.updateStage(state, "ingress-created");

			// Step 6: Wait for app ready
			await this.waitForPodReady(namespace, "app=wordpress", 300);
			await this.stateManager.updateStage(state, "app-ready");

			const url = `http://store-${storeId}.${this.domain}`;
			return {
				success: true,
				url,
				isRecovery: state.recoveryAttempt > 0,
			};
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			console.error(`Error during WooCommerce provisioning at stage ${state.stage}:`, message);
			throw error;
		}
	}

	private async provisionMedusa(
		storeId: string,
		namespace: string,
		tier: StoreTier,
		state: any
	): Promise<ProvisionResult> {
		const secrets: MedusaSecretValues = {
			postgresUser: "store",
			postgresPassword: this.generateSecret(),
			postgresDatabase: "medusa",
		};

		const resources = generateMedusaResources(storeId, namespace, this.domain, secrets);

		try {
			// Step 1: Ensure namespace and apply quotas
			await this.k8sService.ensureNamespace(namespace, {
				app: "store",
				"store-id": storeId,
			});
			const quota = generateResourceQuota(storeId, namespace, tier);
			const limitRange = generateTieredLimitRange(storeId, namespace, tier);
			await this.k8sService.ensureResourceQuota(namespace, quota);
			await this.k8sService.ensureLimitRange(namespace, limitRange);
			await this.stateManager.updateStage(state, "quotas-applied");

			// Step 2: Deploy database
			await this.k8sService.ensureSecret(namespace, resources.secrets);
			await this.k8sService.ensurePVC(namespace, resources.persistentVolumeClaim);
			await this.k8sService.ensureStatefulSet(namespace, resources.database);
			await this.stateManager.updateStage(state, "database-deployed");

			// Step 3: Wait for database ready
			await this.waitForPodReady(namespace, "app=postgres", 300);
			await this.stateManager.updateStage(state, "database-ready");

			// Step 4: Deploy app
			await this.k8sService.ensureDeployment(namespace, resources.deployment);
			await this.k8sService.ensureService(namespace, resources.service);
			await this.k8sService.ensureIngress(namespace, resources.ingress);
			await this.stateManager.updateStage(state, "app-deployed");

			// Step 5: Wait for app ready
			await this.waitForPodReady(namespace, "app=medusa", 300);
			await this.stateManager.updateStage(state, "app-ready");

			const url = `http://store-${storeId}.${this.domain}`;
			return {
				success: true,
				url,
				isRecovery: state.recoveryAttempt > 0,
			};
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			console.error(`Error during Medusa provisioning at stage ${state.stage}:`, message);
			throw error;
		}
	}

	async waitForPodReady(namespace: string, selector: string, timeoutSeconds: number) {
		const start = Date.now();
		while (Date.now() - start < timeoutSeconds * 1000) {
			const ready = await this.k8sService.checkPodStatus(namespace, selector);
			if (ready) {
				return;
			}
			await new Promise((resolve) => setTimeout(resolve, 5000));
		}

		throw new Error(`Timed out waiting for pods: ${selector}`);
	}

	async waitForJobCompletion(namespace: string, jobName: string, timeoutSeconds: number) {
		const start = Date.now();
		while (Date.now() - start < timeoutSeconds * 1000) {
			const completed = await this.k8sService.checkJobStatus(namespace, jobName);
			if (completed) {
				return;
			}
			await new Promise((resolve) => setTimeout(resolve, 5000));
		}

		throw new Error(`Timed out waiting for job: ${jobName}`);
	}

	async deleteStore(storeId: string) {
		const namespace = `store-${storeId}`;
		try {
			console.log(`🗑️  Deleting namespace: ${namespace}`);
			await this.k8sService.deleteNamespace(namespace);
			console.log(`✅ Namespace ${namespace} deletion initiated (resources will be cleaned up by Kubernetes)`);
		} catch (error) {
			const anyError = error as any;
			// Ignore "not found" errors - namespace already deleted
			if (anyError?.response?.status === 404 || anyError?.statusCode === 404) {
				console.log(`✅ Namespace ${namespace} does not exist (already deleted)`);
				return;
			}
			throw error;
		}
	}

	private generateSecret(): string {
		return crypto.randomBytes(16).toString("hex");
	}
}
