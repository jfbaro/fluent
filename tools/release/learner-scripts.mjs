/** Check Vite's actual import graph before assembling an offline release (0455). */
export function checkLaunch(manifest) {
  const entry = 'index.html';
  if (!manifest[entry]?.isEntry) throw new Error('Missing learner entry in the Vite manifest');
  for (const [key, chunk] of Object.entries(manifest)) {
    if ([...(chunk.imports ?? []), ...(chunk.dynamicImports ?? [])].includes(entry))
      throw new Error(`${key} imports the launcher. Move their common code to the shared bundle.`);
  }
  const seen = new Set();
  function visit(key) {
    if (seen.has(key)) return;
    seen.add(key);
    const chunk = manifest[key];
    if (!chunk || (key !== entry && !['shared', 'vendor'].includes(chunk.name)))
      throw new Error(`Unexpected script at launch: ${key}`);
    for (const next of chunk.imports ?? []) visit(next);
  }
  visit(entry);
}
