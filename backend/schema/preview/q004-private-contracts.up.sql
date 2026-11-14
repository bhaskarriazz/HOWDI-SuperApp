-- Reviewed Q004 isolated recovery-only additive compatibility changes.
-- Retains historical UUID notification IDs, BIGINT messages/tickets and membership data.
BEGIN;
DO $$ BEGIN
 IF current_database()<>'howdi_b0_preview' OR current_user<>'howdi_b0_dba' THEN RAISE EXCEPTION 'Approved preview owner required'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='howdi_b0_runtime' AND (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication)) THEN RAISE EXCEPTION 'Unsafe runtime'; END IF;
END $$;
ALTER TABLE user_notifications ADD COLUMN IF NOT EXISTS action_url VARCHAR(500);
ALTER TABLE user_notifications ADD COLUMN IF NOT EXISTS action_label VARCHAR(120);
ALTER TABLE user_notifications ADD COLUMN IF NOT EXISTS action_target VARCHAR(500);
ALTER TABLE support_tickets ADD COLUMN IF NOT EXISTS ticket_code VARCHAR(40);
ALTER TABLE support_tickets ADD COLUMN IF NOT EXISTS category VARCHAR(80);
ALTER TABLE support_tickets ADD COLUMN IF NOT EXISTS message TEXT;
UPDATE support_tickets SET ticket_code=ticket_number WHERE ticket_code IS NULL;
UPDATE support_tickets SET message=description WHERE message IS NULL;
UPDATE support_tickets t SET category=c.category_code FROM support_ticket_categories c WHERE c.id=t.category_id AND t.category IS NULL;
ALTER TABLE support_tickets ADD CONSTRAINT q004_ticket_code_alias_chk CHECK(ticket_code IS NULL OR ticket_code=ticket_number);
ALTER TABLE support_tickets ADD CONSTRAINT q004_ticket_message_alias_chk CHECK(message IS NULL OR message=description);
GRANT SELECT ON user_notifications,user_messages,customer_notifications,support_tickets,support_ticket_messages,membership_plans,user_subscriptions TO howdi_b0_runtime;
GRANT SELECT(id,category_code,name,sort_order,is_active) ON support_ticket_categories TO howdi_b0_runtime;
GRANT INSERT(user_id,subject,title,message,message_type,icon,recipient,direction,is_read,status) ON user_messages TO howdi_b0_runtime;
GRANT UPDATE(is_read,customer_last_read_at,updated_at) ON user_messages TO howdi_b0_runtime;
GRANT DELETE ON user_messages TO howdi_b0_runtime;
GRANT UPDATE(is_read,read_at) ON user_notifications,customer_notifications TO howdi_b0_runtime;
GRANT INSERT(ticket_number,ticket_code,user_id,category_id,category,subject,description,message,priority,status) ON support_tickets TO howdi_b0_runtime;
GRANT UPDATE(status,updated_at) ON support_tickets TO howdi_b0_runtime;
GRANT INSERT(ticket_id,user_id,sender_type,message) ON support_ticket_messages TO howdi_b0_runtime;
GRANT USAGE ON SEQUENCE user_messages_id_seq,support_tickets_id_seq,support_ticket_messages_id_seq TO howdi_b0_runtime;
-- No subscription INSERT/UPDATE, organisation membership, staff or HPay grants.
COMMIT;
