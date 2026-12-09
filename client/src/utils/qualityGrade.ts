import type { LocalizedString } from '../types';

export type QualityTone = 'success' | 'primary' | 'neutral' | 'warning' | 'error';

/** Grade of a 0–1000 quality index, shared by the workbench and the planner queue. */
export function qualityGrade(score: number): { label: LocalizedString; tone: QualityTone } {
  if (score >= 800) return { label: { en: 'Excellent', fr: 'Excellent', de: 'Exzellent' }, tone: 'success' };
  if (score >= 600) return { label: { en: 'High', fr: 'Élevé', de: 'Hoch' }, tone: 'primary' };
  if (score >= 400) return { label: { en: 'Standard', fr: 'Standard', de: 'Standard' }, tone: 'neutral' };
  if (score >= 200) return { label: { en: 'Poor', fr: 'Médiocre', de: 'Mäßig' }, tone: 'warning' };
  return { label: { en: 'Defective', fr: 'Défectueux', de: 'Defekt' }, tone: 'error' };
}
