/**
 * The screenshots in the install manifest (decision 0091): Android shows them in a larger install sheet. Day renders
 * of the real app, in English like the manifest, written by `npm run render:screens` into
 * apps/learner/src/assets/install/ and listed by the release; phones never download them for the app itself.
 * Chrome wants the same aspect ratio for every narrow screenshot, each side between 320 and 3,840 px.
 */

/** The render each one is copied from (docs/design/rendered/day/), its file and its label for screen readers */
export const INSTALL_SCREENSHOTS = [
  { render: '03-study-question', file: 'screenshot-study.png', label: 'An expression on its card, ready to recall' },
  {
    render: '05-study-answer',
    file: 'screenshot-meaning.png',
    label: 'The back of the card: its meaning and an example'
  },
  {
    render: '20-listen-player',
    file: 'screenshot-listen.png',
    label: 'Listen: the expressions you missed, hands-free'
  },
  { render: '11-progress', file: 'screenshot-progress.png', label: 'Progress: how many expressions you remember' }
];

/** Every screenshot is a 390 x 844 pt phone screen at twice its size */
export const INSTALL_SCREENSHOT_SIZE = { width: 780, height: 1688 };
