import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { BASE_TONE, QUIZ, quizResult, type CoupleColor } from '@/lib/palette';
import { useAppState } from '@/state/app-state';
import { Button, Card, T } from '@/ui/kit';
import { Screen } from '@/ui/screen';
import { Swatches } from '@/ui/swatches';

/** Four questions that propose a colour for the couple; any colour can be taken instead. */
export default function Quiz() {
  const { t } = useT();
  const { snapshot, run } = useAppState();
  const [answers, setAnswers] = useState<number[]>([]);
  const [picked, setPicked] = useState<CoupleColor | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const step = answers.length;
  const done = step >= QUIZ.length;
  const proposed = quizResult(answers);
  const color = picked ?? proposed;

  async function take() {
    setBusy(true);
    const code = await run((backend) => backend.setCoupleColor(color));
    setBusy(false);
    if (code) return setError(t.errors[code]);
    back();
  }

  if (!snapshot?.couple) {
    return (
      <Screen>
        <Button kind="secondary" label="←" onPress={back} />
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={{ gap: Spacing.lg }}>
        <T tone="title">{t.quizOffer}</T>
        {done ? (
          <>
            <Card>
              <T tone="small">{t.quizResultTitle}</T>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md }}>
                <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: BASE_TONE[color] }} />
                <View style={{ flex: 1 }}>
                  <T tone="heading" testID="quiz-result">
                    {t.colorNames[color]}
                  </T>
                  <T tone="secondary">{t.colorMeanings[color]}</T>
                </View>
              </View>
              {error ? <T tone="error">{error}</T> : null}
              <Button testID="quiz-take" label={t.quizTake} onPress={take} busy={busy} />
            </Card>
            <Card>
              <T tone="secondary">{t.quizPickOther}</T>
              <Swatches value={color} onPick={setPicked} disabled={busy} />
            </Card>
            <Button
              kind="ghost"
              label={t.quizAgain}
              onPress={() => {
                setAnswers([]);
                setPicked(null);
              }}
            />
          </>
        ) : (
          <Card>
            <T tone="small">{t.quizStep(step + 1, QUIZ.length)}</T>
            <T tone="heading">{t.quizQuestions[step].q}</T>
            {t.quizQuestions[step].a.map((answer, index) => (
              <Button
                key={answer}
                testID={`quiz-answer-${index}`}
                kind="secondary"
                label={answer}
                onPress={() => setAnswers([...answers, index])}
              />
            ))}
          </Card>
        )}
        <Button testID="quiz-back" kind="secondary" label={done || step === 0 ? '←' : t.cancel} onPress={back} />
      </View>
    </Screen>
  );
}

