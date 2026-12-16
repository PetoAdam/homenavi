import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GestureDetector, useNativeGesture, usePanGesture } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { DeviceCard, DeviceSheet } from '@/components/devices/DeviceComponents';
import { GroupCard, GroupSheet } from '@/components/devices/GroupComponents';
import { Chip, EmptyState, Icon, SearchField, SegmentedControl, useReducedMotion } from '@/components/ui/primitives';
import { Screen } from '@/components/ui/Screen';
import { ResponsiveGrid } from '@/components/ui/ResponsiveGrid';
import { Sheet } from '@/components/ui/Sheet';
import { CreateEntitySheet } from '@/components/ui/CreateEntitySheet';
import { CacheAge } from '@/components/ui/CacheAge';
import { LoadingSkeleton } from '@/components/ui/Skeletons';
import { useHomeData } from '@/state/HomeDataProvider';
import { deviceMatchesFilters } from '@/shared/core';
import { colors, radii, spacing } from '@/theme/tokens';

type Filters = { search: string; room: string; protocol: string; tag: string; power: string };
type Collection = 'devices' | 'groups';
const EMPTY_FILTERS: Filters = { search: '', room: 'All', protocol: 'All', tag: 'All', power: 'All' };
const COLLECTION_SPRING = { stiffness: 340, damping: 34, mass: 0.8, overshootClamping: true };
const COLLECTION_GAP = spacing.xxxl;

function draggedCollectionProgress(start: number, translationX: number, width: number) {
  'worklet';
  const next = start - translationX / width;
  return next < 0 ? Math.max(-0.08, next * 0.15) : next > 1 ? Math.min(1.08, 1 + (next - 1) * 0.15) : next;
}

function unique(values: string[]) {
  return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function FilterGroup({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (value: string) => void }) {
  return (
    <View style={styles.filterGroup}>
      <Text style={styles.filterLabel}>{label}</Text>
      <View style={styles.wrap}>{['All', ...options].map((option) => <Chip key={option} label={option === 'All' ? 'Any' : option} selected={value === option} onPress={() => onChange(option)} />)}</View>
    </View>
  );
}

export default function DevicesScreen() {
  const params = useLocalSearchParams<{ collection?: string; device?: string; group?: string }>();
  const collection = params.collection === 'groups' ? 'groups' : 'devices';
  const { loading, devices, groups, offline, missingOfflineDomains, domainErrors } = useHomeData();
  const reducedMotion = useReducedMotion();
  const { width: screenWidth } = useWindowDimensions();
  const progress = useSharedValue(collection === 'groups' ? 1 : 0);
  const startProgress = useSharedValue(0);
  const pageWidth = useSharedValue(Math.max(1, screenWidth - spacing.lg * 2));
  const scrollY = useSharedValue(0);
  const scrollHeight = useSharedValue(0);
  const contentHeight = useSharedValue(0);
  const devicesHeight = useSharedValue(0);
  const groupsHeight = useSharedValue(0);
  const transitionSource = useSharedValue(-1);
  const sourceScrollY = useSharedValue(0);
  const previousCollection = useRef<Collection>(collection);
  const pendingCollection = useRef<Collection | null>(null);
  const [segmentWidth, setSegmentWidth] = useState(0);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedDeviceKey, setSelectedDeviceKey] = useState(params.device || '');
  const [selectedGroupId, setSelectedGroupId] = useState(params.group || '');
  const [creating, setCreating] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const screenScroll = useNativeGesture({});
  const roomScroll = useNativeGesture({ testID: 'devices-room-scroll' });

  useEffect(() => {
    if (reducedMotion) {
      cancelAnimation(progress);
      progress.set(collection === 'groups' ? 1 : 0);
      transitionSource.set(-1);
    } else if (previousCollection.current !== collection && pendingCollection.current !== collection) {
      transitionSource.set(previousCollection.current === 'groups' ? 1 : 0);
      sourceScrollY.set(scrollY.get());
      progress.set(withSpring(collection === 'groups' ? 1 : 0, COLLECTION_SPRING, (finished) => { if (finished) transitionSource.set(-1); }));
    }
    if (previousCollection.current !== collection) {
      previousCollection.current = collection;
      pendingCollection.current = null;
    }
  }, [collection, progress, reducedMotion, scrollY, sourceScrollY, transitionSource]);

  const sourceDevices = collection === 'groups' ? groups.flatMap((group) => group.memberDevices) : devices;
  const rooms = unique(sourceDevices.map((device) => device.roomName));
  const protocols = unique(sourceDevices.map((device) => device.protocol));
  const tags = unique(sourceDevices.flatMap((device) => device.tags.map((tag: any) => tag.name)));
  const activeCount = (['room', 'protocol', 'tag', 'power'] as const).filter((key) => filters[key] !== 'All').length;

  const filteredDevices = useMemo(() => devices.filter((device) => deviceMatchesFilters(device, filters)), [devices, filters]);
  const filteredGroups = useMemo(() => groups.filter((group) => {
    const query = filters.search.trim().toLowerCase();
    const memberFilters = { ...filters, search: '', power: 'All' };
    return (!query || [group.name, ...group.memberDevices.map((device: any) => device.name)].join(' ').toLowerCase().includes(query))
      && (activeCount === 0 || group.memberDevices.some((device: any) => deviceMatchesFilters(device, memberFilters)))
      && (filters.power === 'All' || (filters.power === 'On' ? group.powerSummary.on > 0 : filters.power === 'Off' ? group.powerSummary.off > 0 : group.powerSummary.unavailable > 0));
  }), [activeCount, filters, groups]);

  const selectedDevice = devices.find((device) => device.key === selectedDeviceKey) || null;
  const selectedGroup = groups.find((group) => group.id === selectedGroupId) || null;
  const setCollection = (value: Collection, velocity = 0) => {
    pendingCollection.current = value === collection ? null : value;
    const target = value === 'groups' ? 1 : 0;
    transitionSource.set(collection === 'groups' ? 1 : 0);
    sourceScrollY.set(scrollY.get());
    if (reducedMotion) {
      progress.set(target);
      transitionSource.set(-1);
    } else {
      progress.set(withSpring(target, { ...COLLECTION_SPRING, velocity: Math.max(-5, Math.min(5, velocity)) }, (finished) => { if (finished) transitionSource.set(-1); }));
    }
    setFilters(EMPTY_FILTERS);
    setFiltersOpen(false);
    router.setParams({ collection: value });
  };
  const devicesStyle = useAnimatedStyle(() => {
    const targetMax = Math.max(0, contentHeight.value - groupsHeight.value + devicesHeight.value - scrollHeight.value);
    const y = collection === 'devices' ? 0 : transitionSource.value === 0 ? scrollY.value - sourceScrollY.value : Math.max(0, scrollY.value - targetMax);
    return { transform: [{ translateX: -progress.value * (pageWidth.value + COLLECTION_GAP) }, { translateY: y }] };
  });
  const groupsStyle = useAnimatedStyle(() => {
    const targetMax = Math.max(0, contentHeight.value - devicesHeight.value + groupsHeight.value - scrollHeight.value);
    const y = collection === 'groups' ? 0 : transitionSource.value === 1 ? scrollY.value - sourceScrollY.value : Math.max(0, scrollY.value - targetMax);
    return { transform: [{ translateX: (1 - progress.value) * (pageWidth.value + COLLECTION_GAP) }, { translateY: y }] };
  });
  const segmentItemWidth = Math.max(0, (segmentWidth - 14) / 2);
  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: Math.max(0, Math.min(1, progress.value)) * (segmentItemWidth + 4) }],
  }));
  const swipe = usePanGesture({
    testID: 'devices-collection-swipe',
    enabled: !filtersOpen && !selectedDevice && !selectedGroup && !creating && !searchFocused,
    maxPointers: 1,
    activeOffsetX: [-20, 20],
    failOffsetY: [-12, 12],
    block: screenScroll,
    requireToFail: roomScroll,
    onActivate: (event) => {
      cancelAnimation(progress);
      startProgress.set(progress.value);
      transitionSource.set(collection === 'groups' ? 1 : 0);
      sourceScrollY.set(scrollY.value);
      if (!reducedMotion) progress.set(draggedCollectionProgress(startProgress.value, event.translationX, pageWidth.value + COLLECTION_GAP));
    },
    onUpdate: (event) => {
      if (reducedMotion) return;
      progress.set(draggedCollectionProgress(startProgress.value, event.translationX, pageWidth.value + COLLECTION_GAP));
    },
    onDeactivate: (event) => {
      const distance = Math.abs(event.translationX);
      const intentional = !event.canceled && distance > Math.abs(event.translationY) * 1.25
        && (distance >= 60 || (distance >= 25 && Math.abs(event.velocityX) >= 600 && Math.sign(event.velocityX) === Math.sign(event.translationX)));
      const target = intentional && collection === 'devices' && event.translationX < 0 ? 'groups'
        : intentional && collection === 'groups' && event.translationX > 0 ? 'devices' : null;
      if (target) scheduleOnRN(setCollection, target, -event.velocityX / (pageWidth.value + COLLECTION_GAP));
      else if (reducedMotion) {
        progress.set(collection === 'groups' ? 1 : 0);
        transitionSource.set(-1);
      } else {
        progress.set(withSpring(collection === 'groups' ? 1 : 0, COLLECTION_SPRING, (finished) => { if (finished) transitionSource.set(-1); }));
      }
    },
  });

  const renderCollection = (value: Collection) => {
    const current = value === collection;
    const matches = value === 'devices' ? (current ? filteredDevices : devices) : (current ? filteredGroups : groups);
    const all = value === 'devices' ? devices : groups;
    const unavailable = (offline && missingOfflineDomains?.includes(value === 'devices' ? 'ersDevices' : 'groups')) || domainErrors?.[value === 'devices' ? 'ersDevices' : 'groups'];
    if (loading && !devices.length) return <LoadingSkeleton variant="list" label={value} />;
    return (
      <>
        <Text style={styles.count}>{matches.length} {value === 'devices' ? (matches.length === 1 ? 'device' : 'devices') : (matches.length === 1 ? 'group' : 'groups')}</Text>
        <ResponsiveGrid testID={current ? 'devices-grid' : undefined}>
          {value === 'devices' ? matches.map((device) => <DeviceCard key={device.key} device={device} onOpen={() => setSelectedDeviceKey(device.key)} />) : matches.map((group) => <GroupCard key={group.id} group={group} onOpen={() => setSelectedGroupId(group.id)} />)}
        </ResponsiveGrid>
        {matches.length === 0 ? (
          <EmptyState icon={value === 'devices' ? 'bulb-outline' : 'grid-outline'} title={unavailable && !all.length ? `${value === 'devices' ? 'Devices' : 'Groups'} unavailable` : all.length ? `No ${value} match` : `No ${value} yet`} message={unavailable && !all.length ? 'Reconnect to load this section.' : all.length ? 'Try a different search or clear the filters.' : offline ? 'No saved items were found.' : 'Use the plus button above to add one.'} actionLabel={current && (activeCount || filters.search) ? 'Clear filters' : undefined} onAction={() => setFilters(EMPTY_FILTERS)} />
        ) : null}
      </>
    );
  };

  return (
    <GestureDetector gesture={swipe} touchAction="pan-y">
    <View style={styles.screen}>
    <Screen title="Devices" scrollGesture={screenScroll} horizontalSwipe onScrollMetrics={(event) => { scrollY.set(Math.max(0, event.contentOffset.y)); scrollHeight.set(event.layoutMeasurement.height); contentHeight.set(event.contentSize.height); }} headerAccessory={<Pressable accessibilityRole="button" accessibilityLabel={collection === 'groups' ? 'Add group' : 'Add device'} disabled={offline} onPress={() => setCreating(true)} style={styles.addButton}><Icon name="add-circle-outline" size={27} color={colors.primaryLight} /></Pressable>}>
      <CacheAge domains={[{ domain: collection === 'groups' ? 'groups' : 'ersDevices', label: collection === 'groups' ? 'Groups' : 'Devices' }, { domain: 'devices', label: 'State' }]} />
      <View onLayout={(event) => setSegmentWidth(event.nativeEvent.layout.width)}>
        <SegmentedControl label="Device collections" value={collection} options={[{ value: 'devices', label: 'Devices' }, { value: 'groups', label: 'Groups' }]} onChange={(value) => setCollection(value)} indicator={segmentItemWidth > 0 ? <Animated.View testID="devices-collection-indicator" pointerEvents="none" style={[styles.segmentIndicator, { width: segmentItemWidth }, indicatorStyle]} /> : undefined} />
      </View>
      <View style={styles.tools}>
        <SearchField label={`Search ${collection}`} placeholder={`Search ${collection}`} value={filters.search} onFocus={() => setSearchFocused(true)} onBlur={() => setSearchFocused(false)} onChangeText={(search) => setFilters((current) => ({ ...current, search }))} />
        <View style={styles.filterRow}>
          <GestureDetector gesture={roomScroll} touchAction="pan-x">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={styles.flex}>
            {['All', ...rooms].map((room) => <Chip key={room} label={room} selected={filters.room === room} onPress={() => setFilters((current) => ({ ...current, room }))} />)}
          </ScrollView>
          </GestureDetector>
          <View style={styles.filterDivider}><Pressable accessibilityRole="button" accessibilityLabel={`Filters${activeCount ? `, ${activeCount} active` : ''}`} onPress={() => setFiltersOpen(true)} style={[styles.filterButton, activeCount > 0 && styles.filterButtonActive]}>
            <Icon name="options-outline" size={20} color={activeCount ? colors.primaryLight : colors.text} />
            {activeCount ? <View style={styles.filterBadge}><Text style={styles.badgeText}>{activeCount}</Text></View> : null}
          </Pressable></View>
        </View>
      </View>
      <View testID="devices-collection-viewport" style={styles.collectionViewport} onLayout={(event) => { if (event.nativeEvent.layout.width > 0) pageWidth.set(event.nativeEvent.layout.width); }}>
        <Animated.View {...(Platform.OS === 'web' && collection !== 'devices' ? { inert: true } : {})} testID="devices-collection-page-devices" aria-hidden={collection !== 'devices'} onLayout={(event) => devicesHeight.set(event.nativeEvent.layout.height)} pointerEvents={collection === 'devices' ? 'auto' : 'none'} accessibilityElementsHidden={collection !== 'devices'} importantForAccessibility={collection === 'devices' ? 'auto' : 'no-hide-descendants'} style={[collection !== 'devices' && styles.inactivePage, devicesStyle]}>
          {renderCollection('devices')}
        </Animated.View>
        <Animated.View {...(Platform.OS === 'web' && collection !== 'groups' ? { inert: true } : {})} testID="devices-collection-page-groups" aria-hidden={collection !== 'groups'} onLayout={(event) => groupsHeight.set(event.nativeEvent.layout.height)} pointerEvents={collection === 'groups' ? 'auto' : 'none'} accessibilityElementsHidden={collection !== 'groups'} importantForAccessibility={collection === 'groups' ? 'auto' : 'no-hide-descendants'} style={[collection !== 'groups' && styles.inactivePage, groupsStyle]}>
          {renderCollection('groups')}
        </Animated.View>
      </View>
      <Sheet visible={filtersOpen} title="Filters" subtitle={collection === 'groups' ? 'Groups match when any member matches.' : undefined} onClose={() => setFiltersOpen(false)}>
        <FilterGroup label="Room" value={filters.room} options={rooms} onChange={(room) => setFilters((current) => ({ ...current, room }))} />
        <FilterGroup label={collection === 'groups' ? 'Member protocol' : 'Protocol'} value={filters.protocol} options={protocols} onChange={(protocol) => setFilters((current) => ({ ...current, protocol }))} />
        <FilterGroup label={collection === 'groups' ? 'Member tag' : 'Tag'} value={filters.tag} options={tags} onChange={(tag) => setFilters((current) => ({ ...current, tag }))} />
        <FilterGroup label="Power" value={filters.power} options={['On', 'Off', 'Unavailable']} onChange={(power) => setFilters((current) => ({ ...current, power }))} />
        <Pressable accessibilityRole="button" onPress={() => setFilters((current) => ({ ...EMPTY_FILTERS, search: current.search }))} style={styles.clear}><Text style={styles.clearText}>Clear all filters</Text></Pressable>
      </Sheet>
      <DeviceSheet device={selectedDevice} onClose={() => setSelectedDeviceKey('')} />
      <GroupSheet group={selectedGroup} onClose={() => setSelectedGroupId('')} />
      <CreateEntitySheet kind={collection === 'groups' ? 'group' : 'device'} visible={creating} onClose={() => setCreating(false)} />
    </Screen>
    </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  segmentIndicator: { position: 'absolute', top: 4, bottom: 4, left: 4, borderRadius: radii.sm, backgroundColor: '#42564f' },
  collectionViewport: { overflow: 'hidden' },
  inactivePage: { position: 'absolute', top: 0, left: 0, right: 0 },
  flex: { flex: 1 },
  addButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  tools: { gap: spacing.md, marginTop: spacing.lg },
  filterRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  chips: { gap: spacing.sm, paddingRight: spacing.md },
  filterDivider: { borderLeftWidth: 1, borderLeftColor: colors.borderSoft, paddingLeft: spacing.sm },
  filterButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  filterButtonActive: { borderColor: colors.primary },
  filterBadge: { position: 'absolute', top: -3, right: -3, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: colors.primaryInk, fontSize: 10, fontWeight: '800' },
  count: { color: colors.muted, fontSize: 12, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', marginTop: spacing.xl, marginBottom: spacing.md },
  filterGroup: { gap: spacing.sm },
  filterLabel: { color: colors.text, fontSize: 15, fontWeight: '700' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  clear: { minHeight: 44, justifyContent: 'center' },
  clearText: { color: colors.primaryLight, fontWeight: '700' },
});
