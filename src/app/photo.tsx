import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Spacing } from '@/constants/theme';
import { viewedPost } from '@/state/viewed';
import { canSaveToGallery, saveToGallery } from '@/state/widget-sync';
import { useT } from '@/i18n';
import { clamp, DOUBLE_TAP_ZOOM, MAX_ZOOM, maxShift, MIN_ZOOM, shiftAround } from '@/lib/zoom';
import { useAppState } from '@/state/app-state';
import { T } from '@/ui/kit';

/** A second tap this soon after the first makes a double tap. */
const DOUBLE_TAP_MS = 300;

/**
 * One photo or drawing on the whole screen. Two fingers zoom, one finger
 * moves a zoomed picture, a double tap zooms in and back, a tap closes.
 */
export default function Photo() {
  const { t } = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { posts, snapshot } = useAppState();
  const { width, height } = useWindowDimensions();
  const post = posts.find((item) => item.id === id) ?? viewedPost(id);
  const url = post?.imageUrl ?? null;

  const [saved, setSaved] = useState<'idle' | 'saving' | 'done' | 'failed'>('idle');
  async function save() {
    if (!url) return;
    setSaved('saving');
    setSaved((await saveToGallery(url)) ? 'done' : 'failed');
  }

  // A tap and the Close label can both fire; leave the screen only once.
  const closed = useRef(false);
  const close = () => {
    if (closed.current) return;
    closed.current = true;
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  // The post was deleted (by either of us) while it was open: nothing to show.
  useEffect(() => {
    if (!url) close();
  }, [url]);

  const zoom = useSharedValue(1);
  const shiftX = useSharedValue(0);
  const shiftY = useSharedValue(0);
  // Where the current gesture started from.
  const zoom0 = useSharedValue(1);
  const shiftX0 = useSharedValue(0);
  const shiftY0 = useSharedValue(0);

  const pinch = usePinchGesture({
    onActivate: () => {
      'worklet';
      zoom0.set(zoom.get());
      shiftX0.set(shiftX.get());
      shiftY0.set(shiftY.get());
    },
    onUpdate: (event) => {
      'worklet';
      // A little past the limits follows the fingers and springs back on release.
      const next = clamp(zoom0.get() * event.scale, MIN_ZOOM * 0.7, MAX_ZOOM * 1.25);
      zoom.set(next);
      shiftX.set(shiftAround(event.focalX - width / 2, shiftX0.get(), zoom0.get(), next));
      shiftY.set(shiftAround(event.focalY - height / 2, shiftY0.get(), zoom0.get(), next));
    },
    onDeactivate: () => {
      'worklet';
      const settled = clamp(zoom.get(), MIN_ZOOM, MAX_ZOOM);
      zoom.set(withTiming(settled));
      shiftX.set(withTiming(clamp(shiftX.get(), -maxShift(width, settled), maxShift(width, settled))));
      shiftY.set(withTiming(clamp(shiftY.get(), -maxShift(height, settled), maxShift(height, settled))));
    },
  });

  const pan = usePanGesture({
    maxPointers: 1,
    onActivate: () => {
      'worklet';
      shiftX0.set(shiftX.get());
      shiftY0.set(shiftY.get());
    },
    onUpdate: (event) => {
      'worklet';
      const now = zoom.get();
      if (now <= MIN_ZOOM) return;
      shiftX.set(clamp(shiftX0.get() + event.translationX, -maxShift(width, now), maxShift(width, now)));
      shiftY.set(clamp(shiftY0.get() + event.translationY, -maxShift(height, now), maxShift(height, now)));
    },
  });

  const toggleZoom = (x: number, y: number) => {
    if (zoom.get() > MIN_ZOOM) {
      zoom.set(withTiming(MIN_ZOOM));
      shiftX.set(withTiming(0));
      shiftY.set(withTiming(0));
      return;
    }
    // Zoom in on the spot that was tapped.
    const limitX = maxShift(width, DOUBLE_TAP_ZOOM);
    const limitY = maxShift(height, DOUBLE_TAP_ZOOM);
    zoom.set(withTiming(DOUBLE_TAP_ZOOM));
    shiftX.set(withTiming(clamp(shiftAround(x - width / 2, 0, 1, DOUBLE_TAP_ZOOM), -limitX, limitX)));
    shiftY.set(withTiming(clamp(shiftAround(y - height / 2, 0, 1, DOUBLE_TAP_ZOOM), -limitY, limitY)));
  };

  // One tap closes, but only after waiting to see that it is not the first
  // half of a double tap. Told apart here and not by two tap gestures: in the
  // emulator those let the single tap through after a pinch.
  const closing = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => clearTimeout(closing.current ?? undefined), []);
  const tap = useTapGesture({
    runOnJS: true,
    onActivate: (event) => {
      if (closing.current) {
        clearTimeout(closing.current);
        closing.current = null;
        toggleZoom(event.x, event.y);
        return;
      }
      closing.current = setTimeout(() => {
        closing.current = null;
        close();
      }, DOUBLE_TAP_MS);
    },
  });

  const gesture = useSimultaneousGestures(pinch, pan, tap);

  const moved = useAnimatedStyle(() => ({
    transform: [{ translateX: shiftX.get() }, { translateY: shiftY.get() }, { scale: zoom.get() }],
  }));

  if (!post || !url) return <View style={styles.backdrop} />;

  const author = post.authorId === snapshot?.me.id ? t.you : (snapshot?.couple?.partnerName ?? '');
  return (
    <GestureHandlerRootView style={styles.backdrop}>
      <GestureDetector gesture={gesture}>
        <View testID="photo-screen" style={[styles.backdrop, post.kind === 'drawing' && styles.paper]} collapsable={false}>
          <Animated.View style={[StyleSheet.absoluteFill, moved]}>
            <Image
              testID="photo-full"
              source={{ uri: url, cacheKey: post.id }}
              contentFit="contain"
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        </View>
      </GestureDetector>
      <SafeAreaView style={styles.bar} pointerEvents="box-none">
        <T style={[styles.label, { flex: 1 }]} numberOfLines={1}>
          {author}
        </T>
        {canSaveToGallery() ? (
          <T
            testID="photo-save"
            accessibilityRole="button"
            style={[styles.label, { opacity: saved === 'saving' ? 0.5 : 1 }]}
            onPress={saved === 'saving' || saved === 'done' ? undefined : save}>
            {saved === 'done' ? t.savedToGallery : saved === 'failed' ? t.saveFailed : t.saveToGallery}
          </T>
        ) : null}
        <T testID="photo-close" accessibilityRole="button" style={styles.label} onPress={close}>
          {t.close}
        </T>
      </SafeAreaView>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000000', overflow: 'hidden' },
  // A drawing has a white background of its own; white around it reads as one sheet.
  paper: { backgroundColor: '#FFFFFF' },
  bar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.md,
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.sm,
  },
  label: { color: '#FFFFFF', fontWeight: '600', paddingVertical: Spacing.sm },
});
