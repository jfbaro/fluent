/**
 * WAV files made on the phone: 16-bit mono PCM. Listen assembles its sessions from them, and a moment of silence
 * played inside a tap lets a phone play sound later without another tap (Listen and auto-play on the study card).
 */

/** The 44-byte header of a WAV file of `samples` 16-bit mono samples */
export function wavHeader(samples: number, sampleRate: number): ArrayBuffer {
  const h = new DataView(new ArrayBuffer(44));
  const text = (at: number, s: string) => [...s].forEach((c, i) => h.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  h.setUint32(4, 36 + samples * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  h.setUint32(16, 16, true);
  h.setUint16(20, 1, true); // PCM
  h.setUint16(22, 1, true); // mono
  h.setUint32(24, sampleRate, true);
  h.setUint32(28, sampleRate * 2, true);
  h.setUint16(32, 2, true);
  h.setUint16(34, 16, true);
  text(36, 'data');
  h.setUint32(40, samples * 2, true);
  return h.buffer;
}

const SILENCE_RATE = 24_000;

/** A tenth of a second of silence: played inside a tap, so the phone lets the same audio element play later */
function silentWav(): Blob {
  const n = SILENCE_RATE / 10;
  return new Blob([wavHeader(n, SILENCE_RATE), new Int16Array(n)], { type: 'audio/wav' });
}

/**
 * Plays a moment of silence on `el` and pauses it. Call it synchronously from a tap or a key press: from then on the
 * phone lets `el` play without one. `stillOurs` is false once something else has taken the element over.
 */
export function unlockAudio(el: HTMLAudioElement, stillOurs: (url: string) => boolean = (url) => el.src === url): void {
  const url = URL.createObjectURL(silentWav());
  el.src = url;
  el.play().then(
    () => {
      if (stillOurs(url)) el.pause();
    },
    () => undefined
  );
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
