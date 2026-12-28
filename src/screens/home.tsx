import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { Image } from 'expo-image';
import { Link, router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { FlatList, Platform, Pressable, StyleSheet, View } from 'react-native';

import { REACTIONS, type Post, type ScheduledNote } from '@/backend';
import { Radius, Spacing } from '@/constants/theme';
import { relativeTime, useT } from '@/i18n';
import { daysTogether, fromCalendarDate, toCalendarDate } from '@/lib/days-together';
import { dayKey, dayRange, memoryDays, type MemoryDay } from '@/lib/memories';
import { freshMood, moodEmoji, withAnimal } from '@/lib/personal';
import { pickPhoto, type PhotoSource } from '@/media/pick-photo';
import { useAppState } from '@/state/app-state';
import { useThemeSettings } from '@/theme';
import { Button, Card, Field, T, useTheme } from '@/ui/kit';
import { VoicePlayer, VoiceRecorder } from '@/ui/voice';
import Widget from '../../modules/widget';

/**
 * How the day is chosen. Android opens the system calendar as a dialog with
 * its own Save and Cancel. iOS shows a calendar in the page with our buttons.
 * The web has no calendar component, so the date is typed.
 */
const DATE_ENTRY = Platform.OS === 'android' ? 'dialog' : Platform.OS === 'ios' ? 'calendar' : 'typed';

function Header() {
  const { t } = useT();
  const theme = useTheme();
  const { scheme } = useThemeSettings();
  const { snapshot, run } = useAppState();
  const couple = snapshot!.couple!;

  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState(couple.togetherSince ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // A day picked in the dialog is shown at once, while it is being saved.
  const [saving, setSaving] = useState<string | null>(null);

  const shown = saving ?? couple.togetherSince;
  const days = shown ? daysTogether(shown) : null;

  function open() {
    setDate(couple.togetherSince ?? '');
    setError(null);
    setEditing(true);
  }

  async function save(value: string, optimistic: boolean) {
    if (daysTogether(value) === null) return setError(t.dateInvalid);
    setError(null);
    setBusy(true);
    if (optimistic) setSaving(value);
    const code = await run((backend) => backend.setTogetherSince(value));
    setBusy(false);
    setSaving(null);
    if (code) return setError(t.errors[code]);
    setEditing(false);
  }

  /** What the calendar opens on: the saved day, or today. */
  const pickerValue = fromCalendarDate(date) ?? new Date();

  return (
    <View style={{ gap: Spacing.sm }}>
      <View style={styles.titleRow}>
        <T tone="title" style={{ flex: 1 }} testID="couple-title">
          {withAnimal(t.togetherWith(withAnimal(couple.partnerName, couple.partner.animal)), snapshot!.me.animal)}
        </T>
        <Link href="/settings" testID="open-settings" style={{ color: theme.accent, fontSize: 16, fontWeight: '600' }}>
          {t.settings}
        </Link>
      </View>

      <Moods />

      {editing && DATE_ENTRY !== 'dialog' ? (
        <Card>
          {DATE_ENTRY === 'calendar' ? (
            <DateTimePicker
              testID="date-picker"
              mode="date"
              display="inline"
              value={pickerValue}
              maximumDate={new Date()}
              accentColor={theme.accent}
              themeVariant={scheme}
              onValueChange={(_event, picked) => setDate(toCalendarDate(picked))}
            />
          ) : (
            <Field
              testID="date-input"
              value={date}
              onChangeText={setDate}
              placeholder={t.datePlaceholder}
              keyboardType="numbers-and-punctuation"
              maxLength={10}
              autoCorrect={false}
            />
          )}
          {error ? <T tone="error">{error}</T> : null}
          <View style={styles.row}>
            <Button style={{ flex: 1 }} kind="secondary" label={t.cancel} onPress={() => setEditing(false)} />
            <Button
              style={{ flex: 1 }}
              testID="date-save"
              label={t.save}
              // An untouched calendar stands on the day it shows.
              onPress={() => void save(DATE_ENTRY === 'calendar' ? toCalendarDate(pickerValue) : date, false)}
              busy={busy}
            />
          </View>
        </Card>
      ) : (
        <>
          {days !== null ? (
            <T tone="secondary" testID="days-together" onPress={busy ? undefined : open}>
              {t.daysTogether(days)}
            </T>
          ) : (
            <T testID="set-date" style={{ color: theme.accent }} onPress={busy ? undefined : open}>
              {t.setDate}
            </T>
          )}
          {error ? <T tone="error">{error}</T> : null}
        </>
      )}

      {editing && DATE_ENTRY === 'dialog' ? (
        <DateTimePicker
          mode="date"
          presentation="dialog"
          value={pickerValue}
          // Days after today cannot be tapped.
          maximumDate={new Date()}
          accentColor={theme.accent}
          themeVariant={scheme}
          positiveButton={{ label: t.save }}
          negativeButton={{ label: t.cancel }}
          onValueChange={(_event, picked) => {
            setEditing(false);
            void save(toCalendarDate(picked), true);
          }}
          onDismiss={() => setEditing(false)}
        />
      ) : null}
    </View>
  );
}

/** The partner's mood, when it is fresh, and the way to set my own. */
function Moods() {
  const { t } = useT();
  const theme = useTheme();
  const { snapshot } = useAppState();
  const couple = snapshot!.couple!;
  const theirs = freshMood(couple.partner.mood);
  const mine = freshMood(snapshot!.me.mood);

  const line = (mood: NonNullable<typeof theirs>) =>
    [moodEmoji(mood.mood), mood.mood && mood.mood in t.moods ? t.moods[mood.mood as keyof typeof t.moods] : '', mood.status ? `«${mood.status}»` : '']
      .filter(Boolean)
      .join(' ');

  return (
    <View style={{ gap: Spacing.xs }}>
      {theirs ? (
        <T testID="partner-mood">
          {couple.partnerName}: {line(theirs)}
        </T>
      ) : null}
      <T testID="my-mood" style={{ color: theme.accent }} onPress={() => router.push('/me')}>
        {mine ? `${t.you}: ${line(mine)}` : `${withAnimal('', snapshot!.me.animal)}${t.moodSet}`}
      </T>
    </View>
  );
}

/**
 * "On this day a year ago": the most telling past day that has posts. Looked
 * up once per day and couple, not on every refresh of the feed.
 */
function OnThisDay() {
  const { t } = useT();
  const { backend, snapshot } = useAppState();
  const coupleId = snapshot!.couple!.id;
  const today = dayKey(new Date());
  const [found, setFound] = useState<{ memory: MemoryDay; posts: Post[] } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      for (const memory of memoryDays(new Date())) {
        const range = dayRange(memory.day);
        if (!range) continue;
        try {
          const posts = await backend.listPostsBetween(range.from, range.to);
          if (cancelled) return;
          if (posts.length > 0) return setFound({ memory, posts });
        } catch {
          return; // No connection: the card simply does not show.
        }
      }
      if (!cancelled) setFound(null);
    })();
    return () => {
      cancelled = true;
    };
  }, [backend, coupleId, today]);

  if (!found) return null;
  const { memory, posts } = found;
  const title =
    memory.kind === 'years' ? t.memoryYearsAgo(memory.count)
    : memory.kind === 'halfYear' ? t.memoryHalfYearAgo
    : memory.kind === 'month' ? t.memoryMonthAgo
    : t.memoryWeekAgo;
  const note = posts.find((post) => post.kind === 'note')?.body;
  const picture = posts.find((post) => post.imageUrl);
  return (
    <Card>
      <T tone="heading" testID="memory-title">
        {title}
      </T>
      <View style={[styles.row, { alignItems: 'center' }]}>
        {picture ? (
          <Image source={{ uri: picture.imageUrl!, cacheKey: picture.id }} contentFit="cover" style={{ width: 56, height: 56, borderRadius: 12 }} />
        ) : null}
        <View style={{ flex: 1 }}>
          {note ? <T numberOfLines={2}>{note}</T> : null}
          <T tone="small">{t.memoryCount(posts.length)}</T>
        </View>
      </View>
      <Button
        testID="memory-open"
        kind="secondary"
        label={t.memoryOpen}
        onPress={() => router.push({ pathname: '/memories', params: { day: memory.day } })}
      />
    </Card>
  );
}

/** The ways out of the feed: the question of the day and the calendar of memories. */
function Shortcuts() {
  const { t } = useT();
  const { backend, snapshot, version } = useAppState();
  const coupleId = snapshot!.couple!.id;
  // A dot on the button while today's question waits for my answer.
  const [waiting, setWaiting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    backend
      .questionToday()
      .then((today) => {
        if (!cancelled) setWaiting(Boolean(today) && today!.mine === null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [backend, coupleId, version]);

  return (
    <View style={styles.row}>
      <Button
        style={{ flex: 1 }}
        testID="open-question"
        kind="secondary"
        label={`${waiting ? '🔴' : '💬'} ${t.question}`}
        onPress={() => router.push('/question')}
      />
      <Button style={{ flex: 1 }} testID="open-memories" kind="secondary" label={`📅 ${t.memories}`} onPress={() => router.push('/memories')} />
    </View>
  );
}

/** Once after pairing: offers the little test that proposes the couple's colour. */
function QuizOffer() {
  const { t } = useT();
  const { snapshot } = useAppState();
  const couple = snapshot!.couple!;
  const key = `ryadom.quiz-later:${couple.id}`;
  // Hidden until the phone says the offer was not put off before.
  const [later, setLater] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void AsyncStorage.getItem(key)
      .then((value) => {
        if (!cancelled) setLater(value !== null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [key]);

  if (couple.color || later) return null;
  return (
    <Card>
      <T tone="heading">{t.quizOffer}</T>
      <T tone="secondary">{t.quizOfferText}</T>
      <Button testID="quiz-start" label={t.quizStart} onPress={() => router.push('/quiz')} />
      <Button
        testID="quiz-later"
        kind="ghost"
        label={t.quizLater}
        onPress={() => {
          setLater(true);
          void AsyncStorage.setItem(key, '1').catch(() => {});
        }}
      />
    </Card>
  );
}

/** Offers to place the widget while there is none on the home screen. */
function WidgetPrompt() {
  const { t } = useT();
  const [placed, setPlaced] = useState(() => (Widget ? Widget.placedCount() > 0 : true));
  const [manual, setManual] = useState(false);
  if (!Widget || placed) return null;

  function add() {
    // The launcher shows its own dialog; when it cannot, explain the manual way.
    if (!Widget!.requestPin()) return setManual(true);
    // The count changes only after the person confirms in the launcher.
    setTimeout(() => setPlaced(Widget!.placedCount() > 0), 4000);
  }

  return (
    <Card>
      <Button testID="add-widget" kind="secondary" label={t.addWidget} onPress={add} />
      {manual ? <T tone="small">{t.addWidgetManual}</T> : null}
    </Card>
  );
}

/** Notes that wait for their time; the author can still cancel them. */
function Scheduled() {
  const { t } = useT();
  const { backend, snapshot, version, run } = useAppState();
  const coupleId = snapshot!.couple!.id;
  const [notes, setNotes] = useState<ScheduledNote[]>([]);

  useEffect(() => {
    let cancelled = false;
    backend
      .listScheduled()
      .then((found) => {
        if (!cancelled) setNotes(found);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [backend, coupleId, version]);

  if (notes.length === 0) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    <Card>
      <T tone="heading">{t.scheduledTitle}</T>
      {notes.map((note) => {
        const at = new Date(note.deliverAt);
        return (
          <View key={note.id} style={{ gap: 2 }}>
            <T testID="scheduled-body" numberOfLines={2}>
              {note.body}
            </T>
            <View style={[styles.row, { alignItems: 'center' }]}>
              <T tone="small" testID="scheduled-time" style={{ flex: 1 }}>
                ⏰ {t.dayTitle(at.getDate(), at.getMonth(), at.getFullYear())}, {pad(at.getHours())}:{pad(at.getMinutes())}
              </T>
              <T
                tone="small"
                testID="scheduled-cancel"
                accessibilityRole="button"
                style={{ fontWeight: '700' }}
                onPress={() => void run((server) => server.cancelScheduled(note.id))}>
                {t.scheduledCancel}
              </T>
            </View>
          </View>
        );
      })}
    </Card>
  );
}

function Composer() {
  const { t } = useT();
  const theme = useTheme();
  const { scheme } = useThemeSettings();
  const { run } = useAppState();
  // Sending later: the system's calendar, then its clock.
  const [picking, setPicking] = useState<'date' | 'time' | null>(null);
  const [recording, setRecording] = useState(false);
  const [when, setWhen] = useState(() => new Date());

  async function sendLater(at: Date) {
    setBusy('later');
    const code = await run((backend) => backend.scheduleNote(text.trim(), at.toISOString()));
    setBusy(null);
    setError(code ? t.errors[code] : null);
    if (!code) setText('');
  }
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<'note' | 'later' | 'hug' | 'kiss' | PhotoSource | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function send(kind: 'note' | 'hug' | 'kiss') {
    if (busy || (kind === 'note' && !text.trim())) return;
    setBusy(kind);
    const code = await run((backend) => backend.send(kind, text));
    setBusy(null);
    setError(code ? t.errors[code] : null);
    if (!code && kind === 'note') setText('');
  }

  async function sendPhoto(source: PhotoSource) {
    if (busy) return;
    setBusy(source);
    setError(null);
    try {
      const picked = await pickPhoto(source);
      if (picked.status === 'no_permission') return setError(t.noCamera);
      if (picked.status === 'cancelled') return;
      const code = await run((backend) => backend.sendImage('photo', picked.uri));
      setError(code ? t.errors[code] : null);
    } catch {
      setError(t.errors.unknown);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <Field
        testID="note-input"
        value={text}
        onChangeText={setText}
        placeholder={t.notePlaceholder}
        multiline
        maxLength={500}
        style={{ minHeight: 84, textAlignVertical: 'top' }}
      />
      {error ? <T tone="error">{error}</T> : null}
      <View style={styles.row}>
        <Button style={{ flex: 1 }} testID="note-send" label={t.send} onPress={() => send('note')} disabled={!text.trim()} busy={busy === 'note'} />
        {Platform.OS === 'android' ? (
          <Button
            testID="note-later"
            kind="secondary"
            label={`⏰ ${t.sendLater}`}
            onPress={() => {
              // Offer the next round hour.
              const start = new Date();
              start.setHours(start.getHours() + 1, 0, 0, 0);
              setWhen(start);
              setPicking('date');
            }}
            disabled={!text.trim() || busy !== null}
            busy={busy === 'later'}
          />
        ) : null}
      </View>
      {picking ? (
        <DateTimePicker
          key={picking}
          mode={picking}
          presentation="dialog"
          value={when}
          minimumDate={new Date()}
          is24Hour
          accentColor={theme.accent}
          themeVariant={scheme}
          onValueChange={(_event, picked) => {
            if (picking === 'date') {
              const next = new Date(when);
              next.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
              setWhen(next);
              setPicking('time');
            } else {
              const next = new Date(when);
              next.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
              setPicking(null);
              void sendLater(next);
            }
          }}
          // Closing the calendar after a day was chosen must not cancel the clock that follows.
          onDismiss={() => setPicking((current) => (current === picking ? null : current))}
        />
      ) : null}
      <View style={styles.row}>
        <Button style={{ flex: 1 }} testID="send-hug" kind="secondary" label={`🤗 ${t.hug}`} onPress={() => send('hug')} busy={busy === 'hug'} />
        <Button style={{ flex: 1 }} testID="send-kiss" kind="secondary" label={`😘 ${t.kiss}`} onPress={() => send('kiss')} busy={busy === 'kiss'} />
      </View>
      <View style={styles.row}>
        <Button style={{ flex: 1 }} testID="send-camera" kind="secondary" label={`📷 ${t.camera}`} onPress={() => sendPhoto('camera')} busy={busy === 'camera'} />
        <Button style={{ flex: 1 }} testID="send-gallery" kind="secondary" label={`🖼 ${t.gallery}`} onPress={() => sendPhoto('gallery')} busy={busy === 'gallery'} />
      </View>
      {/* The canvas is saved by taking a picture of the view, which browsers cannot do. */}
      {Platform.OS !== 'web' ? (
        <View style={styles.row}>
          <Button style={{ flex: 1 }} testID="open-draw" kind="secondary" label={`✏️ ${t.draw}`} onPress={() => router.push('/draw')} />
          <Button style={{ flex: 1 }} testID="open-voice" kind="secondary" label={`🎤 ${t.voice}`} onPress={() => setRecording(true)} disabled={recording} />
        </View>
      ) : null}
      {recording ? (
        <VoiceRecorder
          onClose={() => setRecording(false)}
          onSend={async (uri, durationMs) => {
            const code = await run((backend) => backend.sendVoice(uri, durationMs));
            return code ? t.errors[code] : null;
          }}
        />
      ) : null}
    </Card>
  );
}

function Bubble({ post, mine, author }: { post: Post; mine: boolean; author: string }) {
  const { t, language } = useT();
  const theme = useTheme();
  const { run } = useAppState();
  // A long press on my own post asks whether to delete it, right under the post.
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const askDelete = mine ? () => setConfirming(true) : undefined;
  const [reacting, setReacting] = useState(false);

  async function react(emoji: string) {
    setReacting(false);
    // Tapping my own reaction again takes it back.
    const code = await run((backend) => backend.react(post.id, post.reactions.mine === emoji ? null : emoji));
    setError(code ? t.errors[code] : null);
  }

  async function remove() {
    setBusy(true);
    const code = await run((backend) => backend.deletePost(post.id));
    // On success the post leaves the feed and this component with it.
    if (code) {
      setBusy(false);
      setError(t.errors[code]);
    }
  }
  const text =
    post.kind === 'hug' ? t.sentHug
    : post.kind === 'kiss' ? t.sentKiss
    : post.kind === 'photo' ? t.sentPhoto
    : post.kind === 'drawing' ? t.sentDrawing
    : post.kind === 'voice' ? t.sentVoice
    : (post.body ?? '');
  const isImage = post.kind === 'photo' || post.kind === 'drawing';
  return (
    <View style={[styles.bubbleWrap, { alignItems: mine ? 'flex-end' : 'flex-start' }]}>
      {isImage && post.imageUrl ? (
        <Pressable
          testID={`open-image-${post.kind}`}
          accessibilityRole="imagebutton"
          accessibilityLabel={text}
          onPress={() => router.push({ pathname: '/photo', params: { id: post.id } })}
          onLongPress={askDelete}>
        <Image
          testID={`post-image-${post.kind}`}
          // The link changes every hour; the post id keeps the cached picture.
          source={{ uri: post.imageUrl, cacheKey: post.id }}
          contentFit={post.kind === 'drawing' ? 'contain' : 'cover'}
          transition={150}
          style={[styles.image, { borderColor: theme.border }]}
        />
        </Pressable>
      ) : post.kind === 'voice' ? (
        <VoicePlayer url={post.imageUrl} durationMs={post.durationMs ?? 0} mine={mine} onLongPress={askDelete} />
      ) : (
        <Pressable
          testID="post-bubble"
          onLongPress={askDelete}
          style={[
            styles.bubble,
            mine
              ? { backgroundColor: theme.bubbleMine }
              : { backgroundColor: theme.bubbleTheirs, borderWidth: 1, borderColor: theme.border },
          ]}>
          <T style={{ color: mine ? theme.bubbleMineText : theme.text }}>{text}</T>
        </Pressable>
      )}
      {error && !confirming ? <T tone="error">{error}</T> : null}
      {confirming ? (
        <View style={styles.confirm}>
          <T tone="small">{t.deletePostConfirm}</T>
          {error ? <T tone="error">{error}</T> : null}
          <View style={styles.row}>
            <Button style={{ flex: 1 }} kind="secondary" label={t.cancel} onPress={() => setConfirming(false)} disabled={busy} />
            <Button style={{ flex: 1 }} testID="delete-post" kind="danger" label={t.deletePost} onPress={remove} busy={busy} />
          </View>
        </View>
      ) : null}
      <View style={[styles.meta, { flexDirection: mine ? 'row-reverse' : 'row' }]}>
        <T tone="small">
          {author} · {relativeTime(t, language, post.createdAt)}
        </T>
        <Pressable
          testID="react-open"
          accessibilityRole="button"
          accessibilityLabel={t.react}
          hitSlop={10}
          onPress={() => setReacting(!reacting)}
          style={[styles.reactions, { backgroundColor: theme.surfaceMuted }]}>
          <T tone="small" testID="post-reactions">
            {[post.reactions.theirs, post.reactions.mine].filter(Boolean).join(' ') || '♡'}
          </T>
        </Pressable>
      </View>
      {reacting ? (
        <View style={[styles.row, { flexWrap: 'wrap' }]}>
          {REACTIONS.map((emoji) => (
            <Pressable
              key={emoji}
              testID={`react-${emoji}`}
              accessibilityRole="button"
              accessibilityLabel={emoji}
              accessibilityState={{ selected: post.reactions.mine === emoji }}
              onPress={() => void react(emoji)}
              style={[
                styles.reaction,
                { backgroundColor: theme.surfaceMuted, borderColor: post.reactions.mine === emoji ? theme.accent : 'transparent' },
              ]}>
              <T style={{ fontSize: 22, lineHeight: 28 }}>{emoji}</T>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function HomeScreen() {
  const { t } = useT();
  const { snapshot, posts } = useAppState();
  const me = snapshot!.me;
  const partnerName = snapshot!.couple!.partnerName;

  return (
    <FlatList
      testID="feed"
      data={posts}
      keyExtractor={(post) => post.id}
      contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.xl }}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={{ gap: Spacing.md }}>
          <Header />
          <QuizOffer />
          <Shortcuts />
          <OnThisDay />
          <WidgetPrompt />
          <Composer />
          <Scheduled />
        </View>
      }
      ListEmptyComponent={
        <T tone="secondary" style={{ textAlign: 'center', paddingVertical: Spacing.lg }}>
          {t.emptyFeed}
        </T>
      }
      renderItem={({ item }) => (
        <Bubble post={item} mine={item.authorId === me.id} author={item.authorId === me.id ? t.you : withAnimal(partnerName, snapshot!.couple!.partner.animal)} />
      )}
    />
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.md },
  row: { flexDirection: 'row', gap: Spacing.sm },
  bubbleWrap: { gap: Spacing.xs },
  meta: { alignItems: 'center', gap: Spacing.sm },
  reactions: { minWidth: 34, minHeight: 26, paddingHorizontal: 8, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  reaction: { width: 46, height: 46, borderRadius: 23, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  image: { width: 240, height: 240, borderRadius: Radius.lg, borderWidth: 1, backgroundColor: '#FFFFFF' },
  confirm: { width: 280, maxWidth: '100%', gap: Spacing.sm },
  bubble: { maxWidth: '85%', paddingHorizontal: Spacing.md, paddingVertical: 10, borderRadius: Radius.lg },
});
