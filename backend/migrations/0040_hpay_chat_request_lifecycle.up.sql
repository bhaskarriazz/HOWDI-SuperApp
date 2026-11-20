-- Connect P0: conversation-bound HPay request records. This does not move funds.
-- Apply through the normal migration owner path; do not run as part of this source task.
BEGIN;

ALTER TABLE hpay_payment_requests
  ADD COLUMN IF NOT EXISTS amount_minor BIGINT,
  ADD COLUMN IF NOT EXISTS conversation_id BIGINT REFERENCES howdi_connect_conversations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS conversation_message_id BIGINT REFERENCES howdi_connect_messages(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS client_operation_id VARCHAR(128),
  ADD COLUMN IF NOT EXISTS operation_sha256 CHAR(64);

UPDATE hpay_payment_requests
   SET amount_minor=ROUND(amount*100)::BIGINT
 WHERE amount_minor IS NULL;

ALTER TABLE hpay_payment_requests ALTER COLUMN amount_minor SET NOT NULL;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='hpay_payment_requests_amount_minor_positive' AND conrelid='hpay_payment_requests'::regclass) THEN
    ALTER TABLE hpay_payment_requests ADD CONSTRAINT hpay_payment_requests_amount_minor_positive CHECK (amount_minor>0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='hpay_payment_requests_operation_pair' AND conrelid='hpay_payment_requests'::regclass) THEN
    ALTER TABLE hpay_payment_requests ADD CONSTRAINT hpay_payment_requests_operation_pair CHECK (
      (client_operation_id IS NULL AND operation_sha256 IS NULL AND conversation_id IS NULL)
      OR
      (client_operation_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$' AND operation_sha256 ~ '^[0-9a-f]{64}$' AND conversation_id IS NOT NULL)
    );
  END IF;
END $$;

CREATE UNIQUE INDEX hpay_payment_requests_chat_operation_uq
  ON hpay_payment_requests(requester_account_id,client_operation_id)
  WHERE client_operation_id IS NOT NULL;
CREATE INDEX hpay_payment_requests_conversation_idx
  ON hpay_payment_requests(conversation_id,created_at DESC)
  WHERE conversation_id IS NOT NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='howdi_b0_runtime') THEN
    GRANT SELECT (amount_minor,conversation_id,conversation_message_id,client_operation_id,operation_sha256)
      ON TABLE hpay_payment_requests TO howdi_b0_runtime;
    GRANT INSERT (amount_minor,conversation_id,conversation_message_id,client_operation_id,operation_sha256)
      ON TABLE hpay_payment_requests TO howdi_b0_runtime;
    GRANT UPDATE (conversation_message_id) ON TABLE hpay_payment_requests TO howdi_b0_runtime;
  END IF;
END $$;

COMMIT;
