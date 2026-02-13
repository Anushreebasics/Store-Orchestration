/**
 * Abuse Prevention Module
 * Provides rate limiting policies, quotas, and timeout configuration
 * to prevent misuse of the store provisioning system.
 */

export interface AbusePrevention {
	maxStoresPerUser: number | null;
	provisioningTimeoutMs: number;
	storeNameMaxLength: number;
	maxConcurrentProvisionsPerUser: number;
}

/**
 * Load abuse prevention configuration from environment variables
 */
export function loadAbusePrevention(): AbusePrevention {
	// Max stores per user (null = unlimited)
	const maxStoresPerUser = parseOptionalNumber(process.env.MAX_STORES_PER_USER, null);

	// Provisioning timeout (default: 30 minutes)
	const provisioningTimeoutMs = parsePositiveNumber(
		process.env.PROVISION_TIMEOUT_MS,
		30 * 60 * 1000
	);

	// Store name max length (shouldn't exceed 255 in DB)
	const storeNameMaxLength = parsePositiveNumber(
		process.env.STORE_NAME_MAX_LENGTH,
		255
	);

	// Max concurrent provisions per user (null = unlimited)
	const maxConcurrentProvisionsPerUser = parseOptionalNumber(
		process.env.MAX_CONCURRENT_PROVISIONS_PER_USER,
		null
	);

	return {
		maxStoresPerUser,
		provisioningTimeoutMs,
		storeNameMaxLength,
		maxConcurrentProvisionsPerUser,
	};
}

/**
 * Parse environment variable as optional positive number (null if not set)
 */
function parseOptionalNumber(value: string | undefined, defaultValue: number | null): number | null {
	if (!value) {
		return defaultValue;
	}
	const parsed = Number(value);
	return Number.isFinite(parsed) && parsed > 0 ? parsed : defaultValue;
}

/**
 * Parse environment variable as positive number with default
 */
function parsePositiveNumber(value: string | undefined, defaultValue: number): number {
	if (!value) {
		return defaultValue;
	}
	const parsed = Number(value);
	return Number.isFinite(parsed) && parsed > 0 ? parsed : defaultValue;
}

/**
 * Validate abuse prevention configuration
 * Logs warnings if configuration appears wrong
 */
export function validateAbusePrevention(config: AbusePrevention): void {
	if (config.maxStoresPerUser === null) {
		console.warn("⚠️  MAX_STORES_PER_USER not set - users can create unlimited stores");
	}

	if (config.maxConcurrentProvisionsPerUser === null) {
		console.warn(
			"⚠️  MAX_CONCURRENT_PROVISIONS_PER_USER not set - users can provision unlimited concurrent stores"
		);
	}

	if (config.provisioningTimeoutMs < 5 * 60 * 1000) {
		console.warn(
			`⚠️  PROVISION_TIMEOUT_MS is very short (${config.provisioningTimeoutMs}ms) - may cause premature failures`
		);
	}

	if (config.provisioningTimeoutMs > 2 * 60 * 60 * 1000) {
		console.warn(
			`⚠️  PROVISION_TIMEOUT_MS is very long (${config.provisioningTimeoutMs}ms) - may delay failure detection`
		);
	}
}

/**
 * Get human-readable timeout description
 */
export function formatTimeout(ms: number): string {
	const minutes = Math.floor(ms / 60000);
	const seconds = Math.floor((ms % 60000) / 1000);

	if (minutes === 0) {
		return `${seconds}s`;
	}
	if (seconds === 0) {
		return `${minutes}m`;
	}
	return `${minutes}m ${seconds}s`;
}

/**
 * Configuration profiles for different deployment scenarios
 */
export const PROFILES = {
	development: {
		maxStoresPerUser: 10,
		provisioningTimeoutMs: 10 * 60 * 1000, // 10 minutes
		storeNameMaxLength: 255,
		maxConcurrentProvisionsPerUser: 5,
	},
	staging: {
		maxStoresPerUser: 50,
		provisioningTimeoutMs: 20 * 60 * 1000, // 20 minutes
		storeNameMaxLength: 255,
		maxConcurrentProvisionsPerUser: 10,
	},
	production: {
		maxStoresPerUser: 100,
		provisioningTimeoutMs: 30 * 60 * 1000, // 30 minutes
		storeNameMaxLength: 255,
		maxConcurrentProvisionsPerUser: 5,
	},
};

/**
 * Get profile-based configuration
 */
export function getProfileConfig(env: string = process.env.NODE_ENV || "development"): AbusePrevention {
	const normalized = env.toLowerCase();
	const profile = PROFILES[normalized as keyof typeof PROFILES] || PROFILES.development;
	return profile;
}
