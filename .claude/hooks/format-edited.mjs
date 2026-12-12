// Claude Code PostToolUse hook: formats each file Claude writes or edits with the project's Prettier settings,
// so changes never fail `npm run format:check`. Files Prettier ignores (.prettierignore, unknown types) are left alone.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const prettier = join(root, 'node_modules', '.bin', 'prettier');
let file;
try {
  file = JSON.parse(readFileSync(0, 'utf8'))?.tool_input?.file_path;
} catch {
  process.exit(0);
}
if (!file || !existsSync(file) || !existsSync(prettier)) process.exit(0);
try {
  execFileSync(prettier, ['--write', '--ignore-unknown', '--log-level', 'warn', file], { cwd: root, stdio: 'pipe' });
} catch (error) {
  // Exit 2 shows the message to Claude, so a syntax error in the edit is reported back instead of ignored
  process.stderr.write(String(error.stderr ?? error.message));
  process.exit(2);
}
