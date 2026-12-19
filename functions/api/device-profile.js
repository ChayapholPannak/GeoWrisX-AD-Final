import { authenticate } from './_lib/auth.js';
import { assertMember } from './_lib/access.js';
import { json, requireUuid, route } from './_lib/http.js';
import { buildProfileBundle } from './_lib/profile-bundle.js';

/**
 * GET /api/device-profile?patient_id=...
 *
 * Caregiver console view of the same flat bundle the firmware reads through
 * GET /api/device-config (per-device credentials). One request, one atomic
 * snapshot; `version` changes only when schedules / ambience / routines change.
 */

export const onRequestGet = route(async ({ request, env }) => {
  const { userId } = await authenticate(request, env);
  const url = new URL(request.url);
  const patientId = requireUuid(url.searchParams.get('patient_id'), 'ต้องระบุ patient_id ให้ถูกต้อง');
  await assertMember(env, patientId, userId);

  const bundle = await buildProfileBundle(env, patientId);
  return json(200, bundle);
});
