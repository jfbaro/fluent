/**
 * Which section is on screen, as a number that changes each time a section opens, so a request's failure knows
 * whether the section that asked is still there (R316).
 */
let screen = 0;

/** The section on screen now */
export function currentScreen(): number {
  return screen;
}

/** A section opens: requests the one before sent no longer speak for the screen */
export function openScreen(): void {
  screen++;
}
