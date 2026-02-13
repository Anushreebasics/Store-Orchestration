function log(level, message, meta) {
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
    info: (message, meta) => log("info", message, meta),
    warn: (message, meta) => log("warn", message, meta),
    error: (message, meta) => log("error", message, meta),
};
//# sourceMappingURL=logger.js.map