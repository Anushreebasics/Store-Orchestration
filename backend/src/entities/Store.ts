import {
	Column,
	CreateDateColumn,
	Entity,
	PrimaryGeneratedColumn,
	UpdateDateColumn,
} from "typeorm";

export type StoreEngine = "woocommerce" | "medusa";
export type StoreStatus = "provisioning" | "ready" | "failed";

@Entity("stores")
export class Store {
	@PrimaryGeneratedColumn("uuid")
	id!: string;

	@Column({ type: "varchar", length: 255 })
	name!: string;

	@Column({ type: "varchar", length: 255 })
	ownerId!: string;

	@Column({ type: "enum", enum: ["woocommerce", "medusa"], default: "woocommerce" })
	engine!: StoreEngine;

	@Column({ type: "enum", enum: ["provisioning", "ready", "failed"], default: "provisioning" })
	status!: StoreStatus;

	@Column({ type: "text", nullable: true })
	storefrontUrl!: string | null;

	@Column({ type: "text", nullable: true })
	adminUrl!: string | null;

	@Column({ type: "varchar", length: 255, nullable: true })
	namespace!: string | null;

	@Column({ type: "text", nullable: true })
	errorMessage!: string | null;

	@CreateDateColumn({ type: "timestamp with time zone" })
	createdAt!: Date;

	@UpdateDateColumn({ type: "timestamp with time zone" })
	updatedAt!: Date;
}
