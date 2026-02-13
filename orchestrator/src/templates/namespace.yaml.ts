import { V1Namespace } from "@kubernetes/client-node";

export function buildStoreNamespace(name: string, labels: Record<string, string>): V1Namespace {
	return {
		metadata: {
			name,
			labels,
		},
	};
}
