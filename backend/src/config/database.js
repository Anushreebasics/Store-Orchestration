import "reflect-metadata";
import { DataSource } from "typeorm";
import { Store } from "../entities/Store";
import { AuditLog } from "../entities/AuditLog";
let dataSource = null;
export async function getDataSource() {
    if (dataSource && dataSource.isInitialized) {
        return dataSource;
    }
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
        throw new Error("DATABASE_URL is required");
    }
    dataSource = new DataSource({
        type: "postgres",
        url: databaseUrl,
        entities: [Store, AuditLog],
        synchronize: false,
        logging: false,
    });
    if (!dataSource.isInitialized) {
        await dataSource.initialize();
    }
    return dataSource;
}
//# sourceMappingURL=database.js.map