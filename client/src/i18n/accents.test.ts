import { describe, expect, it } from 'vitest';

// Every source file of the app, read as text: the check runs on what ships.
const sources = import.meta.glob(['../**/*.{ts,tsx}', '!../**/*.test.{ts,tsx}', '!../test/**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

// French and German words that only appear without their accents or umlauts by mistake.
const FRENCH = ['degats', 'portee', 'materiaux', 'qualite', 'generateur', 'recompenses?', 'liees', 'donnees', 'duree', 'etapes?', 'equipes?', 'securite', 'vehicules?', 'legalite', 'affilie', 'selectionnee', 'precedente', 'deja', 'tres facile', 'tres difficile', 'reputation requise', 'systeme entier'];
const GERMAN = ['Qualitat', 'gewahlt', 'Ressourcen fur', 'hinzufugen', 'Ubersicht', 'zuruck'];
const pattern = new RegExp(`(?<![\\p{L}])(${[...FRENCH, ...GERMAN].join('|')})(?![\\p{L}])`, 'iu');

describe('interface text keeps its accents', () => {
  it('recognises a stripped accent', () => {
    expect(pattern.test('Score qualite')).toBe(true);
    expect(pattern.test('Score de qualité')).toBe(false);
    expect(Object.keys(sources).length).toBeGreaterThan(100);
  });

  it('has no French or German word stripped of its accents', () => {
    const offenders: string[] = [];
    for (const [path, text] of Object.entries(sources)) {
      text.split('\n').forEach((line, index) => {
        // Only quoted text: identifiers and comments may use plain ASCII.
        const quoted = line.match(/(['"`])(?:\\.|(?!\1).)*\1/g) ?? [];
        for (const literal of quoted) {
          const match = literal.match(pattern);
          if (match) offenders.push(`${path}:${index + 1} « ${match[0]} »`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });
});
