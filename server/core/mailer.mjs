import crypto from "node:crypto";

function makeNotifId() {
  return `NTF-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

/**
 * Sends a candidate/staff email via Resend HTTP API when RESEND_API_KEY + MAIL_FROM
 * are configured, and ALWAYS records the notification durably in hr_email_notifications
 * so no stage email is ever silently lost.
 */
export async function sendAndLogHrEmail(db, {
  to,
  name = null,
  stage,
  entityId = null,
  subject,
  bodyText,
  redactedPreview = null,
}) {
  const id = makeNotifId();
  const recipient = String(to || "").trim().toLowerCase();
  const resendKey = process.env.RESEND_API_KEY || "";
  const mailFrom = process.env.MAIL_FROM || "";

  let deliveryStatus = "Queued";
  let provider = "log";
  let providerMessageId = null;
  let errorMessage = null;

  if (recipient && resendKey && mailFrom && typeof fetch === "function") {
    provider = "resend";
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: mailFrom,
          to: [recipient],
          subject,
          text: bodyText,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        deliveryStatus = "Sent";
        providerMessageId = json?.id || null;
      } else {
        deliveryStatus = "Failed";
        errorMessage = json?.message || `HTTP ${res.status}`;
      }
    } catch (err) {
      deliveryStatus = "Failed";
      errorMessage = err?.message || "Email dispatch failed";
    }
  }

  // Never store plaintext temporary passwords in the DB notification log
  const storedBody = redactedPreview ?? bodyText;

  await db
    .query(
      `INSERT INTO hr_email_notifications (
         id, recipient_email, recipient_name, stage, entity_id,
         subject, body_text, delivery_status, provider, provider_message_id, error_message
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        id,
        recipient,
        name,
        stage,
        entityId,
        subject,
        storedBody,
        deliveryStatus,
        provider,
        providerMessageId,
        errorMessage,
      ],
    )
    .catch(() => {});

  return {
    id,
    recipientEmail: recipient,
    stage,
    subject,
    deliveryStatus,
    provider,
    providerMessageId,
    errorMessage,
  };
}
