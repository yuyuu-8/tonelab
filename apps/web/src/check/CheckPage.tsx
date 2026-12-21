/**
 * Guided microphone self-check (dev server only, Russian only: it is a maintainer tool).
 * Walks through 2 s of silence and three takes of each tone, stops each take by itself,
 * and posts frames + raw audio to the dev server for offline analysis.
 */
import { buildContour, compareToTone, encodeWav, type Tone } from '@tonelab/pitch';
import { useMemo, useRef, useState } from 'react';
import { useMicPitch, type FinishedRecording } from '../audio/useMicPitch';
import { ContourCanvas } from '../tones/ContourCanvas';

type Step = { kind: 'silence' } | { kind: 'tone'; tone: Tone; take: number };

const SYLLABLES: Record<1 | 2 | 3 | 4, { hanzi: string; pinyin: string }> = {
  1: { hanzi: '妈', pinyin: 'mā' },
  2: { hanzi: '麻', pinyin: 'má' },
  3: { hanzi: '马', pinyin: 'mǎ' },
  4: { hanzi: '骂', pinyin: 'mà' },
};
const TAKES = 3;
const STEPS: Step[] = [
  { kind: 'silence' },
  ...Array.from({ length: TAKES }, (_, round) =>
    ([1, 2, 3, 4] as const).map((tone): Step => ({ kind: 'tone', tone, take: round + 1 })),
  ).flat(),
];
const SILENCE_MS = 2000;
const PAUSE_BETWEEN_TAKES_MS = 1300;
const MAX_RETRIES = 2;

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

async function save(session: string, name: string, body: object): Promise<void> {
  const res = await fetch('/__diagnostics', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session, name, ...body }),
  });
  if (!res.ok) throw new Error(`Не удалось сохранить ${name}: ${res.status}`);
}

export default function CheckPage() {
  const [session] = useState(() => new Date().toISOString().replace(/[:.]/g, '-'));
  const [index, setIndex] = useState(0);
  const [note, setNote] = useState('');
  const [failed, setFailed] = useState('');
  const retries = useRef(0);
  const saved = useRef(0);

  const step = STEPS[index];
  const done = index >= STEPS.length;

  const onFinish = (recording: FinishedRecording) => {
    if (!step) return;
    const voicedFrames = recording.frames.filter((f) => f.hz !== null && f.rms >= 0.01).length;
    const heard = voicedFrames >= 8;
    const retry = step.kind === 'tone' && !heard && retries.current < MAX_RETRIES;
    const name =
      `${String(++saved.current).padStart(2, '0')}-` +
      (step.kind === 'silence' ? 'silence' : `tone${step.tone}-take${step.take}`) +
      (retry ? '-unheard' : '');

    void save(session, name, {
      step,
      heard,
      sampleRate: recording.sampleRate,
      deviceLabel: recording.deviceLabel,
      userAgent: navigator.userAgent,
      frames: recording.frames,
      wavBase64: toBase64(encodeWav(recording.audio, recording.sampleRate)),
    })
      .then(() => {
        if (retry) {
          retries.current++;
          setNote('Голос не услышан. Повторите этот же слог громче.');
        } else {
          retries.current = 0;
          setNote('');
          const next = index + 1;
          setIndex(next);
          if (next >= STEPS.length) return save(session, 'done', { takes: saved.current });
        }
        // Hands-free: the next take starts by itself after a short pause.
        if (retry || index + 1 < STEPS.length)
          setTimeout(() => void mic.start(), PAUSE_BETWEEN_TAKES_MS);
      })
      .catch((error: unknown) => setFailed(String(error)));
  };

  const mic = useMicPitch({ autoStop: step?.kind === 'tone', captureAudio: true, onFinish });
  const recording = mic.status === 'recording';

  const begin = () => {
    void mic.start();
    setTimeout(() => mic.stop(), SILENCE_MS + 700);
  };

  const comparison = useMemo(() => {
    const previous = STEPS[index - 1];
    if (!mic.lastRecording || previous?.kind !== 'tone') return null;
    return compareToTone(buildContour(mic.lastRecording).points, previous.tone);
  }, [mic.lastRecording, index]);

  return (
    <section className="tones">
      <h1>Проверка микрофона</h1>
      <p className="muted">
        Тишина, затем каждый тон по {TAKES} раза. Запись сама останавливается, когда вы замолчали, и
        сама переходит к следующему слогу. Записи сохраняются только на этом компьютере.
      </p>

      {failed && <p className="warn">{failed}</p>}
      {mic.status === 'denied' && <p className="warn">Нет доступа к микрофону.</p>}
      {mic.status === 'error' && <p className="warn">Микрофон не запустился, см. консоль.</p>}

      {done ? (
        <p data-testid="check-done">
          <strong>Готово.</strong> Все записи сохранены, вкладку можно закрыть.
        </p>
      ) : (
        <div className="check-prompt" data-testid="check-step" data-index={index}>
          <p className="muted">
            Шаг {index + 1} из {STEPS.length}
          </p>
          {step!.kind === 'silence' ? (
            <>
              <p className="check-say">Помолчите 2 секунды</p>
              {mic.status === 'idle' && (
                <button className="record" onClick={begin} data-testid="check-begin">
                  Начать проверку
                </button>
              )}
            </>
          ) : (
            <p className="check-say">
              <span className="hanzi">{SYLLABLES[step!.tone as 1 | 2 | 3 | 4].hanzi}</span>{' '}
              {SYLLABLES[step!.tone as 1 | 2 | 3 | 4].pinyin}
              <span className="muted"> · {step!.tone}-й тон</span>
            </p>
          )}
          <p className={recording ? 'check-state on' : 'check-state'} aria-live="polite">
            {recording
              ? step!.kind === 'silence'
                ? 'Тишина…'
                : 'Говорите'
              : index === 0 && mic.status === 'idle'
                ? ''
                : 'Подождите…'}
          </p>
          {note && <p className="warn">{note}</p>}
        </div>
      )}

      <ContourCanvas
        framesRef={mic.framesRef}
        recording={recording}
        comparison={comparison}
        maxSeconds={mic.maxSeconds}
        label="График высоты голоса последней попытки"
      />
    </section>
  );
}
