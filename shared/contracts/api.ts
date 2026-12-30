/**
 * Frozen API v1 Response & Error Contract.
 * Shared across frontend clients and the Express modular monolith.
 * Existing `/api/*` endpoints remain backward compatible; all new `/api/v1/*`
 * routes MUST use these envelopes.
 */

export const API_VERSION = "1.0.0" as const;
export const API_V1_PREFIX = "/api/v1" as const;

export const API_ERROR_CODES = [
  "VALIDATION_ERROR",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "UNPROCESSABLE_ENTITY",
  "RATE_LIMITED",
  "INTERNAL_ERROR",
  "SERVICE_UNAVAILABLE",
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export const ERROR_HTTP_STATUS: Record<ApiErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  UNPROCESSABLE_ENTITY: 422,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
};

export interface ApiErrorBody {
  code: ApiErrorCode;
  message: string;
  details?: Record<string, unknown> | readonly unknown[];
}

export interface ApiPaginationMeta {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface ApiMeta {
  apiVersion?: string;
  timestamp?: string;
  pagination?: ApiPaginationMeta;
  [key: string]: unknown;
}

export interface ApiSuccessResponse<TData = unknown> {
  ok: true;
  requestId: string;
  data: TData;
  meta?: ApiMeta;
}

export interface ApiErrorResponse {
  ok: false;
  requestId: string;
  error: ApiErrorBody;
}

export type ApiResponse<TData = unknown> = ApiSuccessResponse<TData> | ApiErrorResponse;
