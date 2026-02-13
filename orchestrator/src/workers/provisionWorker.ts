import Queue from "bull";
import { ProvisioningReconciler, StoreEngine } from "../reconciler";
import { createLogger } from "winston";

const logger = createLogger();

const MAX_CONCURRENT_PROVISIONS = Number(process.env.MAX_CONCURRENT_PROVISIONS ?? 3);

const provisionQueue = new Queue("store-provisioning", {
	redis: {
		host: process.env.REDIS_HOST ?? "127.0.0.1",
		port: Number(process.env.REDIS_PORT ?? 6379),
	},
	defaultJobOptions: {
		// Retry failed provisioning jobs up to 3 times with exponential backoff
		attempts: 3,
		backoff: {
			type: "exponential",
			delay: 5000, // Start with 5 seconds, double each time
		},
		// Remove completed jobs after 1 hour to avoid queue bloat
		removeOnComplete: {
			age: 3600,
		},
		// Keep failed jobs for debugging (30 days)
		removeOnFail: false,
	},
	limiter: {
		// Limit concurrent provisioning jobs to prevent resource exhaustion
		max: MAX_CONCURRENT_PROVISIONS,
		duration: 1000, // per second
	},
});

const reconciler = new ProvisioningReconciler();

async function updateStoreStatus(
	storeId: string,
	payload: {
		status: "provisioning" | "ready" | "failed";
		storefrontUrl?: string;
		adminUrl?: string;
		errorMessage?: string;
	}
) {
	const apiBase = process.env.BACKEND_API_URL ?? "http://localhost:8080";
	const response = await fetch(`${apiBase}/api/stores/${storeId}`, {
		method: "PATCH",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(payload),
	});

	if (!response.ok) {
		throw new Error(`Failed to update store status: ${response.status}`);
	}
}

provisionQueue.on("active", (job) => {
	logger.info(`📦 Processing job ${job.id} for store ${job.data.storeId}`);
});

provisionQueue.on("completed", (job, result) => {
	logger.info(`✅ Job ${job.id} completed for store ${job.data.storeId}`);
});

provisionQueue.on("failed", (job, err) => {
	logger.error(`❌ Job ${job.id} failed: ${err.message}`);
});

// Process jobs with concurrency control
provisionQueue.process(MAX_CONCURRENT_PROVISIONS, async (job) => {
	const { storeId, engine, tier = "standard" } = job.data as {
		storeId: string;
		engine: StoreEngine;
		tier?: "basic" | "standard" | "premium";
	};
	const jobId = String(job.id);

	// Check if this is a deletion job
	if (jobId.startsWith("delete-")) {
		logger.info(`🗑️  Processing deletion job for store ${storeId}`);
		try {
			await reconciler.deleteStore(storeId);
			logger.info(`✅ Store ${storeId} resources deleted successfully`);
			return { success: true, action: "delete" };
		} catch (error) {
			const errorMsg = error instanceof Error ? error.message : String(error);
			logger.error(`💥 Error deleting store ${storeId}: ${errorMsg}`);
			throw error;
		}
	}

	// Otherwise, this is a provisioning job
	logger.info(`🚀 Starting provisioning for store ${storeId} with engine ${engine} (tier: ${tier})`);

	try {
		// Mark as provisioning to track recovery
		await updateStoreStatus(storeId, {
			status: "provisioning",
		});

		const result = await reconciler.reconcile(storeId, engine, tier);

		if (result.success) {
			logger.info(`✨ Provisioning successful for store ${storeId}. URL: ${result.url}`);
			const statusPayload =
				engine === "woocommerce"
					? {
							status: "ready" as const,
							storefrontUrl: result.url,
							adminUrl: `${result.url}/wp-admin`,
						}
					: {
							status: "ready" as const,
							storefrontUrl: result.url,
						};

			await updateStoreStatus(storeId, statusPayload);

			if (result.isRecovery) {
				logger.info(`✅ Store ${storeId} recovered successfully from previous provisioning attempt`);
			}
		} else {
			logger.warn(`⚠️ Provisioning failed for store ${storeId}: ${result.error}`);

			// Determine if we should retry
			const shouldRetry = job.attemptsMade < 3; // Max 3 attempts
			const errorMessage = shouldRetry
				? `${result.error} (will retry). ${result.recoveryHint || ""}`
				: `${result.error}. Manual intervention needed: ${result.recoveryHint || "Check logs for details"}`;

			await updateStoreStatus(storeId, {
				status: "failed",
				errorMessage,
			});

			if (shouldRetry) {
				logger.info(`🔄 Scheduling retry for store ${storeId} (attempt ${job.attemptsMade + 1}/3)`);
				// Throw to trigger Bull's retry mechanism
				throw new Error(
					`Provisioning failed, will retry. Error: ${result.error}. Recovery hint: ${result.recoveryHint}`
				);
			}
		}

		return result;
	} catch (error) {
		const errorMsg = error instanceof Error ? error.message : String(error);
		logger.error(`💥 Error provisioning store ${storeId}: ${errorMsg}`);

		try {
			await updateStoreStatus(storeId, {
				status: "failed",
				errorMessage: `Provisioning failed: ${errorMsg}. Check orchestrator logs for recovery instructions.`,
			});
		} catch (updateError) {
			logger.error(`Failed to update store status: ${updateError}`);
		}

		throw error;
	}
});

export { provisionQueue };
