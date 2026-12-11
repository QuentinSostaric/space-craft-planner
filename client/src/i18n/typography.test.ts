import { describe, expect, it } from 'vitest';
import { frenchTypography } from './typography';
import { GERMAN_FALLBACKS } from './de';

const NNBSP = ' ';

describe('French typography', () => {
  it('puts a narrow no-break space before ; : ! ? and %', () => {
    expect(frenchTypography('Visuel : CIG ; suite ! Vraiment ? 25 %')).toBe(`Visuel${NNBSP}: CIG${NNBSP}; suite${NNBSP}! Vraiment${NNBSP}? 25${NNBSP}%`);
  });

  it('leaves times, links and English-style text alone', () => {
    expect(frenchTypography('14:00 · https://itemfab.space · a:b')).toBe('14:00 · https://itemfab.space · a:b');
  });

  it('keeps guillemets with their text', () => {
    expect(frenchTypography('« Classer »')).toBe('« Classer »');
  });
});

// Every interface string written with two arguments (English, French) needs a German
// entry, or German readers see English.
const sources = import.meta.glob(['../**/*.{ts,tsx}', '!../**/*.test.{ts,tsx}', '!../test/**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('German coverage', () => {
  it('has a German fallback for every two-argument t() call', () => {
    const missing: string[] = [];
    const call = /\bt\(\s*(['"])((?:\\.|(?!\1).)*)\1\s*,\s*(['"])((?:\\.|(?!\3).)*)\3\s*\)/gs;
    for (const [file, source] of Object.entries(sources)) {
      for (const match of source.matchAll(call)) {
        const english = match[2].replace(/\\'/g, "'");
        if (english !== match[4] && !(english in GERMAN_FALLBACKS)) missing.push(`${file}: ${english}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
