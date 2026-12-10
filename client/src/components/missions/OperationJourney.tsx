import { useEffect, useId, useState, type ReactNode } from 'react';
import { loc, useI18n } from '../../i18n/I18nContext';
import type { MissionOperation } from '../../types/missionOperations';
import type { OperationEditorial } from './operationEditorial';
import { operationStepImages } from './operationStepImages';
import { useOperationText } from './operationText';
import type { StepState } from './useOperationProgress';

interface JourneyProps {
  operation: MissionOperation;
  editorial: OperationEditorial | undefined;
  states: StepState[];
  activeStep: number;
  onSelect: (index: number) => void;
  /** Jumptown: the chosen side recolours the route. */
  path?: 'law' | 'ruto' | null;
  onPathChange?: (path: 'law' | 'ruto') => void;
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

function useStepStatus() {
  const { t } = useI18n();
  const text = useOperationText();
  return (state: StepState) => {
    if (state.done) return t('Done', 'Terminée', 'Erledigt');
    const parts: string[] = [];
    if (state.step.optional) parts.push(t('Optional · does not count toward progress', 'Facultative · ne compte pas dans la progression', 'Optional · zählt nicht zum Fortschritt'));
    if (!state.available) {
      const after = state.waitingFor.map((step) => text(step.title)).join(', ');
      parts.push(t(`After: ${after}`, `Après : ${after}`, `Nach: ${after}`));
    } else parts.push(t('Available now', 'Disponible maintenant', 'Jetzt verfügbar'));
    return parts.join(' · ');
  };
}

/** One selectable step. Its accessible name is the step title; state is described separately. */
function StepButton({ state, selected, onSelect, mark, eyebrow, className, children }: {
  state: StepState;
  selected: boolean;
  onSelect: (index: number) => void;
  mark: ReactNode;
  /** A short line above the title (QV Breaker level); not part of the accessible name. */
  eyebrow?: string;
  className?: string;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const text = useOperationText();
  const status = useStepStatus();
  const statusId = useId();
  return <>
    <button
      type="button"
      className={['op-step', className].filter(Boolean).join(' ')}
      aria-current={selected ? 'step' : undefined}
      aria-describedby={statusId}
      data-done={state.done}
      data-locked={!state.done && !state.available}
      data-optional={state.step.optional}
      onClick={() => onSelect(state.index)}
    >
      <span className="op-step-mark" aria-hidden="true">{state.done ? <svg className="op-step-check" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" pathLength={1} /></svg> : mark}</span>
      <span className="op-step-title">{eyebrow && <span className="op-step-level" aria-hidden="true">{eyebrow}</span>}{text(state.step.title)}</span>
      {state.step.optional && <span className="op-step-tag" aria-hidden="true">{t('Optional', 'Facultative', 'Optional')}</span>}
      {children}
    </button>
    <span id={statusId} className="if-visually-hidden">{status(state)}</span>
  </>;
}

const pad = (index: number) => String(index + 1).padStart(2, '0');

/** Required objectives first; optional ones go under « Going further ». */
function splitOptional(states: StepState[]): [StepState[], StepState[]] {
  return [states.filter((state) => !state.step.optional), states.filter((state) => state.step.optional)];
}

function Further({ count, children }: { count: number; children: ReactNode }) {
  const { t } = useI18n();
  const titleId = useId();
  if (!count) return null;
  return <section className="op-further" aria-labelledby={titleId}>
    <h3 id={titleId} className="op-further-title">{t('Going further', 'Pour aller plus loin', 'Darüber hinaus')}</h3>
    {children}
  </section>;
}

/** QV Breaker: levels of a drilling shaft; the beam fills as levels are restored. */
function ShaftJourney({ operation, states, activeStep, onSelect }: JourneyProps) {
  const { t, lang } = useI18n();
  const required = states.filter((state) => !state.step.optional);
  const ratio = required.length ? required.filter((state) => state.done).length / required.length : 0;
  const level = (state: StepState) => {
    const name = operationStepImages[operation.id]?.[state.step.id]?.level;
    const number = pad(state.index);
    if (!name) return undefined;
    const place = loc(name, lang);
    return t(`Level ${number} · ${place}`, `Niv. ${number} · ${place}`, `Ebene ${number} · ${place}`);
  };
  return <ol className="op-journey op-journey--shaft" style={{ ['--op-beam' as string]: ratio }}>
    {states.map((state) => <li key={state.step.id}><StepButton state={state} selected={state.index === activeStep} onSelect={onSelect} mark={pad(state.index)} eyebrow={level(state)} /></li>)}
  </ol>;
}

/** Siege of Orison: shuttle line between platforms, one chapter per stop. */
function LineJourney({ states, activeStep, onSelect }: JourneyProps) {
  return <ol className="op-journey op-journey--line">
    {states.map((state) => <li key={state.step.id}><StepButton state={state} selected={state.index === activeStep} onSelect={onSelect} mark={ROMAN[state.index] ?? pad(state.index)} /></li>)}
  </ol>;
}

/** Tactical Strike Groups: a tactical table with space, station and ground lanes. */
function LanesJourney({ states, activeStep, onSelect, editorial }: JourneyProps) {
  const { t } = useI18n();
  const lanes = [
    { id: 'space', label: t('Space', 'Espace', 'Weltraum') },
    { id: 'station', label: t('Station', 'Station', 'Station') },
    { id: 'ground', label: t('Ground', 'Sol', 'Boden') },
  ] as const;
  return <div className="op-journey op-journey--lanes" role="group">
    {lanes.map((lane) => {
      const laneStates = states.filter((state) => (editorial?.lanes?.[state.step.id] ?? 'station') === lane.id);
      if (!laneStates.length) return null;
      return <section key={lane.id} className="op-lane" aria-label={lane.label}>
        <h3>{lane.label}</h3>
        <ol>{laneStates.map((state) => <li key={state.step.id} style={{ gridColumn: state.index + 1 }}>
          <StepButton state={state} selected={state.index === activeStep} onSelect={onSelect} mark={`${lane.id.charAt(0).toUpperCase()}${state.index + 1}`} />
        </li>)}</ol>
      </section>;
    })}
  </div>;
}

/** ASD Onyx: a case file split into phases; finished files are stamped. */
function DossierJourney({ states, activeStep, onSelect, editorial }: JourneyProps) {
  const { t } = useI18n();
  const phaseOf = (id: string) => editorial?.phases?.[id] ?? 1;
  const phases = [...new Set(states.map((state) => phaseOf(state.step.id)))].sort();
  const activePhase = phaseOf(states[activeStep]?.step.id ?? '');
  const [phase, setPhase] = useState(activePhase);
  // Follow the objective when it moves to another phase (completion, undo, reset).
  useEffect(() => setPhase(activePhase), [activePhase]);
  const shown = phases.includes(phase) ? phase : phases[0];
  const labels: Record<number, string> = {
    1: t('Files', 'Dossiers', 'Akten'),
    2: t('Data', 'Données', 'Daten'),
    3: t('Hyperion', 'Hyperion', 'Hyperion'),
  };
  return <div className="op-journey op-journey--dossier">
    <div className="op-dossier-tabs" role="group" aria-label={t('Phases', 'Phases', 'Phasen')}>
      {phases.map((value) => {
        const inPhase = states.filter((state) => phaseOf(state.step.id) === value);
        return <button key={value} type="button" aria-pressed={shown === value} onClick={() => setPhase(value)}>
          <span className="op-dossier-tab-code">{t(`PHASE ${value}`, `PHASE ${value}`, `PHASE ${value}`)}</span>
          {labels[value] ?? ''} · {inPhase.filter((state) => state.done).length}/{inPhase.length}
        </button>;
      })}
    </div>
    {(() => {
      const inPhase = states.filter((state) => phaseOf(state.step.id) === shown);
      const [main, extra] = splitOptional(inPhase);
      const file = (state: StepState) => <li key={state.step.id}>
        <StepButton state={state} selected={state.index === activeStep} onSelect={onSelect} mark={/^p\dm\d$/.test(state.step.id) ? state.step.id.toUpperCase() : `P${shown}·${String.fromCharCode(65 + inPhase.indexOf(state))}`}>
          {state.done && <span className="op-dossier-stamp" aria-hidden="true">{t('REVIEWED', 'CONSULTÉ', 'GESICHTET')}</span>}
        </StepButton>
      </li>;
      return <div key={shown}>
        {main.length > 0 && <ol className="op-dossier-files">{main.map(file)}</ol>}
        <Further count={extra.length}><ol className="op-dossier-files op-dossier-files--further">{extra.map(file)}</ol></Further>
      </div>;
    })()}
  </div>;
}

/** Storm Breaker: objectives as echoes on a storm radar. Positions are schematic, not a map. */
function RadarJourney({ states, activeStep, onSelect, editorial }: JourneyProps) {
  const { t } = useI18n();
  return <div className="op-journey op-journey--radar">
    <div className="op-radar-panel">
      <div className="op-radar" aria-hidden="true">
        <span className="op-radar-sweep" />
        {states.map((state) => {
          const position = editorial?.radar?.[state.step.id] ?? { x: 50, y: 50 };
          return <span key={state.step.id} className="op-radar-blip" data-done={state.done} data-selected={state.index === activeStep} style={{ left: `${position.x}%`, top: `${position.y}%` }}>{String.fromCharCode(65 + state.index)}</span>;
        })}
      </div>
      <p className="op-journey-note">{t('Schematic positions, not a map', 'Positions schématiques, pas une carte', 'Schematische Positionen, keine Karte')}</p>
    </div>
    <div className="op-radar-steps">
      {(() => {
        const [main, extra] = splitOptional(states);
        const echo = (state: StepState) => <li key={state.step.id}><StepButton state={state} selected={state.index === activeStep} onSelect={onSelect} mark={String.fromCharCode(65 + state.index)} /></li>;
        return <>
          <ol className="op-radar-list">{main.map(echo)}</ol>
          <Further count={extra.length}><ol className="op-radar-list">{extra.map(echo)}</ol></Further>
        </>;
      })()}
    </div>
  </div>;
}

/** Hathor: separate site mechanics in any order, shown as cards. */
function CardsJourney({ states, activeStep, onSelect }: JourneyProps) {
  const [main, extra] = splitOptional(states);
  const card = (state: StepState) => <li key={state.step.id}><StepButton state={state} selected={state.index === activeStep} onSelect={onSelect} mark={pad(state.index)} /></li>;
  return <div className="op-journey op-journey-cards-wrap">
    <ol className="op-journey--cards">{main.map(card)}</ol>
    <Further count={extra.length}><ol className="op-journey--cards">{extra.map(card)}</ol></Further>
  </div>;
}

/** Jumptown: two sides, lawful or Ruto, then the same run. */
function PathsJourney({ states, activeStep, onSelect, path, onPathChange }: JourneyProps) {
  const { t } = useI18n();
  return <div className="op-journey op-journey--paths" data-path={path ?? 'none'}>
    <div className="op-paths" role="group" aria-label={t('Choose your side', 'Choisissez votre camp', 'Wähle deine Seite')}>
      <button type="button" aria-pressed={path === 'law'} onClick={() => onPathChange?.('law')}>
        <strong>{t('Lawful', 'Voie légale', 'Legal')}</strong>
        <span>{t('Confiscate for Crusader Security', 'Confisquer pour Crusader Security', 'Für Crusader Security beschlagnahmen')}</span>
      </button>
      <button type="button" aria-pressed={path === 'ruto'} onClick={() => onPathChange?.('ruto')}>
        <strong>{t('Ruto', 'Ruto', 'Ruto')}</strong>
        <span>{t('Steal and resell', 'Voler puis revendre', 'Stehlen und weiterverkaufen')}</span>
      </button>
    </div>
    <ol className="op-paths-steps">
      {states.map((state) => <li key={state.step.id}><StepButton state={state} selected={state.index === activeStep} onSelect={onSelect} mark={String(state.index + 1)} /></li>)}
    </ol>
  </div>;
}

export function OperationJourney(props: JourneyProps) {
  switch (props.editorial?.layout) {
    case 'shaft': return <ShaftJourney {...props} />;
    case 'line': return <LineJourney {...props} />;
    case 'lanes': return <LanesJourney {...props} />;
    case 'dossier': return <DossierJourney {...props} />;
    case 'radar': return <RadarJourney {...props} />;
    case 'cards': return <CardsJourney {...props} />;
    case 'paths': return <PathsJourney {...props} />;
    default: return <ShaftJourney {...props} />;
  }
}
