import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { useAppState } from '@/state/app-state';
import { T } from '@/ui/kit';

/** One photo or drawing on the whole screen. A tap anywhere closes it. */
export default function Photo() {
  const { t } = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { posts, snapshot } = useAppState();
  const post = posts.find((item) => item.id === id);
  const url = post?.imageUrl ?? null;

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  // The post was deleted (by either of us) while it was open: nothing to show.
  useEffect(() => {
    if (!url) close();
  }, [url]);

  if (!post || !url) return <View style={styles.backdrop} />;

  const author = post.authorId === snapshot?.me.id ? t.you : (snapshot?.couple?.partnerName ?? '');
  return (
    <Pressable testID="photo-screen" style={styles.backdrop} onPress={close} accessibilityLabel={t.close}>
      <Image
        testID="photo-full"
        source={{ uri: url, cacheKey: post.id }}
        contentFit="contain"
        style={[StyleSheet.absoluteFill, post.kind === 'drawing' && styles.paper]}
      />
      <SafeAreaView style={styles.bar} pointerEvents="box-none">
        <T style={styles.label}>{author}</T>
        <T testID="photo-close" accessibilityRole="button" style={styles.label} onPress={close}>
          {t.close}
        </T>
      </SafeAreaView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000000' },
  // A drawing has a white background of its own; white around it reads as one sheet.
  paper: { backgroundColor: '#FFFFFF' },
  bar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.sm,
  },
  label: { color: '#FFFFFF', fontWeight: '600', paddingVertical: Spacing.sm },
});
