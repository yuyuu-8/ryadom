import { Link } from 'expo-router';
import { useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import type { Post } from '@/backend';
import { Radius, Spacing } from '@/constants/theme';
import { relativeTime, useT } from '@/i18n';
import { daysTogether } from '@/lib/days-together';
import { useAppState } from '@/state/app-state';
import { Button, Card, Field, T, useTheme } from '@/ui/kit';
import Widget from '../../modules/widget';

function Header() {
  const { t } = useT();
  const theme = useTheme();
  const { snapshot, run } = useAppState();
  const couple = snapshot!.couple!;
  const days = couple.togetherSince ? daysTogether(couple.togetherSince) : null;

  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState(couple.togetherSince ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function saveDate() {
    if (daysTogether(date) === null) return setError(t.dateInvalid);
    setBusy(true);
    const code = await run((backend) => backend.setTogetherSince(date));
    setBusy(false);
    if (code) return setError(t.errors[code]);
    setEditing(false);
    setError(null);
  }

  return (
    <View style={{ gap: Spacing.sm }}>
      <View style={styles.titleRow}>
        <T tone="title" style={{ flex: 1 }} testID="couple-title">
          {t.togetherWith(couple.partnerName)}
        </T>
        <Link href="/settings" testID="open-settings" style={{ color: theme.accent, fontSize: 16, fontWeight: '600' }}>
          {t.settings}
        </Link>
      </View>

      {editing ? (
        <Card>
          <Field
            testID="date-input"
            value={date}
            onChangeText={setDate}
            placeholder={t.datePlaceholder}
            keyboardType="numbers-and-punctuation"
            maxLength={10}
            autoCorrect={false}
          />
          {error ? <T tone="error">{error}</T> : null}
          <View style={styles.row}>
            <Button style={{ flex: 1 }} kind="secondary" label={t.cancel} onPress={() => setEditing(false)} />
            <Button style={{ flex: 1 }} testID="date-save" label={t.save} onPress={saveDate} busy={busy} />
          </View>
        </Card>
      ) : days !== null ? (
        <T tone="secondary" testID="days-together" onPress={() => setEditing(true)}>
          {t.daysTogether(days)}
        </T>
      ) : (
        <T testID="set-date" style={{ color: theme.accent }} onPress={() => setEditing(true)}>
          {t.setDate}
        </T>
      )}
    </View>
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

function Composer() {
  const { t } = useT();
  const { run } = useAppState();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<'note' | 'hug' | 'kiss' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function send(kind: 'note' | 'hug' | 'kiss') {
    if (busy || (kind === 'note' && !text.trim())) return;
    setBusy(kind);
    const code = await run((backend) => backend.send(kind, text));
    setBusy(null);
    setError(code ? t.errors[code] : null);
    if (!code && kind === 'note') setText('');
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
      <Button testID="note-send" label={t.send} onPress={() => send('note')} disabled={!text.trim()} busy={busy === 'note'} />
      <View style={styles.row}>
        <Button style={{ flex: 1 }} testID="send-hug" kind="secondary" label={`🤗 ${t.hug}`} onPress={() => send('hug')} busy={busy === 'hug'} />
        <Button style={{ flex: 1 }} testID="send-kiss" kind="secondary" label={`😘 ${t.kiss}`} onPress={() => send('kiss')} busy={busy === 'kiss'} />
      </View>
    </Card>
  );
}

function Bubble({ post, mine, author }: { post: Post; mine: boolean; author: string }) {
  const { t, language } = useT();
  const theme = useTheme();
  const text = post.kind === 'hug' ? t.sentHug : post.kind === 'kiss' ? t.sentKiss : (post.body ?? '');
  return (
    <View style={[styles.bubbleWrap, { alignItems: mine ? 'flex-end' : 'flex-start' }]}>
      <View
        style={[
          styles.bubble,
          mine
            ? { backgroundColor: theme.bubbleMine }
            : { backgroundColor: theme.bubbleTheirs, borderWidth: 1, borderColor: theme.border },
        ]}>
        <T style={{ color: mine ? theme.bubbleMineText : theme.text }}>{text}</T>
      </View>
      <T tone="small">
        {author} · {relativeTime(t, language, post.createdAt)}
      </T>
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
          <WidgetPrompt />
          <Composer />
        </View>
      }
      ListEmptyComponent={
        <T tone="secondary" style={{ textAlign: 'center', paddingVertical: Spacing.lg }}>
          {t.emptyFeed}
        </T>
      }
      renderItem={({ item }) => (
        <Bubble post={item} mine={item.authorId === me.id} author={item.authorId === me.id ? t.you : partnerName} />
      )}
    />
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.md },
  row: { flexDirection: 'row', gap: Spacing.sm },
  bubbleWrap: { gap: Spacing.xs },
  bubble: { maxWidth: '85%', paddingHorizontal: Spacing.md, paddingVertical: 10, borderRadius: Radius.lg },
});
