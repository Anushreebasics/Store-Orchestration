import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn, } from "typeorm";
@Entity("stores")
export class Store {
    @PrimaryGeneratedColumn("uuid")
    id;
    @Column({ type: "varchar", length: 255 })
    name;
    @Column({ type: "enum", enum: ["woocommerce", "medusa"] })
    engine;
    @Column({ type: "enum", enum: ["provisioning", "ready", "failed"], default: "provisioning" })
    status;
    @Column({ type: "text", nullable: true })
    storefrontUrl;
    @Column({ type: "text", nullable: true })
    adminUrl;
    @Column({ type: "varchar", length: 255, nullable: true })
    namespace;
    @Column({ type: "text", nullable: true })
    errorMessage;
    @CreateDateColumn({ type: "timestamp with time zone" })
    createdAt;
    @UpdateDateColumn({ type: "timestamp with time zone" })
    updatedAt;
}
//# sourceMappingURL=Store.js.map