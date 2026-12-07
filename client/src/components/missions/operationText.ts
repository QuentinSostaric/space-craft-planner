import { loc, useI18n, type Lang } from '../../i18n/I18nContext';
import type { OperationText } from '../../types/missionOperations';
import { OPERATION_TEXT_DE } from './operationTextDe';

const NNBSP = ' ';

/** French typography: a narrow no-break space before ; : ! ? so they never start a line. */
export function frenchTypography(value: string): string {
  return value.replace(/(\S)[  ]([;:!?])/g, `$1${NNBSP}$2`);
}

export function operationText(value: OperationText, lang: Lang): string {
  if (typeof value === 'string') return lang === 'de' ? OPERATION_TEXT_DE[value] ?? value : value;
  if (lang === 'de') return value.de ?? OPERATION_TEXT_DE[value.en] ?? value.en;
  const text = loc(value, lang);
  return lang === 'fr' ? frenchTypography(text) : text;
}

export function useOperationText() {
  const { lang } = useI18n();
  return (value: OperationText): string => operationText(value, lang);
}

const TOKEN_LABELS: Record<string, { en: string; fr: string; de: string }> = {
  TargetName: { en: 'target', fr: 'cible', de: 'Ziel' },
  Location: { en: 'location', fr: 'lieu', de: 'Ort' },
  Location1: { en: 'first location', fr: 'premier lieu', de: 'erster Ort' },
  Location2: { en: 'second location', fr: 'second lieu', de: 'zweiter Ort' },
  Destination: { en: 'destination', fr: 'destination', de: 'Zielort' },
  Item: { en: 'item', fr: 'objet', de: 'Gegenstand' },
  Danger: { en: 'danger level', fr: 'niveau de danger', de: 'Gefahrenstufe' },
  CargoGradeToken: { en: 'cargo grade', fr: 'qualité de cargaison', de: 'Frachtklasse' },
  MissionMaxSCUSize: { en: 'max SCU', fr: 'SCU max.', de: 'max. SCU' },
};

/**
 * Contract titles keep the game's runtime tokens (`~mission(Location|Address)`).
 * They are filled in game; here they read as a bracketed placeholder.
 */
export function resolveMissionTokens(value: string, lang: Lang): string {
  return value.replace(/~mission\(([A-Za-z0-9]+)(?:\|[^)]*)?\)/g, (_match, key: string) => {
    const label = TOKEN_LABELS[key];
    return `[${label ? loc(label, lang) : '…'}]`;
  });
}
