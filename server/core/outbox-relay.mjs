import { EVENT_ENVELOPE_VERSION } from "./events.mjs";

const MAX_ATTEMPTS = 5;

/**
 * Claims and publishes up to `limit` Pending/retryable rows from `outbox_events`.
 * Uses `FOR UPDATE SKIP LOCKED` so multiple workers never double-publish.
 */
export async function runOutboxRelayOnce(pool, { onEvent = async () => {}, limit = 20 } = {}) {
  const client = await pool.connect();
  let published = 0;
  let failed = 0;
  let deadLettered = 0;

  try {
    await client.query("BEGIN");
    const claimed = await client.query(
      `SELECT id, event_id, event_type, event_version, source_domain,
              entity_type, entity_id, request_id, actor_user_id, actor_role,
              payload, attempts, occurred_at
       FROM outbox_events
       WHERE status = 'Pending'
         AND (next_retry_at IS NULL OR next_retry_at <= NOW())
       ORDER BY occurred_at ASC
       LIMIT $1
       FOR UPDATE SKIP LOCKED`,
      [limit],
    );

    for (const row of claimed.rows) {
      const envelope = {
        eventId: row.event_id,
        eventType: row.event_type,
        version: row.event_version || EVENT_ENVELOPE_VERSION,
        occurredAt: new Date(row.occurred_at).toISOString(),
        source: row.source_domain,
        ...(row.entity_id ? { entityId: row.entity_id } : {}),
        ...(row.request_id ? { requestId: row.request_id } : {}),
        ...(row.actor_role
          ? { actor: { userId: row.actor_user_id || undefined, role: row.actor_role } }
          : {}),
        payload: row.payload || {},
      };

      try {
        await onEvent(envelope);
        await client.query(
          `UPDATE outbox_events
           SET status = 'Published', published_at = NOW(), last_error = NULL
           WHERE id = $1`,
          [row.id],
        );
        published++;
      } catch (err) {
        const nextAttempts = Number(row.attempts || 0) + 1;
        const nextStatus = nextAttempts >= MAX_ATTEMPTS ? "DeadLetter" : "Pending";
        const backoffSeconds = Math.min(300, Math.pow(2, nextAttempts) * 5);
        await client.query(
          `UPDATE outbox_events
           SET status = $1,
               attempts = $2,
               last_error = $3,
               next_retry_at = CASE WHEN $1 = 'Pending' THEN NOW() + ($4 || ' seconds')::interval ELSE NULL END
           WHERE id = $5`,
          [nextStatus, nextAttempts, String(err?.message || err), String(backoffSeconds), row.id],
        );
        if (nextStatus === "DeadLetter") deadLettered++;
        else failed++;
      }
    }

    await client.query("COMMIT");
    return { claimed: claimed.rowCount, published, failed, deadLettered };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Starts a non-blocking periodic relay timer for long-running Node servers.
 */
export function startOutboxRelay(pool, { intervalMs = 15_000, onEvent } = {}) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await runOutboxRelayOnce(pool, { onEvent });
    } catch {
      // Relay errors are retried on the next tick.
    } finally {
      running = false;
    }
  }, intervalMs);
  timer.unref?.();
  return () => clearInterval(timer);
}
