export function describeManagementLifecycle(result, action) {
  const status = `${result?.status || ''}`.trim().toLowerCase();
  const label = action?.label || 'Maintenance action';
  switch (status) {
    case 'accepted':
    case 'queued':
      return { tone: 'info', message: `${label} queued. Waiting for the adapter to start.` };
    case 'in_progress':
      return { tone: 'info', message: `${label} in progress. The adapter is currently reinterviewing the device.` };
    case 'applied':
      return { tone: 'success', message: `${label} completed successfully. Updated metadata and capabilities should now be reflected on the device.` };
    case 'failed':
    case 'rejected':
    case 'timeout':
      return { tone: 'error', message: result?.error || `${label} failed.` };
    default:
      return { tone: 'info', message: `${label} queued.` };
  }
}
