-- 0033_org_invitee_tenant_policy_fix (up): correction found in the reconciliation batch (25 Oct 2026).
-- 0031 recreated tenants_select_invitee for the shared invitation table and dropped the 0016 branch, so a person holding an
-- older membership row with status 'invited' could no longer see the organisation that invited them: the older inbox
-- (/api/v8/org/invitations, accept/decline) saw nothing. Both mechanisms coexist until the founder decides their migration
-- (see docs/handover/review/identity-foundation/RECONCILIATION.md), so the policy must cover both. Policy only; no data changes.
DROP POLICY IF EXISTS tenants_select_invitee ON howdi_org.howdi_org_tenants;
CREATE POLICY tenants_select_invitee ON howdi_org.howdi_org_tenants FOR SELECT USING (
  howdi_org.ctx_scope() = 'user' AND status = 'active' AND (
    -- (a) 0016: an older membership-row invitation addressed to this person
    EXISTS (SELECT 1 FROM howdi_org.howdi_org_memberships m
      WHERE m.tenant_id = howdi_org_tenants.id AND m.user_id = howdi_org.ctx_user() AND m.status = 'invited')
    OR
    -- (b) 0031: a pending shared invitation addressed to this person, or matched by the one-time claim code of this transaction
    EXISTS (SELECT 1 FROM howdi_org.howdi_org_invitations i
      WHERE i.tenant_id = howdi_org_tenants.id AND i.status = 'pending'
        AND (i.user_id = howdi_org.ctx_user() OR i.token_hash = current_setting('howdi_org.invite_hash', true)))));
