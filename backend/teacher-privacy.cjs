'use strict';

// Remove cross-layer identity references from Teacher-facing DTOs while retaining
// resource IDs that the existing Connect UI uses for its own post/group actions.
const PRIVATE_TEACHER_IDENTITY_KEYS = new Set([
  'howdi_id', 'master_id', 'identity_uuid', 'howdi_uuid', 'master_uuid',
  'user_id', 'teacher_profile_id', 'owner_teacher_profile_id',
  'owner_reference', 'participant_reference',
]);

function stripTeacherIdentity(value) {
  if (Array.isArray(value)) return value.map(stripTeacherIdentity);
  if (!value || typeof value !== 'object') return value;
  const out = {};
  for (const [key, child] of Object.entries(value)) {
    if (!PRIVATE_TEACHER_IDENTITY_KEYS.has(key.toLowerCase())) out[key] = stripTeacherIdentity(child);
  }
  return out;
}

module.exports = { stripTeacherIdentity, PRIVATE_TEACHER_IDENTITY_KEYS };
