import { getDataSource } from "../config/database";
import { AuditLog } from "../entities/AuditLog";

export interface AuditLogInput {
	storeId: string;
	action: string;
	ownerId?: string | null;
	userIp?: string | null;
	metadata?: Record<string, unknown> | null;
}

export class AuditLogService {
	async record(entry: AuditLogInput): Promise<void> {
		const dataSource = await getDataSource();
		const repo = dataSource.getRepository(AuditLog);
		const log = repo.create({
			storeId: entry.storeId,
			action: entry.action,
			ownerId: entry.ownerId ?? null,
			userIp: entry.userIp ?? null,
			metadata: entry.metadata ?? null,
		});
		await repo.save(log);
	}
}
