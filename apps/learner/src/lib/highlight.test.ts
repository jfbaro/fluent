import { describe, expect, it } from 'vitest';
import { highlight } from './highlight.ts';

const match = (example: string, term: string) => highlight(example, term)?.match;

describe('highlight', () => {
  it('matches alternate forms without inventing words in the example', () => {
    expect(match('The hiring freeze hamstrung the launch team.', 'hamstring')).toBe('hamstrung');
    expect(match('They drip-fed the news.', 'drip-feed')).toBe('drip-fed');
    expect(match('He quit smoking cold turkey.', 'go cold turkey')).toBe('cold turkey');
    expect(match('I plan to go cold turkey.', 'go cold turkey')).toBe('go cold turkey');
    expect(match('Nothing here.', 'go cold turkey')).toBeUndefined();
  });

  it('finds exact and inflected expressions', () => {
    expect(match("Let's circle back once we have the numbers.", 'circle back')).toBe('circle back');
    expect(match('We circled back on Friday.', 'circle back')).toBe('circled back');
    expect(match('It’s a tried and true method.', 'tried and true')).toBe('tried and true');
    expect(highlight('Nothing here.', 'break even')).toBeNull();
  });

  it('finds the expression when the example changes its verb, its "be", its "not" or its stand-ins (R77)', () => {
    // The two cards the study smoke test met first when it failed
    expect(match('We had the warning signs in April, but nobody acted on them.', 'act on')).toBe('acted on');
    expect(match('She earned her stripes on the night shift.', 'earn your stripes')).toBe('earned her stripes');
    // Irregular verbs, and regular ones that change their last letter
    expect(match('After months of testing, we took the plunge.', 'take the plunge')).toBe('took the plunge');
    expect(match('The fully automated sorter carries a hefty price tag.', 'carry a hefty price tag')).toBe(
      'carries a hefty price tag'
    );
    expect(match('Cheap credit dried up overnight.', 'dry up')).toBe('dried up');
    expect(match('The supplier came through for us.', 'come through')).toBe('came through');
    // "be", "not" and contractions
    expect(match("I'm swamped with requests.", 'be swamped')).toBe('swamped');
    expect(match("The staffing plan isn't set in stone.", 'not set in stone')).toBe('set in stone');
    expect(match("The projected savings don't stack up.", "doesn't stack up")).toBe("don't stack up");
    expect(match("He's got too many irons in the fire.", 'have too many irons in the fire')).toBe(
      "He's got too many irons in the fire"
    );
    // Stand-ins: your, someone, something, it, a
    expect(match('Can you show the new analyst the ropes?', 'show someone the ropes')).toBe(
      'show the new analyst the ropes'
    );
    expect(match('We traced the error back to a configuration change.', 'trace it back')).toBe('traced the error back');
    expect(match('We made good on our commitment.', 'make good on a commitment')).toBe('made good on our commitment');
    expect(match('We nailed it.', 'nail it')).toBe('nailed it');
    // A particle after the object, punctuation inside the expression, and a short form in brackets
    expect(match('The principal engineer took the proposed architecture apart.', 'take apart')).toBe(
      'took the proposed architecture apart'
    );
    expect(match('The truck broke down. When it rains, it pours.', 'when it rains, it pours')).toBe(
      'When it rains, it pours'
    );
    expect(match('The WMS tracks inventory.', 'warehouse management system (WMS)')).toBe('WMS');
    // The shortest match wins over an earlier start
    expect(match('At the last step, the penny dropped.', 'the penny dropped')).toBe('the penny dropped');
    // A short word is not found inside a longer one
    expect(highlight('We acted only once.', 'act on')).toBeNull();
  });

  it('reads "..." in a pattern as the words that fill it, and keeps the words around it', () => {
    expect(match('The problem is not so much cost as uncertainty.', 'not so much ... as ...')).toBe(
      'not so much cost as'
    );
    expect(match('Every change needs an owner, be it a small fix or a major release.', 'be it ... or ...')).toBe(
      'be it a small fix or'
    );
    expect(match('Not that I oppose the proposal, but it needs testing.', 'not that ...')).toBe('Not that');
  });
});
