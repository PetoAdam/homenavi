import { Children, ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { spacing } from '@/theme/tokens';

const MIN_COLUMN_WIDTH = 340;
const MAX_COLUMNS = 3;

export function responsiveColumnCount(width: number) {
  if (!Number.isFinite(width) || width <= 0) return 1;
  return Math.max(1, Math.min(MAX_COLUMNS, Math.floor((width + spacing.md) / (MIN_COLUMN_WIDTH + spacing.md))));
}

export function ResponsiveGrid({ children, singleColumn = false, testID }: { children: ReactNode; singleColumn?: boolean; testID?: string }) {
  const [width, setWidth] = useState(0);
  const columns = singleColumn ? 1 : responsiveColumnCount(width);
  const cellWidth = columns > 1 ? (width - spacing.md * (columns - 1)) / columns : '100%';

  return (
    <View testID={testID} onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={singleColumn ? styles.stack : styles.grid}>
      {singleColumn ? children : Children.map(children, (child) => child == null ? null : (
        <View testID={testID ? `${testID}-item` : undefined} style={{ width: cellWidth }}>{child}</View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md },
  stack: { flexDirection: 'column' },
});
