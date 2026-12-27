import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

function sourcesUnder(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) return sourcesUnder(path);
    return path.endsWith('.ts') && !path.endsWith('.spec.ts') ? [path] : [];
  });
}

describe('words put on the clipboard', () => {
  it('go there through the one service that has another way where the browser refuses, and says so where neither will do', () => {
    const writing = sourcesUnder('src/app').filter((path) => /\bclipboard\??\.write/.test(readFileSync(path, 'utf8')));

    expect(writing).toEqual(['src/app/application/ui/clipboard.service.ts']);
  });
});
