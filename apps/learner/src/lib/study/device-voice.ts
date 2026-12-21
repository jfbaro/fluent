/** The browser's default voice can use a network service. Only a known local voice may read a card (0457). */
export function deviceVoice<T extends Pick<SpeechSynthesisVoice, 'localService' | 'lang' | 'name'>>(
  voices: readonly T[]
): T | null {
  const local = voices.filter((v) => v.localService && /^en[-_]US\b/i.test(v.lang));
  return local.find((v) => /enhanced|premium|natural/i.test(v.name)) ?? local[0] ?? null;
}
