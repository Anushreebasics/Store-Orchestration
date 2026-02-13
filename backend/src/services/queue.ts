import Queue from "bull";

export type ProvisioningJobData = {
	storeId: string;
	engine: "woocommerce" | "medusa";
};

let provisionQueue: Queue.Queue<ProvisioningJobData> | null = null;

export async function getProvisionQueue(): Promise<Queue.Queue<ProvisioningJobData>> {
	if (provisionQueue) {
		return provisionQueue;
	}

	provisionQueue = new Queue("store-provisioning", {
		redis: {
			host: process.env.REDIS_HOST ?? "localhost",
			port: Number(process.env.REDIS_PORT ?? 6379),
		},
	});

	return provisionQueue;
}
