import { API_BASE_URL, REQUEST_TIMEOUT_MS } from "./config.mjs";

/**
 * Reusable HTTP client for HMS API automation tests.
 * Measures response time and safely parses JSON or text responses.
 */
export async function apiRequest(path, options = {}) {
  const url = `${API_BASE_URL}${path}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs || REQUEST_TIMEOUT_MS);

  const headers = {
    ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
    ...(options.headers || {}),
  };

  const start = performance.now();
  try {
    const res = await fetch(url, {
      method: options.method || "GET",
      headers,
      body: options.rawBody !== undefined
        ? options.rawBody
        : options.body !== undefined
          ? JSON.stringify(options.body)
          : undefined,
      signal: controller.signal,
    });
    const durationMs = Math.round((performance.now() - start) * 100) / 100;
    const contentType = res.headers.get("content-type") || "";
    const text = await res.text();
    let json = null;
    if (contentType.includes("application/json") && text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }
    return { status: res.status, headers: res.headers, contentType, text, json, durationMs };
  } finally {
    clearTimeout(timer);
  }
}
