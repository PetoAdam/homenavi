import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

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
      <Icon name={icons[entry.icon] || 'cloud-outline'} size={20} color={colors.warm} />
      <Text style={styles.forecastTemp}>{format(entry.temp_c)}°</Text>
    </View>
  ));
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="Open weather details" onPress={() => setDetail(true)}>
        <View style={styles.header}><View style={styles.titleRow}><Icon name="sunny-outline" size={17} color={colors.primaryLight} /><Text accessibilityRole="header" style={styles.title}>Weather</Text></View><Text numberOfLines={1} style={styles.small}>{offline && data && !data.error && !data.empty ? 'Last known' : location}</Text></View>
        {loading && !data ? <View style={styles.gap}><SkeletonBlock width={96} height={42} /><SkeletonBlock width="70%" /></View> : unavailable ? <Text style={styles.muted}>{unavailable}</Text> : <>
          <View style={styles.main}>
            <Icon name={icons[current.icon] || 'cloud-outline'} size={44} color={colors.warm} />
            <View style={styles.flex}><Text style={styles.temperature}>{format(current.temp_c)}°<Text style={styles.unit}>{unit}</Text></Text><Text style={styles.muted}>{current.desc || 'Weather'}</Text></View>
            <Text style={styles.muted}>H {format(current.hi_c)}°{'\n'}L {format(current.lo_c)}°</Text>
          </View>
          {hourly.length ? <View style={styles.forecast}>{forecast(hourly.slice(0, 4))}</View> : null}
        </>}
        <Text style={styles.link}>View forecast ›</Text>
      </Pressable>
      <Sheet visible={detail} title="Weather" subtitle={location} onClose={() => setDetail(false)}>
        {offline ? <Text style={styles.muted}>{data && !data.error && !data.empty ? 'Offline · showing last known weather' : 'Offline'}</Text> : null}
        {loading && !data ? <Text style={styles.muted}>Loading weather…</Text> : unavailable ? <Text style={styles.muted}>{unavailable}</Text> : <>
          <Text style={styles.temperature}>{format(current.temp_c)}°{unit}</Text>
          <Text style={styles.muted}>{current.desc || 'Weather'} · H {format(current.hi_c)}° · L {format(current.lo_c)}°</Text>
          <Text accessibilityRole="header" style={styles.section}>Next 24 hours</Text>
          {hourly.length ? <View style={styles.forecastWrap}>{forecast(hourly)}</View> : <Text style={styles.muted}>Hourly forecast unavailable.</Text>}
          <Text accessibilityRole="header" style={styles.section}>Next 7 days</Text>
          {weekly.length ? <View style={styles.forecastWrap}>{forecast(weekly)}</View> : <Text style={styles.muted}>Daily forecast unavailable.</Text>}
        </>}
        <Text style={styles.muted}>Dismiss this view to change weather settings on the widget.</Text>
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
  main: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.lg },
  temperature: { color: colors.text, fontSize: 40, fontWeight: '800', letterSpacing: -2 },
  unit: { fontSize: 14, letterSpacing: 0 },
  forecast: { flexDirection: 'row', borderTopWidth: 1, borderColor: colors.borderSoft, paddingTop: spacing.md },
  forecastWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  forecastItem: { flexGrow: 1, minWidth: 55, alignItems: 'center', gap: 5 },
  forecastTemp: { color: colors.text, fontWeight: '700', fontSize: 13 },
  section: { color: colors.text, fontSize: 16, fontWeight: '700' },
  link: { color: colors.primaryLight, marginTop: spacing.md, fontSize: 13, fontWeight: '700' },
});
