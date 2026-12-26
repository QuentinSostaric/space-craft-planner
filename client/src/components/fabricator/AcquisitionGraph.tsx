import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../i18n/I18nContext';
import { MISSION_REFERENCE_BUILD, useMissionSnapshot } from '../../hooks/useMissionSnapshot';
import type { AcquisitionContract } from '../../types';
import type { MissionIntelligenceData } from '../../types/missionIntelligence';
import { INTRODUCTIONS } from '../../utils/operationUnlockPlanner';
import { missionPathFromSlug, missionSlugFromContract } from '../../utils/slug';
import { acquisitionChoices } from './acquisitionChoices';
import { createAcquisitionFacts, type AcquisitionFacts } from './acquisitionFacts';
import type { Lane, LaneTier } from './acquisitionLanes';
import { contractDisplayName, handleMissionClick } from './acquisitionLinks';
import { RouteConnections, type Connection } from './RouteConnections';

interface Target {
  contract: AcquisitionContract;
  facts: AcquisitionFacts | null;
  tier: LaneTier;
}

/** Only draw outputs behind a shared gate when their rank and history requirements match. */
function sameGate(a: Target, b: Target) {
  return a.tier === b.tier && a.facts?.track?.id === b.facts?.track?.id
    && a.facts?.prerequisites.map(p => p.tag).join() === b.facts?.prerequisites.map(p => p.tag).join();
}

function readFlag(key: string) {
  try { return localStorage.getItem(key) === 'true'; } catch { return false; }
}

interface GraphProps {
  lane: Lane;
  blueprintName: string;
  score: number | null;
  onReach: (value: number) => void;
  compatible: boolean;
}

export function AcquisitionGraph({ lane, blueprintName, score, onReach, compatible }: GraphProps) {
  const { t, lang } = useI18n();
  const panel = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!compatible || visible) return;
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) setVisible(true);
    }, { rootMargin: '320px' });
    observer.observe(panel.current!);
    return () => observer.disconnect();
  }, [compatible, visible]);
  const snapshot = useMissionSnapshot<MissionIntelligenceData>('intelligence', visible && compatible);
  const intel = compatible ? snapshot.data : null;
  const lookup = useMemo(() => intel && createAcquisitionFacts(intel), [intel]);
  const targets = useMemo(() => lane.tiers.flatMap(tier => tier.targetContracts.map(contract => ({
    contract, tier, facts: lookup?.(contract, lane.scope?.guid ?? null) ?? null,
  }))), [lane, lookup]);
  const [targetIndex, setTargetIndex] = useState(0);
  const selected = targets[targetIndex] ?? targets[0];
  const { facts, tier } = selected;
  const peers = targets.filter(target => sameGate(target, selected));
  const outputs = [selected, ...peers.filter(peer => peer !== selected).slice(0, 1)];
  // Distinct contracts can have the same localized title (e.g. recovery jobs for different cargo).
  function variant(target: Target) {
    const name = contractDisplayName(target.contract);
    if (!targets.some(other => other !== target && other.tier === target.tier && contractDisplayName(other.contract) === name)) return '';
    const detail = target.facts?.mission.title;
    if (detail && detail !== name && detail !== target.contract.contractDebugName) return detail;
    const locations = target.contract.availability.localities ?? [];
    return [locations.join(', '), `#${targets.indexOf(target) + 1}`].filter(Boolean).join(' · ');
  }
  const [choiceId, setChoiceId] = useState<string | null>(null);
  const choices = useMemo(() => acquisitionChoices(lane, tier, score, intel, facts), [lane, tier, score, intel, facts]);
  const choice = choices.find(c => c.id === choiceId) ?? choices[0];
  const options = choices.slice(0, 2);
  if (choice && !options.includes(choice)) options[1] = choice;

  const [edits, setEdits] = useState<Record<string, boolean>>({});
  const history = (facts?.prerequisites ?? []).map(({ tag, missions }, index, all) => {
    // Share an introduction with the operation planner only for the verified mission and tag pair.
    const intro = facts?.track && INTRODUCTIONS[facts.track.factionGuid];
    const verified = intro?.tag === tag && missions.some(m => m.id === intro.missionId);
    const key = verified && facts?.track
      ? `itemfab:operation-introduction:${MISSION_REFERENCE_BUILD}:${facts.track.id}`
      : `itemfab:acquisition-tag:${MISSION_REFERENCE_BUILD}:${tag}`;
    const complete = edits[key] ?? readFlag(key);
    const names = missions.map(m => m.title).join(t(' or ', ' ou ', ' oder '));
    const label = verified ? t('Introduction', 'Introduction', 'Einführung')
      : t('Prior mission', 'Mission préalable', 'Vorheriger Auftrag') + (all.length > 1 ? ` ${index + 1}` : '');
    const toggle = () => {
      setEdits(prev => ({ ...prev, [key]: !complete }));
      try { localStorage.setItem(key, String(!complete)); } catch { /* Session-only confirmation. */ }
    };
    return { tag, complete, names, label, toggle };
  });

  const number = (value: number) => value.toLocaleString(lang);
  const pts = t('pts', 'pts', 'Pkt.');
  const goal = tier.tier.minReputation ?? 0;
  const rankMet = !goal || (score !== null && score >= goal);
  const historyMet = history.every(h => h.complete);
  const met = rankMet && historyMet;
  const known = (target: Target) => !!target.facts && !target.facts.uncertain;
  const start = choice?.minimum ?? 0;
  const startTier = lane.tiers.find(row => row.tier.minReputation === start);
  const reached = score !== null && score >= start;
  const entry = t('Entry', 'Départ', 'Einstieg');
  const rank = startTier?.tier.displayName ?? (start ? `${number(start)} ${pts}` : entry);
  const unresolved = t('Check conditions', 'À vérifier', 'Prüfen');
  const chosen = t('Current choice', 'Choix actuel', 'Ausgewählt');
  const condition = t('Requirement', 'Condition requise', 'Voraussetzung');
  const loading = lane.loading || (compatible && snapshot.loading);
  const showRank = !!choice;
  const edges: Connection[] = [];
  options.forEach((option, i) => {
    const state = option === choice ? 'chosen' : 'other';
    edges.push({ from: 'rank', to: `option-${i}`, state }, { from: `option-${i}`, to: 'gate', state });
    history.forEach(({ tag }, j) => {
      if (option.tags.includes(tag)) edges.push({ from: `history-${j}`, to: `option-${i}`, state });
    });
  });
  history.forEach(({ complete }, i) => edges.push({
    from: `history-${i}`, to: 'gate', state: complete ? 'done' : 'needed', bypass: showRank && i === history.length - 1,
  }));
  outputs.forEach((target, i) => edges.push({
    from: 'gate', to: `target-${i}`, state: target === selected ? 'chosen' : 'other',
  }));

  const hasGate = goal > 0 || history.length > 0;
  const gateLabel = !hasGate ? t('No minimum listed', 'Sans seuil indiqué', 'Kein Mindestwert angegeben')
    : met ? t('Requirements met', 'Seuil validé', 'Erfüllt')
    : history.length === 1 && goal ? t('Two conditions', 'Deux conditions', 'Zwei Bedingungen') : condition;
  const direct = !showRank && !history.length;
  const selectedBlocked = choice?.tags.some(tag => !history.some(h => h.tag === tag && h.complete));
  const preview = choice && score !== null && choice.gain !== null && !selectedBlocked
    ? Math.min(score + choice.gain, facts?.track?.reputationCeiling ?? Infinity) : null;

  return (
    <div ref={panel}>
      {(targets.length > outputs.length || choices.length > 2) && (
        <div className="acq-selectors">
          {targets.length > outputs.length && (
            <label>{t('Target contract', 'Contrat cible', 'Zielauftrag')}
              <select value={targets.indexOf(selected)} onChange={event => {
                setTargetIndex(Number(event.currentTarget.value));
                setChoiceId(null);
              }}>
                {targets.map((target, i) => (
                  <option key={i} value={i}>
                    {[target.tier.tier.displayName, contractDisplayName(target.contract), variant(target)].filter(Boolean).join(' · ')}
                  </option>
                ))}
              </select>
            </label>
          )}
          {choices.length > 2 && (
            <label>{t('Progression mission', 'Mission de progression', 'Aufstieg')}
              <select value={choice.id} onChange={event => setChoiceId(event.currentTarget.value)}>
                {choices.map(c => <option key={c.id} value={c.id}>{c.title}{c.gain !== null && ` · +${number(c.gain)} ${pts}`}</option>)}
              </select>
            </label>
          )}
        </div>
      )}
      <div className={`acq-graph${direct ? ' acq-direct' : !showRank ? ' acq-short' : ''}`}>
        <RouteConnections edges={edges} />
        {!direct && (
          <section>
            <h3>{t('Prerequisites', 'Prérequis', 'Voraussetzungen')}</h3>
            <div className="acq-stack">
              {showRank && (
                <button type="button" className="acq-node" data-node="rank" aria-pressed={reached}
                  onClick={() => onReach(reached ? lane.tiers.findLast(row => (row.tier.minReputation ?? 0) < start)?.tier.minReputation ?? -1 : start)}
                  title={reached ? t('Undo reached rank', 'Annuler le rang atteint', 'Erreichten Rang zurücknehmen') : t('Mark as reached', 'Marquer comme atteint', 'Als erreicht markieren')}>
                  <span className={reached ? 'acq-done' : 'acq-needed'}>
                    <i aria-hidden="true" className={reached ? 'pi pi-check-circle' : 'pi pi-circle'} />
                    {reached ? t('Reached', 'Atteint', 'Erreicht') : t('Confirm rank', 'Confirmer le rang', 'Rang bestätigen')}
                  </span>
                  <strong>{rank}</strong>
                  <small>{t('From', 'Dès', 'Ab')} {number(start)} {pts}</small>
                </button>
              )}
              {history.map(({ tag, complete, names, label, toggle }, i) => (
                <button type="button" key={tag} className="acq-node" data-node={`history-${i}`} aria-pressed={complete}
                  onClick={toggle} disabled={!names} title={names}>
                  <span className={complete ? 'acq-done' : 'acq-needed'}>
                    <i aria-hidden="true" className={complete ? 'pi pi-check-circle' : 'pi pi-circle'} />
                    {complete ? t('Confirmed', 'Confirmée', 'Bestätigt') : t('To confirm', 'À confirmer', 'Zu bestätigen')}
                  </span>
                  <strong>{label}</strong>
                  <small>{names || t('Unknown mission', 'Mission non identifiée', 'Unbekannter Auftrag')}</small>
                </button>
              ))}
            </div>
          </section>
        )}
        {showRank && (
          <section>
            <h3>{t('Choose a mission', 'Au choix', 'Zur Auswahl')}</h3>
            <div className="acq-stack">
              {options.map((option, i) => {
                const active = option === choice;
                const blocked = history.find(h => option.tags.includes(h.tag) && !h.complete);
                return (
                  <button type="button" key={option.id} className="acq-node acq-option" data-node={`option-${i}`}
                    aria-pressed={active} onClick={() => setChoiceId(option.id)}>
                    <span className={active ? 'acq-chosen' : ''}>
                      <i aria-hidden="true" className={active ? 'pi pi-bullseye' : 'pi pi-arrow-right-arrow-left'} />
                      {active ? chosen : t('Alternative', 'Alternative', 'Alternative')}
                    </span>
                    <strong>{option.title}</strong>
                    <small>{[option.gain !== null ? `+${number(option.gain)} ${pts}` : null, option.location].filter(Boolean).join(' · ') || unresolved}</small>
                    {blocked && <small className="acq-needed">{blocked.label} · {condition}</small>}
                  </button>
                );
              })}
            </div>
          </section>
        )}
        <section>
          <h3>{t('Access', 'Accès', 'Zugang')}</h3>
          <div className="acq-stack">
            <div className="acq-node acq-gate" data-node="gate">
              <span className={!hasGate ? '' : met ? 'acq-done' : 'acq-needed'}>
                <i className={!hasGate ? 'pi pi-info-circle' : met ? 'pi pi-lock-open' : 'pi pi-lock'} aria-hidden="true" />
                {gateLabel}
              </span>
              <strong>{tier.tier.displayName ?? (goal ? t('Reputation', 'Réputation', 'Ruf') : lane.faction.contractorDisplayName)}</strong>
              {goal > 0 && (
                <>
                  <small>{score === null ? '—' : number(score)} / {number(goal)} {pts}</small>
                  <progress value={Math.min(score ?? 0, goal)} max={goal} aria-label={t('Reputation', 'Réputation', 'Ruf')} />
                </>
              )}
              {history.map(({ tag, complete, label }) => (
                <span key={tag} className={complete ? 'acq-done' : 'acq-needed'}>
                  <i aria-hidden="true" className={complete ? 'pi pi-check-circle' : 'pi pi-circle'} />{label}
                </span>
              ))}
            </div>
          </div>
        </section>
        <section>
          <h3>{t('Target contracts', 'Contrats cibles', 'Zielaufträge')}</h3>
          <div className="acq-stack">
            {outputs.map((target, i) => {
              const href = missionPathFromSlug(missionSlugFromContract(target.contract.contractDebugName, lane.faction.contractorDisplayName));
              const unlocked = met && known(target);
              const locked = (!historyMet && history.length === 1 && !!history[0].names) || (!rankMet && score !== null);
              const detail = variant(target);
              return (
                <a key={i} href={href} onClick={handleMissionClick(href)} className="acq-node" data-node={`target-${i}`}>
                  <span className={unlocked ? 'acq-done' : target === selected ? 'acq-chosen' : ''}>
                    <i aria-hidden="true" className={unlocked ? 'pi pi-lock-open' : locked ? 'pi pi-lock' : 'pi pi-info-circle'} />
                    {unlocked ? t('Target accessible', 'Cible accessible', 'Ziel erreichbar')
                      : locked ? t('Target locked', 'Cible verrouillée', 'Ziel gesperrt') : unresolved}
                    <i className="pi pi-arrow-up-right" aria-hidden="true" />
                  </span>
                  <strong>{contractDisplayName(target.contract)}</strong>
                  {detail && <small>{detail}</small>}
                  <small>{blueprintName}</small>
                </a>
              );
            })}
          </div>
        </section>
      </div>
      <div className="acq-legend">
        {choice && <span><b />{t('Selected path', 'Parcours choisi', 'Gewählter Weg')}</span>}
        {(options.length > 1 || outputs.length > 1) && <span><b className="acq-other" />{t('Other path', 'Autre voie', 'Anderer Weg')}</span>}
        {!direct && <>
          <span className="acq-done"><i className="pi pi-check-circle" aria-hidden="true" />{t('Completed', 'Acquis', 'Erfüllt')}</span>
          <span className="acq-needed"><i className="pi pi-lock" aria-hidden="true" />{condition}</span>
        </>}
        <span className="acq-forecast" aria-live="polite">
          {loading ? t('Loading contracts…', 'Chargement des contrats…', 'Aufträge werden geladen…')
            : preview !== null ? `${t('After one success', 'Après une réussite', 'Nach einem Erfolg')} · ${number(preview)} ${pts}`
            : score !== null && score < goal ? `${number(goal - score)} ${t('pts left', 'pts restants', 'Pkt. fehlen')}`
            : t('Possible reward', 'Récompense possible', 'Mögliche Belohnung')}
        </span>
      </div>
      {!loading && (!known(selected) || choice?.uncertain) && (
        <div className="acq-note">
          <i className="pi pi-info-circle" aria-hidden="true" />
          {t('Check additional requirements in game.', 'Vérifie les conditions supplémentaires en jeu.', 'Weitere Bedingungen im Spiel prüfen.')}
        </div>
      )}
    </div>
  );
}
