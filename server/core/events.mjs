import crypto from "node:crypto";

export const EVENT_ENVELOPE_VERSION = "1.0";
export const VALID_SOURCES = new Set(["D1", "D2", "D3", "D4", "D5", "system"]);

/**
 * Wraps any domain event payload in the frozen Event Envelope v1.0 schema.
 */
export function createEventEnvelope({
  eventType,
  source = "system",
  entityId = undefined,
  requestId = undefined,
  actor = undefined,
  payload = {},
}) {
  if (!eventType || typeof eventType !== "string") {
    throw new Error("eventType is required and must be a non-empty string.");
  }
  if (!VALID_SOURCES.has(source)) {
    throw new Error(`Invalid event source "${source}". Expected D1-D5 or "system".`);
  }
  return {
    eventId: `evt_${crypto.randomUUID()}`,
    eventType,
    version: EVENT_ENVELOPE_VERSION,
    occurredAt: new Date().toISOString(),
    source,
    ...(entityId !== undefined ? { entityId } : {}),
    ...(requestId !== undefined ? { requestId } : {}),
    ...(actor !== undefined ? { actor } : {}),
    payload: payload && typeof payload === "object" ? payload : { value: payload },
  };
}
