-- Guarded rollback: do not erase chat-bound request history after it has been used.
BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM hpay_payment_requests WHERE conversation_id IS NOT NULL OR client_operation_id IS NOT NULL) THEN
    RAISE EXCEPTION '0040 rollback blocked: chat-bound payment request records exist';
  END IF;
END $$;

DROP INDEX IF EXISTS hpay_payment_requests_chat_operation_uq;
DROP INDEX IF EXISTS hpay_payment_requests_conversation_idx;
ALTER TABLE hpay_payment_requests DROP CONSTRAINT IF EXISTS hpay_payment_requests_operation_pair;
ALTER TABLE hpay_payment_requests DROP CONSTRAINT IF EXISTS hpay_payment_requests_amount_minor_positive;
ALTER TABLE hpay_payment_requests
  DROP COLUMN IF EXISTS conversation_message_id,
  DROP COLUMN IF EXISTS conversation_id,
  DROP COLUMN IF EXISTS client_operation_id,
  DROP COLUMN IF EXISTS operation_sha256,
  DROP COLUMN IF EXISTS amount_minor;

COMMIT;
