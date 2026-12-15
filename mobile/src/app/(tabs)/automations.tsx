import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import { AutomationCard, AutomationSheet } from '@/components/automations/AutomationComponents';
import { Chip, EmptyState, Icon, SearchField } from '@/components/ui/primitives';
import { CreateEntitySheet } from '@/components/ui/CreateEntitySheet';
import { CacheAge } from '@/components/ui/CacheAge';
import { Screen } from '@/components/ui/Screen';
import { ResponsiveGrid } from '@/components/ui/ResponsiveGrid';
import { LoadingSkeleton } from '@/components/ui/Skeletons';
import { useHomeData } from '@/state/HomeDataProvider';
import { colors, spacing } from '@/theme/tokens';

const STATUS = ['All', 'Enabled', 'Disabled', 'Manual'];

export default function AutomationsScreen() {
  const { loading, automations, offline, missingOfflineDomains, domainErrors } = useHomeData();
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('All');
  const [selectedId, setSelectedId] = useState('');
  const filtered = useMemo(() => automations.filter((automation) => {
    const query = search.trim().toLowerCase();
    return (!query || [automation.name, ...automation.triggerSummaries, ...automation.actionSummaries].join(' ').toLowerCase().includes(query))
      && (status === 'All' || (status === 'Enabled' && automation.enabled) || (status === 'Disabled' && !automation.enabled) || (status === 'Manual' && automation.hasManualTrigger));
  }), [automations, search, status]);
  const selected = automations.find((automation) => automation.id === selectedId) || null;
  return (
    <Screen title="Automations" headerAccessory={<Pressable accessibilityRole="button" accessibilityLabel="Add automation" disabled={offline} onPress={() => setCreating(true)} style={styles.addButton}><Icon name="add-circle-outline" size={27} color={colors.primaryLight} /></Pressable>}>
      <CacheAge domains={[{ domain: 'automations', label: 'Automations' }]} />
      <SearchField label="Search automations" placeholder="Search automations" value={search} onChangeText={setSearch} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={styles.chipScroll}>
        {STATUS.map((item) => <Chip key={item} label={item} selected={status === item} onPress={() => setStatus(item)} />)}
      </ScrollView>
      {loading && !automations.length ? <LoadingSkeleton variant="list" label="automations" /> : (
        <>
          <Text style={styles.count}>{filtered.length} {filtered.length === 1 ? 'automation' : 'automations'}</Text>
          <ResponsiveGrid testID="automations-grid">
            {filtered.map((automation) => <AutomationCard key={automation.id} automation={automation} onOpen={() => setSelectedId(automation.id)} />)}
          </ResponsiveGrid>
          {!filtered.length ? <EmptyState icon="flash-outline" title={((offline && missingOfflineDomains?.includes('automations')) || domainErrors?.automations) && !automations.length ? 'Automations unavailable' : automations.length ? 'No automations match' : 'No automations yet'} message={((offline && missingOfflineDomains?.includes('automations')) || domainErrors?.automations) && !automations.length ? 'Reconnect to load this section.' : automations.length ? 'Try a different search or filter.' : offline ? 'No saved automations were found.' : 'Use the plus button above to create an automation.'} actionLabel={automations.length ? 'Clear filters' : undefined} onAction={() => { setSearch(''); setStatus('All'); }} /> : null}
        </>
      )}
      <AutomationSheet automation={selected} onClose={() => setSelectedId('')} />
      <CreateEntitySheet kind="automation" visible={creating} onClose={() => setCreating(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  chipScroll: { marginTop: spacing.md },
  addButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  chips: { gap: spacing.sm },
  count: { color: colors.muted, fontSize: 12, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', marginTop: spacing.xl, marginBottom: spacing.md },
});
