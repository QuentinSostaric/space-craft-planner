import { useEffect, useMemo, useState } from 'react';
import { useCraft } from '../../store/CraftContext';
import { MISSION_REFERENCE_BUILD } from '../../hooks/useMissionSnapshot';
import { useContractLogScan } from '../../hooks/useContractLogScan';
import { headlineTrack, useReputation, type ReputationData } from '../../hooks/useReputation';
import { getDesktopInstallerUrl } from '../../services/apiBaseUrl';
import { saveRank } from '../../services/reputationStore';
import {
  normalizeName, offeredMissionCount, organizationBlueprintTotals, rankIndexFor, rankNameFor, searchReputation,
  type Legality, type ReputationOrganization, type ReputationSearchHit, type ReputationTrack,
} from '../../utils/reputationModel';
import { AppButton } from '../ui/controls';
import { AppDialog } from '../ui/overlays';
import { SurfaceState } from '../ui/feedback';
import { PageLayout } from '../ui/page';
import { MissionOperationShelf } from '../missions/MissionOperationShelf';
import { InternalLink, OrganizationMark, ProvenanceBadge, RankBar, organizationPath, useReputationText } from './reputationUi';
import './reputation.css';

type Filter = 'all' | 'known' | Legality;
type Sort = 'progress' | 'name' | 'blueprints';

interface CardModel {
  organization: ReputationOrganization;
  track: ReputationTrack;
  value: number | null;
  provenance: 'entered' | 'detected' | 'estimated' | 'none';
  offered: number;
  total: number;
  accessible: number | null;
  reached: number;
}

function useCards(data: ReputationData): CardModel[] {
  const { missionRewards } = useCraft();
  const graph = missionRewards?.blueprintAcquisitionGraph ?? [];
  return useMemo(() => data.organizations.map((organization) => {
    const track = headlineTrack(organization, data.estimates);
    const estimate = data.estimates.get(track.key);
    const value = estimate?.value ?? null;
    const totals = organizationBlueprintTotals(organization, graph, (candidate) => data.estimates.get(candidate.key)?.value ?? null);
    return {
      organization, track, value, provenance: estimate?.provenance ?? 'none',
      offered: value === null ? 0 : offeredMissionCount(track, data.intel, value),
      total: totals.total, accessible: totals.accessible,
      reached: value === null ? -1 : (rankIndexFor(track, value) + 1) / track.ranks.length,
    };
  }), [data.organizations, data.estimates, data.intel, graph]);
}

function OrganizationCard({ card }: { card: CardModel }) {
  const { t, legality, tracks, missions, blueprints, contracts } = useReputationText();
  const { organization, track, value } = card;
  const foot = value === null
    ? [organization.contractCount ? contracts(organization.contractCount) : missions(organization.missionCount), card.total ? blueprints(card.total) : null].filter(Boolean).join(' · ')
    : [missions(card.offered), card.total && card.accessible !== null ? t(`${card.accessible} of ${card.total} blueprints within reach`, `${card.accessible} blueprints sur ${card.total} accessibles`, `${card.accessible} von ${card.total} Blueprints erreichbar`) : null].filter(Boolean).join(' · ');
  return <InternalLink href={organizationPath(organization)} className="rep-card">
    <span className="rep-card-head">
      <OrganizationMark organization={organization} />
      <span className="rep-card-name"><strong>{organization.name}</strong><span>{legality(organization.legality)} · {tracks(organization.tracks.length)}</span></span>
    </span>
    <span className="rep-card-rank">
      <strong>{value === null ? t('Rank unknown', 'Rang inconnu', 'Rang unbekannt') : rankNameFor(track, value)}{organization.tracks.length > 1 && value !== null && <span> · {track.name}</span>}</strong>
      <ProvenanceBadge value={card.provenance} />
    </span>
    <RankBar track={track} value={value} />
    <span className="rep-card-foot">{foot}</span>
  </InternalLink>;
}

function SourceCard({ data, onEnterRanks }: { data: ReputationData; onEnterRanks: () => void }) {
  const { t, date } = useReputationText();
  const logScan = useContractLogScan();
  const { scannedAt } = data.store;
  const { ready, scanning, scan } = logScan;
  useEffect(() => {
    if (ready && !scannedAt && !scanning) void scan();
  }, [ready, scannedAt, scanning, scan]);
  const counted = data.events.filter((event) => event.status === 'matched').length;
  const ambiguous = data.events.filter((event) => event.status === 'ambiguous').length;
  const unknown = data.events.filter((event) => event.status === 'unknown').length;

  if (!logScan.available) {
    return <div className="rep-source">
      <strong>{t('Ranks you enter, kept on this device', 'Rangs saisis par vous, gardés sur cet appareil', 'Von dir eingetragene Ränge, auf diesem Gerät gespeichert')}</strong>
      <span>{t('The desktop app can also estimate them from the contracts in Game.log.', 'L’app desktop peut aussi les estimer à partir des contrats lus dans Game.log.', 'Die Desktop-App kann sie auch aus den Aufträgen in Game.log schätzen.')}</span>
      <span className="rep-source-actions">
        <AppButton size="sm" variant="primary" onClick={onEnterRanks}>{t('Enter my ranks', 'Renseigner mes rangs', 'Meine Ränge eintragen')}</AppButton>
        <AppButton size="sm" variant="secondary" href={getDesktopInstallerUrl()}>{t('Desktop app', 'App desktop', 'Desktop-App')}</AppButton>
      </span>
    </div>;
  }
  return <div className="rep-source" data-tone={logScan.error ? 'error' : 'ok'}>
    <strong>{scanning
      ? t('Reading Game.log…', 'Lecture de Game.log…', 'Game.log wird gelesen…')
      : scannedAt
        ? t(`Desktop app · logs read ${date(scannedAt)}`, `App desktop · journaux lus le ${date(scannedAt)}`, `Desktop-App · Logs gelesen am ${date(scannedAt)}`)
        : logScan.ready ? t('Desktop app · logs not read yet', 'App desktop · journaux pas encore lus', 'Desktop-App · Logs noch nicht gelesen') : t('Star Citizen folder not found', 'Dossier de Star Citizen introuvable', 'Star-Citizen-Ordner nicht gefunden')}</strong>
    <span>{logScan.error ?? (logScan.ready
      ? t(`${counted} contracts recognised, ${ambiguous} ambiguous and ${unknown} unknown titles not counted. Ranks you enter take precedence.${logScan.watching ? ' Live monitoring is on.' : ''}`,
        `${counted} contrats reconnus ; ${ambiguous} titres ambigus et ${unknown} inconnus ne sont pas comptés. Les rangs que vous saisissez priment.${logScan.watching ? ' Suivi en direct actif.' : ''}`,
        `${counted} Aufträge erkannt; ${ambiguous} mehrdeutige und ${unknown} unbekannte Titel werden nicht gezählt. Von dir eingetragene Ränge haben Vorrang.${logScan.watching ? ' Live-Überwachung aktiv.' : ''}`)
      : t('Set the LIVE folder in Settings to read your contracts.', 'Indiquez le dossier LIVE dans les paramètres pour lire vos contrats.', 'Lege den LIVE-Ordner in den Einstellungen fest, um deine Aufträge zu lesen.'))}</span>
    <span className="rep-note">{t('English game client only: titles are matched against the English game files.', 'Client du jeu en anglais uniquement : les titres sont comparés aux fichiers du jeu en anglais.', 'Nur englischer Spielclient: Titel werden mit den englischen Spieldateien abgeglichen.')}</span>
    <span className="rep-source-actions">
      <AppButton size="sm" variant="secondary" loading={scanning} disabled={!logScan.ready} onClick={() => void scan()}>{t('Read logs again', 'Relire les journaux', 'Logs erneut lesen')}</AppButton>
      <AppButton size="sm" variant="secondary" onClick={onEnterRanks}>{t('Enter my ranks', 'Renseigner mes rangs', 'Meine Ränge eintragen')}</AppButton>
    </span>
  </div>;
}

function RankEntryDialog({ data, open, onOpenChange }: { data: ReputationData; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t, points } = useReputationText();
  return <AppDialog open={open} onOpenChange={onOpenChange} title={t('Enter my ranks', 'Renseigner mes rangs', 'Meine Ränge eintragen')}
    description={t('Each rank is saved on this device with today’s date. Contracts read later in Game.log are added to it.', 'Chaque rang est enregistré sur cet appareil avec la date du jour. Les contrats lus ensuite dans Game.log s’y ajoutent.', 'Jeder Rang wird mit dem heutigen Datum auf diesem Gerät gespeichert. Später in Game.log gelesene Aufträge kommen hinzu.')}
    width="min(44rem, calc(100vw - 2rem))">
    <div className="rep-entry-list">
      {data.organizations.map((organization) => <fieldset key={organization.id}>
        <legend>{organization.name}</legend>
        {organization.tracks.map((track) => {
          const saved = data.store.saved[track.key];
          const index = saved ? rankIndexFor(track, saved.value) : -1;
          return <label key={track.key}>
            <span>{track.name}</span>
            <select value={saved ? String(index) : ''} onChange={(event) => {
              const next = event.target.value === '' ? null : track.ranks[Number(event.target.value)].min;
              saveRank(track.key, next, { buildNumber: MISSION_REFERENCE_BUILD, intelTrackId: track.intelTrackId });
            }}>
              <option value="">{t('Not entered', 'Non renseigné', 'Nicht eingetragen')}</option>
              {track.ranks.map((rank, rankIndex) => <option key={rank.id} value={rankIndex}>{rank.name} · {points(rank.min)}</option>)}
            </select>
          </label>;
        })}
      </fieldset>)}
    </div>
  </AppDialog>;
}

function SearchResults({ data, search }: { data: ReputationData; search: ReturnType<typeof searchReputation> }) {
  const { t } = useReputationText();
  const status = (track: ReputationTrack, min: number) => {
    const value = data.estimates.get(track.key)?.value ?? null;
    if (value === null) return t('your rank is not entered', 'votre rang n’est pas renseigné', 'dein Rang ist nicht eingetragen');
    if (value >= min) return t('within reach', 'accessible', 'erreichbar');
    const gap = rankIndexFor(track, min) - rankIndexFor(track, value);
    return gap === 1 ? t('1 rank higher', '1 rang plus haut', '1 Rang höher') : t(`${gap} ranks higher`, `${gap} rangs plus haut`, `${gap} Ränge höher`);
  };
  const groups: Array<[string, ReputationSearchHit[]]> = [[t('Blueprints', 'Blueprints', 'Blueprints'), search.blueprints], [t('Missions', 'Missions', 'Missionen'), search.missions]];
  if (!search.blueprints.length && !search.missions.length) return null;
  return <section className="rep-results" aria-label={t('Search results', 'Résultats de recherche', 'Suchergebnisse')}>
    {groups.map(([title, hits]) => hits.length > 0 && <div key={title}>
      <h2>{title}</h2>
      <ul>{hits.map((hit) => {
        const rankIndex = Math.max(0, rankIndexFor(hit.track, hit.min));
        return <li key={hit.key}><InternalLink href={organizationPath(hit.organization, hit.track, rankIndex)}><strong>{hit.name}</strong><span>{hit.organization.name} · {hit.track.name} · {t('from', 'dès', 'ab')} {hit.track.ranks[rankIndex].name} · {status(hit.track, hit.min)}</span></InternalLink></li>;
      })}</ul>
    </div>)}
  </section>;
}

export function ReputationHome() {
  const { t } = useReputationText();
  const data = useReputation();
  const cards = useCards(data);
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('progress');
  const [query, setQuery] = useState('');
  const [entering, setEntering] = useState(false);

  const { missionRewards } = useCraft();
  const needle = normalizeName(query);
  const search = useMemo(() => searchReputation(query, data.organizations, data.intel, missionRewards?.blueprintAcquisitionGraph ?? []), [query, data.organizations, data.intel, missionRewards]);
  const known = cards.filter((card) => card.value !== null).length;
  const visible = cards
    .filter((card) => filter === 'all' || (filter === 'known' ? card.value !== null : card.organization.legality === filter))
    .filter((card) => needle.length < 2 || search.organizationIds.has(card.organization.id))
    .sort((a, b) => sort === 'name' ? a.organization.name.localeCompare(b.organization.name)
      : sort === 'blueprints' ? (b.accessible ?? -1) - (a.accessible ?? -1) || b.total - a.total
        : b.reached - a.reached || a.organization.name.localeCompare(b.organization.name));
  const filters: Array<[Filter, string, number]> = [
    ['all', t('All', 'Toutes', 'Alle'), cards.length],
    ['known', t('Rank known', 'Rang connu', 'Rang bekannt'), known],
    ['lawful', t('Lawful', 'Légales', 'Legal'), cards.filter((card) => card.organization.legality === 'lawful').length],
    ['unlawful', t('Unlawful', 'Hors-la-loi', 'Illegal'), cards.filter((card) => card.organization.legality === 'unlawful').length],
    ['other', t('Other', 'Autres', 'Sonstige'), cards.filter((card) => card.organization.legality === 'other').length],
  ];
  const sections: Array<[Legality, string]> = [['lawful', t('Lawful', 'Légales', 'Legal')], ['unlawful', t('Unlawful', 'Hors-la-loi', 'Illegal')], ['other', t('Other', 'Autres', 'Sonstige')]];

  return <PageLayout width="wide">
    <div className="rep-page">
      <header className="rep-header">
        <div className="rep-header-copy">
          <span className="rep-eyebrow">{t('Missions', 'Missions', 'Missionen')}</span>
          <h1>{t('Reputation', 'Réputation', 'Ruf')}</h1>
          <p>{t('Your rank with each organisation, the missions it opens and the blueprints you can earn there.', 'Votre rang auprès de chaque organisation, les missions qu’il ouvre et les blueprints que vous pouvez y gagner.', 'Dein Rang bei jeder Organisation, die Missionen, die er freischaltet, und die Blueprints, die du dort verdienen kannst.')}</p>
        </div>
        <div className="rep-header-side">
          <div className="rep-known" aria-label={t(`Known ranks: ${known} of ${cards.length} organisations`, `Rangs connus : ${known} organisations sur ${cards.length}`, `Bekannte Ränge: ${known} von ${cards.length} Organisationen`)}>
            <span className="rep-eyebrow">{t('Known ranks', 'Rangs connus', 'Bekannte Ränge')}</span>
            <strong>{known} <span>/ {cards.length}</span></strong>
            <span className="rep-known-bar" aria-hidden="true"><span style={{ transform: `scaleX(${cards.length ? known / cards.length : 0})` }} /></span>
          </div>
          <SourceCard data={data} onEnterRanks={() => setEntering(true)} />
        </div>
      </header>

      <MissionOperationShelf />

      <div className="rep-toolbar" role="search">
        <label className="rep-search">
          <i className="pi pi-search" aria-hidden="true" />
          <span className="if-visually-hidden">{t('Search reputation', 'Rechercher', 'Suchen')}</span>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('Organisation, mission or blueprint…', 'Organisation, mission ou blueprint…', 'Organisation, Mission oder Blueprint…')} />
        </label>
        <div className="rep-filters" role="group" aria-label={t('Filter organisations', 'Filtrer les organisations', 'Organisationen filtern')}>
          {filters.map(([id, label, count]) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label} <small>{count}</small></button>)}
        </div>
        <label className="rep-sort">{t('Sort', 'Trier', 'Sortieren')}
          <select value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
            <option value="progress">{t('Progress', 'Progression', 'Fortschritt')}</option>
            <option value="name">{t('Name', 'Nom', 'Name')}</option>
            <option value="blueprints">{t('Blueprints within reach', 'Blueprints accessibles', 'Erreichbare Blueprints')}</option>
          </select>
        </label>
        <InternalLink href="/missions?view=contracts" className="rep-all-contracts">{t('All contracts', 'Tous les contrats', 'Alle Aufträge')}<i className="pi pi-arrow-right" aria-hidden="true" /></InternalLink>
      </div>

      {needle.length >= 2 && <SearchResults data={data} search={search} />}

      {data.loading && !data.organizations.length ? <SurfaceState tone="loading" title={t('Loading reputation…', 'Chargement de la réputation…', 'Ruf wird geladen…')} />
        : data.error ? <SurfaceState tone="error" title={t('Reputation data unavailable', 'Données de réputation indisponibles', 'Rufdaten nicht verfügbar')} actionLabel={t('Retry', 'Réessayer', 'Erneut versuchen')} onAction={data.retry} />
          : !visible.length ? <SurfaceState title={t('Nothing matches this search', 'Rien ne correspond à cette recherche', 'Nichts passt zu dieser Suche')} />
            : sections.map(([legality, title]) => {
              const group = visible.filter((card) => card.organization.legality === legality);
              if (!group.length) return null;
              return <section key={legality} className="rep-section" aria-labelledby={`rep-${legality}`}>
                <div className="rep-section-heading" data-legality={legality}><h2 id={`rep-${legality}`}>{title}</h2><span aria-hidden="true" /><small>{group.length === 1 ? t('1 organisation', '1 organisation', '1 Organisation') : t(`${group.length} organisations`, `${group.length} organisations`, `${group.length} Organisationen`)}</small></div>
                <div className="rep-grid">{group.map((card) => <OrganizationCard key={card.organization.id} card={card} />)}</div>
              </section>;
            })}

      <p className="rep-note">{t(
        `Affinity scales are hidden because the game files give their ranks no names. Mission rules come from build ${MISSION_REFERENCE_BUILD}. Contracts and blueprints come from the selected dataset.`,
        `Les échelles d’affinité sont masquées car les fichiers du jeu ne nomment pas leurs rangs. Les règles des missions viennent du build ${MISSION_REFERENCE_BUILD}. Les contrats et les blueprints proviennent du jeu de données sélectionné.`,
        `Affinitätsskalen werden ausgeblendet, da die Spieldateien ihre Ränge nicht benennen. Die Missionsregeln stammen aus Build ${MISSION_REFERENCE_BUILD}. Aufträge und Blueprints stammen aus dem gewählten Datensatz.`,
      )}</p>
    </div>
    <RankEntryDialog data={data} open={entering} onOpenChange={setEntering} />
  </PageLayout>;
}
