import crypto from "node:crypto";

export const API_VERSION = "1.0.0";
export const API_V1_PREFIX = "/api/v1";

export const ERROR_HTTP_STATUS = Object.freeze({
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  UNPROCESSABLE_ENTITY: 422,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
});

export class AppError extends Error {
  constructor(code, message, details = undefined) {
    super(message);
    this.name = "AppError";
    this.code = ERROR_HTTP_STATUS[code] ? code : "INTERNAL_ERROR";
    this.status = ERROR_HTTP_STATUS[this.code];
    this.details = details;
  }
}

export function requestIdMiddleware(req, res, next) {
  const incoming = req.headers["x-request-id"];
  const requestId =
    typeof incoming === "string" && incoming.trim().length > 0
      ? incoming.trim()
      : `req_${crypto.randomUUID()}`;
  req.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);
  next();
}

export function buildSuccessEnvelope(data, requestId, meta = undefined) {
  const body = {
    ok: true,
    requestId,
    data,
  };
  if (meta && typeof meta === "object") {
    body.meta = {
      apiVersion: API_VERSION,
      timestamp: new Date().toISOString(),
      ...meta,
    };
  }
  return body;
}

export function buildErrorEnvelope(code, message, requestId, details = undefined) {
  const safeCode = ERROR_HTTP_STATUS[code] ? code : "INTERNAL_ERROR";
  const error = { code: safeCode, message };
  if (details !== undefined) {
    error.details = details;
  }
  return {
    ok: false,
    requestId,
    error,
  };
}

export function sendSuccess(res, data, status = 200, meta = undefined) {
  const requestId = res.req?.requestId || `req_${crypto.randomUUID()}`;
  return res.status(status).json(buildSuccessEnvelope(data, requestId, meta));
}

export function sendError(res, code, message, details = undefined) {
  const safeCode = ERROR_HTTP_STATUS[code] ? code : "INTERNAL_ERROR";
  const status = ERROR_HTTP_STATUS[safeCode];
  const requestId = res.req?.requestId || `req_${crypto.randomUUID()}`;
  return res.status(status).json(buildErrorEnvelope(safeCode, message, requestId, details));
}

export function errorHandler(err, req, res, _next) {
  if (res.headersSent) return;
  const requestId = req?.requestId || `req_${crypto.randomUUID()}`;
  if (err instanceof AppError) {
    return res
      .status(err.status)
      .json(buildErrorEnvelope(err.code, err.message, requestId, err.details));
  }
  return res
    .status(500)
    .json(
      buildErrorEnvelope(
        "INTERNAL_ERROR",
        err?.message || "An unexpected server error occurred.",
        requestId,
      ),
    );
}
