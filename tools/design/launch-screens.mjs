/**
 * The iPhone launch images (decision 0087): what an iPhone shows while Fluent opens from the Home Screen, the app
 * icon in the middle of the page colour, in Day and Night. Safari picks one only when its media query matches the
 * phone exactly, so there is one picture per screen size, portrait only, as Apple lists them (points and scale).
 * `npm run icons` draws them into apps/learner/src/assets/launch/; the release links each with its media query.
 */

/** Width and height in points, and the scale, of every iPhone screen size since the iPhone SE (1st generation) */
export const LAUNCH_SCREENS = [
  { width: 440, height: 956, scale: 3 }, // 17 Pro Max, 16 Pro Max
  { width: 430, height: 932, scale: 3 }, // 16 Plus, 15 Pro Max, 15 Plus, 14 Pro Max
  { width: 428, height: 926, scale: 3 }, // 14 Plus, 13 Pro Max, 12 Pro Max
  { width: 420, height: 912, scale: 3 }, // Air
  { width: 414, height: 896, scale: 3 }, // 11 Pro Max, XS Max
  { width: 414, height: 896, scale: 2 }, // 11, XR
  { width: 402, height: 874, scale: 3 }, // 17, 17 Pro, 16 Pro
  { width: 393, height: 852, scale: 3 }, // 16, 15 Pro, 15, 14 Pro
  { width: 390, height: 844, scale: 3 }, // 16e, 14, 13, 13 Pro, 12, 12 Pro
  { width: 375, height: 812, scale: 3 }, // 13 mini, 12 mini, 11 Pro, XS, X
  { width: 414, height: 736, scale: 3 }, // 8 Plus, 7 Plus, 6s Plus
  { width: 375, height: 667, scale: 2 }, // SE (2nd and 3rd generation), 8, 7, 6s
  { width: 320, height: 568, scale: 2 } // SE (1st generation)
];

/** The page colour of each look, as in packages/shared/src/tokens.css */
export const LAUNCH_THEMES = {
  day: { scheme: 'light', page: '#eef0f5' },
  night: { scheme: 'dark', page: '#0b0b10' }
};

/** The icon's side in points, as drawn and approved (mockup 37) */
export const LAUNCH_ICON_PT = 112;

/** The file of one launch image */
export const launchFile = ({ width, height, scale }, theme) => `launch-${width}x${height}-${scale}x-${theme}.png`;

/** The media query that makes Safari pick this image on its phone, in this look */
export const launchMedia = ({ width, height, scale }, theme) =>
  `screen and (device-width: ${width}px) and (device-height: ${height}px) and (-webkit-device-pixel-ratio: ${scale}) ` +
  `and (orientation: portrait) and (prefers-color-scheme: ${LAUNCH_THEMES[theme].scheme})`;
