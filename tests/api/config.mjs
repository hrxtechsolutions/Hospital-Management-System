export const API_BASE_URL = process.env.API_BASE_URL || "http://localhost:3001";
export const REQUEST_TIMEOUT_MS = Number(process.env.API_TIMEOUT_MS || 5000);
export const DB_CONFIGURED = Boolean(process.env.DATABASE_URL);
