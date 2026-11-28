-- FIN-CTRL-02 runtime persistence proposal — REVIEW ONLY; NOT A MIGRATION TO EXECUTE.
-- No database target, owner sign-off, runtime-role identity, or Admin MFA #140 acceptance is present.
-- The file is intentionally outside backend/migrations and is never loaded by server.js.
-- Database owner must review each prerequisite, create/assign a dedicated non-login owner role,
-- identify the exact restricted app role, and issue separate execution authorization before use.
--
-- Required owner role: howdi_finance_owner (NOLOGIN, NOSUPERUSER, NOBYPASSRLS, not a member of runtime role).
-- Required source tables: public.howdi_admin_sessions, public.howdi_staff, public.howdi_staff_grants
-- Required application grants: only after the existing runtime login is verified. Set the custom GUC
-- howdi.finance.runtime_role in an owner session to its exact role name for the guarded grant block.
-- No customer payments, coupon activation, ledger posting, gateway access, or payout tables are created.

BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('public.howdi_admin_sessions') IS NULL OR
     to_regclass('public.howdi_staff') IS NULL OR
     to_regclass('public.howdi_staff_grants') IS NULL THEN
    RAISE EXCEPTION 'FIN_CTRL_02_PREREQUISITE_ADMIN_TABLES_MISSING';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='howdi_finance_owner'
       AND rolcanlogin=false AND rolsuper=false AND rolbypassrls=false) THEN
    RAISE EXCEPTION 'FIN_CTRL_02_OWNER_ROLE_NOT_READY';
  END IF;
END;
$preflight$;

GRANT SELECT ON public.howdi_admin_sessions, public.howdi_staff, public.howdi_staff_grants TO howdi_finance_owner;
SET LOCAL ROLE howdi_finance_owner;
SET LOCAL search_path=pg_catalog;
CREATE SCHEMA howdi_finance AUTHORIZATION howdi_finance_owner;
REVOKE ALL ON SCHEMA howdi_finance FROM PUBLIC;

CREATE TABLE howdi_finance.drafts (
  public_ref text PRIMARY KEY CHECK (public_ref ~ '^(FPR|FCP)-[A-F0-9]{32}$'),
  kind text NOT NULL CHECK (kind IN ('pricing','coupon')),
  status text NOT NULL CHECK (status IN ('DRAFT','SUBMITTED_FOR_REVIEW','REVIEWED','CHANGES_REQUESTED','APPROVED_INACTIVE','REJECTED','PAUSED_INACTIVE')),
  activation_state text NOT NULL DEFAULT 'INACTIVE' CHECK (activation_state='INACTIVE'),
  version integer NOT NULL CHECK (version > 0),
  revision bigint NOT NULL CHECK (revision > 0),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload)='object'),
  payload_hash char(64) NOT NULL CHECK (payload_hash ~ '^[a-f0-9]{64}$'),
  maker_staff_id bigint NOT NULL,
  maker_session_id uuid NOT NULL,
  reviewer_staff_id bigint,
  reviewer_session_id uuid,
  approver_staff_id bigint,
  approver_session_id uuid,
  last_actor_staff_id bigint NOT NULL,
  last_actor_session_id uuid NOT NULL,
  prior_review jsonb,
  review_reason varchar(500),
  approval_reason varchar(500),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(public_ref,kind),
  CHECK ((kind='pricing' AND public_ref LIKE 'FPR-%') OR (kind='coupon' AND public_ref LIKE 'FCP-%')),
  CHECK (reviewer_staff_id IS NULL OR reviewer_staff_id<>maker_staff_id),
  CHECK (approver_staff_id IS NULL OR (approver_staff_id<>maker_staff_id AND approver_staff_id<>reviewer_staff_id)),
  CHECK (status NOT IN ('REVIEWED','CHANGES_REQUESTED','APPROVED_INACTIVE','REJECTED','PAUSED_INACTIVE') OR reviewer_staff_id IS NOT NULL),
  CHECK (status NOT IN ('APPROVED_INACTIVE','REJECTED','PAUSED_INACTIVE') OR approver_staff_id IS NOT NULL)
);
CREATE UNIQUE INDEX finance_pricing_code_uidx ON howdi_finance.drafts(upper(payload->>'code')) WHERE kind='pricing';
CREATE UNIQUE INDEX finance_coupon_code_uidx ON howdi_finance.drafts(upper(payload->>'code')) WHERE kind='coupon';
CREATE INDEX finance_drafts_list_idx ON howdi_finance.drafts(kind,created_at DESC,public_ref DESC);
CREATE INDEX finance_drafts_status_idx ON howdi_finance.drafts(kind,status,updated_at DESC);

CREATE TABLE howdi_finance.draft_versions (
  public_ref text NOT NULL REFERENCES howdi_finance.drafts(public_ref),
  kind text NOT NULL CHECK (kind IN ('pricing','coupon')),
  version integer NOT NULL CHECK (version > 0),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload)='object'),
  payload_hash char(64) NOT NULL CHECK (payload_hash ~ '^[a-f0-9]{64}$'),
  actor_staff_id bigint NOT NULL,
  actor_session_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('DRAFT_CREATED','DRAFT_UPDATED','DRAFT_RESUBMITTED')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(public_ref,version),
  FOREIGN KEY(public_ref,kind) REFERENCES howdi_finance.drafts(public_ref,kind) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE howdi_finance.audit_events (
  event_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  draft_ref text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('pricing','coupon')),
  event_type text NOT NULL CHECK (event_type IN ('DRAFT_CREATED','DRAFT_UPDATED','DRAFT_SUBMITTED','DRAFT_REVIEWED','DRAFT_CHANGES_REQUESTED','DRAFT_RESUBMITTED','DRAFT_APPROVED_INACTIVE','DRAFT_REJECTED','COUPON_PAUSED_INACTIVE')),
  from_status text,
  to_status text NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  actor_staff_id bigint NOT NULL,
  actor_session_id uuid NOT NULL,
  payload_hash char(64) NOT NULL CHECK (payload_hash ~ '^[a-f0-9]{64}$'),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata)='object'),
  idempotency_key_hash char(64) NOT NULL CHECK (idempotency_key_hash ~ '^[a-f0-9]{64}$'),
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY(draft_ref) REFERENCES howdi_finance.drafts(public_ref) ON DELETE RESTRICT
);
CREATE INDEX finance_audit_lookup_idx ON howdi_finance.audit_events(draft_ref,occurred_at,event_id);

CREATE TABLE howdi_finance.idempotency (
  actor_staff_id bigint NOT NULL,
  action text NOT NULL,
  key_hash char(64) NOT NULL CHECK (key_hash ~ '^[a-f0-9]{64}$'),
  payload_hash char(64) NOT NULL CHECK (payload_hash ~ '^[a-f0-9]{64}$'),
  response_status smallint,
  response_body jsonb,
  response_etag text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  completed_at timestamptz,
  PRIMARY KEY(actor_staff_id,action,key_hash),
  CHECK ((response_status IS NULL AND response_body IS NULL AND completed_at IS NULL) OR
         (response_status BETWEEN 200 AND 299 AND response_body IS NOT NULL AND jsonb_typeof(response_body)='object' AND completed_at IS NOT NULL))
);

-- Only this function derives staff authority for RLS. It accepts a verified session reference,
-- requires an active named staff account and a <=5-minute MFA step-up, and checks the exact
-- global grant on every call. It does not trust a role label or client-supplied staff id.
CREATE FUNCTION howdi_finance.authorized_staff(p_session_id uuid,p_action text)
RETURNS bigint LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path=pg_catalog
AS $function$
  SELECT s.staff_id
  FROM public.howdi_admin_sessions s
  JOIN public.howdi_staff st ON st.id=s.staff_id
  JOIN public.howdi_staff_grants g ON g.staff_id=s.staff_id
  WHERE s.id=p_session_id AND s.is_active=TRUE AND s.expires_at>clock_timestamp()
    AND s.auth_method='staff' AND s.mfa_verified_at<=clock_timestamp()
    AND s.mfa_verified_at>=clock_timestamp()-interval '5 minutes'
    AND st.status='active' AND g.action=p_action AND g.organization_id IS NULL AND g.revoked_at IS NULL
    AND p_action IN ('finance.pricing.read','finance.pricing.draft','finance.pricing.review','finance.pricing.approve',
      'finance.coupon.read','finance.coupon.create','finance.coupon.edit','finance.coupon.review','finance.coupon.approve','finance.coupon.pause')
  LIMIT 1
$function$;
REVOKE ALL ON FUNCTION howdi_finance.authorized_staff(uuid,text) FROM PUBLIC;

CREATE FUNCTION howdi_finance.current_actor(p_action text)
RETURNS bigint LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path=pg_catalog
AS $function$
DECLARE v_session text; v_action text; v_actor bigint;
BEGIN
  v_session := current_setting('howdi.finance.session_id',true);
  v_action := current_setting('howdi.finance.action',true);
  IF v_action IS DISTINCT FROM p_action OR v_session IS NULL OR v_session !~* '^[0-9a-f-]{36}$' THEN RETURN NULL; END IF;
  BEGIN
    v_actor := howdi_finance.authorized_staff(v_session::uuid,p_action);
  EXCEPTION WHEN invalid_text_representation THEN RETURN NULL;
  END;
  RETURN v_actor;
END
$function$;
REVOKE ALL ON FUNCTION howdi_finance.current_actor(text) FROM PUBLIC;

CREATE FUNCTION howdi_finance.assert_authorized_context(p_session_id uuid,p_action text)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog
AS $function$
DECLARE v_actor bigint;
BEGIN
  IF current_setting('howdi.finance.session_id',true) IS DISTINCT FROM p_session_id::text OR
     current_setting('howdi.finance.action',true) IS DISTINCT FROM p_action THEN
    RAISE EXCEPTION 'FINANCE_CONTEXT_MISMATCH' USING ERRCODE='42501';
  END IF;
  v_actor := howdi_finance.authorized_staff(p_session_id,p_action);
  IF v_actor IS NULL THEN RAISE EXCEPTION 'FINANCE_AUTHORIZATION_REQUIRED' USING ERRCODE='42501'; END IF;
  RETURN v_actor;
END
$function$;
REVOKE ALL ON FUNCTION howdi_finance.assert_authorized_context(uuid,text) FROM PUBLIC;

ALTER TABLE howdi_finance.drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_finance.drafts FORCE ROW LEVEL SECURITY;
ALTER TABLE howdi_finance.draft_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_finance.draft_versions FORCE ROW LEVEL SECURITY;
ALTER TABLE howdi_finance.audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_finance.audit_events FORCE ROW LEVEL SECURITY;
ALTER TABLE howdi_finance.idempotency ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_finance.idempotency FORCE ROW LEVEL SECURITY;

CREATE POLICY finance_drafts_select ON howdi_finance.drafts FOR SELECT USING (
  (kind='pricing' AND howdi_finance.current_actor('finance.pricing.read') IS NOT NULL) OR
  (kind='pricing' AND howdi_finance.current_actor('finance.pricing.draft') IS NOT NULL) OR
  (kind='pricing' AND howdi_finance.current_actor('finance.pricing.review') IS NOT NULL) OR
  (kind='pricing' AND howdi_finance.current_actor('finance.pricing.approve') IS NOT NULL) OR
  (kind='coupon' AND howdi_finance.current_actor('finance.coupon.read') IS NOT NULL) OR
  (kind='coupon' AND howdi_finance.current_actor('finance.coupon.create') IS NOT NULL) OR
  (kind='coupon' AND howdi_finance.current_actor('finance.coupon.edit') IS NOT NULL) OR
  (kind='coupon' AND howdi_finance.current_actor('finance.coupon.review') IS NOT NULL) OR
  (kind='coupon' AND howdi_finance.current_actor('finance.coupon.approve') IS NOT NULL) OR
  (kind='coupon' AND howdi_finance.current_actor('finance.coupon.pause') IS NOT NULL)
);
CREATE POLICY finance_drafts_insert ON howdi_finance.drafts FOR INSERT WITH CHECK (
  activation_state='INACTIVE' AND
  ((kind='pricing' AND howdi_finance.current_actor('finance.pricing.draft')=maker_staff_id AND last_actor_staff_id=maker_staff_id) OR
   (kind='coupon' AND howdi_finance.current_actor('finance.coupon.create')=maker_staff_id AND last_actor_staff_id=maker_staff_id))
);
CREATE POLICY finance_drafts_update ON howdi_finance.drafts FOR UPDATE
  USING (
    (kind='pricing' AND (howdi_finance.current_actor('finance.pricing.draft') IS NOT NULL OR howdi_finance.current_actor('finance.pricing.review') IS NOT NULL OR howdi_finance.current_actor('finance.pricing.approve') IS NOT NULL)) OR
    (kind='coupon' AND (howdi_finance.current_actor('finance.coupon.create') IS NOT NULL OR howdi_finance.current_actor('finance.coupon.edit') IS NOT NULL OR howdi_finance.current_actor('finance.coupon.review') IS NOT NULL OR howdi_finance.current_actor('finance.coupon.approve') IS NOT NULL OR howdi_finance.current_actor('finance.coupon.pause') IS NOT NULL))
  )
  WITH CHECK (
    activation_state='INACTIVE' AND
    ((kind='pricing' AND ((howdi_finance.current_actor('finance.pricing.draft')=last_actor_staff_id AND maker_staff_id=last_actor_staff_id) OR
      (howdi_finance.current_actor('finance.pricing.review')=last_actor_staff_id AND reviewer_staff_id=last_actor_staff_id AND maker_staff_id<>last_actor_staff_id) OR
      (howdi_finance.current_actor('finance.pricing.approve')=last_actor_staff_id AND approver_staff_id=last_actor_staff_id AND maker_staff_id<>last_actor_staff_id AND reviewer_staff_id<>last_actor_staff_id))) OR
     (kind='coupon' AND ((howdi_finance.current_actor('finance.coupon.create')=last_actor_staff_id AND maker_staff_id=last_actor_staff_id) OR (howdi_finance.current_actor('finance.coupon.edit')=last_actor_staff_id AND maker_staff_id=last_actor_staff_id) OR
      (howdi_finance.current_actor('finance.coupon.review')=last_actor_staff_id AND reviewer_staff_id=last_actor_staff_id AND maker_staff_id<>last_actor_staff_id) OR
      (howdi_finance.current_actor('finance.coupon.approve')=last_actor_staff_id AND approver_staff_id=last_actor_staff_id AND maker_staff_id<>last_actor_staff_id AND reviewer_staff_id<>last_actor_staff_id) OR
      (howdi_finance.current_actor('finance.coupon.pause')=last_actor_staff_id AND status='PAUSED_INACTIVE'))))
  );
CREATE POLICY finance_versions_select ON howdi_finance.draft_versions FOR SELECT USING (
  (kind='pricing' AND (howdi_finance.current_actor('finance.pricing.read') IS NOT NULL OR howdi_finance.current_actor('finance.pricing.draft') IS NOT NULL OR howdi_finance.current_actor('finance.pricing.review') IS NOT NULL OR howdi_finance.current_actor('finance.pricing.approve') IS NOT NULL)) OR
  (kind='coupon' AND (howdi_finance.current_actor('finance.coupon.read') IS NOT NULL OR howdi_finance.current_actor('finance.coupon.create') IS NOT NULL OR howdi_finance.current_actor('finance.coupon.edit') IS NOT NULL OR howdi_finance.current_actor('finance.coupon.review') IS NOT NULL OR howdi_finance.current_actor('finance.coupon.approve') IS NOT NULL OR howdi_finance.current_actor('finance.coupon.pause') IS NOT NULL))
);
CREATE POLICY finance_versions_insert ON howdi_finance.draft_versions FOR INSERT WITH CHECK (
  (kind='pricing' AND howdi_finance.current_actor('finance.pricing.draft')=actor_staff_id) OR
  (kind='coupon' AND (howdi_finance.current_actor('finance.coupon.create')=actor_staff_id OR howdi_finance.current_actor('finance.coupon.edit')=actor_staff_id))
);
CREATE POLICY finance_audit_select ON howdi_finance.audit_events FOR SELECT USING (
  (kind='pricing' AND howdi_finance.current_actor('finance.pricing.read') IS NOT NULL) OR
  (kind='coupon' AND howdi_finance.current_actor('finance.coupon.read') IS NOT NULL)
);
CREATE POLICY finance_audit_insert ON howdi_finance.audit_events FOR INSERT WITH CHECK (
  (kind='pricing' AND (howdi_finance.current_actor('finance.pricing.draft')=actor_staff_id OR howdi_finance.current_actor('finance.pricing.review')=actor_staff_id OR howdi_finance.current_actor('finance.pricing.approve')=actor_staff_id)) OR
  (kind='coupon' AND (howdi_finance.current_actor('finance.coupon.create')=actor_staff_id OR howdi_finance.current_actor('finance.coupon.edit')=actor_staff_id OR howdi_finance.current_actor('finance.coupon.review')=actor_staff_id OR howdi_finance.current_actor('finance.coupon.approve')=actor_staff_id OR howdi_finance.current_actor('finance.coupon.pause')=actor_staff_id))
);
CREATE POLICY finance_idempotency_actor ON howdi_finance.idempotency FOR ALL USING (
  actor_staff_id=howdi_finance.current_actor(action)
) WITH CHECK (
  actor_staff_id=howdi_finance.current_actor(action)
);

-- Database-level transition guard: direct table access cannot skip maker/checker
-- sequencing even if the application role is compromised. This remains review-only.
CREATE FUNCTION howdi_finance.enforce_draft_transition()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog
AS $function$
DECLARE v_action text; v_session text; v_actor bigint; v_maker_action boolean;
BEGIN
  v_action:=current_setting('howdi.finance.action',true); v_session:=current_setting('howdi.finance.session_id',true);
  IF v_session IS NULL OR v_session !~* '^[0-9a-f-]{36}$' THEN RAISE EXCEPTION 'FINANCE_CONTEXT_REQUIRED' USING ERRCODE='42501'; END IF;
  v_actor:=howdi_finance.authorized_staff(v_session::uuid,v_action);
  IF v_actor IS NULL OR NEW.activation_state IS DISTINCT FROM 'INACTIVE' OR NEW.last_actor_staff_id IS DISTINCT FROM v_actor OR NEW.last_actor_session_id IS DISTINCT FROM v_session::uuid THEN
    RAISE EXCEPTION 'FINANCE_DRAFT_ACTOR_OR_ACTIVATION_INVALID' USING ERRCODE='42501';
  END IF;
  v_maker_action:=(NEW.kind='pricing' AND v_action='finance.pricing.draft') OR (NEW.kind='coupon' AND v_action IN ('finance.coupon.create','finance.coupon.edit'));
  IF TG_OP='INSERT' THEN
    IF NOT v_maker_action OR NEW.status<>'DRAFT' OR NEW.version<>1 OR NEW.revision<>1 OR NEW.maker_staff_id IS DISTINCT FROM v_actor OR NEW.maker_session_id IS DISTINCT FROM v_session::uuid OR NEW.reviewer_staff_id IS NOT NULL OR NEW.approver_staff_id IS NOT NULL THEN
      RAISE EXCEPTION 'FINANCE_DRAFT_CREATE_INVALID' USING ERRCODE='42501';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.public_ref IS DISTINCT FROM OLD.public_ref OR NEW.kind IS DISTINCT FROM OLD.kind OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.revision<>OLD.revision+1 THEN
    RAISE EXCEPTION 'FINANCE_DRAFT_IMMUTABLE_FIELD_CHANGED' USING ERRCODE='42501';
  END IF;
  IF OLD.status='DRAFT' AND NEW.status='DRAFT' THEN
    IF NOT v_maker_action OR v_actor IS DISTINCT FROM OLD.maker_staff_id OR NEW.maker_session_id IS DISTINCT FROM OLD.maker_session_id OR NEW.version<>OLD.version+1 OR NEW.reviewer_staff_id IS NOT NULL OR NEW.approver_staff_id IS NOT NULL THEN RAISE EXCEPTION 'FINANCE_DRAFT_EDIT_INVALID' USING ERRCODE='42501'; END IF;
  ELSIF OLD.status='DRAFT' AND NEW.status='SUBMITTED_FOR_REVIEW' THEN
    IF NOT v_maker_action OR v_actor IS DISTINCT FROM OLD.maker_staff_id OR NEW.maker_session_id IS DISTINCT FROM OLD.maker_session_id OR NEW.version<>OLD.version OR NEW.reviewer_staff_id IS NOT NULL OR NEW.approver_staff_id IS NOT NULL THEN RAISE EXCEPTION 'FINANCE_DRAFT_SUBMIT_INVALID' USING ERRCODE='42501'; END IF;
  ELSIF OLD.status='CHANGES_REQUESTED' AND NEW.status='SUBMITTED_FOR_REVIEW' THEN
    IF NOT v_maker_action OR v_actor IS DISTINCT FROM OLD.maker_staff_id OR NEW.maker_session_id IS DISTINCT FROM OLD.maker_session_id OR NEW.version<>OLD.version+1 OR NEW.reviewer_staff_id IS NOT NULL OR NEW.approver_staff_id IS NOT NULL OR NEW.prior_review IS NULL THEN RAISE EXCEPTION 'FINANCE_DRAFT_RESUBMIT_INVALID' USING ERRCODE='42501'; END IF;
  ELSIF OLD.status='SUBMITTED_FOR_REVIEW' AND NEW.status IN ('REVIEWED','CHANGES_REQUESTED') THEN
    IF NOT ((OLD.kind='pricing' AND v_action='finance.pricing.review') OR (OLD.kind='coupon' AND v_action='finance.coupon.review')) OR v_actor=OLD.maker_staff_id OR NEW.reviewer_staff_id IS DISTINCT FROM v_actor OR NEW.reviewer_session_id IS DISTINCT FROM v_session::uuid OR NEW.approver_staff_id IS NOT NULL OR NEW.version<>OLD.version THEN RAISE EXCEPTION 'FINANCE_REVIEW_INVALID' USING ERRCODE='42501'; END IF;
  ELSIF OLD.status='REVIEWED' AND NEW.status IN ('APPROVED_INACTIVE','REJECTED') THEN
    IF NOT ((OLD.kind='pricing' AND v_action='finance.pricing.approve') OR (OLD.kind='coupon' AND v_action='finance.coupon.approve')) OR v_actor IN (OLD.maker_staff_id,OLD.reviewer_staff_id) OR NEW.approver_staff_id IS DISTINCT FROM v_actor OR NEW.approver_session_id IS DISTINCT FROM v_session::uuid OR NEW.version<>OLD.version THEN RAISE EXCEPTION 'FINANCE_APPROVAL_INVALID' USING ERRCODE='42501'; END IF;
  ELSIF OLD.kind='coupon' AND OLD.status='APPROVED_INACTIVE' AND NEW.status='PAUSED_INACTIVE' THEN
    IF v_action<>'finance.coupon.pause' OR NEW.version<>OLD.version OR NEW.maker_staff_id IS DISTINCT FROM OLD.maker_staff_id OR NEW.reviewer_staff_id IS DISTINCT FROM OLD.reviewer_staff_id OR NEW.approver_staff_id IS DISTINCT FROM OLD.approver_staff_id THEN RAISE EXCEPTION 'FINANCE_PAUSE_INVALID' USING ERRCODE='42501'; END IF;
  ELSE RAISE EXCEPTION 'FINANCE_TRANSITION_NOT_ALLOWED' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION howdi_finance.enforce_draft_transition() FROM PUBLIC;
CREATE TRIGGER finance_draft_transition_guard BEFORE INSERT OR UPDATE ON howdi_finance.drafts FOR EACH ROW EXECUTE FUNCTION howdi_finance.enforce_draft_transition();

CREATE FUNCTION howdi_finance.reject_immutable_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog
AS $function$
BEGIN RAISE EXCEPTION 'FINANCE_EVIDENCE_IS_APPEND_ONLY' USING ERRCODE='42501'; END
$function$;
REVOKE ALL ON FUNCTION howdi_finance.reject_immutable_change() FROM PUBLIC;
CREATE TRIGGER finance_versions_append_only BEFORE UPDATE OR DELETE ON howdi_finance.draft_versions FOR EACH ROW EXECUTE FUNCTION howdi_finance.reject_immutable_change();
CREATE TRIGGER finance_audit_append_only BEFORE UPDATE OR DELETE ON howdi_finance.audit_events FOR EACH ROW EXECUTE FUNCTION howdi_finance.reject_immutable_change();

CREATE FUNCTION howdi_finance.validate_version_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog
AS $function$
DECLARE d record; v_actor bigint; v_session text;
BEGIN
  v_session:=current_setting('howdi.finance.session_id',true); v_actor:=howdi_finance.authorized_staff(v_session::uuid,current_setting('howdi.finance.action',true));
  SELECT * INTO d FROM howdi_finance.drafts WHERE public_ref=NEW.public_ref AND kind=NEW.kind;
  IF v_actor IS NULL OR d.public_ref IS NULL OR NEW.actor_staff_id IS DISTINCT FROM v_actor OR NEW.actor_session_id IS DISTINCT FROM v_session::uuid OR NEW.version IS DISTINCT FROM d.version OR NEW.payload IS DISTINCT FROM d.payload OR NEW.payload_hash IS DISTINCT FROM d.payload_hash OR
     NEW.event_type NOT IN ('DRAFT_CREATED','DRAFT_UPDATED','DRAFT_RESUBMITTED') OR (NEW.event_type='DRAFT_CREATED' AND (d.version<>1 OR d.status<>'DRAFT')) OR (NEW.event_type='DRAFT_UPDATED' AND d.status<>'DRAFT') OR (NEW.event_type='DRAFT_RESUBMITTED' AND d.status<>'SUBMITTED_FOR_REVIEW') THEN
    RAISE EXCEPTION 'FINANCE_VERSION_RECORD_INVALID' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION howdi_finance.validate_version_insert() FROM PUBLIC;
CREATE TRIGGER finance_version_insert_guard BEFORE INSERT ON howdi_finance.draft_versions FOR EACH ROW EXECUTE FUNCTION howdi_finance.validate_version_insert();

CREATE FUNCTION howdi_finance.validate_audit_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog
AS $function$
DECLARE d record; v_actor bigint; v_session text; v_key text; v_expected text; v_from text;
BEGIN
  v_session:=current_setting('howdi.finance.session_id',true); v_key:=current_setting('howdi.finance.idempotency_key_hash',true);
  v_actor:=howdi_finance.authorized_staff(v_session::uuid,current_setting('howdi.finance.action',true));
  SELECT * INTO d FROM howdi_finance.drafts WHERE public_ref=NEW.draft_ref AND kind=NEW.kind;
  v_expected:=CASE NEW.event_type WHEN 'DRAFT_CREATED' THEN 'DRAFT' WHEN 'DRAFT_UPDATED' THEN 'DRAFT' WHEN 'DRAFT_SUBMITTED' THEN 'SUBMITTED_FOR_REVIEW' WHEN 'DRAFT_REVIEWED' THEN 'REVIEWED' WHEN 'DRAFT_CHANGES_REQUESTED' THEN 'CHANGES_REQUESTED' WHEN 'DRAFT_RESUBMITTED' THEN 'SUBMITTED_FOR_REVIEW' WHEN 'DRAFT_APPROVED_INACTIVE' THEN 'APPROVED_INACTIVE' WHEN 'DRAFT_REJECTED' THEN 'REJECTED' WHEN 'COUPON_PAUSED_INACTIVE' THEN 'PAUSED_INACTIVE' END;
  v_from:=CASE NEW.event_type WHEN 'DRAFT_CREATED' THEN NULL WHEN 'DRAFT_UPDATED' THEN 'DRAFT' WHEN 'DRAFT_SUBMITTED' THEN 'DRAFT' WHEN 'DRAFT_REVIEWED' THEN 'SUBMITTED_FOR_REVIEW' WHEN 'DRAFT_CHANGES_REQUESTED' THEN 'SUBMITTED_FOR_REVIEW' WHEN 'DRAFT_RESUBMITTED' THEN 'CHANGES_REQUESTED' WHEN 'DRAFT_APPROVED_INACTIVE' THEN 'REVIEWED' WHEN 'DRAFT_REJECTED' THEN 'REVIEWED' WHEN 'COUPON_PAUSED_INACTIVE' THEN 'APPROVED_INACTIVE' END;
  IF v_actor IS NULL OR v_key IS NULL OR v_key !~ '^[a-f0-9]{64}$' OR d.public_ref IS NULL OR NEW.actor_staff_id IS DISTINCT FROM v_actor OR NEW.actor_session_id IS DISTINCT FROM v_session::uuid OR NEW.idempotency_key_hash IS DISTINCT FROM v_key OR NEW.to_status IS DISTINCT FROM d.status OR NEW.to_status IS DISTINCT FROM v_expected OR NEW.from_status IS DISTINCT FROM v_from OR NEW.version IS DISTINCT FROM d.version OR NEW.payload_hash IS DISTINCT FROM d.payload_hash OR d.last_actor_staff_id IS DISTINCT FROM v_actor OR d.last_actor_session_id IS DISTINCT FROM v_session::uuid THEN
    RAISE EXCEPTION 'FINANCE_AUDIT_RECORD_INVALID' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION howdi_finance.validate_audit_insert() FROM PUBLIC;
CREATE TRIGGER finance_audit_insert_guard BEFORE INSERT ON howdi_finance.audit_events FOR EACH ROW EXECUTE FUNCTION howdi_finance.validate_audit_insert();
CREATE UNIQUE INDEX finance_audit_event_version_uidx ON howdi_finance.audit_events(draft_ref,kind,event_type,version);

REVOKE ALL ON ALL TABLES IN SCHEMA howdi_finance FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA howdi_finance FROM PUBLIC;

-- OWNER REVIEW REQUIRED: identify the exact current app runtime role before running this block.
-- No role is assumed, created, or granted by this proposal. This block intentionally errors until
-- the database owner sets the exact verified role in a protected owner session.
DO $grants$
DECLARE v_role text := current_setting('howdi.finance.runtime_role',true); v_super boolean; v_bypass boolean; v_owner boolean;
BEGIN
  IF v_role IS NULL OR v_role !~ '^[A-Za-z_][A-Za-z0-9_$-]{0,62}$' THEN RAISE EXCEPTION 'FIN_CTRL_02_RUNTIME_ROLE_REQUIRED'; END IF;
  SELECT rolsuper,rolbypassrls INTO v_super,v_bypass FROM pg_roles WHERE rolname=v_role;
  IF NOT FOUND THEN RAISE EXCEPTION 'FIN_CTRL_02_RUNTIME_ROLE_UNSAFE'; END IF;
  IF v_super OR v_bypass OR v_role='howdi_finance_owner' OR pg_has_role(v_role::name,'howdi_finance_owner'::name,'MEMBER') THEN RAISE EXCEPTION 'FIN_CTRL_02_RUNTIME_ROLE_UNSAFE'; END IF;
  EXECUTE format('GRANT USAGE ON SCHEMA howdi_finance TO %I',v_role);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON howdi_finance.drafts TO %I',v_role);
  EXECUTE format('GRANT SELECT,INSERT ON howdi_finance.draft_versions TO %I',v_role);
  EXECUTE format('GRANT SELECT,INSERT ON howdi_finance.audit_events TO %I',v_role);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON howdi_finance.idempotency TO %I',v_role);
  EXECUTE format('GRANT EXECUTE ON FUNCTION howdi_finance.authorized_staff(uuid,text) TO %I',v_role);
  EXECUTE format('GRANT EXECUTE ON FUNCTION howdi_finance.assert_authorized_context(uuid,text) TO %I',v_role);
  EXECUTE format('GRANT EXECUTE ON FUNCTION howdi_finance.current_actor(text) TO %I',v_role);
END
$grants$;

RESET ROLE;
COMMIT;

-- Rollback is a separate, owner-reviewed action. Do not execute it against a shared or serving database.
-- DROP SCHEMA howdi_finance CASCADE;  -- destroys finance drafts, immutable versions, audit and idempotency evidence.
