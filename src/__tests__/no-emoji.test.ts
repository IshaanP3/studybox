// This test reads the source files, so it needs Node's file-system types (tests only).
/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';

const SRC = join(__dirname, '..');
/** Emoji ranges: pictographs, symbols, and dingbats. */
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}\u{2B55}\u{1F000}-\u{1F2FF}]/u;
/** ★ is the feedback rating, a symbol rather than decoration. */
const ALLOWED = new Set(['★']);

/** Every app source file, leaving out tests. */
function sourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) {
      return name === '__tests__' || name === 'test-utils' ? [] : sourceFiles(path);
    }
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe('app text', () => {
  it('has no emoji (titles use icons instead)', () => {
    const found = sourceFiles(SRC).flatMap((path) =>
      readFileSync(path, 'utf8')
        .split('\n')
        .flatMap((line, index) =>
          [...line]
            .filter((character) => EMOJI.test(character) && !ALLOWED.has(character))
            .map((character) => `${relative(SRC, path)}:${index + 1} ${character}`),
        ),
    );
    expect(found).toEqual([]);
  });
});
