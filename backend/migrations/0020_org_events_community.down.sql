DROP POLICY IF EXISTS tenants_select_registrant ON howdi_org.howdi_org_tenants;
DROP TABLE IF EXISTS howdi_org.howdi_org_volunteer_signups, howdi_org.howdi_org_volunteer_opportunities, howdi_org.howdi_org_community_reports, howdi_org.howdi_org_community_poll_votes,
  howdi_org.howdi_org_community_poll_options, howdi_org.howdi_org_community_posts, howdi_org.howdi_org_event_registrations, howdi_org.howdi_org_event_organisers, howdi_org.howdi_org_events;
DELETE FROM howdi_org.howdi_org_bundle_capabilities WHERE capability IN ('events.view','events.manage','community.post','community.moderate','community.manage');
DELETE FROM howdi_org.howdi_org_capabilities WHERE code IN ('events.view','events.manage','community.post','community.moderate','community.manage');
