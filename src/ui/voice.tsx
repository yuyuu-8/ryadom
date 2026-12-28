import {
  createAudioPlayer,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  type AudioPlayer,
  type RecordingOptions,
} from 'expo-audio';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { Button, T, useTheme } from '@/ui/kit';

export const VOICE_MAX_MS = 60_000;

/** Speech does not need stereo or a music bitrate: a minute stays under half a megabyte. */
const OPTIONS: RecordingOptions = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 48_000 };

export const clock = (ms: number): string => {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

/**
 * Records a voice note: tap to start, tap Send to stop and send. Recording
 * stops by itself after a minute and then waits to be sent or dropped.
 */
export function VoiceRecorder({
  onSend,
  onClose,
}: {
  onSend: (uri: string, durationMs: number) => Promise<string | null>;
  onClose: () => void;
}) {
  const { t } = useT();
  const theme = useTheme();
  const recorder = useAudioRecorder(OPTIONS);
  const [phase, setPhase] = useState<'starting' | 'recording' | 'sending' | 'denied' | 'failed'>('starting');
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const startedAt = useRef(0);

  // Starts as soon as the recorder appears: the person already pressed the microphone.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const permission = await requestRecordingPermissionsAsync();
        if (cancelled) return;
        if (!permission.granted) return setPhase('denied');
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await recorder.prepareToRecordAsync();
        if (cancelled) return;
        recorder.record({ forDuration: VOICE_MAX_MS / 1000 });
        startedAt.current = Date.now();
        setPhase('recording');
      } catch {
        if (!cancelled) setPhase('failed');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [recorder]);

  useEffect(() => {
    if (phase !== 'recording') return;
    const timer = setInterval(() => setElapsed(Math.min(VOICE_MAX_MS, Date.now() - startedAt.current)), 250);
    return () => clearInterval(timer);
  }, [phase]);

  async function finish(send: boolean) {
    const duration = Math.min(VOICE_MAX_MS, Date.now() - startedAt.current);
    try {
      if (phase === 'recording' || phase === 'sending') await recorder.stop();
    } catch {
      // Already stopped by the one-minute limit.
    }
    await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    if (!send) return onClose();
    const uri = recorder.uri;
    if (!uri || duration < 500) return onClose();
    setPhase('sending');
    const failure = await onSend(uri, duration);
    if (failure) {
      // Stay open with the recording kept: Send can be pressed again.
      setError(failure);
      return;
    }
    onClose();
  }

  if (phase === 'denied' || phase === 'failed') {
    return (
      <View style={{ gap: Spacing.sm }}>
        <T tone="error">{phase === 'denied' ? t.noMicrophone : t.errors.unknown}</T>
        <Button kind="secondary" label={t.cancel} onPress={onClose} />
      </View>
    );
  }

  return (
    <View style={{ gap: Spacing.sm }}>
      <T testID="voice-timer" style={{ color: theme.danger, fontWeight: '700', textAlign: 'center' }}>
        ● {clock(elapsed)} / {clock(VOICE_MAX_MS)}
      </T>
      {error ? <T tone="error">{error}</T> : null}
      <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
        <Button style={{ flex: 1 }} testID="voice-cancel" kind="secondary" label={t.cancel} onPress={() => void finish(false)} disabled={phase === 'sending' && !error} />
        <Button
          style={{ flex: 1 }}
          testID="voice-send"
          label={t.send}
          onPress={() => void finish(true)}
          disabled={phase === 'starting'}
          busy={phase === 'sending' && !error}
        />
      </View>
    </View>
  );
}

/** A voice note in the feed: tap to play, tap again to pause. */
export function VoicePlayer({ url, durationMs, mine, onLongPress }: { url: string | null; durationMs: number; mine: boolean; onLongPress?: () => void }) {
  const { t } = useT();
  const theme = useTheme();
  const player = useRef<AudioPlayer | null>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);

  useEffect(
    () => () => {
      player.current?.remove();
      player.current = null;
    },
    [],
  );

  function toggle() {
    if (!url) return;
    try {
      if (!player.current) {
        // Made on the first tap: a feed full of voice notes must not open a player for each.
        const created = createAudioPlayer({ uri: url });
        created.addListener('playbackStatusUpdate', (status) => {
          setPlaying(status.playing);
          setPosition(status.currentTime * 1000);
          if (status.didJustFinish) {
            setPosition(0);
            void created.seekTo(0).catch(() => {});
          }
        });
        player.current = created;
        void setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
      }
      if (playing) player.current.pause();
      else player.current.play();
    } catch {
      setPlaying(false);
    }
  }

  const color = mine ? theme.bubbleMineText : theme.text;
  return (
    <Pressable
      testID="voice-play"
      accessibilityRole="button"
      accessibilityLabel={`${t.sentVoice}, ${clock(durationMs)}`}
      onPress={toggle}
      onLongPress={onLongPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
        paddingHorizontal: Spacing.md,
        paddingVertical: 12,
        borderRadius: 22,
        minWidth: 150,
        backgroundColor: mine ? theme.bubbleMine : theme.bubbleTheirs,
        borderWidth: mine ? 0 : 1,
        borderColor: theme.border,
        opacity: url ? 1 : 0.5,
      }}>
      <T style={{ color, fontSize: 20 }}>{playing ? '⏸' : '▶️'}</T>
      <T testID="voice-length" style={{ color, fontWeight: '600' }}>
        🎤 {playing || position > 0 ? `${clock(position)} / ` : ''}
        {clock(durationMs)}
      </T>
    </Pressable>
  );
}
