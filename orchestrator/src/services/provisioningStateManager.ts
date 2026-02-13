import { KubernetesService } from "./kubernetesService";

export type ProvisioningStage = 
	| "namespace-created"
	| "quotas-applied"
	| "database-deployed"
	| "database-ready"
	| "app-deployed"
	| "app-ready"
	| "ingress-created";

export interface ProvisioningState {
	storeId: string;
	namespace: string;
	engine: "medusa" | "woocommerce";
	stage: ProvisioningStage;
	lastUpdate: Date;
	recoveryAttempt: number;
	resourcesCreated: string[];
}

/**
 * Manages provisioning state and recovery
 * Enables idempotent provisioning and graceful recovery from crashes
 */
export class ProvisioningStateManager {
	private k8sService: KubernetesService;
	private readonly stateLabel = "provisioning-stage";
	private readonly recoveryLabel = "recovery-attempt";
	private readonly storeIdLabel = "store-id";

	constructor() {
		this.k8sService = new KubernetesService();
	}

	/**
	 * Initialize or recover provisioning state
	 * Returns the current state if namespace exists, or initializes new state
	 */
	async initializeOrRecoverState(
		storeId: string,
		namespace: string,
		engine: "medusa" | "woocommerce"
	): Promise<ProvisioningState> {
		try {
			// Check if namespace exists
			const nsExists = await this.namespaceExists(namespace);

			if (!nsExists) {
				// Fresh provisioning - start before namespace creation
				return {
					storeId,
					namespace,
					engine,
					stage: "quotas-applied",  // Will create namespace as a prerequisite before this stage
					lastUpdate: new Date(),
					recoveryAttempt: 0,
					resourcesCreated: [],
				};
			}

			// Namespace exists - recover state from labels
			console.log(`♻️  Recovering provisioning for store ${storeId}...`);
			try {
				const state = await this.getStateFromNamespace(namespace, storeId, engine);
				state.recoveryAttempt += 1;
				console.log(
					`♻️  Recovering provisioning for store ${storeId} at stage: ${state.stage} (attempt ${state.recoveryAttempt})`
				);
				return state;
			} catch (recoverError) {
				// If we can't recover state, start fresh
				console.warn(`Could not recover state for ${storeId}, starting fresh:`, recoverError);
				return {
					storeId,
					namespace,
					engine,
					stage: "quotas-applied",
					lastUpdate: new Date(),
					recoveryAttempt: 0,
					resourcesCreated: [],
				};
			}
		} catch (error) {
			console.error(`Failed to initialize/recover state for ${storeId}:`, error);
			throw new Error(`Failed to initialize provisioning state: ${error instanceof Error ? error.message : String(error)}`);
		}
	}

	/**
	 * Update provisioning progress to next stage
	 */
	async updateStage(state: ProvisioningState, newStage: ProvisioningStage): Promise<void> {
		state.stage = newStage;
		state.lastUpdate = new Date();

		try {
			await this.persistStateToNamespace(state);
			console.log(`✅ Provisioning stage: ${newStage} for store ${state.storeId}`);
		} catch (error) {
			console.error(`Failed to persist stage ${newStage}:`, error);
			// Don't throw - let provisioning continue even if we can't update labels
			// The recovery mechanism will catch it at the next restart
		}
	}

	/**
	 * Track created resources for cleanup on failure
	 */
	trackResource(state: ProvisioningState, resourceName: string): void {
		if (!state.resourcesCreated.includes(resourceName)) {
			state.resourcesCreated.push(resourceName);
		}
	}

	/**
	 * Check if provisioning is stuck (no progress for extended time)
	 */
	isStuck(state: ProvisioningState, timeoutMinutes: number = 30): boolean {
		const minutesElapsed = (Date.now() - state.lastUpdate.getTime()) / 1000 / 60;
		return minutesElapsed > timeoutMinutes;
	}

	/**
	 * Determine if we should retry provisioning
	 */
	shouldRetry(state: ProvisioningState, maxAttempts: number = 3): boolean {
		return state.recoveryAttempt < maxAttempts;
	}

	/**
	 * Get recovery hint based on current stage
	 */
	getRecoveryHint(state: ProvisioningState): string {
		const hints: Record<ProvisioningStage, string> = {
			"namespace-created": "Retrying resource quota and limit range creation",
			"quotas-applied": "Retrying database deployment",
			"database-deployed": "Waiting for database pod to become ready",
			"database-ready": "Retrying application deployment",
			"app-deployed": "Waiting for application pod to become ready",
			"app-ready": "Retrying ingress creation",
			"ingress-created": "Provisioning should be complete - checking readiness",
		};
		return hints[state.stage] || "Resuming provisioning";
	}

	/**
	 * Private: Check if namespace exists
	 */
	private async namespaceExists(namespace: string): Promise<boolean> {
		try {
			await this.k8sService.getNamespace(namespace);
			return true;
		} catch (error) {
			const anyError = error as any;
			//Check for 404 in various places error object might be nested
			const status = anyError?.statusCode || anyError?.response?.status || anyError?.body?.code;
			const message = anyError?.message || anyError?.body?.message || "";
			
			if (status === 404 || message.includes("not found")) {
				return false;
			}
			// For any other error, treat as "doesn't exist" rather than fatal
			console.warn(`Error checking namespace ${namespace}, assuming doesn't exist:`, message);
			return false;
		}
	}

	/**
	 * Private: Get provisioning state from namespace labels
	 */
	private async getStateFromNamespace(
		namespace: string,
		storeId: string,
		engine: "medusa" | "woocommerce"
	): Promise<ProvisioningState> {
		const ns = await this.k8sService.getNamespace(namespace);
		const labels = ns.metadata?.labels || {};

		const stage = (labels[this.stateLabel] || "namespace-created") as ProvisioningStage;
		const recoveryAttempt = parseInt(labels[this.recoveryLabel] || "0", 10);

		return {
			storeId,
			namespace,
			engine,
			stage,
			lastUpdate: new Date(ns.metadata?.annotations?.["last-update"] || Date.now()),
			recoveryAttempt,
			resourcesCreated: [],
		};
	}

	/**
	 * Private: Persist state to namespace labels
	 */
	private async persistStateToNamespace(state: ProvisioningState): Promise<void> {
		try {
			const ns = await this.k8sService.getNamespace(state.namespace);

			if (!ns.metadata) {
				ns.metadata = {};
			}
			if (!ns.metadata.labels) {
				ns.metadata.labels = {};
			}
			if (!ns.metadata.annotations) {
				ns.metadata.annotations = {};
			}

			// Update labels for persistent tracking
			ns.metadata.labels[this.stateLabel] = state.stage;
			ns.metadata.labels[this.recoveryLabel] = String(state.recoveryAttempt);
			ns.metadata.labels[this.storeIdLabel] = state.storeId;
			ns.metadata.annotations["last-update"] = new Date().toISOString();

			// Use patch to update without full resource replacement
			await this.k8sService.patchNamespace(state.namespace, ns);
		} catch (error) {
			console.warn(`Could not persist state labels to namespace: ${error}`);
			// Don't throw - this is non-critical for functionality
		}
	}
}
