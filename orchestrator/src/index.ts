import "dotenv/config";
import express, { Request, Response } from "express";
import { createLogger, format, transports } from "winston";
import "./workers/provisionWorker";

const app = express();
app.use(express.json());

// Logger setup
const logger = createLogger({
	format: format.combine(
		format.timestamp({ format: "YYYY-MM-DD HH:mm:ss" }),
		format.errors({ stack: true }),
		format.splat(),
		format.json()
	),
	transports: [
		new transports.Console({
			format: format.combine(
				format.colorize(),
				format.printf(({ timestamp, level, message }) => `${timestamp} [${level}]: ${message}`)
			),
		}),
	],
});

// Health check endpoint
app.get("/health", (req: Request, res: Response) => {
	res.json({ status: "ok", service: "orchestrator" });
});

// Ready check endpoint
app.get("/ready", (req: Request, res: Response) => {
	res.json({ ready: true });
});

const PORT = process.env.PORT ?? 3001;

app.listen(PORT, () => {
	logger.info(`🚀 Orchestrator running on port ${PORT}`);
	logger.info(`🔗 Redis: ${process.env.REDIS_HOST ?? "localhost"}:${process.env.REDIS_PORT ?? 6379}`);
	logger.info(`📡 Backend API: ${process.env.BACKEND_API_URL ?? "http://localhost:8080"}`);
});
