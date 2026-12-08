import { useEffect, useMemo, useState } from 'react';
import { useCraft } from '../../store/CraftContext';
import { MISSION_REFERENCE_BUILD } from '../../hooks/useMissionSnapshot';
import { useReputation } from '../../hooks/useReputation';
import { saveRank } from '../../services/reputationStore';
import { missionPathFromSlug, missionSlugFromContract, toSlug } from '../../utils/slug';
import { planMissionRoute } from '../../utils/missionRoutePlanner';
import {
  progressToNext, rankContents, rankIndexFor, rankNameFor, routeInputFor, trackEntries,
  type RankBlueprint, type RankMission, type ReputationOrganization, type ReputationTrack,
} from '../../utils/reputationModel';
import type { TrackEstimate } from '../../utils/reputationEstimate';
import type { MissionIntelligenceData } from '../../types/missionIntelligence';
import { AppButton } from '../ui/controls';
import { SurfaceState } from '../ui/feedback';
import { PageLayout } from '../ui/page';
import { InternalLink, OrganizationMark, ProvenanceBadge, organizationPath, useReputationText } from './reputationUi';
import './reputation.css';

function readParams() {
  const params = new URLSearchParams(window.location.search);
  const rank = params.get('rank');
  return { track: params.get('track'), rank: rank !== null && /^\d+$/.test(rank) ? Number(rank) : null };
}

function MissionRow({ mission }: { mission: RankMission }) {
  const { t, blueprints } = useReputationText();
  const title = <>{mission.title}{mission.count > 1 && <span className="rep-count"> ×{mission.count}</span>}</>;
  const after = mission.afterTitles.length
    ? mission.afterTitles.length > 2
      ? t(`After: ${mission.afterTitles.length} contracts`, `Après : ${mission.afterTitles.length} contrats`, `Nach: ${mission.afterTitles.length} Aufträgen`)
      : t(`After: ${mission.afterTitles.join(', ')}`, `Après : ${mission.afterTitles.join(', ')}`, `Nach: ${mission.afterTitles.join(', ')}`)
    : null;
  return <li className="rep-mission">
    {mission.contractSlug
      ? <InternalLink href={missionPathFromSlug(missionSlugFromContract(mission.contractSlug.debugName, mission.contractSlug.employer))}>{title}</InternalLink>
      : <span className="rep-mission-title">{title}</span>}
    <strong className="rep-gain" data-unknown={mission.gain === null}>{mission.gain === null ? t('gain not established', 'gain non établi', 'Gewinn nicht ermittelt') : `${mission.gain > 0 ? '+' : ''}${mission.gain}`}</strong>
    <span className="rep-tags">
      {mission.blueprints.length > 0 && <span className="rep-tag">{blueprints(mission.blueprints.length)}</span>}
      {after && <span className="rep-tag rep-tag--req">{after}</span>}
      {mission.unknownPrerequisites > 0 && <span className="rep-tag rep-tag--req">{t('Another contract first', 'Un autre contrat d’abord', 'Zuerst ein anderer Auftrag')}</span>}
      {mission.specificLocation && <span className="rep-tag">{t('Specific location', 'Lieu précis', 'Bestimmter Ort')}</span>}
      {mission.onceOnly && <span className="rep-tag">{t('Once only', 'Une seule fois', 'Nur einmal')}</span>}
      {mission.otherTracks.map((name) => <span key={name} className="rep-tag rep-tag--req">{t(`Also: ${name}`, `Aussi : ${name}`, `Auch: ${name}`)}</span>)}
    </span>
  </li>;
}

function BlueprintTile({ blueprint, isNew }: { blueprint: RankBlueprint; isNew: boolean }) {
  const { t, lang } = useReputationText();
  const { blueprints = [], inventoryIds = [] } = useCraft();
  const known = blueprints.find((candidate) => candidate.id === blueprint.id || candidate.name === blueprint.name);
  const owned = Boolean(known && inventoryIds.includes(known.id));
  const chance = blueprint.chance === null ? null : new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : lang === 'de' ? 'de-DE' : 'en-US', { style: 'percent', maximumFractionDigits: 0 }).format(blueprint.chance);
  const body = <>
    <strong>{blueprint.name}</strong>
    <span className="rep-tags">
      {owned ? <span className="rep-tag rep-tag--owned">{t('Owned', 'Déjà obtenu', 'Bereits erhalten')}</span> : isNew && <span className="rep-tag rep-tag--new">{t('New', 'Nouveau', 'Neu')}</span>}
      {chance && <span className="rep-tag">{t(`${chance} list`, `liste à ${chance}`, `Liste ${chance}`)}</span>}
    </span>
  </>;
  return known ? <InternalLink href={`/item/${toSlug(known.name)}`} className="rep-blueprint">{body}</InternalLink> : <div className="rep-blueprint">{body}</div>;
}

function RankCard({ track, estimate }: { track: ReputationTrack; estimate: TrackEstimate | undefined }) {
  const { t, points, date } = useReputationText();
  const [editing, setEditing] = useState(false);
  const value = estimate?.value ?? null;
  const index = value === null ? -1 : rankIndexFor(track, value);
  const [rank, setRank] = useState(Math.max(0, index));
  const [pointsText, setPointsText] = useState('');
  const [message, setMessage] = useState('');
  const next = index >= 0 ? track.ranks[index + 1] : track.ranks[0];
  const counted = estimate?.contributions.length ?? 0;
  const detail = !estimate || estimate.provenance === 'none'
    ? t('Not entered. Choose your rank to see what it opens.', 'Non renseigné. Choisissez votre rang pour voir ce qu’il ouvre.', 'Nicht eingetragen. Wähle deinen Rang, um zu sehen, was er freischaltet.')
    : estimate.provenance === 'entered'
      ? t(`Entered on ${date(estimate.saved?.at ?? null)}.`, `Saisi le ${date(estimate.saved?.at ?? null)}.`, `Eingetragen am ${date(estimate.saved?.at ?? null)}.`)
      : estimate.provenance === 'estimated'
        ? t(`Entered on ${date(estimate.saved?.at ?? null)} (${points(estimate.saved?.value ?? 0)}), plus ${counted} contract effects read since in Game.log.`, `Saisi le ${date(estimate.saved?.at ?? null)} (${points(estimate.saved?.value ?? 0)}), plus ${counted} effets de contrats lus depuis dans Game.log.`, `Eingetragen am ${date(estimate.saved?.at ?? null)} (${points(estimate.saved?.value ?? 0)}), plus ${counted} seitdem in Game.log gelesene Auftragseffekte.`)
        : t(`Calculated from ${counted} contract effects read in Game.log, from the track’s starting value.`, `Calculé à partir de ${counted} effets de contrats lus dans Game.log, depuis la valeur de départ de la piste.`, `Aus ${counted} in Game.log gelesenen Auftragseffekten berechnet, ab dem Startwert des Bereichs.`);

  const save = () => {
    const chosen = track.ranks[rank];
    const upper = track.ranks[rank + 1]?.min ?? track.ceiling ?? Infinity;
    const typed = pointsText.trim() === '' ? null : Number(pointsText.replace(/[\s  ]/g, ''));
    if (typed !== null && (!Number.isFinite(typed) || typed < chosen.min || typed >= upper)) {
      setMessage(t(`Points must be between ${chosen.min} and ${Number.isFinite(upper) ? upper - 1 : '…'} for ${chosen.name}.`, `Pour ${chosen.name}, les points vont de ${chosen.min} à ${Number.isFinite(upper) ? upper - 1 : '…'}.`, `Für ${chosen.name} liegen die Punkte zwischen ${chosen.min} und ${Number.isFinite(upper) ? upper - 1 : '…'}.`));
      return;
    }
    saveRank(track.key, typed ?? chosen.min, { buildNumber: MISSION_REFERENCE_BUILD, intelTrackId: track.intelTrackId });
    setMessage(t('Rank saved on this device.', 'Rang enregistré sur cet appareil.', 'Rang auf diesem Gerät gespeichert.'));
    setEditing(false);
  };

  return <section className="rep-side-card rep-rank-card" data-provenance={estimate?.provenance ?? 'none'} aria-labelledby="rep-you">
    <h2 id="rep-you" className="rep-eyebrow">{t(`Your rank · ${track.name}`, `Votre rang · ${track.name}`, `Dein Rang · ${track.name}`)}</h2>
    <div className="rep-rank-value"><strong>{value === null ? '—' : rankNameFor(track, value)}</strong>{value !== null && <span>{points(value)}</span>}</div>
    {value !== null && <>
      <span className="rep-progress" aria-hidden="true"><span style={{ transform: `scaleX(${progressToNext(track, value)})` }} /></span>
      {next && <span className="rep-muted">{t(`${points(next.min - value)} to ${next.name}`, `Encore ${points(next.min - value)} avant ${next.name}`, `Noch ${points(next.min - value)} bis ${next.name}`)}</span>}
    </>}
    <p className="rep-provenance"><ProvenanceBadge value={estimate?.provenance ?? 'none'} /><span>{detail}</span></p>
    <AppButton variant="secondary" ariaPressed={editing} onClick={() => { setEditing(!editing); setMessage(''); }}>{value === null ? t('Enter my rank', 'Renseigner mon rang', 'Meinen Rang eintragen') : t('Correct my rank', 'Corriger mon rang', 'Meinen Rang korrigieren')}</AppButton>
    {editing && <div className="rep-edit">
      <label>{t('Rank', 'Rang', 'Rang')}
        <select value={rank} onChange={(event) => setRank(Number(event.target.value))}>{track.ranks.map((option, optionIndex) => <option key={option.id} value={optionIndex}>{option.name}</option>)}</select>
      </label>
      <label>{t('Points (optional)', 'Points (facultatif)', 'Punkte (optional)')}
        <input inputMode="numeric" value={pointsText} onChange={(event) => setPointsText(event.target.value)} placeholder={String(track.ranks[rank].min)} />
      </label>
      <span className="rep-muted">{t('Your entry becomes the reference; contracts read later are added to it.', 'Votre saisie devient la référence ; les contrats lus ensuite s’y ajoutent.', 'Dein Eintrag wird zur Referenz; später gelesene Aufträge kommen hinzu.')}</span>
      <span className="rep-edit-actions">
        <AppButton variant="primary" onClick={save}>{t('Save', 'Enregistrer', 'Speichern')}</AppButton>
        {estimate?.saved && <AppButton variant="ghost" onClick={() => { saveRank(track.key, null); setEditing(false); setMessage(t('Entry removed.', 'Saisie supprimée.', 'Eintrag entfernt.')); }}>{t('Remove my entry', 'Supprimer ma saisie', 'Eintrag entfernen')}</AppButton>}
      </span>
    </div>}
    <span role="status" className="rep-muted">{message}</span>
  </section>;
}

function RouteCard({ track, value, intel }: { track: ReputationTrack; value: number | null; intel: MissionIntelligenceData | null }) {
  const { t, points, number } = useReputationText();
  const index = value === null ? -1 : rankIndexFor(track, value);
  const next = index >= 0 ? track.ranks[index + 1] : null;
  const route = useMemo(() => {
    if (!intel || value === null || !next) return null;
    const prepared = routeInputFor(track, intel, value, next.min);
    return prepared ? { result: planMissionRoute(prepared.input), assumed: prepared.assumedTitles } : null;
  }, [intel, track, value, next]);
  if (value === null || !next) return null;
  return <section className="rep-side-card" aria-labelledby="rep-route">
    <h2 id="rep-route">{t(`Reach ${next.name}`, `Atteindre ${next.name}`, `${next.name} erreichen`)}</h2>
    {!route ? <p className="rep-muted">{t('Reputation gains on this track are not in the mission research.', 'Les gains de réputation de cette piste ne figurent pas dans la recherche missions.', 'Die Rufgewinne dieses Bereichs fehlen in der Missionsauswertung.')}</p>
      : route.result.status === 'optimal' ? <>
        <p className="rep-muted">{t(`Fewest contracts for ${points(next.min - value)}, with the missions offered on the way:`, `Le moins de contrats pour ${points(next.min - value)}, avec les missions proposées en chemin :`, `Die wenigsten Aufträge für ${points(next.min - value)}, mit den unterwegs angebotenen Missionen:`)}</p>
        <ol className="rep-route">{route.result.steps.map((step, stepIndex) => <li key={`${step.missionId}-${stepIndex}`}><strong>{step.count}×</strong><span>{step.title}</span><span className="rep-gain">+{number(step.reputationGain)}</span></li>)}</ol>
        {route.assumed.length > 0 && <span className="rep-muted">{t(`Assumes done: ${route.assumed.join(', ')}.`, `Suppose terminé : ${route.assumed.join(', ')}.`, `Setzt voraus, dass erledigt ist: ${route.assumed.join(', ')}.`)}</span>}
        <span className="rep-muted">{t('Success assumed, CrimeStat 0.', 'Réussite supposée, CrimeStat 0.', 'Erfolg angenommen, CrimeStat 0.')}</span>
      </>
        : <p className="rep-muted">{t('No complete route with the missions known for this track.', 'Aucun itinéraire complet avec les missions connues de cette piste.', 'Keine vollständige Route mit den bekannten Missionen dieses Bereichs.')}</p>}
    {track.intelTrackId && <InternalLink href="/missions?view=reputation" className="rep-link">{t('Open the planner', 'Ouvrir le planificateur', 'Planer öffnen')}<i className="pi pi-arrow-right" aria-hidden="true" /></InternalLink>}
  </section>;
}

function CalculationDetails({ estimate }: { estimate: TrackEstimate | undefined }) {
  const { t, date, points } = useReputationText();
  if (!estimate || (!estimate.saved && !estimate.contributions.length)) return null;
  const recent = estimate.contributions.slice(-12).reverse();
  return <details className="rep-side-card rep-details">
    <summary>{t('How this rank is calculated', 'Comment ce rang est calculé', 'Wie dieser Rang berechnet wird')}</summary>
    <ol>
      {recent.map((item, index) => <li key={`${item.at}-${index}`}>{date(item.at)} · {item.title} · {item.kind === 'floor'
        ? t(`offered from ${points(item.delta)} higher`, `proposé à partir de ${points(item.delta)} de plus`, `ab ${points(item.delta)} mehr angeboten`)
        : `+${item.delta}`}</li>)}
      {estimate.saved && <li>{date(estimate.saved.at)} · {t(`your entry: ${points(estimate.saved.value)}`, `votre saisie : ${points(estimate.saved.value)}`, `dein Eintrag: ${points(estimate.saved.value)}`)}</li>}
    </ol>
    {estimate.ambiguous > 0 && <p className="rep-muted">{t(`${estimate.ambiguous} titles shared by several contracts were not counted.`, `${estimate.ambiguous} titres partagés par plusieurs contrats n’ont pas été comptés.`, `${estimate.ambiguous} von mehreren Aufträgen geteilte Titel wurden nicht gezählt.`)}</p>}
  </details>;
}

function OrganizationView({ organization }: { organization: ReputationOrganization }) {
  const { t, legality, missions, blueprints, contracts: contractCount, points } = useReputationText();
  const data = useReputation();
  const craft = useCraft();
  const ensureContracts = craft.ensureFactionContractsLoaded;
  useEffect(() => { if (organization.groupId) void ensureContracts?.(organization.groupId); }, [organization.groupId, ensureContracts]);

  const initial = useMemo(readParams, []);
  const [trackGuid, setTrackGuid] = useState<string | null>(initial.track);
  const track = organization.tracks.find((candidate) => candidate.scopeGuid === trackGuid) ?? organization.tracks[0];
  const estimate = data.estimates.get(track.key);
  const value = estimate?.value ?? null;
  const currentIndex = value === null ? -1 : rankIndexFor(track, value);
  const [viewed, setViewed] = useState<number | null>(initial.rank);
  const rankIndex = Math.min(track.ranks.length - 1, Math.max(0, viewed ?? (currentIndex >= 0 ? currentIndex : 0)));
  const rank = track.ranks[rankIndex];

  const contracts = data.contractsByOrganization[organization.id];
  const contractsPending = Boolean(organization.groupId) && !contracts;
  const entries = useMemo(() => trackEntries(track, { intel: data.intel, contracts: contracts ?? [], organization }), [track, data.intel, contracts, organization]);
  const contents = useMemo(() => rankContents(track, rankIndex, { intel: data.intel, contracts: contracts ?? [], organization }, entries), [track, rankIndex, data.intel, contracts, organization, entries]);
  const allBlueprints = useMemo(() => new Set(entries.flatMap((entry) => entry.blueprints.map((blueprint) => blueprint.id))).size, [entries]);
  const newIds = new Set(contents.newBlueprints.map((blueprint) => blueprint.id));
  const earlier = contents.offered.filter((mission) => !contents.added.some((added) => added.key === mission.key));
  const offeredCount = new Set(contents.offered.map((mission) => mission.title)).size;
  const addedCount = new Set(contents.added.map((mission) => mission.title)).size;

  const go = (nextTrack: ReputationTrack, nextRank: number | null) => {
    window.history.replaceState(window.history.state, '', organizationPath(organization, nextTrack, nextRank));
  };
  const pickRank = (index: number) => { setViewed(index); go(track, index); };
  const pickTrack = (next: ReputationTrack) => { setTrackGuid(next.scopeGuid); setViewed(null); go(next, null); };

  const status = currentIndex < 0
    ? t(`Your rank on this track is not entered: shown as if you were ${rank.name}.`, `Votre rang sur cette piste n’est pas renseigné : affichage comme si vous étiez ${rank.name}.`, `Dein Rang in diesem Bereich ist nicht eingetragen: Anzeige, als wärst du ${rank.name}.`)
    : rankIndex === currentIndex ? t('Your current rank. The missions below are offered to you.', 'Votre rang actuel. Les missions ci-dessous vous sont proposées.', 'Dein aktueller Rang. Die Missionen unten werden dir angeboten.')
      : rankIndex < currentIndex ? t(`${rank.name}: already passed.`, `${rank.name} : rang déjà dépassé.`, `${rank.name}: bereits überschritten.`)
        : t(`${rank.name}: ${points(rank.min - (value ?? 0))} to go. These missions and blueprints are not offered to you yet.`, `${rank.name} : il vous manque ${points(rank.min - (value ?? 0))}. Ces missions et blueprints ne vous sont pas encore proposés.`, `${rank.name}: noch ${points(rank.min - (value ?? 0))}. Diese Missionen und Blueprints werden dir noch nicht angeboten.`);

  return <div className="rep-page rep-org">
    <InternalLink href="/missions" className="rep-back"><i className="pi pi-arrow-left" aria-hidden="true" />{t('Reputation', 'Réputation', 'Ruf')}</InternalLink>
    <header className="rep-org-header">
      <OrganizationMark organization={organization} size={64} />
      <div>
        <h1>{organization.name}</h1>
        <span className="rep-muted"><span data-legality={organization.legality} className="rep-legality">{legality(organization.legality)}</span>{organization.contractCount ? ` · ${contractCount(organization.contractCount)}` : ''}{allBlueprints ? ` · ${blueprints(allBlueprints)}` : ''}</span>
      </div>
    </header>
    {organization.tracks.length > 1 && <div className="rep-tabs" role="group" aria-label={t('Reputation track', 'Piste de réputation', 'Rufbereich')}>
      {organization.tracks.map((candidate) => <button key={candidate.key} type="button" aria-pressed={candidate.key === track.key} onClick={() => pickTrack(candidate)}>{candidate.name}<small>{t(`${candidate.ranks.length} ranks`, `${candidate.ranks.length} rangs`, `${candidate.ranks.length} Ränge`)}</small></button>)}
    </div>}

    <div className="rep-org-layout">
      <div className="rep-org-main">
        <section className="rep-ladder" aria-labelledby="rep-ladder-title">
          <div className="rep-ladder-head">
            <h2 id="rep-ladder-title">{t('Ranks', 'Échelle des rangs', 'Ränge')}</h2>
            <span className="rep-ladder-nav">
              <AppButton size="sm" variant="secondary" disabled={rankIndex === 0} onClick={() => pickRank(rankIndex - 1)} startIcon={<i className="pi pi-arrow-left" aria-hidden="true" />}>{t('Previous rank', 'Rang précédent', 'Vorheriger Rang')}</AppButton>
              <AppButton size="sm" variant="secondary" disabled={rankIndex === track.ranks.length - 1} onClick={() => pickRank(rankIndex + 1)} endIcon={<i className="pi pi-arrow-right" aria-hidden="true" />}>{t('Next rank', 'Rang suivant', 'Nächster Rang')}</AppButton>
            </span>
          </div>
          <ol className="rep-ranks" aria-label={t('Choose a rank to view', 'Choisir un rang à consulter', 'Rang zum Ansehen wählen')}>
            {track.ranks.map((candidate, index) => <li key={candidate.id}>
              <button type="button" aria-pressed={index === rankIndex} data-reached={currentIndex >= 0 && index <= currentIndex} data-current={index === currentIndex} onClick={() => pickRank(index)}>
                <span className="rep-rank-dot" aria-hidden="true">{currentIndex >= 0 && index < currentIndex ? <i className="pi pi-check" /> : index + 1}</span>
                <strong>{candidate.name}</strong>
                <span>{points(candidate.min)}</span>
                {index === currentIndex && <span className="rep-you">{t('You', 'Vous', 'Du')}</span>}
              </button>
            </li>)}
          </ol>
          <p className="rep-status" aria-live="polite">{status}</p>
        </section>

        <dl className="rep-stats">
          <div><dt>{t('Missions offered', 'Missions proposées', 'Angebotene Missionen')}</dt><dd>{offeredCount}</dd></div>
          <div><dt>{t('New at this rank', 'Nouvelles à ce rang', 'Neu auf diesem Rang')}</dt><dd>{addedCount}</dd></div>
          <div><dt>{t('Blueprints possible', 'Blueprints possibles', 'Mögliche Blueprints')}</dt><dd>{contractsPending ? '…' : contents.blueprints.length}</dd></div>
          <div><dt>{t('New blueprints', 'Nouveaux blueprints', 'Neue Blueprints')}</dt><dd>{contractsPending ? '…' : contents.newBlueprints.length}</dd></div>
        </dl>

        <section className="rep-panel" aria-labelledby="rep-new-missions">
          <div className="rep-panel-head"><h2 id="rep-new-missions">{t('New missions at this rank', 'Nouvelles missions à ce rang', 'Neue Missionen auf diesem Rang')}</h2><span className="rep-muted">{t('reputation gained on success', 'réputation gagnée en cas de réussite', 'Ruf bei Erfolg')}</span></div>
          {contents.added.length ? <ul className="rep-missions">{contents.added.map((mission) => <MissionRow key={mission.key} mission={mission} />)}</ul>
            : <p className="rep-empty">{t('No mission opens at this rank: it extends the missions of the ranks below.', 'Aucune mission ne s’ouvre à ce rang : il prolonge les missions des rangs précédents.', 'Auf diesem Rang öffnet sich keine Mission: Er setzt die Missionen der unteren Ränge fort.')}</p>}
          {earlier.length > 0 && <details className="rep-more"><summary>{t(`Already offered before (${missions(earlier.reduce((sum, mission) => sum + mission.count, 0))})`, `Déjà proposées avant (${missions(earlier.reduce((sum, mission) => sum + mission.count, 0))})`, `Schon vorher angeboten (${missions(earlier.reduce((sum, mission) => sum + mission.count, 0))})`)}</summary><ul className="rep-missions">{earlier.map((mission) => <MissionRow key={mission.key} mission={mission} />)}</ul></details>}
          {contents.removed.length > 0 && <details className="rep-more"><summary>{t(`No longer offered at this rank (${missions(contents.removed.reduce((sum, mission) => sum + mission.count, 0))})`, `Plus proposées à ce rang (${missions(contents.removed.reduce((sum, mission) => sum + mission.count, 0))})`, `Auf diesem Rang nicht mehr angeboten (${missions(contents.removed.reduce((sum, mission) => sum + mission.count, 0))})`)}</summary><ul className="rep-missions">{contents.removed.map((mission) => <MissionRow key={mission.key} mission={mission} />)}</ul></details>}
        </section>

        <section className="rep-panel" aria-labelledby="rep-blueprints">
          <div className="rep-panel-head"><h2 id="rep-blueprints">{t('Blueprints to earn', 'Blueprints à gagner', 'Erhältliche Blueprints')}</h2><span className="rep-muted">{contents.newBlueprints.length ? t(`${contents.newBlueprints.length} new at this rank`, `${contents.newBlueprints.length} nouveaux à ce rang`, `${contents.newBlueprints.length} neu auf diesem Rang`) : ''}</span></div>
          {contractsPending ? <p className="rep-empty">{t('Loading blueprint lists…', 'Chargement des listes de blueprints…', 'Blueprint-Listen werden geladen…')}</p>
            : contents.newBlueprints.length ? <div className="rep-blueprints">{contents.newBlueprints.map((blueprint) => <BlueprintTile key={blueprint.id} blueprint={blueprint} isNew />)}</div>
              : <p className="rep-empty">{t('No new blueprint at this rank.', 'Aucun nouveau blueprint à ce rang.', 'Kein neuer Blueprint auf diesem Rang.')}</p>}
          {!contractsPending && contents.blueprints.length > contents.newBlueprints.length && <details className="rep-more"><summary>{t(`All blueprints possible at this rank (${contents.blueprints.length})`, `Tous les blueprints possibles à ce rang (${contents.blueprints.length})`, `Alle möglichen Blueprints auf diesem Rang (${contents.blueprints.length})`)}</summary>
            <div className="rep-blueprints">{contents.blueprints.filter((blueprint) => !newIds.has(blueprint.id)).map((blueprint) => <BlueprintTile key={blueprint.id} blueprint={blueprint} isNew={false} />)}</div></details>}
        </section>
      </div>

      <aside className="rep-org-side" aria-label={t('Your rank and route', 'Votre rang et itinéraire', 'Dein Rang und Route')}>
        <RankCard key={track.key} track={track} estimate={estimate} />
        <RouteCard track={track} value={value} intel={data.intel} />
        <CalculationDetails estimate={estimate} />
      </aside>
    </div>
  </div>;
}

export function ReputationOrganizationPage({ organizationId }: { organizationId: string }) {
  const { t } = useReputationText();
  const data = useReputation();
  const organization = data.organizations.find((candidate) => candidate.id === organizationId);
  return <PageLayout width="wide">
    {organization ? <OrganizationView key={organization.id} organization={organization} />
      : data.loading ? <SurfaceState tone="loading" title={t('Loading reputation…', 'Chargement de la réputation…', 'Ruf wird geladen…')} />
        : data.error ? <SurfaceState tone="error" title={t('Reputation data unavailable', 'Données de réputation indisponibles', 'Rufdaten nicht verfügbar')} actionLabel={t('Retry', 'Réessayer', 'Erneut versuchen')} onAction={data.retry} />
          : <div className="rep-page"><InternalLink href="/missions" className="rep-back"><i className="pi pi-arrow-left" aria-hidden="true" />{t('Reputation', 'Réputation', 'Ruf')}</InternalLink><SurfaceState title={t('Organisation not found', 'Organisation introuvable', 'Organisation nicht gefunden')} /></div>}
  </PageLayout>;
}
