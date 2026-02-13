type LogLevel = "info" | "warn" | "error";

function log(level: LogLevel, message: string, meta?: Record<string, unknown>) {
	const payload = {
		timestamp: new Date().toISOString(),
		level,
		message,
		...(meta ? { meta } : {}),
	};

	// Structured logs keep later parsing simple.
	if (level === "error") {
		console.error(JSON.stringify(payload));
		return;
	}

	if (level === "warn") {
		console.warn(JSON.stringify(payload));
		return;
	}

	console.log(JSON.stringify(payload));
}

export const logger = {
	info: (message: string, meta?: Record<string, unknown>) => log("info", message, meta),
	warn: (message: string, meta?: Record<string, unknown>) => log("warn", message, meta),
	error: (message: string, meta?: Record<string, unknown>) => log("error", message, meta),
};
