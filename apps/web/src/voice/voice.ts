/** The parts of the browser's speech recognition that we use. TypeScript does not know them. */
interface Recognition extends EventTarget {
  lang: string;
  start: () => void;
  abort: () => void;
}
type RecognitionClass = new () => Recognition;

/** Indian English, which suits the names and most of our fans. */
const LANGUAGE = 'en-IN';

const PROBLEMS: Record<string, string> = {
  'not-allowed': 'The microphone is blocked. Allow it in your browser settings, or type instead.',
  'service-not-allowed': 'Voice is turned off on this device. Please type your question.',
  'audio-capture': 'No microphone was found. Please type your question.',
  'no-speech': 'I did not hear anything. Tap the microphone and ask again.',
  network: 'Voice needs a connection. Please try again, or type your question.',
};

/** Its message can be shown to the fan. */
export class VoiceError extends Error {}

function recognitionClass(): RecognitionClass | undefined {
  const { SpeechRecognition, webkitSpeechRecognition } = window as unknown as Partial<
    Record<string, RecognitionClass>
  >;
  return SpeechRecognition ?? webkitSpeechRecognition;
}

export const canListen = (): boolean => recognitionClass() !== undefined;

/** Listens to one sentence. Null if `signal` stopped it first. */
export function listen(signal: AbortSignal): Promise<string | null> {
  const Recognizer = recognitionClass();
  if (!Recognizer) return Promise.reject(new VoiceError(PROBLEMS['service-not-allowed']));
  return new Promise((resolve, reject) => {
    const recognition = new Recognizer();
    recognition.lang = LANGUAGE;
    recognition.addEventListener('result', (event) => {
      const heard = (event as SpeechRecognitionEvent).results[0]?.[0]?.transcript.trim();
      if (heard) resolve(heard);
    });
    recognition.addEventListener('error', (event) => {
      const { error } = event as SpeechRecognitionErrorEvent;
      reject(new VoiceError(PROBLEMS[error] ?? 'Voice did not work. Please type your question.'));
    });
    // Comes last. It matters only if there was neither a result nor an error.
    recognition.addEventListener('end', () => {
      reject(new VoiceError(PROBLEMS['no-speech']));
    });
    signal.addEventListener('abort', () => {
      resolve(null);
      recognition.abort();
    });
    recognition.start();
  });
}

/** "34/4" would be read as a fraction or a date. Cricket fans say "34 for 4". */
export const speakable = (text: string): string => text.replaceAll(/(\d+)\/(\d+)/g, '$1 for $2');

/** Reads a text aloud. Resolves when it ends, is stopped, or cannot be spoken at all. */
export function speak(text: string): Promise<void> {
  if (!('speechSynthesis' in window)) return Promise.resolve();
  return new Promise((resolve) => {
    const speech = new SpeechSynthesisUtterance(speakable(text));
    speech.lang = LANGUAGE;
    const done = () => {
      resolve();
    };
    speech.addEventListener('end', done);
    speech.addEventListener('error', done);
    speechSynthesis.cancel();
    speechSynthesis.speak(speech);
  });
}

export function stopSpeaking(): void {
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}

/** Safari speaks only after a tap. Saying nothing during the tap allows the answer later. */
export function allowSpeaking(): void {
  if ('speechSynthesis' in window) speechSynthesis.speak(new SpeechSynthesisUtterance(''));
}
