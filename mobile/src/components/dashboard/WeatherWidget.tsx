import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Icon, IconName, SkeletonBlock } from '@/components/ui/primitives';
import { Sheet } from '@/components/ui/Sheet';
import { useHomeData } from '@/state/HomeDataProvider';
import { colors, spacing } from '@/theme/tokens';

const icons: Record<string, IconName> = {
  sun: 'sunny-outline', cloud_sun: 'partly-sunny-outline', cloud: 'cloud-outline',
  rain: 'rainy-outline', snow: 'snow-outline', storm: 'thunderstorm-outline',
  wind: 'cloudy-outline', fog: 'cloudy-outline',
};

function temperature(value: unknown, unit: string) {
  if (value === null || value === undefined || value === '') return '--';
  const number = Number(value);
  return Number.isFinite(number) ? String(Math.round(unit === 'F' ? number * 9 / 5 + 32 : number)) : '--';
}

export function WeatherWidget({ settings }: { settings: Record<string, any> }) {
  const { getWeather, offline } = useHomeData();
  const [detail, setDetail] = useState(false);
  const [weather, setWeather] = useState<{ key: string; data: any } | null>(null);
  const key = JSON.stringify([settings.lat, settings.lon, settings.city, settings.location]);
  useEffect(() => {
    let active = true;
    if (offline) return () => { active = false; };
    const [lat, lon, city, location] = JSON.parse(key);
    const hasCoordinates = lat !== null && lon !== null && lat !== '' && lon !== '' && Number.isFinite(Number(lat)) && Number.isFinite(Number(lon));
    void getWeather(hasCoordinates ? { lat, lon, city, location } : { city, location }).then((data) => {
      if (active) setWeather({ key, data: data?.empty || data?.error || (data?.current && typeof data.current === 'object') ? data : { error: 'Weather is unavailable.' } });
    }).catch(() => {
      if (active) setWeather({ key, data: { error: 'Weather is unavailable.' } });
    });
    return () => { active = false; };
  }, [getWeather, key, offline]);
  const data = weather?.key === key ? weather.data : null;
  const loading = !offline && !data;
  const current = data?.current || {};
  const unit = String(settings.unit || 'c').toLowerCase() === 'f' ? 'F' : 'C';
  const format = (value: unknown) => temperature(value, unit);
  const location = settings.location_name || data?.city || settings.city || settings.location || 'Weather';
  const unavailable = data?.empty ? 'Select a city in weather settings.' : data?.error || (!data ? (offline ? 'Weather is unavailable offline.' : 'Weather is unavailable.') : '');
  const hourly = Array.isArray(data?.daily) ? data.daily.slice(0, 24) : [];
  const weekly = Array.isArray(data?.weekly) ? data.weekly.slice(0, 7) : [];
  const forecast = (entries: any[]) => entries.map((entry, index) => (
    <View key={index} style={styles.forecastItem}>
      <Text style={styles.small}>{entry.hour !== undefined ? `${String(entry.hour).padStart(2, '0')}:00` : entry.day || '—'}</Text>
      <Icon name={icons[entry.icon] || 'cloud-outline'} size={22} color={colors.warm} />
      <Text style={styles.forecastTemp}>{format(entry.temp_c)}°</Text>
    </View>
  ));
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="Open weather details" onPress={() => setDetail(true)}>
        <View style={styles.header}><View style={styles.titleRow}><Icon name="sunny-outline" size={17} color={colors.primaryLight} /><Text accessibilityRole="header" style={styles.title}>Weather</Text></View><Text numberOfLines={1} style={styles.small}>{offline && data && !data.error && !data.empty ? 'Last known' : location}</Text></View>
        {loading && !data ? <View style={styles.gap}><SkeletonBlock width={96} height={42} /><SkeletonBlock width="70%" /></View> : unavailable ? <Text style={styles.muted}>{unavailable}</Text> : <>
          <View style={styles.main}>
            <View style={styles.flex}><Text style={styles.temperature}>{format(current.temp_c)}°<Text style={styles.unit}>{unit}</Text></Text><Text numberOfLines={2} style={styles.condition}>{current.desc || 'Weather'}</Text><Text style={styles.small}>H {format(current.hi_c)}°  ·  L {format(current.lo_c)}°</Text></View>
            <View style={styles.heroIcon}><Icon name={icons[current.icon] || 'cloud-outline'} size={48} color={colors.warm} /></View>
          </View>
          {hourly.length ? <View style={styles.forecast}>{forecast(hourly.slice(0, 4))}</View> : null}
        </>}
        <Text style={styles.link}>View forecast ›</Text>
      </Pressable>
      <Sheet visible={detail} title="Weather" subtitle={location} onClose={() => setDetail(false)}>
        {offline ? <Text style={styles.muted}>{data && !data.error && !data.empty ? 'Offline · showing last known weather' : 'Offline'}</Text> : null}
        {loading && !data ? <Text style={styles.muted}>Loading weather…</Text> : unavailable ? <Text style={styles.muted}>{unavailable}</Text> : <>
          <View style={styles.detailHero}>
            <View style={styles.flex}><Text style={styles.detailEyebrow}>CURRENT CONDITIONS</Text><Text style={styles.detailTemperature}>{format(current.temp_c)}°{unit}</Text><Text style={styles.condition}>{current.desc || 'Weather'}</Text><Text style={styles.muted}>High {format(current.hi_c)}°  ·  Low {format(current.lo_c)}°</Text></View>
            <Icon name={icons[current.icon] || 'cloud-outline'} size={58} color={colors.warm} />
          </View>
          <View style={styles.sectionHeading}><Text accessibilityRole="header" style={styles.section}>Hourly forecast</Text><Text style={styles.small}>Next 24 hours</Text></View>
          {hourly.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hourlyStrip} accessibilityLabel="Hourly forecast">{hourly.map((entry: any, index: number) => <View key={index} style={styles.hourlyItem}><Text style={styles.small}>{entry.hour !== undefined ? `${String(entry.hour).padStart(2, '0')}:00` : '—'}</Text><Icon name={icons[entry.icon] || 'cloud-outline'} size={23} color={colors.warm} /><Text style={styles.forecastTemp}>{format(entry.temp_c)}°</Text></View>)}</ScrollView> : <Text style={styles.muted}>Hourly forecast unavailable.</Text>}
          <View style={styles.sectionHeading}><Text accessibilityRole="header" style={styles.section}>Daily forecast</Text><Text style={styles.small}>Next 7 days</Text></View>
          {weekly.length ? <View style={styles.weekly}>{weekly.map((entry: any, index: number) => <View key={index} style={styles.dayRow}><Text style={[styles.dayName, styles.flex]}>{entry.day || '—'}</Text><Icon name={icons[entry.icon] || 'cloud-outline'} size={21} color={colors.warm} /><Text style={styles.dayTemperature}>{format(entry.temp_c)}°{unit}</Text></View>)}</View> : <Text style={styles.muted}>Daily forecast unavailable.</Text>}
        </>}
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 }, gap: { gap: spacing.md },
  header: { minHeight: 44, paddingRight: 52, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  titleRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { color: colors.text, fontSize: 15, fontWeight: '800', flexShrink: 1 },
  small: { color: colors.muted, fontSize: 12, flexShrink: 1 },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 20 },
  main: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.md },
  heroIcon: { width: 70, height: 70, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(242,216,158,0.10)' },
  temperature: { color: colors.text, fontSize: 40, fontWeight: '800', letterSpacing: -2 },
  unit: { fontSize: 14, letterSpacing: 0 },
  condition: { color: colors.text, fontSize: 15, fontWeight: '700', marginBottom: spacing.xs },
  forecast: { flexDirection: 'row', borderTopWidth: 1, borderColor: colors.borderSoft, paddingTop: spacing.md },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  hourlyStrip: { gap: spacing.sm, paddingRight: spacing.sm },
  hourlyItem: { width: 68, minHeight: 100, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, backgroundColor: colors.surfaceDeep, borderRadius: 16 },
  forecastItem: { width: '25%', alignItems: 'center', gap: 5, paddingVertical: spacing.xs },
  forecastTemp: { color: colors.text, fontWeight: '700', fontSize: 13 },
  section: { color: colors.text, fontSize: 16, fontWeight: '700' },
  detailHero: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.surfaceDeep, borderRadius: 20, padding: spacing.lg },
  detailEyebrow: { color: colors.primaryLight, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  detailTemperature: { color: colors.text, fontSize: 44, fontWeight: '800', letterSpacing: -2 },
  weekly: { backgroundColor: colors.surfaceDeep, borderRadius: 16, paddingHorizontal: spacing.lg },
  dayRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.borderSoft },
  dayName: { color: colors.text, fontSize: 14, fontWeight: '600' },
  dayTemperature: { color: colors.text, fontSize: 15, fontWeight: '800', minWidth: 52, textAlign: 'right' },
  link: { color: colors.primaryLight, marginTop: spacing.md, fontSize: 13, fontWeight: '700' },
});
