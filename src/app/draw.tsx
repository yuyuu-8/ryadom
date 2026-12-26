import { router } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { captureRef } from 'react-native-view-shot';

import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { addPoint, strokePath, type Point } from '@/lib/stroke-path';
import { useAppState } from '@/state/app-state';
import { Button, T, useTheme } from '@/ui/kit';

const COLORS = ['#1B1416', '#E8456B', '#F59E0B', '#16A34A', '#2563EB', '#7C3AED'];
const WIDTHS = [4, 10];
/** The picture is saved as a square of this many pixels, whatever the screen. */
const SAVED_SIDE = 1024;

type Stroke = { d: string; color: string; width: number };

/** A square canvas to draw on with a finger; the result is sent like a photo. */
export default function Draw() {
  const { t } = useT();
  const theme = useTheme();
  const { run } = useAppState();

  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [live, setLive] = useState<readonly Point[]>([]);
  const [color, setColor] = useState(COLORS[1]);
  const [width, setWidth] = useState(WIDTHS[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canvas = useRef<ComponentRef<typeof View>>(null);

  // The points of the stroke in progress. A ref, because move events arrive
  // faster than React re-renders; it is only touched inside event handlers.
  const points = useRef<readonly Point[]>([]);
  const at = (event: GestureResponderEvent): Point => ({
    x: event.nativeEvent.locationX,
    y: event.nativeEvent.locationY,
  });

  function begin(event: GestureResponderEvent) {
    points.current = [at(event)];
    setLive(points.current);
  }

  function move(event: GestureResponderEvent) {
    const next = addPoint(points.current, at(event));
    if (next === points.current) return;
    points.current = next;
    setLive(next);
  }

  function finish() {
    const d = strokePath(points.current);
    points.current = [];
    setLive([]);
    if (d) setStrokes((all) => [...all, { d, color, width }]);
  }

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  async function send() {
    if (busy || strokes.length === 0 || !canvas.current) return;
    setBusy(true);
    setError(null);
    try {
      const uri = await captureRef(canvas, {
        format: 'jpg',
        quality: 0.9,
        result: 'tmpfile',
        width: SAVED_SIDE,
        height: SAVED_SIDE,
      });
      const code = await run((backend) => backend.sendImage('drawing', uri));
      if (code) return setError(t.errors[code]);
      back();
    } catch {
      setError(t.errors.unknown);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
      <View style={styles.column}>
        <View style={styles.row}>
          <T tone="heading" style={{ flex: 1 }}>
            {t.drawTitle}
          </T>
          <T testID="draw-cancel" style={{ color: theme.accent, fontWeight: '600' }} onPress={back}>
            {t.cancel}
          </T>
        </View>

        {/* Always white, also in the dark theme: the saved picture has a white background. */}
        <View
          ref={canvas}
          collapsable={false}
          testID="draw-canvas"
          style={[styles.canvas, { borderColor: theme.border }]}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={begin}
          onResponderMove={move}
          onResponderRelease={finish}
          onResponderTerminate={finish}>
          <Svg width="100%" height="100%" pointerEvents="none">
            {strokes.map((stroke, index) => (
              <Path
                key={index}
                d={stroke.d}
                stroke={stroke.color}
                strokeWidth={stroke.width}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            ))}
            {live.length > 0 ? (
              <Path
                d={strokePath(live)}
                stroke={color}
                strokeWidth={width}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            ) : null}
          </Svg>
        </View>

        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          {COLORS.map((value) => (
            <Pressable
              key={value}
              testID={`draw-color-${value}`}
              accessibilityRole="button"
              accessibilityState={{ selected: value === color }}
              onPress={() => setColor(value)}
              style={[
                styles.swatch,
                { backgroundColor: value, borderColor: value === color ? theme.text : 'transparent' },
              ]}
            />
          ))}
          {WIDTHS.map((value) => (
            <Pressable
              key={value}
              testID={`draw-width-${value}`}
              accessibilityRole="button"
              accessibilityState={{ selected: value === width }}
              onPress={() => setWidth(value)}
              style={[styles.swatch, styles.widthButton, { borderColor: value === width ? theme.text : theme.border }]}>
              <View style={{ width: value + 4, height: value + 4, borderRadius: value, backgroundColor: color }} />
            </Pressable>
          ))}
        </View>

        <View style={styles.row}>
          <Button
            style={{ flex: 1 }}
            testID="draw-undo"
            kind="secondary"
            label={t.undo}
            disabled={strokes.length === 0}
            onPress={() => setStrokes((all) => all.slice(0, -1))}
          />
          <Button
            style={{ flex: 1 }}
            testID="draw-clear"
            kind="secondary"
            label={t.clear}
            disabled={strokes.length === 0}
            onPress={() => setStrokes([])}
          />
        </View>
        {error ? <T tone="error">{error}</T> : null}
        <Button testID="draw-send" label={t.send} onPress={send} disabled={strokes.length === 0} busy={busy} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  column: { flex: 1, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', padding: Spacing.md, gap: Spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  canvas: {
    width: '100%',
    aspectRatio: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderRadius: Radius.lg,
    overflow: 'hidden',
  },
  swatch: { width: 34, height: 34, borderRadius: 17, borderWidth: 3 },
  widthButton: { alignItems: 'center', justifyContent: 'center', borderWidth: 2, backgroundColor: '#FFFFFF' },
});
