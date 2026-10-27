-- 0020_org_events_community (up): organisation events with free registration, organisers and check-in; a members-only community board (posts, polls, reports);
-- volunteer opportunities. No tickets, prices, payments or public listing exist: an event is seen by the organisation's members, or by anyone holding its exact code
-- (visibility 'code'), and by people it invited. Student and guardian roles receive none of these capabilities, so no minor is exposed to them.
INSERT INTO howdi_org.howdi_org_capabilities (code, description) VALUES
  ('events.view', 'See the organisation''s events and register for them'),
  ('events.manage', 'Create, change, cancel and run events; invite people; check guests in'),
  ('community.post', 'Post to the community board, vote in polls, report a post, sign up to volunteer'),
  ('community.moderate', 'Review reported posts and hide or remove them'),
  ('community.manage', 'Create and run volunteer opportunities');
INSERT INTO howdi_org.howdi_org_bundle_capabilities (bundle_id, capability)
SELECT b.id, c.cap FROM howdi_org.howdi_org_role_bundles b
CROSS JOIN (VALUES ('events.view'), ('community.post')) AS c(cap) WHERE b.code NOT IN ('student', 'guardian') ON CONFLICT DO NOTHING;
INSERT INTO howdi_org.howdi_org_bundle_capabilities (bundle_id, capability)
SELECT b.id, c.cap FROM howdi_org.howdi_org_role_bundles b
CROSS JOIN (VALUES ('events.manage'), ('community.moderate'), ('community.manage')) AS c(cap) WHERE b.code IN ('owner', 'manager', 'principal', 'school_admin') ON CONFLICT DO NOTHING;

CREATE TABLE howdi_org.howdi_org_events (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), public_code VARCHAR(10) NOT NULL UNIQUE CHECK (public_code ~ '^EVT-[A-Z2-7]{6}$'),
  title VARCHAR(120) NOT NULL, details VARCHAR(2000) NOT NULL DEFAULT '', starts_at TIMESTAMPTZ NOT NULL, ends_at TIMESTAMPTZ NOT NULL, venue VARCHAR(160) NOT NULL DEFAULT '',
  capacity INT CHECK (capacity IS NULL OR capacity BETWEEN 1 AND 5000), visibility VARCHAR(7) NOT NULL DEFAULT 'members' CHECK (visibility IN ('members', 'code')),
  status VARCHAR(9) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'open', 'closed', 'cancelled')), cancel_reason VARCHAR(200),
  created_by_user_id BIGINT NOT NULL CHECK (created_by_user_id > 0), created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), CHECK (ends_at > starts_at));
CREATE INDEX howdi_org_events_tenant ON howdi_org.howdi_org_events (tenant_id, starts_at);
CREATE TABLE howdi_org.howdi_org_event_organisers (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), event_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_events (id),
  user_id BIGINT NOT NULL CHECK (user_id > 0), added_by_user_id BIGINT NOT NULL, active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (event_id, user_id));
CREATE TABLE howdi_org.howdi_org_event_registrations (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), event_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_events (id),
  user_id BIGINT NOT NULL CHECK (user_id > 0), status VARCHAR(10) NOT NULL CHECK (status IN ('invited', 'registered', 'waitlisted', 'cancelled', 'declined', 'checked_in')),
  invited_by_user_id BIGINT, checked_in_at TIMESTAMPTZ, checked_in_by_user_id BIGINT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (event_id, user_id));
CREATE INDEX howdi_org_ereg_user ON howdi_org.howdi_org_event_registrations (user_id);

CREATE TABLE howdi_org.howdi_org_community_posts (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), public_code VARCHAR(10) NOT NULL UNIQUE CHECK (public_code ~ '^PST-[A-Z2-7]{6}$'),
  author_user_id BIGINT NOT NULL CHECK (author_user_id > 0), kind VARCHAR(4) NOT NULL CHECK (kind IN ('post', 'poll')), body VARCHAR(1000) NOT NULL, closes_at TIMESTAMPTZ,
  status VARCHAR(7) NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden', 'removed')), moderated_by_user_id BIGINT, moderation_note VARCHAR(200), created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX howdi_org_cposts_tenant ON howdi_org.howdi_org_community_posts (tenant_id, id DESC);
CREATE TABLE howdi_org.howdi_org_community_poll_options (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), post_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_community_posts (id),
  idx SMALLINT NOT NULL CHECK (idx BETWEEN 1 AND 6), label VARCHAR(80) NOT NULL, UNIQUE (post_id, idx));
CREATE TABLE howdi_org.howdi_org_community_poll_votes (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), post_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_community_posts (id),
  user_id BIGINT NOT NULL CHECK (user_id > 0), option_idx SMALLINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (post_id, user_id));
CREATE TABLE howdi_org.howdi_org_community_reports (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), post_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_community_posts (id),
  reporter_user_id BIGINT NOT NULL CHECK (reporter_user_id > 0), reason VARCHAR(200) NOT NULL, status VARCHAR(9) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'actioned', 'dismissed')),
  decided_by_user_id BIGINT, decided_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (post_id, reporter_user_id));

CREATE TABLE howdi_org.howdi_org_volunteer_opportunities (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), public_code VARCHAR(10) NOT NULL UNIQUE CHECK (public_code ~ '^VOL-[A-Z2-7]{6}$'),
  title VARCHAR(120) NOT NULL, details VARCHAR(1000) NOT NULL DEFAULT '', starts_at TIMESTAMPTZ NOT NULL, ends_at TIMESTAMPTZ NOT NULL, slots INT NOT NULL CHECK (slots BETWEEN 1 AND 1000),
  status VARCHAR(9) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'cancelled')), created_by_user_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), CHECK (ends_at > starts_at));
CREATE TABLE howdi_org.howdi_org_volunteer_signups (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), opportunity_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_volunteer_opportunities (id),
  user_id BIGINT NOT NULL CHECK (user_id > 0), status VARCHAR(10) NOT NULL CHECK (status IN ('signed_up', 'withdrawn', 'attended', 'no_show')), marked_by_user_id BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (opportunity_id, user_id));

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['events','event_organisers','event_registrations','community_posts','community_poll_options','community_poll_votes','community_reports','volunteer_opportunities','volunteer_signups'] LOOP
    EXECUTE format('ALTER TABLE howdi_org.%I ENABLE ROW LEVEL SECURITY', 'howdi_org_' || t);
    EXECUTE format('ALTER TABLE howdi_org.%I FORCE ROW LEVEL SECURITY', 'howdi_org_' || t);
    EXECUTE format('CREATE POLICY %I ON howdi_org.%I FOR ALL USING (howdi_org.ctx_scope() = ''tenant'' AND tenant_id = howdi_org.ctx_tenant()) WITH CHECK (howdi_org.ctx_scope() = ''tenant'' AND tenant_id = howdi_org.ctx_tenant())', t || '_tenant', 'howdi_org_' || t);
    EXECUTE format('GRANT SELECT, INSERT ON howdi_org.%I TO howdi_app', 'howdi_org_' || t);
    EXECUTE format('GRANT USAGE ON SEQUENCE howdi_org.%I TO howdi_app', 'howdi_org_' || t || '_id_seq');
  END LOOP;
END $$;
GRANT UPDATE (title, details, starts_at, ends_at, venue, capacity, visibility, status, cancel_reason, updated_at) ON howdi_org.howdi_org_events TO howdi_app;
GRANT UPDATE (active) ON howdi_org.howdi_org_event_organisers TO howdi_app;
GRANT UPDATE (status, invited_by_user_id, checked_in_at, checked_in_by_user_id, updated_at) ON howdi_org.howdi_org_event_registrations TO howdi_app;
GRANT UPDATE (status, moderated_by_user_id, moderation_note) ON howdi_org.howdi_org_community_posts TO howdi_app;
GRANT UPDATE (status, decided_by_user_id, decided_at) ON howdi_org.howdi_org_community_reports TO howdi_app;
GRANT UPDATE (title, details, starts_at, ends_at, slots, status) ON howdi_org.howdi_org_volunteer_opportunities TO howdi_app;
GRANT UPDATE (status, marked_by_user_id, updated_at) ON howdi_org.howdi_org_volunteer_signups TO howdi_app;

-- Outside the organisation: a person may read the ONE open code-visible event whose exact code the server set for this transaction, and events they were invited to or registered for.
CREATE POLICY events_select_lookup ON howdi_org.howdi_org_events FOR SELECT USING (
  howdi_org.ctx_scope() = 'user' AND visibility = 'code' AND status = 'open' AND public_code = NULLIF(current_setting('howdi_org.lookup_event', true), ''));
CREATE POLICY ereg_select_self ON howdi_org.howdi_org_event_registrations FOR SELECT USING (howdi_org.ctx_scope() = 'user' AND user_id = howdi_org.ctx_user());
CREATE POLICY events_select_registrant ON howdi_org.howdi_org_events FOR SELECT USING (
  howdi_org.ctx_scope() = 'user' AND EXISTS (SELECT 1 FROM howdi_org.howdi_org_event_registrations r WHERE r.event_id = howdi_org_events.id AND r.user_id = howdi_org.ctx_user()));
CREATE POLICY tenants_select_registrant ON howdi_org.howdi_org_tenants FOR SELECT USING (
  howdi_org.ctx_scope() = 'user' AND EXISTS (SELECT 1 FROM howdi_org.howdi_org_event_registrations r WHERE r.tenant_id = howdi_org_tenants.id AND r.user_id = howdi_org.ctx_user()));
