import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void) {
  if (!('speechSynthesis' in window)) return () => {};
  speechSynthesis.addEventListener('voiceschanged', onChange);
  return () => speechSynthesis.removeEventListener('voiceschanged', onChange);
}

/** Mandarin only (Cantonese is zh-HK), and only voices that work without a server. */
function findVoice(): SpeechSynthesisVoice | null {
  if (!('speechSynthesis' in window)) return null;
  const voices = speechSynthesis.getVoices().filter((v) => v.localService);
  const speaks = (region: string) => voices.find((v) => v.lang.replace('_', '-') === region);
  return speaks('zh-CN') ?? speaks('zh-TW') ?? null;
}

/** The device's own Mandarin voice, if it has one. */
export const useDeviceVoice = () => useSyncExternalStore(subscribe, findVoice);

export function speak(text: string, voice: SpeechSynthesisVoice) {
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  utterance.lang = voice.lang;
  utterance.rate = 0.85;
  speechSynthesis.speak(utterance);
}
