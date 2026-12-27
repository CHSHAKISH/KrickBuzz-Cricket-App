import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canListen, speakable } from '../voice/voice.js';
import { VoiceButton } from './voice-button.js';

class FakeRecognition extends EventTarget {
  static last: FakeRecognition;
  lang = '';
  start = vi.fn();
  abort = vi.fn(() => {
    this.fail('aborted');
  });
  constructor() {
    super();
    FakeRecognition.last = this;
  }
  hear(transcript: string) {
    this.dispatchEvent(Object.assign(new Event('result'), { results: [[{ transcript }]] }));
    this.dispatchEvent(new Event('end'));
  }
  fail(error: string) {
    this.dispatchEvent(Object.assign(new Event('error'), { error }));
    this.dispatchEvent(new Event('end'));
  }
}
class FakeUtterance extends EventTarget {
  lang = '';
  constructor(readonly text: string) {
    super();
  }
}

let spoken: FakeUtterance[];
const cancel = vi.fn();
const onQuestion = vi.fn<(question: string) => Promise<string | null>>();
const onProblem = vi.fn();
const button = (name: string) => screen.findByRole('button', { name });
const lastProblem = () => onProblem.mock.lastCall?.[0] as string | null;
const said = () => spoken.map(({ text }) => text).filter((text) => text !== '');

beforeEach(() => {
  spoken = [];
  vi.stubGlobal('webkitSpeechRecognition', FakeRecognition);
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  vi.stubGlobal('speechSynthesis', {
    speak: (utterance: FakeUtterance) => spoken.push(utterance),
    cancel,
  });
  cancel.mockClear();
  onProblem.mockClear();
  onQuestion.mockReset().mockResolvedValue('MM are 34/4 after 5.3 overs.');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function tap() {
  render(<VoiceButton onQuestion={onQuestion} onProblem={onProblem} />);
  fireEvent.click(await button('Ask by voice'));
  await button('Stop listening');
}

describe('VoiceButton', () => {
  it('hears a question and reads the answer the way fans say it', async () => {
    await tap();
    expect(FakeRecognition.last.lang).toBe('en-IN');
    act(() => {
      FakeRecognition.last.hear(' what is the score ');
    });
    await waitFor(() => {
      expect(said()).toEqual(['MM are 34 for 4 after 5.3 overs.']);
    });
    expect(onQuestion).toHaveBeenCalledExactlyOnceWith('what is the score');

    await button('Stop the answer');
    act(() => {
      spoken.at(-1)?.dispatchEvent(new Event('end'));
    });
    await button('Ask by voice');
  });

  it('stops listening with a second tap, without a question or a complaint', async () => {
    await tap();
    fireEvent.click(await button('Stop listening'));
    await button('Ask by voice');
    expect(onQuestion).not.toHaveBeenCalled();
    expect(lastProblem()).toBeNull();
  });

  it('does not read an answer that comes after it was stopped', async () => {
    let answer: (text: string) => void = () => undefined;
    onQuestion.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await tap();
    act(() => {
      FakeRecognition.last.hear('who is winning');
    });
    fireEvent.click(await button('Stop the answer'));
    // At once, not only when the answer arrives.
    await button('Ask by voice');
    await act(async () => {
      answer('MM.');
      await Promise.resolve();
    });
    await button('Ask by voice');
    expect(said()).toEqual([]);
  });

  it.each([
    ['not-allowed', /microphone is blocked/],
    ['no-speech', /did not hear/],
    ['network', /needs a connection/],
    ['something-new', /type your question/],
  ])('explains the problem %s', async (error, text) => {
    await tap();
    act(() => {
      FakeRecognition.last.fail(error);
    });
    await button('Ask by voice');
    expect(lastProblem()).toMatch(text);
  });

  it.each([[], [' ']])('says so when nothing was heard (%j)', async (...heard) => {
    await tap();
    act(() => {
      for (const text of heard) FakeRecognition.last.hear(text);
      FakeRecognition.last.dispatchEvent(new Event('end'));
    });
    await button('Ask by voice');
    expect(lastProblem()).toMatch(/did not hear/);
  });

  it('falls silent when the fan leaves the page', async () => {
    await tap();
    cancel.mockClear();
    cleanup();
    expect(cancel).toHaveBeenCalled();
    expect(FakeRecognition.last.abort).toHaveBeenCalled();
  });
});

describe('voice', () => {
  it('knows when the browser cannot listen', () => {
    expect(canListen()).toBe(true);
    vi.stubGlobal('webkitSpeechRecognition', undefined);
    expect(canListen()).toBe(false);
  });

  it('changes only scores and figures', () => {
    expect(speakable('3/14 in 3 overs, 25 (14), 4.5')).toBe('3 for 14 in 3 overs, 25 (14), 4.5');
  });
});
