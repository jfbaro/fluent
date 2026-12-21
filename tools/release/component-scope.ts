/**
 * Short, stable CSS class names for Svelte components in the release build; two components that would share a name
 * fail the build instead of mixing their styles.
 */
import type { CompileOptions } from 'svelte/compiler';

/** Short, stable class names in both JS and CSS. A collision must fail the build, never mix the styles. */
export function componentScope(): NonNullable<CompileOptions['cssHash']> {
  const owners = new Map<string, string>();
  return ({ name, filename, hash }) => {
    const scope = '_' + hash(name).slice(-3);
    const previous = owners.get(scope);
    if (previous && previous !== filename) throw new Error(`CSS scope ${scope} shared by ${filename} and ${previous}`);
    owners.set(scope, filename);
    return scope;
  };
}
