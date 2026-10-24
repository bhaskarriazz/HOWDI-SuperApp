-- 0033_org_invitee_tenant_policy_fix (down): restore the 0031 version of the policy (shared invitations only).
DROP POLICY IF EXISTS tenants_select_invitee ON howdi_org.howdi_org_tenants;
CREATE POLICY tenants_select_invitee ON howdi_org.howdi_org_tenants FOR SELECT USING (
  howdi_org.ctx_scope() = 'user' AND status = 'active' AND EXISTS (
    SELECT 1 FROM howdi_org.howdi_org_invitations i WHERE i.tenant_id = howdi_org_tenants.id AND i.status = 'pending'
      AND (i.user_id = howdi_org.ctx_user() OR i.token_hash = current_setting('howdi_org.invite_hash', true))));
