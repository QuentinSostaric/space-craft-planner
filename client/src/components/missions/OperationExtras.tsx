import { useId, useState, type MouseEvent, type ReactNode } from 'react';
import { loc, useI18n } from '../../i18n/I18nContext';
import type { MissionOperation } from '../../types/missionOperations';
import { navigateToPath } from '../../utils/slug';
import { shouldHandleInternalLinkClick } from '../../utils/spaLinks';
import { useOperationText } from './operationText';
import type { StepState } from './useOperationProgress';

/**
 * Panels that belong to one operation only, from the operation boards: the facts come
 * from the game files where they exist, otherwise from the cited web sources, and say so.
 */

type Text3 = { en: string; fr: string; de: string };

/** Notices from web research, shown after the game-file caveats with their source. */
export const EXTRA_NOTICES: Record<string, Text3[]> = {
  'qv-breaker': [
    { en: 'Shared rights: other groups can enter the same station, so fights between players are possible (CIG announcement).', fr: 'Droits partagés : d’autres groupes peuvent entrer dans la même station, des affrontements entre joueurs sont possibles (communiqué CIG).', de: 'Geteilte Rechte: Andere Gruppen können dieselbe Station betreten, Kämpfe zwischen Spielern sind möglich (CIG-Ankündigung).' },
  ],
  'siege-of-orison': [
    { en: 'The rework is an instanced mission: form your group before the instance gate to arrive together (Timesaver guide).', fr: 'La refonte est une mission instanciée : formez le groupe avant la porte d’instance pour arriver ensemble (guide Timesaver).', de: 'Die Neuauflage ist eine instanzierte Mission: Bildet die Gruppe vor dem Instanztor, um gemeinsam anzukommen (Timesaver-Guide).' },
    { en: 'Availability period: [not announced]. starcitizen.tools lists it as “Active”.', fr: 'Durée de disponibilité : [non annoncée]. starcitizen.tools l’indique « Active ».', de: 'Verfügbarkeitszeitraum: [nicht angekündigt]. starcitizen.tools führt sie als „Active“.' },
  ],
  'tactical-strike-groups': [
    { en: 'Some components resist energy weapons: bring ballistics or ordnance. starcitizen.tools also reports relays hardened against energy and cooling units hardened against ballistics.', fr: 'Certains composants résistent aux armes à énergie : prévoyez du balistique ou des explosifs. starcitizen.tools signale aussi des relais durcis contre l’énergie et un refroidissement durci contre le balistique.', de: 'Einige Komponenten widerstehen Energiewaffen: Nimm ballistische Waffen oder Sprengstoff mit. Laut starcitizen.tools sind die Relais gegen Energie und die Kühlung gegen ballistische Waffen gehärtet.' },
    { en: 'Distortion in the tunnels: move fast inside (in-game briefing).', fr: 'Distorsion dans les tunnels : agissez vite à l’intérieur (briefing en jeu).', de: 'Verzerrung in den Tunneln: Handle drinnen schnell (Briefing im Spiel).' },
    { en: 'Vanduul fighters and a Mauler can arrive after the assault (starcitizen.tools); the Mauler bonus contract is not released in this build.', fr: 'Des chasseurs vanduul et un Mauler peuvent arriver après l’assaut (starcitizen.tools) ; le contrat bonus Mauler n’est pas publié dans ce build.', de: 'Nach dem Angriff können Vanduul-Jäger und ein Mauler auftauchen (starcitizen.tools); der Mauler-Bonusauftrag ist in diesem Build nicht veröffentlicht.' },
  ],
  'asd-onyx': [
    { en: 'Escaped kopions, some of them irradiated, on the Research levels; armed NPCs and turrets further down (ExpCarry guide).', fr: 'Kopions échappés, dont des irradiés, dans les niveaux de Research ; PNJ armés et tourelles plus bas (guide ExpCarry).', de: 'Entkommene Kopions, teils verstrahlt, auf den Research-Ebenen; weiter unten bewaffnete NPCs und Geschütztürme (ExpCarry-Guide).' },
  ],
  'storm-breaker': [
    { en: 'Radiation: exposure builds up, so wear a resistant suit (4.2.0 patch notes).', fr: 'Radiation : l’exposition s’accumule, il faut une tenue résistante (notes de version 4.2.0).', de: 'Strahlung: Die Belastung summiert sich, trage also einen resistenten Anzug (Patchnotes 4.2.0).' },
  ],
  hathor: [
    { en: 'Rayari thresholds apply to the gem orders, not to site access or Foxwell contracts.', fr: 'Les seuils Rayari concernent les commandes de gemmes, pas l’accès aux sites ni les contrats Foxwell.', de: 'Die Rayari-Schwellen gelten für die Edelstein-Aufträge, nicht für den Zugang zu den Anlagen oder die Foxwell-Aufträge.' },
  ],
  jumptown: [
    { en: 'Lawful delivery: the data names the “destination administrative goods terminal”, the comm-links the “nearest security post”. Follow the contract marker.', fr: 'Livraison légale : « terminal de marchandises administratif de destination » selon les données, « poste de sécurité le plus proche » selon les comm-links. Suivez le marqueur du contrat.', de: 'Legale Lieferung: Laut Daten das „administrative Warenterminal am Zielort“, laut Comm-Links der „nächste Sicherheitsposten“. Folge der Markierung des Auftrags.' },
    { en: 'In 2.1 the labs moved between several places (Hurston, microTech, Wala, Daymar): the exact place depends on the edition.', fr: 'En 2.1, les laboratoires ont tourné entre plusieurs lieux (Hurston, microTech, Wala, Daymar) : le lieu exact dépend de l’édition.', de: 'In 2.1 wechselten die Labore zwischen mehreren Orten (Hurston, microTech, Wala, Daymar): Der genaue Ort hängt von der Ausgabe ab.' },
  ],
};

function Card({ title, aside, className, children }: { title: string; aside?: ReactNode; className?: string; children: ReactNode }) {
  const titleId = useId();
  return <section className={['op-side-card', 'op-extra', className].filter(Boolean).join(' ')} aria-labelledby={titleId}>
    <div className="op-side-heading"><h2 id={titleId}>{title}</h2>{aside && <span>{aside}</span>}</div>
    {children}
  </section>;
}

function useStoredList(key: string): [string[], (value: string) => void, () => void] {
  const [values, setValues] = useState<string[]>(() => {
    try { const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '[]'); return Array.isArray(stored) ? stored.filter((value): value is string => typeof value === 'string') : []; } catch { return []; }
  });
  const save = (next: string[]) => {
    setValues(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Usable without storage. */ }
  };
  return [values, (value) => save(values.includes(value) ? values.filter((entry) => entry !== value) : [...values, value]), () => save([])];
}

/* ── Siege of Orison ───────────────────────────────────────────── */

const INVERTERS = [
  { step: 'solanki', name: 'Solanki', guard: 'Remy Kettle' },
  { step: 'hartmoore', name: 'Hartmoore', guard: 'Art Kelvin' },
  { step: 'barge', name: { en: 'Cargo barge', fr: 'Barge cargo', de: 'Frachtkahn' }, guard: 'Mendo Ren' },
] as const;

function IffInverters({ states }: { states: StepState[] }) {
  const { t, lang } = useI18n();
  const done = (id: string) => states.find((state) => state.step.id === id)?.done ?? false;
  const offline = INVERTERS.filter((inverter) => done(inverter.step)).length;
  return <Card title={t('IFF inverters', 'Inverseurs IFF', 'IFF-Inverter')} aside={t(`${offline} / 3 offline`, `${offline} / 3 hors ligne`, `${offline} / 3 offline`)} className="op-iff">
    <p className="op-muted">{t('Identify Friend or Foe: while they run, Crusader Security ships cannot enter the platforms’ airspace.', 'Identify Friend or Foe : tant qu’ils tournent, les vaisseaux de Crusader Security ne peuvent pas entrer dans l’espace aérien des plateformes.', 'Identify Friend or Foe: Solange sie laufen, können Schiffe von Crusader Security nicht in den Luftraum der Plattformen einfliegen.')}</p>
    <ul className="op-iff-list">{INVERTERS.map((inverter) => {
      const off = done(inverter.step);
      return <li key={inverter.step} data-off={off}>
        <i className="op-iff-lamp" aria-hidden="true" />
        <span><strong>{typeof inverter.name === 'string' ? inverter.name : loc(inverter.name, lang)}</strong><small>{inverter.guard}</small></span>
        <em>{off ? t('Offline', 'Hors ligne', 'Offline') : t('Online', 'En ligne', 'Online')}</em>
      </li>;
    })}</ul>
    {offline === 3 && <p className="op-iff-clear">{t('All three inverters are offline: Crusader Security can retake the airspace.', 'Les trois inverseurs sont hors ligne : Crusader Security peut reprendre l’espace aérien.', 'Alle drei Inverter sind offline: Crusader Security kann den Luftraum zurückerobern.')}</p>}
  </Card>;
}

function OrisonCast() {
  const { t } = useI18n();
  const cast = [
    { side: 'Northrock Service Group', name: 'Adrienne Du-Buisson', role: t('Logistics officer, signs the briefing.', 'Officière logistique, signe le briefing.', 'Logistikoffizierin, unterzeichnet das Briefing.') },
    { side: 'Crusader Security', name: 'Cpt. Reynolds', role: t('His team is stuck on the platforms.', 'Son équipe est bloquée sur les plateformes.', 'Sein Team sitzt auf den Plattformen fest.') },
    { side: 'Nine Tails', name: 'Remy Kettle · Art Kelvin', role: t('Lieutenants at Solanki and Hartmoore.', 'Lieutenants de Solanki et de Hartmoore.', 'Leutnants auf Solanki und Hartmoore.') },
    { side: 'Nine Tails', name: 'Mendo Ren', role: t('Commander, hiding on the cargo barge.', 'Commandant, caché sur la barge cargo.', 'Kommandant, versteckt auf dem Frachtkahn.') },
  ];
  return <Card title={t('Characters', 'Personnages', 'Figuren')}>
    <dl className="op-cast">{cast.map((entry) => <div key={entry.name}>
      <dt><small>{entry.side}</small>{entry.name}</dt>
      <dd>{entry.role}</dd>
    </div>)}</dl>
  </Card>;
}

/* ── Tactical Strike Groups ────────────────────────────────────── */

function FleetRoles({ operationId, buildNumber }: { operationId: string; buildNumber: string }) {
  const { t } = useI18n();
  const [filled, toggle] = useStoredList(`itemfab:operation-fleet:${buildNumber}:${operationId}`);
  const roles = [
    { id: 'fighters', name: t('Fighters', 'Chasseurs', 'Jäger'), job: t('Defend Tranquility, intercept the bombers, escort the pilot out.', 'Défendre Tranquility, intercepter les bombardiers, escorter le pilote.', 'Tranquility verteidigen, die Bomber abfangen, den Piloten eskortieren.') },
    { id: 'strike', name: t('Ballistics or ordnance', 'Balistique ou explosifs', 'Ballistik oder Sprengstoff'), job: t('Relays, cooling units and core: some resist energy weapons.', 'Relais, refroidissement et cœur : certains résistent aux armes à énergie.', 'Relais, Kühlung und Kern: Einige widerstehen Energiewaffen.') },
    { id: 'ground', name: t('Ground team', 'Équipe au sol', 'Bodentrupp'), job: t('Inside the station: hangar-door terminal and Gabe Windell’s rescue.', 'Dans la station : terminal des portes du hangar et sauvetage de Gabe Windell.', 'In der Station: Terminal der Hangartore und Rettung von Gabe Windell.') },
  ];
  const count = roles.filter((role) => filled.includes(role.id)).length;
  return <Card title={t('Build the fleet', 'Composer la flotte', 'Flotte zusammenstellen')} aside={t(`${count} / ${roles.length} roles filled`, `${count} / ${roles.length} rôle${count > 1 ? 's' : ''} pourvu${count > 1 ? 's' : ''}`, `${count} / ${roles.length} Rollen besetzt`)}>
    <ul className="op-prep">{roles.map((role) => <li key={role.id}>
      <label><input type="checkbox" checked={filled.includes(role.id)} onChange={() => toggle(role.id)} /><span><strong>{role.name}</strong> · {role.job}</span></label>
    </li>)}</ul>
    <p className="op-muted">{t('Wing size: starcitizen.tools mentions seven ships or more; the build data declares none.', 'Taille de l’escadre : starcitizen.tools parle de 7 vaisseaux ou plus ; les données du build n’en déclarent aucune.', 'Geschwadergröße: starcitizen.tools nennt sieben oder mehr Schiffe; die Build-Daten geben keine an.')}</p>
  </Card>;
}

function AvailableNow({ states, onSelect }: { states: StepState[]; onSelect: (index: number) => void }) {
  const { t } = useI18n();
  const text = useOperationText();
  const open = states.filter((state) => state.available && !state.done && !state.step.optional);
  return <Card title={t('Available now', 'Disponibles maintenant', 'Jetzt verfügbar')} aside={String(open.length)}>
    {open.length
      ? <ul className="op-available">{open.map((state) => <li key={state.step.id}><button type="button" onClick={() => onSelect(state.index)}>{text(state.step.title)}<i className="pi pi-arrow-right" aria-hidden="true" /></button></li>)}</ul>
      : <p className="op-muted">{t('Nothing left to start: every required objective is done or waiting.', 'Plus rien à lancer : chaque objectif requis est terminé ou en attente.', 'Nichts mehr zu starten: Jedes erforderliche Ziel ist erledigt oder wartet.')}</p>}
    <p className="op-muted">{t('One qualified member can share the contract with the whole wing: the access requirements do not apply to sharing.', 'Un seul membre qualifié peut partager le contrat avec toute l’escadre : les prérequis d’accès ne s’appliquent pas au partage.', 'Ein qualifiziertes Mitglied kann den Auftrag mit dem ganzen Geschwader teilen: Die Zugangsvoraussetzungen gelten nicht fürs Teilen.')}</p>
  </Card>;
}

/* ── ASD Onyx ──────────────────────────────────────────────────── */

function OnyxCore() {
  const { t } = useI18n();
  return <Card title={t('Engineering core', 'Cœur d’Engineering', 'Engineering-Kern')} className="op-pulse-card">
    <div className="op-pulse">
      <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
        <circle cx="32" cy="32" r="28" />
        <circle cx="32" cy="32" r="28" className="op-pulse-sweep" pathLength={1} />
      </svg>
      <p>{t('A radiation pulse roughly every 30 seconds. Take cover between two pulses.', 'Une impulsion de radiation environ toutes les 30 secondes. Mettez-vous à couvert entre deux impulsions.', 'Etwa alle 30 Sekunden ein Strahlungsimpuls. Geh zwischen zwei Impulsen in Deckung.')}</p>
    </div>
    <p className="op-muted">{t('Indicative timing, not synced to the game · starcitizen.tools, ExpCarry.', 'Repère indicatif, non synchronisé avec le jeu · starcitizen.tools, ExpCarry.', 'Richtwert, nicht mit dem Spiel synchronisiert · starcitizen.tools, ExpCarry.')}</p>
    <p className="op-muted">{t('People named: Dr Logan Jorrit, ASD chief scientist · Arken Mallor, Hockrow Agency.', 'Personnes citées : Dr Logan Jorrit, scientifique en chef de l’ASD · Arken Mallor, Hockrow Agency.', 'Genannte Personen: Dr. Logan Jorrit, leitender Wissenschaftler der ASD · Arken Mallor, Hockrow Agency.')}</p>
  </Card>;
}

/* ── Storm Breaker ─────────────────────────────────────────────── */

function SameCase() {
  const { t } = useI18n();
  const href = '/missions?operation=asd-onyx';
  const go = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!shouldHandleInternalLinkClick(event)) return;
    event.preventDefault();
    navigateToPath(href, { mainView: 'missions' });
    window.scrollTo({ top: 0 });
  };
  return <Card title={t('Same case as Onyx', 'Même affaire qu’Onyx', 'Derselbe Fall wie Onyx')}>
    <p>{t('The ASD and Dr Logan Jorrit, who refuses to reveal his methods, are behind both. For ASD blueprints, see the Onyx campaign (58 blueprints on its repeatable contracts).', 'L’ASD et le Dr Logan Jorrit, qui refuse de dévoiler ses méthodes, sont derrière les deux. Pour des blueprints liés à l’ASD, voir la campagne Onyx (58 blueprints sur ses contrats répétables).', 'Hinter beiden stehen die ASD und Dr. Logan Jorrit, der seine Methoden nicht preisgibt. ASD-Blueprints gibt es in der Onyx-Kampagne (58 Blueprints in ihren wiederholbaren Aufträgen).')}</p>
    <a className="op-extra-link" href={href} onClick={go}>{t('Open ASD Onyx Facilities', 'Ouvrir ASD Onyx Facilities', 'ASD Onyx Facilities öffnen')}<i className="pi pi-arrow-right" aria-hidden="true" /></a>
  </Card>;
}

/* ── Hathor ────────────────────────────────────────────────────── */

const MOONS = ['daymar', 'aberdeen'] as const;
const STATIONS = ['1', '2', '3'];

function AlignmentTracker({ buildNumber }: { buildNumber: string }) {
  const { t } = useI18n();
  const [moon, setMoon] = useState<(typeof MOONS)[number]>('daymar');
  return <Card title={t('Alignment tracker', 'Suivi d’alignement', 'Ausrichtungs-Tracker')} className="op-align">
    <div className="op-align-moons" role="group" aria-label={t('Moon', 'Lune', 'Mond')}>
      {MOONS.map((value) => <button key={value} type="button" aria-pressed={moon === value} onClick={() => setMoon(value)}>{value === 'daymar' ? 'Daymar' : 'Aberdeen'}</button>)}
    </div>
    {/* Each moon keeps its own marks. */}
    <AlignmentMoon key={moon} moon={moon} buildNumber={buildNumber} />
    <p className="op-muted">{t('From dsogaming and starcitizen.tools, not from the build data: confirm in game. A diagram, not a map.', 'D’après dsogaming et starcitizen.tools, absent des données du build : à confirmer en jeu. Schéma, pas une carte.', 'Nach dsogaming und starcitizen.tools, nicht aus den Build-Daten: im Spiel bestätigen. Ein Schema, keine Karte.')}</p>
  </Card>;
}

function AlignmentMoon({ moon, buildNumber }: { moon: string; buildNumber: string }) {
  const { t } = useI18n();
  const [aligned, toggle, clear] = useStoredList(`itemfab:hathor-alignment:${buildNumber}:${moon}`);
  const count = STATIONS.filter((station) => aligned.includes(station)).length;
  const ready = count === STATIONS.length;
  return <>
    <svg className="op-align-scheme" viewBox="0 0 240 120" data-ready={ready} aria-hidden="true" focusable="false">
      <path className="op-align-ground" d="M0 112 Q120 84 240 112" />
      <rect className="op-align-platform" x="104" y="8" width="32" height="12" rx="2" />
      {STATIONS.map((station, index) => {
        const x = 50 + index * 70;
        const on = aligned.includes(station);
        return <g key={station} data-on={on}>
          <path className="op-align-link" d={`M${x} 88 L120 20`} />
          <g className="op-align-dish" style={{ transformOrigin: `${x}px 96px`, transform: on ? `rotate(${(120 - x) / 4}deg)` : 'rotate(0deg)' }}>
            <path d={`M${x - 11} 88 Q${x} 100 ${x + 11} 88`} />
            <path d={`M${x} 96 V104`} />
          </g>
        </g>;
      })}
      <path className="op-align-beam" d="M120 8 V-4" />
    </svg>
    <ul className="op-prep">{STATIONS.map((station) => <li key={station}>
      <label><input type="checkbox" checked={aligned.includes(station)} onChange={() => toggle(station)} /><span>{t(`Ground station ${station} aligned`, `Station au sol ${station} alignée`, `Bodenstation ${station} ausgerichtet`)}</span></label>
    </li>)}</ul>
    <p className="op-objective-status" role="status">{ready
      ? t('All three are aligned: batteries to the orbital platform, then the final activation at the bunker.', 'Les trois sont alignées : batteries à la plateforme orbitale, puis activation finale au bunker.', 'Alle drei sind ausgerichtet: Batterien zur Orbitalplattform, dann die finale Aktivierung im Bunker.')
      : t(`${count} / 3 aligned · three ground stations per moon, each with three alignment blades.`, `${count} / 3 alignée${count > 1 ? 's' : ''} · trois stations au sol par lune, chacune avec trois lames d’alignement.`, `${count} / 3 ausgerichtet · drei Bodenstationen pro Mond, jede mit drei Ausrichtungsblättern.`)}</p>
    {count > 0 && <button type="button" className="op-extra-reset" onClick={clear}>{t('Clear this moon', 'Effacer cette lune', 'Diesen Mond zurücksetzen')}</button>}
  </>;
}

function HathorAccess({ operation }: { operation: MissionOperation }) {
  const { t, lang } = useI18n();
  const [firstGems, carinite] = operation.accessGoals ?? [];
  const employer = (points?: number) => points == null ? 'Rayari' : `Rayari · ${points.toLocaleString(lang)}`;
  const rows = [
    { who: employer(firstGems?.targetReputation), what: t('Jr. Contractor and the Rayari introduction: Saldynium and Jaclium orders, and the mixed lot with Carinite.', 'Jr. Contractor et introduction Rayari : commandes de Saldynium, de Jaclium et lot mixte avec Carinite.', 'Jr. Contractor und die Rayari-Einführung: Saldynium- und Jaclium-Aufträge sowie das gemischte Los mit Carinite.') },
    { who: employer(carinite?.targetReputation), what: t('Contractor: the Carinite-only order.', 'Contractor : commande de Carinite seule.', 'Contractor: der Auftrag nur für Carinite.') },
    { who: 'Foxwell', what: t('“Yellow Level” contracts require Applicant rank. The rank for “Red Level” contracts is unknown.', 'Les contrats « Yellow Level » demandent le rang Applicant. Le rang requis pour « Red Level » reste inconnu.', '„Yellow Level“-Aufträge erfordern den Rang Applicant. Der Rang für „Red Level“ ist unbekannt.') },
    { who: t('Others', 'Autres', 'Andere'), what: t('Northrock and Headhunters: no threshold given.', 'Northrock et Headhunters : aucun seuil indiqué.', 'Northrock und Headhunters: keine Schwelle angegeben.') },
  ];
  return <Card title={t('Access by employer', 'Accès par employeur', 'Zugang nach Auftraggeber')}>
    <dl className="op-cast">{rows.map((row) => <div key={row.what}><dt>{row.who}</dt><dd>{row.what}</dd></div>)}</dl>
  </Card>;
}

/* ── Jumptown ──────────────────────────────────────────────────── */

function JumptownLab() {
  const { t } = useI18n();
  return <Card title={t('Lab dispenser', 'Distributeur du laboratoire', 'Ausgabeautomat im Labor')}>
    <p>{t('One crate every 30 seconds; the timer only restarts once the previous crate is taken.', 'Une caisse toutes les 30 secondes ; le minuteur ne repart qu’une fois la précédente retirée.', 'Alle 30 Sekunden eine Kiste; der Timer startet erst neu, wenn die vorherige entnommen wurde.')}</p>
    <p className="op-muted">{t('Jumptown 2.0 and 2.1 comm-links. Players from the other side aim for the same dispenser.', 'Comm-links Jumptown 2.0 et 2.1. Les joueurs du camp adverse visent le même distributeur.', 'Comm-Links zu Jumptown 2.0 und 2.1. Spieler der Gegenseite zielen auf denselben Automaten.')}</p>
  </Card>;
}

function JumptownHistory() {
  const { t } = useI18n();
  const events = [
    { when: t('Origin', 'Origine', 'Ursprung'), what: t('A player rush on WiDoW, later written into the official story.', 'Ruée des joueurs sur le WiDoW, reprise dans le récit officiel.', 'Ein Ansturm der Spieler auf WiDoW, später in die offizielle Geschichte übernommen.') },
    { when: '2.0 · 3.16', what: t('Dynamic event with two sides.', 'Événement dynamique, deux camps.', 'Dynamisches Event mit zwei Seiten.') },
    { when: '3.22', what: t('The lab moves from Yela to Daymar.', 'Le laboratoire passe de Yela à Daymar.', 'Das Labor zieht von Yela nach Daymar.') },
    { when: '2.1', what: t('Bigger labs and a second dispenser.', 'Labos agrandis, second distributeur.', 'Größere Labore und ein zweiter Automat.') },
  ];
  return <Card title={t('History of the place', 'Histoire du lieu', 'Geschichte des Ortes')}>
    <ol className="op-timeline">{events.map((event) => <li key={event.when}><strong>{event.when}</strong><span>{event.what}</span></li>)}</ol>
  </Card>;
}

/** ASD Onyx: the facility's sectors, with the one(s) of the current step lit. */
export function OperationPlan({ plan, stepId }: { plan: { sectors: { name: string; note: Text3 }[]; steps: Record<string, string[]> }; stepId: string | null }) {
  const { t, lang } = useI18n();
  const titleId = useId();
  const current = stepId ? plan.steps[stepId] ?? [] : [];
  return <section className="op-plan" aria-labelledby={titleId}>
    <h2 id={titleId} className="op-further-title">{t('Facility plan', 'Plan de l’installation', 'Anlagenplan')}{current.length > 0 && <small>{t(`Current step: ${current.join(' + ')}`, `Étape en cours : ${current.join(' + ')}`, `Aktueller Schritt: ${current.join(' + ')}`)}</small>}</h2>
    <ol className="op-plan-sectors">{plan.sectors.map((sector) => <li key={sector.name} data-current={current.includes(sector.name)}>
      <strong>{sector.name}</strong>
      <span>{loc(sector.note, lang)}</span>
      {current.includes(sector.name) && <span className="if-visually-hidden">{t('(current step)', '(étape en cours)', '(aktueller Schritt)')}</span>}
    </li>)}</ol>
    <p className="op-muted">{t('Indicative layout · starcitizen.tools, ExpCarry.', 'Repère indicatif · starcitizen.tools, ExpCarry.', 'Richtwert · starcitizen.tools, ExpCarry.')}</p>
  </section>;
}

export function OperationExtras({ operation, buildNumber, states, onSelect }: { operation: MissionOperation; buildNumber: string; states: StepState[]; onSelect: (index: number) => void }) {
  const panels: ReactNode[] = [];
  switch (operation.id) {
    case 'siege-of-orison': panels.push(<IffInverters key="iff" states={states} />, <OrisonCast key="cast" />); break;
    case 'tactical-strike-groups': panels.push(<AvailableNow key="now" states={states} onSelect={onSelect} />, <FleetRoles key="fleet" operationId={operation.id} buildNumber={buildNumber} />); break;
    case 'asd-onyx': panels.push(<OnyxCore key="core" />); break;
    case 'storm-breaker': panels.push(<SameCase key="case" />); break;
    case 'hathor': panels.push(<AlignmentTracker key="align" buildNumber={buildNumber} />, <HathorAccess key="access" operation={operation} />); break;
    case 'jumptown': panels.push(<JumptownLab key="lab" />, <JumptownHistory key="history" />); break;
    default: break;
  }
  if (!panels.length) return null;
  return <div className="op-extras">{panels}</div>;
}
