/**
 * The design tokens serve both apps, and Admin reads about half of them (0587). This build step leaves the others out
 * of Admin's styles before Vite names the file by its bytes. A custom property stays when any file that Admin can be
 * built from names it other than to set it, in styles, markup or code.
 */
import { globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

interface Declaration {
  prop: string;
  remove(): void;
}
interface Styles {
  walkDecls(prop: RegExp, visit: (declaration: Declaration) => void): void;
}

const NAMED = /--[a-z][\w-]*(?![\w-]|\s*:)/g;

/** The custom properties these sources name other than to set them */
export const namedIn = (sources: string[]) => new Set(sources.flatMap((source) => source.match(NAMED) ?? []));

/** Takes out of a style sheet every custom property that is not among `read` */
function keepOnly(styles: Styles, read: ReadonlySet<string>): void {
  styles.walkDecls(/^--/, (declaration) => {
    if (!read.has(declaration.prop)) declaration.remove();
  });
}

/** The PostCSS step, for an app built from the files in these folders */
export function readTokens(folders: URL[]) {
  const files = folders.flatMap((folder) =>
    globSync('**/*.{css,html,svelte,ts}', { cwd: fileURLToPath(folder) }).map((path) => new URL(path, folder))
  );
  const read = namedIn(files.map((file) => readFileSync(file, 'utf8')));
  return { postcssPlugin: 'read-tokens', OnceExit: (styles: Styles) => keepOnly(styles, read) };
}
