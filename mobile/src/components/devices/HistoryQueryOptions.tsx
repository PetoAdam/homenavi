import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Card, Field, HnSwitch, SegmentedControl } from '@/components/ui/primitives';
import { colors, spacing } from '@/theme/tokens';

export type HistoryQuery = { hours?: number; from?: string; to?: string; limit?: number; order: 'asc' | 'desc' };

function localValue(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function parseLocal(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const [, year, month, day, hour, minute] = match.map(Number);
  const date = new Date(year, month - 1, day, hour, minute);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day || date.getHours() !== hour || date.getMinutes() !== minute) return null;
  return date;
}

export function HistoryQueryOptions({ query, custom, onApply, onClose }: { query: HistoryQuery; custom: boolean; onApply: (query: HistoryQuery) => void; onClose: () => void }) {
  const [to, setTo] = useState(() => localValue(query.to ? new Date(query.to) : new Date()));
  const [from, setFrom] = useState(() => localValue(query.from ? new Date(query.from) : new Date(Date.now() - (query.hours || 24) * 3600000)));
  const [limitEnabled, setLimitEnabled] = useState(query.limit !== undefined);
  const [limit, setLimit] = useState(String(query.limit ?? 500));
  const [order, setOrder] = useState<'asc' | 'desc'>(query.order);
  const [error, setError] = useState('');
  const apply = () => {
    const points = Number(limit);
    if (limitEnabled && (!/^\d+$/.test(limit) || points < 1 || points > 5000)) { setError('Enter a limit between 1 and 5000 points.'); return; }
    let bounds: Pick<HistoryQuery, 'from' | 'to'> = {};
    if (custom) {
      const start = parseLocal(from), end = parseLocal(to);
      if (!start || !end || start >= end) { setError('Enter valid local dates in YYYY-MM-DD HH:mm format, with From before To.'); return; }
      bounds = { from: start.toISOString(), to: end.toISOString() };
    }
    setError('');
    onApply({ ...(custom ? bounds : { hours: query.hours || 24 }), ...(limitEnabled ? { limit: points } : {}), order });
  };
  return <Card tone="deep" style={styles.card}>
    <Text style={styles.title}>History query</Text>
    {custom ? <>
      <Field label="From (local)" value={from} onChangeText={setFrom} placeholder="YYYY-MM-DD HH:mm" />
      <Field label="To (local)" value={to} onChangeText={setTo} placeholder="YYYY-MM-DD HH:mm" />
    </> : null}
    <View style={styles.row}><Text style={styles.text}>Limit points</Text><HnSwitch label="Limit points" value={limitEnabled} onChange={setLimitEnabled} /></View>
    {limitEnabled ? <Field label="Point limit" value={limit} onChangeText={setLimit} keyboardType="number-pad" hint="1–5000 points" /> : <Text style={styles.muted}>The server’s default limit applies.</Text>}
    <Text style={styles.text}>Order</Text>
    <SegmentedControl label="History order" value={order} onChange={setOrder} options={[{ value: 'desc', label: 'Newest first' }, { value: 'asc', label: 'Oldest first' }]} />
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    <Button title="Run query" onPress={apply} />
    <Button title="Cancel query" variant="secondary" onPress={onClose} />
  </Card>;
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: colors.text, fontSize: 16, fontWeight: '700' },
  text: { color: colors.text, fontSize: 14, fontWeight: '600' },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  error: { color: colors.danger, lineHeight: 20 },
});
