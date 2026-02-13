import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, } from "typeorm";
@Entity("audit_logs")
export class AuditLog {
    @PrimaryGeneratedColumn()
    id;
    @Column({ type: "uuid" })
    storeId;
    @Column({ type: "varchar", length: 50 })
    action;
    @Column({ type: "varchar", length: 45, nullable: true })
    userIp;
    @Column({ type: "jsonb", nullable: true })
    metadata;
    @CreateDateColumn({ type: "timestamp with time zone" })
    createdAt;
}
//# sourceMappingURL=AuditLog.js.map