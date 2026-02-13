import { V1LimitRange } from "@kubernetes/client-node";

export type StoreTier = "basic" | "standard" | "premium";

export interface LimitRangeConfig {
	podMaxCpu: string;
	podMaxMemory: string;
	podMinCpu: string;
	podMinMemory: string;
	containerDefaultCpu: string;
	containerDefaultMemory: string;
	containerDefaultLimitCpu: string;
	containerDefaultLimitMemory: string;
}

/**
 * Tier-specific limit configurations for stronger isolation
 * These ensure pods don't exceed reasonable bounds per tier
 */
export const LIMIT_CONFIGS_BY_TIER: Record<StoreTier, LimitRangeConfig> = {
	basic: {
		// Basic tier: tighter constraints for resource efficiency
		podMaxCpu: "500m",
		podMaxMemory: "512Mi",
		podMinCpu: "10m",
		podMinMemory: "64Mi",
		containerDefaultCpu: "50m",
		containerDefaultMemory: "128Mi",
		containerDefaultLimitCpu: "250m",
		containerDefaultLimitMemory: "256Mi",
	},
	standard: {
		// Standard tier: balanced defaults
		podMaxCpu: "2000m",
		podMaxMemory: "2Gi",
		podMinCpu: "10m",
		podMinMemory: "64Mi",
		containerDefaultCpu: "100m",
		containerDefaultMemory: "256Mi",
		containerDefaultLimitCpu: "500m",
		containerDefaultLimitMemory: "512Mi",
	},
	premium: {
		// Premium tier: relaxed limits for performance
		podMaxCpu: "4000m",
		podMaxMemory: "4Gi",
		podMinCpu: "10m",
		podMinMemory: "64Mi",
		containerDefaultCpu: "200m",
		containerDefaultMemory: "512Mi",
		containerDefaultLimitCpu: "1000m",
		containerDefaultLimitMemory: "1Gi",
	},
};

export const DEFAULT_LIMIT_CONFIG: LimitRangeConfig = LIMIT_CONFIGS_BY_TIER.standard;

export function generateLimitRange(
	storeId: string,
	namespace: string,
	config: LimitRangeConfig = DEFAULT_LIMIT_CONFIG
): V1LimitRange {
	return {
		apiVersion: "v1",
		kind: "LimitRange",
		metadata: {
			name: "store-limits",
			namespace,
			labels: { "store-id": storeId },
		},
		spec: {
			limits: [
				{
					type: "Pod",
					max: {
						cpu: config.podMaxCpu,
						memory: config.podMaxMemory,
					},
					min: {
						cpu: config.podMinCpu,
						memory: config.podMinMemory,
					},
				},
				{
					type: "Container",
					max: {
						cpu: config.podMaxCpu,
						memory: config.podMaxMemory,
					},
					min: {
						cpu: config.podMinCpu,
						memory: config.podMinMemory,
					},
					defaultRequest: {
						cpu: config.containerDefaultCpu,
						memory: config.containerDefaultMemory,
					},
				},
			],
		},
	};
}

/**
 * Generates a LimitRange for a specific tier
 * @param storeId - The store ID
 * @param namespace - The namespace to apply the limit range to
 * @param tier - The storage tier (basic, standard, premium)
 * @returns Kubernetes LimitRange object
 */
export function generateTieredLimitRange(
	storeId: string,
	namespace: string,
	tier: StoreTier
): V1LimitRange {
	const config = LIMIT_CONFIGS_BY_TIER[tier];
	const limitRange = generateLimitRange(storeId, namespace, config);

	// Add tier label for better organization
	if (!limitRange.metadata) {
		limitRange.metadata = {};
	}
	if (!limitRange.metadata.labels) {
		limitRange.metadata.labels = {};
	}
	limitRange.metadata.labels["store-tier"] = tier;

	return limitRange;
}
