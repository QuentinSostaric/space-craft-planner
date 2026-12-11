import type { Lang } from '../types';

type Forms = readonly [one: string, other: string];

const LOCALES: Record<Lang, string> = { en: 'en-US', fr: 'fr-FR', de: 'de-DE' };
const rules = new Map<Lang, Intl.PluralRules>();

/** Plural form of a word for a count, by the language's own rules (French: 0 and 1 are singular). */
export function pluralWord(lang: Lang, count: number, forms: Record<Lang, Forms>): string {
  let rule = rules.get(lang);
  if (!rule) {
    rule = new Intl.PluralRules(LOCALES[lang]);
    rules.set(lang, rule);
  }
  const [one, other] = forms[lang];
  return rule.select(count) === 'one' ? one : other;
}

/** "3 organisations", "1 organisation": the formatted count followed by its word. */
export function countLabel(lang: Lang, count: number, forms: Record<Lang, Forms>): string {
  return `${count.toLocaleString(LOCALES[lang])} ${pluralWord(lang, count, forms)}`;
}

/** Common nouns counted across the app. */
export const NOUNS = {
  organization: { en: ['organization', 'organizations'], fr: ['organisation', 'organisations'], de: ['Organisation', 'Organisationen'] },
  accessibleOrganization: { en: ['accessible organization', 'accessible organizations'], fr: ['organisation accessible', 'organisations accessibles'], de: ['verfügbare Organisation', 'verfügbare Organisationen'] },
  blueprint: { en: ['blueprint', 'blueprints'], fr: ['blueprint', 'blueprints'], de: ['Blueprint', 'Blueprints'] },
  blueprintOffer: { en: ['blueprint offer', 'blueprint offers'], fr: ['offre de blueprint', 'offres de blueprints'], de: ['Blueprint-Angebot', 'Blueprint-Angebote'] },
  resourceLot: { en: ['resource lot', 'resource lots'], fr: ['lot de ressources', 'lots de ressources'], de: ['Ressourcenbestand', 'Ressourcenbestände'] },
  contributor: { en: ['contributor', 'contributors'], fr: ['contributeur', 'contributeurs'], de: ['Mitwirkende Person', 'Mitwirkende'] },
  contract: { en: ['contract', 'contracts'], fr: ['contrat', 'contrats'], de: ['Auftrag', 'Aufträge'] },
  mission: { en: ['mission', 'missions'], fr: ['mission', 'missions'], de: ['Mission', 'Missionen'] },
  step: { en: ['step', 'steps'], fr: ['étape', 'étapes'], de: ['Schritt', 'Schritte'] },
  result: { en: ['result', 'results'], fr: ['résultat', 'résultats'], de: ['Ergebnis', 'Ergebnisse'] },
  character: { en: ['character', 'characters'], fr: ['caractère', 'caractères'], de: ['Zeichen', 'Zeichen'] },
  active: { en: ['active', 'active'], fr: ['active', 'actives'], de: ['aktiv', 'aktiv'] },
} as const satisfies Record<string, Record<Lang, Forms>>;
