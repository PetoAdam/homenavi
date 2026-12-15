import { createContext, ReactNode, useCallback, useContext, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { radii } from '@/theme/tokens';

type ToastKind = 'success' | 'error' | 'info';
type Toast = { message: string; kind: ToastKind } | null;

const ToastContext = createContext<(message: string, kind?: ToastKind) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<Toast>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((message: string, kind: ToastKind = 'info') => {
    setToast({ message, kind });
    AccessibilityInfo.announceForAccessibility(message);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 2600);
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast ? (
        <View pointerEvents="none" accessibilityLiveRegion="polite" style={[styles.toast, { top: insets.top + 6 }, toast.kind === 'error' && styles.error, toast.kind === 'info' && styles.info]}>
          <Text style={[styles.text, toast.kind === 'error' && styles.errorText]}>{toast.message}</Text>
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

const styles = StyleSheet.create({
  toast: { position: 'absolute', zIndex: 20, alignSelf: 'center', maxWidth: '88%', paddingHorizontal: 16, paddingVertical: 11, borderRadius: radii.md, borderWidth: 1, borderColor: 'rgba(182,247,193,0.55)', backgroundColor: '#e4f7e9' },
  info: { backgroundColor: '#edf5f6', borderColor: '#e7f2f5' },
  error: { backgroundColor: '#ffe2dd', borderColor: '#ffc5bd' },
  text: { color: '#102a1d', fontWeight: '700', fontSize: 14, textAlign: 'center' },
  errorText: { color: '#55251f' },
});
