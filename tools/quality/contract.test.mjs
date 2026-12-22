// Keeps docs/product/contract.md and the tests in step (0514), and checks how Full reads what ran.
import { describe, expect, it } from 'vitest';
import { linkProblems, passedIn, promises, provenIn, ranProblems } from './contract.mjs';

it('every promise has its proofs, and every test points to a promise that exists', () => {
  expect(promises().length).toBeGreaterThan(50);
  expect(linkProblems()).toEqual([]);
});

describe('the contract and its tests', () => {
  const contract = `
| ID | Promise | Proof |
| --- | --- | --- |
| C-STUDY-01 | A tap turns the card. | journey |
| C-STUDY-02 | Nothing blinks. | frames, rule |
| C-UPDATES-01 | A full phone says so. | journey in Chrome: only Chrome, and only it, can fill up |
`;
  const browser = (text) => ({ path: 'tests/browser/study.spec.ts', text });
  const property = (text) => ({ path: 'tests/properties/study-plan.test.ts', text });
  const whole = [
    browser(`test('turns @smoke @C-STUDY-01', f); test('blinks', { tag: ['@regression', '@C-STUDY-02', '@frames'] }, f);
      test('full', { tag: '@C-UPDATES-01' }, f)`),
    property(`it('never blinks (C-STUDY-02)', f)`)
  ];
  const problems = (text, files) => linkProblems(promises(text), provenIn(files));

  it('reads the ID, the sentence and the proofs of each row', () => {
    expect(promises(contract)).toEqual([
      { id: 'C-STUDY-01', promise: 'A tap turns the card.', proofs: ['journey'], chromeOnly: false },
      { id: 'C-STUDY-02', promise: 'Nothing blinks.', proofs: ['frames', 'rule'], chromeOnly: false },
      {
        id: 'C-UPDATES-01',
        promise: 'A full phone says so.',
        proofs: ['journey in Chrome: only Chrome, and only it, can fill up'],
        chromeOnly: true
      }
    ]);
    expect(problems(contract, whole)).toEqual([]);
  });

  it('refuses a promise without its proof, in the kind of test it asks for', () => {
    expect(problems(contract, [])).toEqual([
      'C-STUDY-01 has no journey test',
      'C-STUDY-02 has no frames test',
      'C-STUDY-02 has no rule test',
      'C-UPDATES-01 has no journey test'
    ]);
    // @frames on another test does not count for this one
    const apart = browser(`test('a @C-STUDY-01 @frames', f); test('b @C-STUDY-02', f); test('c @C-UPDATES-01', f)`);
    expect(problems(contract, [apart, whole[1]])).toEqual(['C-STUDY-02 has no frames test']);
  });

  it('refuses a test that points to no promise, a promise listed twice and a proof that is not one', () => {
    expect(problems(contract, [...whole, browser(`test('gone @C-STUDY-09', f)`)])).toEqual([
      'a test points to C-STUDY-09, which the contract does not have'
    ]);
    expect(problems(contract + '| C-STUDY-01 | Again. | journey |\n', whole)).toEqual([
      'C-STUDY-01 is in the contract twice'
    ]);
    expect(problems(contract.replace('| journey |', '| trust me |'), whole)).toEqual([
      'C-STUDY-01: "trust me" is not a proof (journey, frames or rule)'
    ]);
  });

  const report = (projectName, tags, status = 'passed') => ({
    suites: [
      {
        suites: [
          {
            specs: [
              {
                tags,
                tests: [
                  {
                    projectName,
                    status: { passed: 'expected', skipped: 'skipped', failed: 'unexpected' }[status],
                    results: [{ status }]
                  }
                ]
              }
            ]
          }
        ]
      }
    ]
  });
  const both = (tags) => [report('chrome', tags), report('safari', tags)];

  it('takes a promise as proved only when its journeys passed in both browsers in this run', () => {
    const list = promises(contract);
    const ran = [
      ...both(['smoke', 'C-STUDY-01']),
      ...both(['C-STUDY-02', 'frames']),
      report('chrome', ['C-UPDATES-01'])
    ];
    expect([...passedIn(ran)]).toContain('safari C-STUDY-01');
    expect(ranProblems(list, ran)).toEqual([]);
    expect(ranProblems(list, ran.slice(1))).toEqual(['C-STUDY-01 was not proved in chrome: A tap turns the card.']);
    for (const status of ['skipped', 'failed'])
      expect(ranProblems(list, [...ran.slice(1), report('chrome', ['C-STUDY-01'], status)])).toHaveLength(1);
    // One of its journeys may be skipped in a browser when another one passed there
    expect(ranProblems(list, [...ran, report('safari', ['C-STUDY-01'], 'skipped')])).toEqual([]);
    expect(ranProblems(list, [])).toHaveLength(5);
  });
});
