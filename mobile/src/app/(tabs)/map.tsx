import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { DeviceCard, DeviceSheet } from '@/components/devices/DeviceComponents';
import { FloorPlan, roomSummary } from '@/components/map/FloorPlan';
import { MapEditor } from '@/components/map/MapEditor';
import { EmptyState, Icon } from '@/components/ui/primitives';
import { Screen } from '@/components/ui/Screen';
import { ResponsiveGrid } from '@/components/ui/ResponsiveGrid';
import { LoadingSkeleton } from '@/components/ui/Skeletons';
import { CacheAge } from '@/components/ui/CacheAge';
import { useHomeData } from '@/state/HomeDataProvider';
import { useSession } from '@/state/SessionProvider';
import { colors, spacing } from '@/theme/tokens';

export default function MapScreen() {
  const { loading, rooms, devices, offline, refresh, missingOfflineDomains, domainErrors } = useHomeData();
  const { client } = useSession();
  const [editing, setEditing] = useState(false);
  const [chosenRoomId, setSelectedRoomId] = useState('');
  const [selectedDeviceKey, setSelectedDeviceKey] = useState('');
  const selectedRoomId = rooms.some((item) => item.id === chosenRoomId) ? chosenRoomId : rooms[0]?.id || '';
  const room = rooms.find((item) => item.id === selectedRoomId);
  const selectedDevice = devices.find((device) => device.key === selectedDeviceKey) || null;
  return (
    <Screen title="Home map" subtitle="Choose a room to see and control its devices.">
      <CacheAge domains={[{ domain: 'rooms', label: 'Rooms' }, { domain: 'ersDevices', label: 'Placements' }]} />
      {loading && !rooms.length ? <LoadingSkeleton variant="map" label="map" /> : null}
      {!loading && !rooms.some((item) => item.geometry.length >= 3) ? <Pressable accessibilityRole="button" accessibilityLabel="Edit map" disabled={!client || offline} onPress={() => setEditing(true)} style={styles.edit}><Icon name="create-outline" color={colors.primaryLight} /></Pressable> : null}
      {offline ? <Text style={styles.mapHint}>Reconnect to edit your map.</Text> : null}
      {!loading && !rooms.length ? <EmptyState icon="map-outline" title={(offline && missingOfflineDomains?.includes('rooms')) || domainErrors?.rooms ? 'Rooms unavailable' : 'No rooms yet'} message={offline || domainErrors?.rooms ? 'Reconnect to load or edit rooms.' : 'Use Edit map to draw your first room.'} /> : null}
      {rooms.length > 0 && !rooms.some((item) => item.geometry.length >= 3) ? <Text style={styles.mapHint}>No floor plan has been drawn yet. Choose Edit map to draw your rooms.</Text> : null}
      {rooms.length ? <FloorPlan rooms={rooms} devices={devices} selectedRoomId={selectedRoomId} onSelect={setSelectedRoomId} onSelectDevice={(device) => { if (device.roomId) setSelectedRoomId(device.roomId); setSelectedDeviceKey(device.key); }} onEdit={() => setEditing(true)} editDisabled={!client || offline} /> : null}
      {room ? (
        <View style={styles.room}>
          <View style={styles.heading}>
            <Text accessibilityRole="header" style={styles.title}>{room.name}</Text>
            <Text style={styles.meta}>{roomSummary(room)}</Text>
          </View>
          {room.temperature ? <Text style={styles.meta}>Temperature from {room.devices.find((device: any) => device.key === room.temperature.sourceDeviceId)?.name || 'room sensor'}</Text> : null}
          {room.devices.length ? (
            <ResponsiveGrid testID="room-devices-grid">
              {room.devices.map((device: any) => <DeviceCard key={device.key} device={device} onOpen={() => setSelectedDeviceKey(device.key)} />)}
            </ResponsiveGrid>
          ) : <EmptyState icon="cube-outline" title="No devices in this room" message="Assign devices to this room in the HomeNavi web app." />}
        </View>
      ) : null}
      <DeviceSheet device={selectedDevice} onClose={() => setSelectedDeviceKey('')} />
      {client ? <MapEditor visible={editing} rooms={rooms} devices={devices} client={client} offline={offline} onClose={() => setEditing(false)} onSaved={refresh} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  room: { marginTop: spacing.xxl, gap: spacing.sm },
  heading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: spacing.sm },
  title: { color: colors.text, fontSize: 20, fontWeight: '800' },
  meta: { color: colors.muted, fontSize: 13 },
  mapHint: { color: colors.muted, fontSize: 13, lineHeight: 19, marginBottom: spacing.md },
  edit: { alignSelf: 'flex-end', width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderRadius: 12 },
});
