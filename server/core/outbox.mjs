import { createEventEnvelope } from "./events.mjs";

/**
 * Builds standard common audit metadata for INSERT/UPDATE statements.
 */
export function buildAuditFields({ actorUserId = "system", requestId = null } = {}) {
  const actor = String(actorUserId || "system").trim() || "system";
  return {
    created_by: actor,
    updated_by: actor,
    updated_at: new Date().toISOString(),
    request_id: requestId,
  };
}

/**
 * Writes a durable outgoing event into `outbox_events` inside the caller's
 * active SQL transaction so business changes and events commit atomically.
 */
export async function enqueueOutboxEvent(client, options) {
  const envelope = createEventEnvelope(options);
  const { entityType = null } = options;

  const result = await client.query(
    `INSERT INTO outbox_events (
       event_id, event_type, event_version, source_domain,
       entity_type, entity_id, request_id, actor_user_id, actor_role,
       payload, status, occurred_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,'Pending',$11)
     ON CONFLICT (event_id) DO NOTHING
     RETURNING event_id, event_type, status, occurred_at`,
    [
      envelope.eventId,
      envelope.eventType,
      envelope.version,
      envelope.source,
      entityType,
      envelope.entityId || null,
      envelope.requestId || null,
      envelope.actor?.userId || null,
      envelope.actor?.role || null,
      JSON.stringify(envelope.payload || {}),
      envelope.occurredAt,
    ],
  );

  return { envelope, inserted: result.rowCount > 0 };
}

/**
 * Records an incoming event idempotently in `inbox_events`.
 * Returns `{ duplicate: true }` if this consumer already processed `eventId`.
 */
export async function recordInboxEvent(
  client,
  { eventId, consumerModule, eventType, status = "Processed", errorMessage = null },
) {
  if (!eventId || !consumerModule || !eventType) {
    throw new Error("eventId, consumerModule, and eventType are required.");
  }

  const result = await client.query(
    `INSERT INTO inbox_events (event_id, consumer_module, event_type, status, processed_at, error_message)
     VALUES ($1,$2,$3,$4,NOW(),$5)
     ON CONFLICT (event_id, consumer_module) DO NOTHING
     RETURNING event_id, consumer_module, status`,
    [eventId, consumerModule, eventType, status, errorMessage],
  );

  return {
    duplicate: result.rowCount === 0,
    record: result.rows[0] || null,
  };
}

/**
 * Appends a structured record to `audit_logs`.
 */
export async function recordAuditLog(
  client,
  {
    requestId = null,
    actorUserId = null,
    actorRole,
    branchId = null,
    departmentId = null,
    entityType,
    entityId,
    action,
    metadata = {},
  },
) {
  if (!actorRole || !entityType || !entityId || !action) {
    throw new Error("actorRole, entityType, entityId, and action are required for audit logs.");
  }

  const result = await client.query(
    `INSERT INTO audit_logs (
       request_id, actor_user_id, actor_role, branch_id, department_id,
       entity_type, entity_id, action, metadata
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)
     RETURNING id, request_id, entity_type, entity_id, action, logged_at`,
    [
      requestId,
      actorUserId,
      actorRole,
      branchId,
      departmentId,
      entityType,
      entityId,
      action,
      JSON.stringify(metadata || {}),
    ],
  );

  return result.rows[0];
}
