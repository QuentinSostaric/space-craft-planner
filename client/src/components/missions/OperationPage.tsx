import { useEffect, useState, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { loc, useI18n } from '../../i18n/I18nContext';
import type { MissionOperation, OperationContract, OperationEvidence } from '../../types/missionOperations';
import { useBreadcrumb } from '../../services/breadcrumb';
import { NOUNS, countLabel } from '../../utils/plural';
import { navigateToPath } from '../../utils/slug';
import { shouldHandleInternalLinkClick } from '../../utils/spaLinks';
import { AppButton } from '../ui/controls';
import { OperationBlueprintRewards } from './OperationBlueprintRewards';
import { OperationDecor } from './OperationDecor';
import { EXTRA_NOTICES, OperationExtras, OperationPlan } from './OperationExtras';
import { OperationJourney } from './OperationJourney';
import { OperationShot } from './OperationScene';
import { OperationUnlockPanel } from './OperationUnlockPanel';
import { editorialFor, loadOperationFont } from './operationEditorial';
import { gameplayDescription, gameplayTeam } from './operationGameplay';
import { operationImages } from './operationImages';
import { operationStepImages } from './operationStepImages';
import { resolveMissionTokens, useOperationText } from './operationText';
import { useOperationProgress } from './useOperationProgress';
import './operation-page.css';

function KindBadge({ kind }: { kind: MissionOperation['kind'] }) {
  const { t } = useI18n();
  const label = {
    operation: t('Operation', 'Opération', 'Operation'),
    campaign: t('Campaign', 'Campagne', 'Kampagne'),
    sandbox: t('Free activity', 'Activité libre', 'Freie Aktivität'),
    event: t('Event', 'Événement', 'Event'),
  }[kind];
  return <span className="op-badge op-badge--kind">{label}</span>;
}

function Header({ operation }: { operation: MissionOperation }) {
  const { t, lang } = useI18n();
  const text = useOperationText();
  const editorial = editorialFor(operation);
  const hero = operationImages[operation.id];
  const noContract = operation.contracts.length === 0;
  // The last word carries the operation's accent, as on the in-game mission board.
  const words = operation.title.trim().split(/\s+/);
  const titleTail = words.pop() ?? operation.title;
  const titleHead = words.join(' ');
  return <header className="op-header">
    <div className="op-header-copy">
      <OperationDecor operationId={operation.id} />
      <div className="op-badges">
        <KindBadge kind={operation.kind} />
        <span className="op-badge"><i aria-hidden="true" className="op-dot" />{noContract ? t('No contract in this build', 'Aucun contrat dans ce build', 'Kein Auftrag in diesem Build') : t('Server availability not verified', 'Disponibilité serveur non vérifiée', 'Serververfügbarkeit nicht geprüft')}</span>
        {editorial?.badge && <span className="op-badge">{loc(editorial.badge, lang)}</span>}
        {editorial && <span className="op-badge">{t(`Since Alpha ${editorial.since.version}`, `Depuis Alpha ${editorial.since.version}`, `Seit Alpha ${editorial.since.version}`)} · {loc(editorial.since.date, lang)}</span>}
        <span className="op-badge op-badge--system">{operation.systems.join(' / ')}</span>
      </div>
      <h1 className="op-title">{titleHead && <>{titleHead} </>}<span className="op-title-tail">{titleTail}</span></h1>
      <p className="op-subtitle">{text(operation.subtitle)}</p>
    </div>
    {hero && <OperationShot reference={hero} variant="hero" operationId={operation.id} />}
  </header>;
}

function Notices({ operation }: { operation: MissionOperation }) {
  const { t, lang } = useI18n();
  const text = useOperationText();
  // Game-file caveats first, then facts from the cited web sources (each names its source).
  const extra = EXTRA_NOTICES[operation.id] ?? [];
  if (!operation.caveats.length && !extra.length) return null;
  return <section className="op-notices" aria-labelledby="op-notices-title">
    <h2 id="op-notices-title"><i className="pi pi-exclamation-triangle" aria-hidden="true" />{t('Know before you go', 'À savoir avant de partir', 'Vor dem Aufbruch beachten')}</h2>
    <ul>
      {operation.caveats.map((caveat, index) => <li key={index}>{text(caveat)}</li>)}
      {extra.map((notice, index) => <li key={`web-${index}`}>{loc(notice, lang)}</li>)}
    </ul>
  </section>;
}

/** A requirement whose evidence is an access goal's reputation threshold or buy-in. */
function coveredByAccessGoal(requirement: MissionOperation['requirements'][number], operation: MissionOperation): boolean {
  const evidence = (requirement.evidence ?? []).map((entry) => entry.text ?? '').join(' ');
  return (operation.accessGoals ?? []).some((goal) =>
    (goal.targetReputation != null && evidence.includes(`minReputation="${goal.targetReputation}"`))
    || (Boolean(goal.buyInUec) && evidence.includes(`contractBuyInAmount="${goal.buyInUec}"`)));
}

function Prep({ operation, buildNumber }: { operation: MissionOperation; buildNumber: string }) {
  const { t } = useI18n();
  const text = useOperationText();
  const key = `itemfab:operation-prep:${buildNumber}:${operation.id}`;
  const [ready, setReady] = useState<number[]>(() => {
    try { const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '[]'); return Array.isArray(stored) ? stored.filter((value): value is number => typeof value === 'number') : []; } catch { return []; }
  });
  const toggle = (index: number) => {
    const next = ready.includes(index) ? ready.filter((value) => value !== index) : [...ready, index];
    setReady(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Usable without storage. */ }
  };
  // Reputation and buy-in already shown by the access card are not repeated here.
  const shown = operation.requirements.map((requirement, index) => ({ requirement, index })).filter(({ requirement }) => !coveredByAccessGoal(requirement, operation));
  const total = shown.length;
  const readyCount = shown.filter(({ index }) => ready.includes(index)).length;
  if (!total) return null;
  return <section className="op-side-card" aria-labelledby="op-prep-title">
    <div className="op-side-heading"><h2 id="op-prep-title">{t('Prepare the run', 'Préparer la sortie', 'Einsatz vorbereiten')}</h2><span>{t(`${readyCount} / ${total} ready`, `${readyCount} / ${total} prêt${readyCount > 1 ? 's' : ''}`, `${readyCount} / ${total} bereit`)}</span></div>
    <ul className="op-prep">{shown.map(({ requirement, index }) => <li key={index}>
      <label><input type="checkbox" checked={ready.includes(index)} onChange={() => toggle(index)} /><span>{text(requirement.text)}</span></label>
    </li>)}</ul>
  </section>;
}

/** Group advice as numbered roles, split from the briefing's team line. */
function GroupAdvice({ operation }: { operation: MissionOperation }) {
  const { t } = useI18n();
  const text = useOperationText();
  const roles = text(gameplayTeam(operation)).split(/\s*·\s*|(?<=[.!?])\s+/).map((role) => role.trim()).filter(Boolean);
  if (!roles.length) return null;
  return <section className="op-side-card op-advice" aria-labelledby="op-advice-title">
    <div className="op-side-heading"><h2 id="op-advice-title">{t('Group advice', 'Conseils de groupe', 'Gruppentipps')}</h2></div>
    <ol className="op-roles">{roles.map((role, index) => <li key={index}><span aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>{role.charAt(0).toUpperCase() + role.slice(1)}</li>)}</ol>
    <p className="op-muted">{t('Suggested from the briefing; check in game.', 'Répartition suggérée à partir du briefing ; à valider en jeu.', 'Aus dem Briefing abgeleitet; im Spiel prüfen.')}</p>
  </section>;
}

function ContractRow({ contract }: { contract: OperationContract }) {
  const { t, lang } = useI18n();
  const number = (value: number) => new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : lang === 'de' ? 'de-DE' : 'en-US').format(value);
  const pools = contract.blueprintRewards.filter((pool) => pool.blueprints.length);
  const blueprintCount = new Set(pools.flatMap((pool) => pool.blueprints.map((blueprint) => blueprint.id))).size;
  return <li className="op-contract">
    <span className="op-contract-title">
      <strong>{resolveMissionTokens(contract.title, lang)}</strong>
      {pools.length > 1 && <small>{t(`${pools.length} blueprint lists`, `${pools.length} listes de blueprints`, `${pools.length} Blueprint-Listen`)}</small>}
    </span>
    {Boolean(contract.buyInAmount) && <span className="op-contract-fee">{t(`${number(contract.buyInAmount!)} aUEC buy-in`, `${number(contract.buyInAmount!)} aUEC d’accès`, `${number(contract.buyInAmount!)} aUEC Zugang`)}</span>}
    {blueprintCount > 0 && <span className="op-contract-count">{countLabel(lang, blueprintCount, NOUNS.blueprint)}</span>}
  </li>;
}

function Contracts({ operation }: { operation: MissionOperation }) {
  const { t, lang } = useI18n();
  const hidden = operation.unavailableContracts ?? [];
  const groups = editorialFor(operation)?.contractGroups;
  if (!operation.contracts.length && !hidden.length) return null;
  // Campaigns are read phase by phase: mission contracts, then their repeatable versions.
  const grouped = groups?.map((group) => {
    const contracts = operation.contracts.filter((contract) => contract.debugName.includes(group.match));
    const repeatable = contracts.filter((contract) => /_Repeat$/i.test(contract.debugName)).length;
    const blueprintCount = contracts.reduce((sum, contract) => sum + contract.blueprintRewards.reduce((total, pool) => total + pool.blueprints.length, 0), 0);
    const meta = [
      repeatable ? t(`${contracts.length - repeatable} + ${repeatable} repeatable`, `${contracts.length - repeatable} + ${repeatable} répétable${repeatable > 1 ? 's' : ''}`, `${contracts.length - repeatable} + ${repeatable} wiederholbar`) : countLabel(lang, contracts.length, NOUNS.contract),
      blueprintCount ? null : t('no blueprint', 'aucun blueprint', 'kein Blueprint'),
    ].filter(Boolean).join(' · ');
    return { label: loc(group.label, lang), meta, contracts };
  }).filter((group) => group.contracts.length);
  const ungrouped = grouped ? operation.contracts.filter((contract) => !grouped.some((group) => group.contracts.includes(contract))) : operation.contracts;
  return <section className="op-section" aria-labelledby="op-contracts-title">
    <div className="op-section-heading"><h2 id="op-contracts-title">{t('Related contracts', 'Contrats liés', 'Zugehörige Aufträge')}</h2><span>{[
      hidden.length
        ? t(`${operation.contracts.length} released · ${hidden.length} left out`, `${operation.contracts.length} publié${operation.contracts.length > 1 ? 's' : ''} · ${hidden.length} exclu${hidden.length > 1 ? 's' : ''}`, `${operation.contracts.length} veröffentlicht · ${hidden.length} ausgeschlossen`)
        : operation.contracts.length,
      // Said once for the list; contracts with an access fee show it on their own line.
      operation.contracts.some((contract) => !contract.buyInAmount) && t('payout set in game', 'paiement fixé en jeu', 'Auszahlung im Spiel festgelegt'),
    ].filter(Boolean).join(' · ')}</span></div>
    {grouped?.map((group) => <section key={group.label} className="op-contract-group" aria-label={group.label}>
      <h3 className="op-further-title">{group.label}<small>{group.meta}</small></h3>
      <ul className="op-contracts">{group.contracts.map((contract) => <ContractRow key={contract.id} contract={contract} />)}</ul>
    </section>)}
    {ungrouped.length > 0 && <ul className="op-contracts">{ungrouped.map((contract) => <ContractRow key={contract.id} contract={contract} />)}</ul>}
    {hidden.length > 0 && <details className="workspace-disclosure op-hidden-contracts">
      <summary><strong>{t('In the files, not released', 'Présents dans les fichiers, non publiés', 'In den Dateien, nicht veröffentlicht')}</strong><span className="op-disclosure-count">{hidden.length}</span></summary>
      <ul className="op-contracts">{hidden.map((contract) => <ContractRow key={contract.id} contract={contract} />)}</ul>
    </details>}
  </section>;
}

function Sources({ operation }: { operation: MissionOperation }) {
  const { t, lang } = useI18n();
  const hero = operationImages[operation.id];
  const links = operation.sources.filter((source): source is OperationEvidence & { url: string } => Boolean(source.url));
  const records = operation.sources.filter((source) => !source.url && source.title);
  return <section className="op-sources" aria-labelledby="op-sources-title">
    <h2 id="op-sources-title">{t('Sources', 'Sources', 'Quellen')}</h2>
    <p>
      {records.length > 0 && <>{t('Game files', 'Fichiers du jeu', 'Spieldateien')}{lang === 'fr' ? ' : ' : ': '}{records.map((source) => source.title).join(' · ')}. </>}
      {links.map((source, index) => <span key={source.url}>{index > 0 && ' · '}<a href={source.url} target="_blank" rel="noopener noreferrer">{source.title ?? source.url}</a></span>)}
      {hero && <> {t('Images: Star Citizen Wiki (starcitizen.tools), credited on each picture.', 'Visuels : Star Citizen Wiki (starcitizen.tools), crédités sur chaque image.', 'Bilder: Star Citizen Wiki (starcitizen.tools), auf jedem Bild genannt.')}</>}
    </p>
  </section>;
}

function Pager({ operation, operations }: { operation: MissionOperation; operations: MissionOperation[] }) {
  const { t } = useI18n();
  const index = operations.findIndex((candidate) => candidate.id === operation.id);
  if (index < 0 || operations.length < 2) return null;
  const previous = operations[(index - 1 + operations.length) % operations.length];
  const next = operations[(index + 1) % operations.length];
  const go = (target: MissionOperation) => (event: MouseEvent<HTMLElement>) => {
    if (!shouldHandleInternalLinkClick(event)) return;
    event.preventDefault();
    navigateToPath(`/missions?operation=${target.id}`, { mainView: 'missions' });
    window.scrollTo({ top: 0 });
  };
  return <nav className="op-pager" aria-label={t('Other operations', 'Autres opérations', 'Weitere Operationen')}>
    <a href={`/missions?operation=${previous.id}`} onClick={go(previous)}><i className="pi pi-arrow-left" aria-hidden="true" /><span>{t('Previous operation', 'Opération précédente', 'Vorherige Operation')} · <strong>{previous.title}</strong></span></a>
    <a href={`/missions?operation=${next.id}`} onClick={go(next)} className="op-pager-next"><span>{t('Next operation', 'Opération suivante', 'Nächste Operation')} · <strong>{next.title}</strong></span><i className="pi pi-arrow-right" aria-hidden="true" /></a>
  </nav>;
}

export function OperationPage({ operation, operations, buildNumber, dataLabel }: { operation: MissionOperation; operations: MissionOperation[]; buildNumber: string; dataLabel?: string }) {
  const { t, lang } = useI18n();
  const text = useOperationText();
  const editorial = editorialFor(operation);
  const progress = useOperationProgress(operation, buildNumber);
  const [inspecting, setInspecting] = useState(false);
  const [notice, setNotice] = useState('');
  const [path, setPath] = useState<'law' | 'ruto' | null>(null);
  useEffect(() => { loadOperationFont(editorial); }, [editorial]);
  useBreadcrumb(
    [{ label: t('Reputation', 'Réputation', 'Ruf'), href: '/missions' }, { label: operation.title }],
    dataLabel ? t(`Data ${dataLabel}`, `Données ${dataLabel}`, `Daten ${dataLabel}`) : undefined,
  );

  const stepLabel = (index: number) => {
    const layout = editorial?.layout;
    const phase = layout === 'dossier' ? editorial?.phases?.[operation.steps[index]?.id ?? ''] : undefined;
    if (phase) return t(`Phase ${phase} · step`, `Phase ${phase} · étape`, `Phase ${phase} · Schritt`);
    if (layout === 'shaft') return t('Level', 'Niveau', 'Ebene');
    if (layout === 'radar') return t('Zone', 'Zone', 'Zone');
    if (preparing) return t('Item', 'Point', 'Punkt');
    return t('Step', 'Étape', 'Schritt');
  };
  // An event with no contract in this build is a preparation list, not a run.
  const preparing = operation.kind === 'event' && operation.contracts.length === 0;
  const verbs = editorial?.verbs;
  const completeLabel = verbs ? loc(verbs.complete, lang) : t('Complete step', 'Terminer l’étape', 'Schritt abschließen');
  const reopenLabel = verbs ? loc(verbs.reopen, lang) : t('Reopen step', 'Rouvrir l’étape', 'Schritt wieder öffnen');
  const current = progress.states[progress.activeStep];
  const nextOpen = progress.states.find((state) => state.index !== progress.activeStep && !state.done && !state.step.optional);
  const shot = (current && operationStepImages[operation.id]?.[current.step.id]) ?? operationImages[operation.id];
  const showFinished = progress.complete && !inspecting;

  const complete = () => {
    if (!current) return;
    const step = current.step;
    const finish = () => {
      progress.completeStep(step.id);
      setInspecting(false);
      setNotice(preparing
        ? t(`${text(step.title)} — ready`, `${text(step.title)} — prêt`, `${text(step.title)} — bereit`)
        : t(`${text(step.title)} — completed`, `${text(step.title)} — terminée`, `${text(step.title)} — erledigt`));
    };
    // Where the browser supports it, the finished objective slides out before the next one arrives.
    const transition = (document as Document & { startViewTransition?: (update: () => void) => unknown }).startViewTransition;
    const still = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (transition && !still) transition.call(document, () => flushSync(finish));
    else finish();
  };
  const style = editorial ? {
    ['--op-accent' as string]: editorial.accent,
    ['--op-accent-light' as string]: editorial.accentOnLight,
    ['--op-display' as string]: `${editorial.font.family}, 'Manrope', sans-serif`,
  } : undefined;

  return <article className="op-page" data-operation={operation.id} data-path={path ?? undefined} style={style}>
    <Header operation={operation} />
    <Notices operation={operation} />
    {editorial?.plan && <OperationPlan plan={editorial.plan} stepId={current?.step.id ?? null} />}

    <div className="op-stage" data-layout={editorial?.layout ?? 'line'}>
        <section className="op-run" aria-labelledby="op-run-title">
          <div className="op-section-heading">
            <h2 id="op-run-title">{preparing ? t('Preparation list', 'Liste de préparation', 'Vorbereitungsliste') : t('Route', 'Parcours', 'Ablauf')}</h2>
            <span aria-live="polite">{preparing ? t(
              `${progress.requiredDone} / ${progress.requiredTotal} ready`,
              `${progress.requiredDone} / ${progress.requiredTotal} prêt${progress.requiredDone > 1 ? 's' : ''}`,
              `${progress.requiredDone} / ${progress.requiredTotal} bereit`,
            ) : <>
              <span aria-hidden="true">{progress.requiredDone} / {progress.requiredTotal}</span>
              <span className="if-visually-hidden">{t(
                `${progress.requiredDone} of ${progress.requiredTotal} required steps completed`,
                `${progress.requiredDone} étape${progress.requiredDone > 1 ? 's' : ''} requise${progress.requiredDone > 1 ? 's' : ''} sur ${progress.requiredTotal} terminée${progress.requiredDone > 1 ? 's' : ''}`,
                `${progress.requiredDone} von ${progress.requiredTotal} erforderlichen Schritten abgeschlossen`,
              )}</span>
            </>}</span>
          </div>
          <div className="op-progress" role="progressbar" aria-label={t('Operation progress', 'Progression de l’opération', 'Fortschritt der Operation')} aria-valuemin={0} aria-valuemax={progress.requiredTotal || 1} aria-valuenow={progress.requiredDone}
            aria-valuetext={t(`${progress.requiredDone} of ${progress.requiredTotal} required steps`, `${progress.requiredDone} étape${progress.requiredDone > 1 ? 's' : ''} requise${progress.requiredDone > 1 ? 's' : ''} sur ${progress.requiredTotal}`, `${progress.requiredDone} von ${progress.requiredTotal} erforderlichen Schritten`)}>
            <span style={{ transform: `scaleX(${progress.requiredTotal ? progress.requiredDone / progress.requiredTotal : 0})` }} />
          </div>
          <OperationJourney
            operation={operation}
            editorial={editorial}
            states={progress.states}
            activeStep={progress.activeStep}
            onSelect={(index) => { progress.setActiveStep(index); setInspecting(true); }}
            path={path}
            onPathChange={setPath}
          />
          <div className="op-run-tools">
            {progress.canUndo && <AppButton size="sm" variant="ghost" onClick={() => { if (progress.restore()) { setInspecting(false); setNotice(t('Last action undone.', 'Dernière action annulée.', 'Letzte Aktion rückgängig gemacht.')); } }}>{t('Undo', 'Annuler', 'Rückgängig')}</AppButton>}
          </div>
        </section>

        <section className="op-focus" aria-label={t('Current objective', 'Objectif en cours', 'Aktuelles Ziel')}>
          {showFinished ? <div className="op-finished">
            <i className="pi pi-check-circle" aria-hidden="true" />
            {preparing ? <>
              <span className="op-eyebrow">{t('Everything is ready', 'Tout est prêt', 'Alles bereit')}</span>
              <h2>{t('Ready for the next event', 'Prêt pour le prochain événement', 'Bereit für das nächste Event')}</h2>
              <p>{t('Nothing in this build confirms the event is running: check in game before you go.', 'Rien dans ce build ne confirme que l’événement est en cours : vérifiez en jeu avant de partir.', 'Nichts in diesem Build bestätigt, dass das Event läuft: Prüfe es vor dem Aufbruch im Spiel.')}</p>
            </> : <>
              <span className="op-eyebrow">{t('All steps completed', 'Toutes les étapes terminées', 'Alle Schritte erledigt')}</span>
              <h2>{t('Operation complete', 'Opération terminée', 'Operation abgeschlossen')}</h2>
              <p>{t('Your progress is saved. You can move on to the next operation.', 'Votre progression est enregistrée. Vous pouvez passer à l’opération suivante.', 'Dein Fortschritt ist gespeichert. Du kannst zur nächsten Operation weitergehen.')}</p>
            </>}
          </div> : current ? <div className="op-objective" key={current.step.id}>
            {shot && <OperationShot reference={shot} variant="objective" operationId={operation.id} />}
            <div className="op-objective-body">
              <span className="op-eyebrow">
                {stepLabel(current.index)} {String(current.index + 1).padStart(2, '0')} / {String(operation.steps.length).padStart(2, '0')}
                {current.step.optional && ` · ${t('Optional', 'Facultative', 'Optional')}`}
              </span>
              <h2>{text(current.step.title)}</h2>
              <p>{text(gameplayDescription(operation.id, current.step))}</p>
              {editorial?.targets?.[current.step.id] && <p className="op-target"><span>{t('Target', 'Cible', 'Ziel')}</span>{editorial.targets[current.step.id]}</p>}
              {!current.done && !current.available && <p className="op-objective-wait"><i className="pi pi-lock" aria-hidden="true" />{t(
                `Usually after: ${current.waitingFor.map((step) => text(step.title)).join(', ')}`,
                `En principe après : ${current.waitingFor.map((step) => text(step.title)).join(', ')}`,
                `Normalerweise nach: ${current.waitingFor.map((step) => text(step.title)).join(', ')}`,
              )}</p>}
              <div className="op-objective-actions">
                {current.done
                  ? <AppButton variant="secondary" onClick={() => { progress.reopen(current.step.id); setNotice(t('Step reopened.', 'Étape rouverte.', 'Schritt wieder geöffnet.')); }}>{reopenLabel}</AppButton>
                  : <AppButton variant="primary" className="op-complete" onClick={complete} endIcon={<i className="pi pi-check" aria-hidden="true" />}>{completeLabel}</AppButton>}
                <AppButton variant="secondary" className="op-reset" disabled={!progress.checked.length} onClick={() => { progress.reset(); setInspecting(false); setNotice(t('Progress reset.', 'Progression réinitialisée.', 'Fortschritt zurückgesetzt.')); }}>{t('Reset', 'Réinitialiser', 'Zurücksetzen')}</AppButton>
              </div>
              <p className="op-objective-status" role="status">{notice || (progress.checked.length > 0 && t('Progress saved on this device.', 'Progression enregistrée sur cet appareil.', 'Fortschritt auf diesem Gerät gespeichert.'))}</p>
              {nextOpen && <p className="op-up-next"><span>{t('Then', 'Ensuite', 'Danach')}</span>{text(nextOpen.step.title)}</p>}
            </div>
          </div> : <p>{t('No objectives available.', 'Aucun objectif disponible.', 'Keine Ziele verfügbar.')}</p>}
        </section>

    </div>

    <OperationExtras operation={operation} buildNumber={buildNumber} states={progress.states} onSelect={(index) => { progress.setActiveStep(index); setInspecting(true); }} />

    <div className="op-row">
      <OperationUnlockPanel operation={operation} buildNumber={buildNumber} />
      {/* Tactical Strike Groups: "Build the fleet" already lists the same loadout and roles, with the same checkboxes. */}
      {operation.id !== 'tactical-strike-groups' && <>
        <Prep operation={operation} buildNumber={buildNumber} />
        <GroupAdvice operation={operation} />
      </>}
    </div>

    <OperationBlueprintRewards operation={operation} buildNumber={buildNumber} />
    <Contracts operation={operation} />

    <Sources operation={operation} />
    <Pager operation={operation} operations={operations} />
  </article>;
}
