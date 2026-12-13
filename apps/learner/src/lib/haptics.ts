/**
 * Light haptic tick when a dragged card crosses the commit threshold.
 *
 * Android: the Vibration API. iPhone: Safari has no vibration API, but from iOS 18 toggling an
 * `<input type="checkbox" switch>` plays the system switch haptic, so a hidden switch is clicked. Both
 * respect the phone's own haptics and silent settings. Elsewhere this does nothing. Must run inside a
 * pointer event handler, because both platforms ignore it outside a user gesture.
 */

let iosSwitch: HTMLLabelElement | null = null;

function iosLabel(): HTMLLabelElement | null {
  if (iosSwitch) return iosSwitch;
  const ua = navigator.userAgent;
  if (!/iPhone|iPad|iPod/.test(ua) && !(/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return null;
  const label = document.createElement('label');
  label.setAttribute('aria-hidden', 'true');
  label.className = 'visually-hidden';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.tabIndex = -1;
  label.append(input);
  document.body.append(label);
  iosSwitch = label;
  return label;
}

export function hapticTick(): void {
  if ('vibrate' in navigator) {
    navigator.vibrate(8);
    return;
  }
  const label = iosLabel();
  if (!label) return;
  // Clicking the label moves focus to its hidden switch, which would swallow the next shortcut key (an iPad with
  // a keyboard): put the focus back where it was.
  const previous = document.activeElement;
  label.click();
  if (previous instanceof HTMLElement && previous !== document.body) previous.focus({ preventScroll: true });
  else label.querySelector('input')?.blur();
}
