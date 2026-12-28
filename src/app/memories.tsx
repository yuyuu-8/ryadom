import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import type { Post } from '@/backend';
import { Radius, Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { countByDay, dayKey, dayRange, monthGrid, monthRange } from '@/lib/memories';
import { withAnimal } from '@/lib/personal';
import { useAppState } from '@/state/app-state';
import { setViewedPost } from '@/state/viewed';
import { Button, Card, T, useTheme } from '@/ui/kit';
import { Screen } from '@/ui/screen';

const pad = (n: number) => String(n).padStart(2, '0');

/** One post of a past day: read only, a picture opens on the whole screen. */
function Memory({ post, author, mine }: { post: Post; author: string; mine: boolean }) {
  const { t } = useT();
  const theme = useTheme();
  const text =
    post.kind === 'hug' ? t.sentHug
    : post.kind === 'kiss' ? t.sentKiss
    : post.kind === 'photo' ? t.sentPhoto
    : post.kind === 'drawing' ? t.sentDrawing
    : post.kind === 'voice' ? t.sentVoice
    : (post.body ?? '');
  const time = new Date(post.createdAt);
  const isImage = (post.kind === 'photo' || post.kind === 'drawing') && post.imageUrl;
  return (
    <View style={{ gap: Spacing.xs, alignItems: mine ? 'flex-end' : 'flex-start' }}>
      {isImage ? (
        <Pressable
          testID="memory-image"
          accessibilityRole="imagebutton"
          accessibilityLabel={text}
          onPress={() => {
            setViewedPost(post);
            router.push({ pathname: '/photo', params: { id: post.id } });
          }}>
          <Image
            source={{ uri: post.imageUrl!, cacheKey: post.id }}
            contentFit={post.kind === 'drawing' ? 'contain' : 'cover'}
            style={{ width: 200, height: 200, borderRadius: Radius.lg, borderWidth: 1, borderColor: theme.border, backgroundColor: '#FFFFFF' }}
          />
        </Pressable>
      ) : (
        <View
          style={{
            maxWidth: '85%',
            paddingHorizontal: Spacing.md,
            paddingVertical: 10,
            borderRadius: Radius.lg,
            backgroundColor: mine ? theme.bubbleMine : theme.bubbleTheirs,
            borderWidth: mine ? 0 : 1,
            borderColor: theme.border,
          }}>
          <T testID="memory-text" style={{ color: mine ? theme.bubbleMineText : theme.text }}>
            {text}
          </T>
        </View>
      )}
      <T tone="small">
        {author} · {pad(time.getHours())}:{pad(time.getMinutes())}
        {post.reactions.mine || post.reactions.theirs ? ` · ${[post.reactions.theirs, post.reactions.mine].filter(Boolean).join(' ')}` : ''}
      </T>
    </View>
  );
}

/** A calendar of everything the couple sent: marked days, and the posts of the chosen day. */
export default function Memories() {
  const { t } = useT();
  const theme = useTheme();
  const { backend, snapshot } = useAppState();
  const params = useLocalSearchParams<{ day?: string }>();
  const today = new Date();
  const opened = params.day && dayRange(params.day) ? params.day : null;

  const [month, setMonth] = useState(() => {
    const [year, monthNumber] = (opened ?? dayKey(today)).split('-').map(Number);
    return { year, month: monthNumber - 1 };
  });
  const [day, setDay] = useState<string | null>(opened);
  const [marks, setMarks] = useState<Map<string, number>>(new Map());
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [failed, setFailed] = useState(false);

  const coupleId = snapshot?.couple?.id;

  useEffect(() => {
    if (!coupleId) return;
    let cancelled = false;
    const range = monthRange(month.year, month.month);
    backend
      .listPostTimes(range.from, range.to)
      .then((times) => {
        if (!cancelled) setMarks(countByDay(times));
      })
      .catch(() => {
        if (!cancelled) setMarks(new Map());
      });
    return () => {
      cancelled = true;
    };
  }, [backend, coupleId, month]);

  useEffect(() => {
    const range = day ? dayRange(day) : null;
    if (!coupleId || !range) return;
    let cancelled = false;
    backend
      .listPostsBetween(range.from, range.to)
      .then((found) => {
        if (cancelled) return;
        setPosts(found);
        setFailed(false);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [backend, coupleId, day]);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const step = (by: number) => {
    const next = new Date(month.year, month.month + by, 1);
    setMonth({ year: next.getFullYear(), month: next.getMonth() });
  };
  const pick = (key: string) => {
    setPosts(null);
    setFailed(false);
    setDay(key);
  };
  const isThisMonth = month.year === today.getFullYear() && month.month === today.getMonth();
  const me = snapshot?.me;
  const couple = snapshot?.couple;
  const chosen = day ? day.split('-').map(Number) : null;

  return (
    <Screen>
      <View style={{ gap: Spacing.lg }}>
        <T tone="title">{t.memories}</T>

        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <T testID="month-prev" accessibilityRole="button" style={{ color: theme.accent, fontSize: 24, paddingHorizontal: Spacing.md }} onPress={() => step(-1)}>
              ‹
            </T>
            <T tone="heading" testID="month-title" style={{ flex: 1, textAlign: 'center' }}>
              {t.months[month.month]} {month.year}
            </T>
            <T
              testID="month-next"
              accessibilityRole="button"
              style={{ color: theme.accent, fontSize: 24, paddingHorizontal: Spacing.md, opacity: isThisMonth ? 0.25 : 1 }}
              onPress={isThisMonth ? undefined : () => step(1)}>
              ›
            </T>
          </View>
          <View style={{ flexDirection: 'row' }}>
            {t.weekdays.map((name) => (
              <T key={name} tone="small" style={{ flex: 1, textAlign: 'center' }}>
                {name}
              </T>
            ))}
          </View>
          {monthGrid(month.year, month.month).map((row, index) => (
            <View key={index} style={{ flexDirection: 'row' }}>
              {row.map((date, cell) => {
                if (!date) return <View key={cell} style={{ flex: 1 }} />;
                const key = `${String(month.year).padStart(4, '0')}-${pad(month.month + 1)}-${pad(date)}`;
                const count = marks.get(key) ?? 0;
                const on = key === day;
                return (
                  <Pressable
                    key={cell}
                    testID={`day-${key}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${t.dayTitle(date, month.month, month.year)}${count ? `, ${t.memoryCount(count)}` : ''}`}
                    accessibilityState={{ selected: on }}
                    onPress={() => pick(key)}
                    style={{ flex: 1, alignItems: 'center', paddingVertical: 3 }}>
                    <View
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 19,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: on ? theme.accent : count ? theme.surfaceMuted : 'transparent',
                        borderWidth: key === dayKey(today) ? 1 : 0,
                        borderColor: theme.accent,
                      }}>
                      <Text style={{ fontSize: 15, fontWeight: count ? '700' : '400', color: on ? theme.accentText : count ? theme.accent : theme.textSecondary }}>
                        {date}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
          {!day ? <T tone="small">{t.memoriesPickDay}</T> : null}
        </Card>

        {chosen && me && couple ? (
          <View style={{ gap: Spacing.md }}>
            <T tone="heading" testID="day-title">
              {t.dayTitle(chosen[2], chosen[1] - 1, chosen[0])}
            </T>
            {failed ? (
              <T tone="error">{t.errors.network}</T>
            ) : posts === null ? (
              <ActivityIndicator color={theme.accent} />
            ) : posts.length === 0 ? (
              <T tone="secondary" testID="day-empty">
                {t.memoriesEmptyDay}
              </T>
            ) : (
              posts.map((post) => (
                <Memory
                  key={post.id}
                  post={post}
                  mine={post.authorId === me.id}
                  author={post.authorId === me.id ? t.you : withAnimal(couple.partnerName, couple.partner.animal)}
                />
              ))
            )}
          </View>
        ) : null}

        <Button testID="memories-back" kind="secondary" label="←" onPress={back} />
      </View>
    </Screen>
  );
}
