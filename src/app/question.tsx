import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import type { QuestionPast, QuestionToday } from '@/backend';
import { Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { QUESTIONS, QUESTION_COUNT } from '@/i18n/questions';
import { questionFor } from '@/lib/question';
import { useAppState } from '@/state/app-state';
import { Button, Card, Field, T, useTheme } from '@/ui/kit';
import { Screen } from '@/ui/screen';

function Answer({ who, text, testID }: { who: string; text: string | null; testID?: string }) {
  const { t } = useT();
  return (
    <View style={{ gap: 2 }}>
      <T tone="small">{who}</T>
      <T testID={testID} tone={text ? 'body' : 'secondary'}>
        {text ?? t.questionNoAnswer}
      </T>
    </View>
  );
}

/** Today's question with both answers once both are in, and the earlier days below. */
export default function Question() {
  const { t, language } = useT();
  const theme = useTheme();
  const { backend, snapshot, version, run } = useAppState();
  const [today, setToday] = useState<QuestionToday | null>(null);
  const [past, setPast] = useState<QuestionPast[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const coupleId = snapshot?.couple?.id;
  const partner = snapshot?.couple?.partnerName ?? '';

  // `version` moves when the partner answers (the server tells the app), so the answers open by themselves.
  useEffect(() => {
    if (!coupleId) return;
    let cancelled = false;
    Promise.all([backend.questionToday(), backend.questionHistory()])
      .then(([now, history]) => {
        if (cancelled) return;
        setToday(now);
        setPast(history.filter((item) => item.day !== now?.day));
        setLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [backend, coupleId, version]);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const wording = (number: number) => QUESTIONS[language][number] ?? QUESTIONS[language][number % QUESTION_COUNT];
  const number = today ? (today.question ?? questionFor(today.day, QUESTION_COUNT)) : 0;

  async function answer() {
    if (!today || !text.trim()) return;
    setBusy(true);
    const code = await run((server) => server.answerQuestion(number, text.trim()));
    setBusy(false);
    setError(code ? t.errors[code] : null);
    if (!code) setText('');
  }

  return (
    <Screen>
      <View style={{ gap: Spacing.lg }}>
        <T tone="title">{t.question}</T>

        {!loaded ? (
          <ActivityIndicator color={theme.accent} />
        ) : !today ? (
          <T tone="error">{t.errors.network}</T>
        ) : (
          <Card>
            <T tone="heading" testID="question-text">
              {wording(number)}
            </T>
            {today.mine === null ? (
              <>
                {today.partnerAnswered ? <T testID="question-their-turn">{t.questionTheyAnswered(partner)}</T> : null}
                <Field
                  testID="question-input"
                  value={text}
                  onChangeText={setText}
                  placeholder={t.questionPlaceholder}
                  multiline
                  maxLength={500}
                  style={{ minHeight: 84, textAlignVertical: 'top' }}
                />
                <T tone="small">{t.questionRule}</T>
                {error ? <T tone="error">{error}</T> : null}
                <Button testID="question-send" label={t.questionAnswer} onPress={answer} disabled={!text.trim()} busy={busy} />
              </>
            ) : (
              <>
                <Answer who={t.you} text={today.mine} testID="question-mine" />
                {today.theirs !== null ? (
                  <Answer who={partner} text={today.theirs} testID="question-theirs" />
                ) : (
                  <T tone="secondary" testID="question-waiting">
                    {t.questionWaiting(partner)}
                  </T>
                )}
              </>
            )}
          </Card>
        )}

        {past.length > 0 ? (
          <View style={{ gap: Spacing.md }}>
            <T tone="heading">{t.questionPast}</T>
            {past.map((item) => {
              const [year, month, day] = item.day.split('-').map(Number);
              return (
                <Card key={item.day}>
                  <T tone="small">{t.dayTitle(day, month - 1, year)}</T>
                  <T style={{ fontWeight: '700' }}>{wording(item.question)}</T>
                  <Answer who={t.you} text={item.mine} />
                  <Answer who={partner} text={item.theirs} />
                </Card>
              );
            })}
          </View>
        ) : null}

        <Button testID="question-back" kind="secondary" label="←" onPress={back} />
      </View>
    </Screen>
  );
}
