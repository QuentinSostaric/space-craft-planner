import { useState, type ReactNode } from 'react';
import { useI18n } from '../../i18n/I18nContext';
import { navigateToPath } from '../../utils/slug';
import { shouldHandleInternalLinkClick } from '../../utils/spaLinks';
import type { Legality, ReputationOrganization, ReputationTrack } from '../../utils/reputationModel';
import type { Provenance } from '../../utils/reputationEstimate';

export function useReputationText() {
  const { t, lang } = useI18n();
  const number = (value: number) => new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : lang === 'de' ? 'de-DE' : 'en-US').format(value);
  const legality = (value: Legality) => ({
    lawful: t('Lawful', 'Légale', 'Legal'),
    unlawful: t('Unlawful', 'Hors-la-loi', 'Illegal'),
    other: t('Other', 'Autre', 'Sonstige'),
  })[value];
  const provenance = (value: Provenance) => ({
    detected: t('Detected', 'Détecté', 'Erkannt'),
    entered: t('Entered', 'Saisi', 'Eingetragen'),
    estimated: t('Estimated', 'Estimé', 'Geschätzt'),
    none: t('Not entered', 'Non renseigné', 'Nicht eingetragen'),
  })[value];
  const tracks = (count: number) => count === 1 ? t('1 track', '1 piste', '1 Bereich') : t(`${count} tracks`, `${count} pistes`, `${count} Bereiche`);
  const missions = (count: number) => count === 1 ? t('1 mission', '1 mission', '1 Mission') : t(`${number(count)} missions`, `${number(count)} missions`, `${number(count)} Missionen`);
  const blueprints = (count: number) => count === 1 ? t('1 blueprint', '1 blueprint', '1 Blueprint') : t(`${number(count)} blueprints`, `${number(count)} blueprints`, `${number(count)} Blueprints`);
  const contracts = (count: number) => count === 1 ? t('1 contract', '1 contrat', '1 Auftrag') : t(`${number(count)} contracts`, `${number(count)} contrats`, `${number(count)} Aufträge`);
  const points = (value: number) => t(`${number(value)} pts`, `${number(value)} pts`, `${number(value)} Pkt.`);
  const date = (value: string | null) => {
    if (!value) return t('date unknown', 'date inconnue', 'Datum unbekannt');
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? value : new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : lang === 'de' ? 'de-DE' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(parsed);
  };
  return { t, lang, number, legality, provenance, tracks, missions, blueprints, contracts, points, date };
}

export function organizationPath(organization: ReputationOrganization, track?: ReputationTrack | null, rankIndex?: number | null) {
  const params = new URLSearchParams({ organization: organization.id });
  if (track && track.key !== organization.tracks[0]?.key) params.set('track', track.scopeGuid);
  if (typeof rankIndex === 'number' && rankIndex >= 0) params.set('rank', String(rankIndex));
  return `/missions?${params.toString()}`;
}

export function InternalLink({ href, className, children, ariaLabel, onNavigate }: { href: string; className?: string; children: ReactNode; ariaLabel?: string; onNavigate?: () => void }) {
  return <a href={href} className={className} aria-label={ariaLabel} onClick={(event) => {
    if (!shouldHandleInternalLinkClick(event)) return;
    event.preventDefault();
    navigateToPath(href, { mainView: 'missions' });
    onNavigate?.();
  }}>{children}</a>;
}

export function initials(name: string) {
  const words = name.replace(/["“”]/g, '').trim().split(/\s+/);
  return (words.length === 1 ? words[0].slice(0, 2) : words.slice(0, 2).map((word) => word[0]).join('')).toUpperCase();
}

export function OrganizationMark({ organization, size = 40 }: { organization: ReputationOrganization; size?: number }) {
  const [failed, setFailed] = useState(false);
  return <span className="rep-mark" aria-hidden="true" style={{ width: size, height: size }}>
    {organization.logoUrl && !failed ? <img src={organization.logoUrl} alt="" loading="lazy" onError={() => setFailed(true)} /> : initials(organization.name)}
  </span>;
}

export function ProvenanceBadge({ value }: { value: Provenance }) {
  const { provenance } = useReputationText();
  return <span className={`rep-prov rep-prov--${value}`}>{provenance(value)}</span>;
}

/** One segment per rank; reached ranks are filled. */
export function RankBar({ track, value }: { track: ReputationTrack; value: number | null }) {
  return <span className="rep-bar" aria-hidden="true" data-unknown={value === null}>
    {track.ranks.map((rank) => <span key={rank.id} data-on={value !== null && value >= rank.min} />)}
  </span>;
}
