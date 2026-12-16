import { getControlPresentationOptions, getDisplayPresentationOptions, resolveInputLabel, sanitizeInputKey } from '../components/common/DeviceControlRenderer/deviceControlUtils';
import { buildPresentationInputs } from '../utils/groupControls';

export function presentationOptions(device) {
  const controls = buildPresentationInputs(device).map(input => ({
    key: sanitizeInputKey(input), label: resolveInputLabel(input), options: getControlPresentationOptions(input),
  })).filter(item => item.key && item.options.length);
  const seen = new Set();
  const displays = [...(Array.isArray(device?.capabilities) ? device.capabilities : []), ...(Array.isArray(device?.state?.capabilities) ? device.state.capabilities : [])]
    .map(capability => ({
      key: capability?.id || capability?.property || capability?.name,
      label: capability?.name || capability?.property || capability?.id,
      options: getDisplayPresentationOptions(capability),
    }))
    .filter(item => {
      if (!item.key || !item.options.length || seen.has(item.key)) return false;
      seen.add(item.key);
      return true;
    });
  return { controls, displays };
}
