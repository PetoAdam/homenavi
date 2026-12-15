import { Alert, Platform } from 'react-native';

type Confirmation = { title: string; message: string; confirmLabel: string; cancelLabel: string; onConfirm: () => void; onCancel?: () => void };

export function confirmWorkflow({ title, message, confirmLabel, cancelLabel, onConfirm, onCancel }: Confirmation) {
  if (Platform.OS === 'web') {
    let confirmed = false;
    try {
      confirmed = typeof window !== 'undefined' && typeof window.confirm === 'function' && window.confirm(`${title}\n\n${message}`);
    } catch {
      confirmed = false;
    }
    if (confirmed) onConfirm();
    else onCancel?.();
    return;
  }
  Alert.alert(title, message, [
    { text: cancelLabel, style: 'cancel', onPress: onCancel },
    { text: confirmLabel, style: 'destructive', onPress: onConfirm },
  ], { cancelable: false });
}
