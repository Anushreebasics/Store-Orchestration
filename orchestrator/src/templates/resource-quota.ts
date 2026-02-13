import { V1ResourceQuota } from "@kubernetes/client-node";

export type StoreTier = "basic" | "standard" | "premium";

export interface QuotaConfig {
	cpu: string;
	memory: string;
	storage: string;
	maxPods: number;
	maxPvcs: number;
}

export const QUOTA_TIERS: Record<StoreTier, QuotaConfig> = {
	basic: {
		cpu: "500m",
		memory: "1Gi",
		storage: "5Gi",
		maxPods: 5,
		maxPvcs: 1,
	},
	standard: {
		cpu: "2",
		memory: "4Gi",
		storage: "20Gi",
		maxPods: 10,
		maxPvcs: 2,
	},
	premium: {
		cpu: "4",
		memory: "8Gi",
		storage: "100Gi",
		maxPods: 20,
		maxPvcs: 5,
	},
};

/**
 * PVC size limits per tier
 * Prevents a single PVC from exceeding reasonable bounds
 */
export const MAX_PVC_SIZE_PER_TIER: Record<StoreTier, string> = {
	basic: "5Gi",      // Single PVC max 5Gi (same as storage quota)
	standard: "20Gi",  // Single PVC max 20Gi
	premium: "100Gi",  // Single PVC max 100Gi
};

export function generateResourceQuota(
	storeId: string,
	namespace: string,
	tier: StoreTier = "standard"
): V1ResourceQuota {
	const quotaConfig = QUOTA_TIERS[tier];

	return {
		apiVersion: "v1",
		kind: "ResourceQuota",
		metadata: {
			name: "store-quota",
			namespace,
			labels: { "store-id": storeId },
		},
		spec: {
			hard: {
				"requests.cpu": quotaConfig.cpu,
				"requests.memory": quotaConfig.memory,
				"limits.cpu": quotaConfig.cpu,
				"limits.memory": quotaConfig.memory,
				"requests.storage": quotaConfig.storage,
				pods: quotaConfig.maxPods.toString(),
				"persistentvolumeclaims": quotaConfig.maxPvcs.toString(),
			},
		},
	};
}
