-- 010_d1_06_hr_notifications_prerequisites.sql
-- Adds prerequisite evidence fields to hr_onboarding_checklists
-- and a durable hr_email_notifications table for candidate step emails.
-- Safe & idempotent.

ALTER TABLE hr_onboarding_checklists
  ADD COLUMN IF NOT EXISTS evidence_note TEXT,
  ADD COLUMN IF NOT EXISTS evidence_ref TEXT,
  ADD COLUMN IF NOT EXISTS verified_by TEXT,
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS hr_email_notifications (
  id TEXT PRIMARY KEY,
  recipient_email TEXT NOT NULL,
  recipient_name TEXT,
  stage TEXT NOT NULL
    CHECK (stage IN ('applicant_added', 'interview_scheduled', 'offer_created', 'hire_approved_credentials', 'checklist_updated')),
  entity_id TEXT,
  subject TEXT NOT NULL,
  body_text TEXT NOT NULL,
  delivery_status TEXT NOT NULL DEFAULT 'Queued'
    CHECK (delivery_status IN ('Sent', 'Queued', 'Failed')),
  provider TEXT NOT NULL DEFAULT 'log',
  provider_message_id TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hr_email_notif_recipient ON hr_email_notifications (recipient_email, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_hr_email_notif_stage ON hr_email_notifications (stage, delivery_status);
