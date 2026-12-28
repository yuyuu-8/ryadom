import { Pressable, Text, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { BASE_TONE, COUPLE_COLORS, type CoupleColor } from '@/lib/palette';
import { useTheme } from '@/ui/kit';

/** The palette as round swatches; the chosen one has a ring. */
export function Swatches({ value, onPick, disabled }: { value: CoupleColor | null; onPick: (color: CoupleColor) => void; disabled?: boolean }) {
  const { t } = useT();
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
      {COUPLE_COLORS.map((color) => (
        <Pressable
          key={color}
          testID={`color-${color}`}
          accessibilityRole="radio"
          accessibilityLabel={t.colorNames[color]}
          accessibilityState={{ selected: value === color, disabled }}
          disabled={disabled}
          onPress={() => onPick(color)}
          style={{
            width: 46,
            height: 46,
            borderRadius: 23,
            borderWidth: 3,
            borderColor: value === color ? theme.text : 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: disabled ? 0.5 : 1,
          }}>
          <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: BASE_TONE[color] }} />
        </Pressable>
      ))}
    </View>
  );
}

/** A row of choices where one is on, like a segmented control. */
export function Choice<V extends string>({
  options,
  value,
  onPick,
  testID,
}: {
  options: readonly { value: V; label: string }[];
  value: V;
  onPick: (value: V) => void;
  testID?: string;
}) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: theme.surfaceMuted, borderRadius: 14, padding: 4, gap: 4 }}>
      {options.map((option) => {
        const on = option.value === value;
        return (
          <Pressable
            key={option.value}
            testID={testID ? `${testID}-${option.value}` : undefined}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            onPress={() => onPick(option.value)}
            style={{
              flex: 1,
              minHeight: 42,
              borderRadius: 11,
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: 6,
              backgroundColor: on ? theme.surface : 'transparent',
            }}>
            <TLabel on={on} label={option.label} />
          </Pressable>
        );
      })}
    </View>
  );
}


function TLabel({ on, label }: { on: boolean; label: string }) {
  const theme = useTheme();
  return (
    <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: on ? theme.text : theme.textSecondary, fontWeight: on ? '700' : '500', fontSize: 14 }}>
      {label}
    </Text>
  );
}
