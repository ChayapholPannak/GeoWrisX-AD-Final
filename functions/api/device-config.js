import { authenticateDevice } from './_lib/device-auth.js';
import { query } from './_lib/db.js';
import { cleanText, json, route } from './_lib/http.js';
import { buildProfileBundle } from './_lib/profile-bundle.js';

/**
 * GET /api/device-config?fw=0.1.0
 *
 * Firmware-facing configuration bundle. Auth: x-device-key + x-device-secret
 * (no Clerk session). The device scopes itself to its own patient, so the
 * firmware never needs to know a patient_id.
 *
 * Optional `fw` query records the running firmware version for the caregiver UI.
 */

export const onRequestGet = route(async ({ request, env }) => {
  const device = await authenticateDevice(request, env);
  const url = new URL(request.url);
  const fw = cleanText(url.searchParams.get('fw'), 40);

  if (fw && fw !== device.firmware_version) {
    await query(
      env,
      `update public.devices set firmware_version = $2, updated_at = now() where id = $1`,
      [device.id, fw],
    );
  }

  const bundle = await buildProfileBundle(env, device.patient_id);
  return json(200, {
    device: {
      id: device.id,
      device_key: device.device_key,
      device_type: device.device_type,
      device_name: device.device_name,
      firmware_version: fw || device.firmware_version || null,
      patient_name: device.patient_name,
    },
    ...bundle,
  });
});
