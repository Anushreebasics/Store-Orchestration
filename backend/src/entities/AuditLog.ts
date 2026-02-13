import {
	Column,
	CreateDateColumn,
	Entity,
	PrimaryGeneratedColumn,
} from "typeorm";

@Entity("audit_logs")
export class AuditLog {
	@PrimaryGeneratedColumn()
	id!: number;

	@Column({ type: "uuid" })
	storeId!: string;

	@Column({ type: "varchar", length: 255, nullable: true })
	ownerId!: string | null;

	@Column({ type: "varchar", length: 50 })
	action!: string;

	@Column({ type: "varchar", length: 45, nullable: true })
	userIp!: string | null;

	@Column({ type: "jsonb", nullable: true })
	metadata!: Record<string, unknown> | null;

	@CreateDateColumn({ type: "timestamp with time zone" })
	createdAt!: Date;
}
