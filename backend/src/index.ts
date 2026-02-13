import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import storeRoutes from "./routes/storeRoutes";
import metricsRoutes from "./routes/metricsRoutes";
import { errorHandler } from "./middleware/errorHandler";
import { logger } from "./utils/logger";

const app = express();
const port = Number(process.env.PORT ?? 8080);

app.use(helmet({
	crossOriginResourcePolicy: false,
	crossOriginOpenerPolicy: false,
}));
app.use(cors());
app.use(express.json());

app.get("/health", (_req, res) => res.json({ status: "ok" }));
app.get("/ready", (_req, res) => res.json({ status: "ready" }));

app.use("/api", storeRoutes);
app.use("/api", metricsRoutes);

app.use(errorHandler);

app.listen(port, () => {
	logger.info("Backend API listening", { port });
});
