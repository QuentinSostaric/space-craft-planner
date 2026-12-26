import { Box, ButtonBase, Typography, alpha, useTheme, motion } from '../../ui/system';
import { PlaceOutlinedIcon } from '../../ui/icons';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { missionPathFromSlug, missionSlugFromContract, toSlug } from '../../utils/slug';
import { contractDisplayName, handleMissionClick, spaLinkHandler } from './acquisitionLinks';
import { loc, useI18n } from '../../i18n/I18nContext';
import { FONT_DISPLAY, FONT_MONO } from '../../theme';
import { formatProbabilityPercent } from '../../utils/crafting';
import type {
  AcquisitionContract,
  GameDataset,
  Lang,
  MissionContract,
} from '../../types';
import { BentoPanel } from './BentoPanel';
import { AppOverlayPanel } from '../ui/overlays';
import { AcquisitionGraph } from './AcquisitionGraph';
import { MISSION_REFERENCE_BUILD } from '../../hooks/useMissionSnapshot';
import { useReputationStore } from '../../services/reputationStore';
import type { Lane } from './acquisitionLanes';
import './acquisition-routes.css';

export function formatUec(amount: number): string {
  return `${Math.round(amount).toLocaleString('en-US').replace(/,/g, ' ')} aUEC`;
}

/**
 * Builds the "Giver · Locality · Pay" line under a mission row.
 *
 * These contracts declare no aUEC of their own — the game computes the payout server-side
 * from the difficulty tiers — so the pay segment shows an explicit amount only when a
 * contract actually declares one. Otherwise it falls back to the difficulty band, which is
 * what drives the payout, rather than inventing a number.
 */
function missionSecondaryLine(
  contract: MissionContract,
  t: (en: string, fr: string) => string,
  lang: Lang,
): string {
  const parts: string[] = [];
  const giver = contract.contractorDisplayName ?? contract.employer?.displayName ?? null;
  if (giver) parts.push(giver);
  const localities = contract.availability?.localities ?? [];
  if (localities.length > 0) parts.push(localities.join(' · '));

  const explicitReward = contract.payout?.rewardUec ?? null;
  if (explicitReward !== null && explicitReward > 0) {
    parts.push(formatUec(explicitReward));
  } else if (contract.difficulty) {
    const label = loc(contract.difficulty.label, lang);
    parts.push(`${t('Difficulty', 'Difficulté')}: ${label}`);
  }

  return parts.join(' · ');
}

// ─── Activity classification ─────────────────────────────────────────────────

/**
 * The dataset carries no activity taxonomy — every contract is a
 * `CareerContract` — but the contract name encodes the job well enough to give
 * each quest the visual activity cue the design calls for.
 */
type Activity = 'combat' | 'mining' | 'hauling' | 'recon' | 'salvage' | 'unknown';

/** Built once — rebuilding all five trees per row allocated ~5× what it used. */
const ACTIVITY_PATHS: Record<Activity, ReactNode> = {
  combat: (
    <>
      <circle cx="12" cy="12" r="6" />
      <line x1="12" y1="1" x2="12" y2="5" />
      <line x1="12" y1="19" x2="12" y2="23" />
      <line x1="1" y1="12" x2="5" y2="12" />
      <line x1="19" y1="12" x2="23" y2="12" />
    </>
  ),
  hauling: (
    <>
      <rect x="4" y="6" width="16" height="13" rx="1" />
      <line x1="4" y1="10" x2="20" y2="10" />
    </>
  ),
  mining: (
    <>
      <path d="M4 20l9-9" />
      <path d="M9 4c4 0 7 3 7 7" />
      <path d="M14.5 3c3 0 5 2 5 5" />
    </>
  ),
  recon: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="2.4" />
    </>
  ),
  salvage: (
    <>
      <path d="M4 17h16" />
      <path d="M7 17l2-9h6l2 9" />
      <line x1="10" y1="11" x2="14" y2="11" />
    </>
  ),
  unknown: (
    <>
      <circle cx="12" cy="12" r="8" />
      <line x1="12" y1="16" x2="12" y2="16.01" />
      <path d="M9.5 9.5a2.6 2.6 0 1 1 2.9 2.6v1.2" />
    </>
  ),
};

const ACTIVITY_PATTERNS: [Activity, RegExp][] = [
  ['mining', /\bmin(e|ing)|\bore\b|deposit|extract|prospect|quantanium/i],
  ['salvage', /salvage|reclaim|scrap|wreck|derelict/i],
  ['hauling', /cargo|haul|deliver|supply|transport|convoy|freight/i],
  ['recon', /scan|recon|patrol|survey|investigat|locate|search|data|blackbox|retriev|missing|distress/i],
  ['combat', /eliminat|destroy|defend|bounty|threat|attack|raid|ambush|assault|clear|outlaw|headhunter|wipe|kill|defea|protect|halt|reduce|takeb?ack/i],
];

/**
 * The dataset has no activity taxonomy, so this is an inference from the
 * contract name. When nothing matches we say so rather than defaulting to
 * Combat — asserting a specific activity we have no evidence for would send
 * players to the wrong job.
 */
export function classifyActivity(contract: { contractDebugName?: string | null; title?: { displayText?: string | null; template?: string | null } | null }): Activity {
  const haystack = `${contractDisplayName(contract)} ${contract.contractDebugName ?? ''}`;
  for (const [activity, pattern] of ACTIVITY_PATTERNS) {
    if (pattern.test(haystack)) return activity;
  }
  return 'unknown';
}

function ActivityIcon({ activity }: { activity: Activity }) {
  const theme = useTheme();
  const { t } = useI18n();
  const color = {
    combat: theme.palette.domain.blue,
    hauling: theme.palette.domain.cyan,
    mining: theme.palette.domain.green,
    recon: theme.palette.primary.main,
    salvage: theme.palette.domain.orange,
    unknown: theme.palette.text.disabled,
  }[activity];
  const label = {
    combat: t('Combat', 'Combat', 'Kampf'),
    hauling: t('Hauling', 'Transport', 'Transport'),
    mining: t('Mining', 'Minage', 'Bergbau'),
    recon: t('Recon', 'Reconnaissance', 'Aufklärung'),
    salvage: t('Salvage', 'Récupération', 'Bergung'),
    unknown: t('Activity unknown', 'Activité inconnue', 'Aktivität unbekannt'),
  }[activity];
  return (
    <Box
      title={label}
      aria-hidden
      sx={{
        flexShrink: 0,
        width: 18,
        height: 18,
        borderRadius: 'var(--sc-radius-panel)',
        backgroundColor: alpha(color, 0.14),
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2}>
        {ACTIVITY_PATHS[activity]}
      </svg>
    </Box>
  );
}

/** The blueprints a contract can hand out, listed inside the badge's panel. */
function RewardPool({ contract }: { contract: MissionContract }) {
  const theme = useTheme();
  const { t } = useI18n();
  const green = theme.palette.domain.green;
  const rewards = contract.rewardedBlueprints ?? [];
  // Best odds first — that is the order a player cares about.
  const sorted = [...rewards].sort((a, b) => (b.chance ?? 0) - (a.chance ?? 0));

  return (
    <Box sx={{ minWidth: 232, maxWidth: 320, maxHeight: 300, overflowY: 'auto', overscrollBehavior: 'contain' }}>
      <Typography
        sx={{
          fontFamily: FONT_MONO,
          fontSize: '0.6875rem',
          fontWeight: 700,
          letterSpacing: '0.07em',
          textTransform: 'uppercase',
          color: 'text.disabled',
          px: 0.75,
          pb: 0.625,
        }}
      >
        {t('Reward pool', 'Récompenses possibles', 'Mögliche Belohnungen')} · {sorted.length}
      </Typography>
      {sorted.map((blueprint, index) => {
        // The Fabricator resolves /item/<slug> by name, and carries the id in
        // history state so the page can select without waiting on the match.
        const href = `/item/${toSlug(blueprint.name)}`;
        return (
        <Box
          key={blueprint.id || `${blueprint.name}-${index}`}
          component="a"
          href={href}
          onClick={spaLinkHandler(href, { blueprintId: blueprint.id, mainView: 'fabricator' })}
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.875,
            px: 0.75,
            py: 0.5,
            borderRadius: 'var(--sc-radius-panel)',
            borderTop: index === 0 ? 'none' : `1px solid ${theme.palette.ui.border}`,
            color: 'inherit',
            textDecoration: 'none',
            cursor: 'pointer',
            transition: motion('background-color'),
            '&:hover': { backgroundColor: alpha(theme.palette.primary.main, 0.1) },
            '&:focus-visible': { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: '-2px' },
          }}
        >
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography sx={{ fontSize: '0.7rem', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {blueprint.name}
            </Typography>
            {blueprint.manufacturer && (
              <Typography sx={{ fontFamily: FONT_MONO, fontSize: '0.6875rem', color: 'text.disabled', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {blueprint.manufacturer}
              </Typography>
            )}
          </Box>
          {blueprint.chance != null && (
            <Typography sx={{ flexShrink: 0, fontFamily: FONT_MONO, fontSize: '0.6875rem', fontWeight: 700, color: green }}>
              {formatProbabilityPercent(blueprint.chance)}
            </Typography>
          )}
        </Box>
        );
      })}
    </Box>
  );
}

/** One grind contract inside a tier column — a link through to its mission page. */
function GrindRow({ contract }: { contract: MissionContract }) {
  const theme = useTheme();
  const { t, lang } = useI18n();
  const rewardCount = contract.rewardedBlueprints?.length ?? 0;
  const green = theme.palette.domain.green;
  const href = missionPathFromSlug(
    missionSlugFromContract(contract.contractDebugName, contract.contractorDisplayName),
  );

  return (
    /*
     * Two controls that read as one. The row is a link to the mission and the
     * trailing badge is a button that opens the reward list, so they cannot be
     * nested — an anchor may not contain a button, and assistive tech would
     * announce a single confused control. They share a frame instead: the
     * divider and the outline stay invisible until the row is hovered, and each
     * half lights its own ground, so the seam only appears when it becomes
     * useful. The shift is on the frame so both halves move together.
     */
    <Box
      sx={{
        display: 'flex',
        alignItems: 'stretch',
        borderRadius: 'var(--sc-radius-panel)',
        border: '1px solid transparent',
        overflow: 'hidden',
        transition: motion(['border-color', 'transform']),
        '&:hover': {
          borderColor: theme.palette.ui.borderAccent,
          transform: 'translateX(2px)',
        },
        '&:hover .sc-row-split': { borderLeftColor: theme.palette.ui.border },
      }}
    >
      <Box
        component="a"
        href={href}
        onClick={handleMissionClick(href)}
        sx={{
          flex: 1,
          minWidth: 0,
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          textAlign: 'left',
          px: 1,
          py: 0.75,
          color: 'inherit',
          textDecoration: 'none',
          cursor: 'pointer',
          transition: motion('background-color'),
          '&:hover': { backgroundColor: alpha(theme.palette.primary.main, 0.08) },
          '&:focus-visible': { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: '-2px' },
        }}
      >
      <ActivityIcon activity={classifyActivity(contract)} />
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Typography
          sx={{
            fontFamily: FONT_DISPLAY,
            fontWeight: 700,
            fontSize: '0.72rem',
            lineHeight: 1.2,
            color: 'text.primary',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {contractDisplayName(contract)}
        </Typography>
        <Typography
          sx={{
            fontFamily: FONT_MONO,
            fontSize: '0.6875rem',
            color: 'text.disabled',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {missionSecondaryLine(contract, t, lang) || t('No locality data', 'Pas de localité connue')}
        </Typography>
      </Box>
      </Box>

      {rewardCount > 0 && (
        <AppOverlayPanel
          ariaLabel={t('Blueprints in the reward pool', 'Blueprints parmi les récompenses possibles', 'Blueprints unter den möglichen Belohnungen')}
          /* The rank card clips, so the panel has to escape it. */
          appendTo={typeof document === 'undefined' ? undefined : document.body}
          trigger={
            <ButtonBase
              className="sc-row-split"
              aria-label={t(
                `${rewardCount} blueprints in the reward pool — show them`,
                `${rewardCount} blueprints parmi les récompenses possibles — les afficher`,
              )}
              sx={{
                flexShrink: 0,
                display: 'inline-flex',
                alignItems: 'center',
                px: 0.875,
                borderLeft: '1px solid transparent',
                color: green,
                fontFamily: FONT_MONO,
                fontSize: '0.6875rem',
                fontWeight: 700,
                cursor: 'pointer',
                transition: motion(['background-color', 'border-color']),
                '&:hover': { backgroundColor: alpha(green, 0.16) },
                '&:focus-visible': { outline: `2px solid ${green}`, outlineOffset: '-2px' },
              }}
            >
              +{rewardCount} BP
            </ButtonBase>
          }
        >
          <RewardPool contract={contract} />
        </AppOverlayPanel>
      )}
    </Box>
  );
}

/** A contract that drops the selected blueprint — the endpoint of a route. */
function TargetRow({
  contract,
  contractorDisplayName,
  missionContract,
}: {
  contract: AcquisitionContract;
  /*
   * The slug is built from contractor + contract name, and unlike a
   * MissionContract an AcquisitionContract carries no contractor of its own —
   * it comes from the lane's faction, so the caller has to supply it.
   */
  contractorDisplayName: string | null;
  /** Full record for the same contract, when the faction pool has been loaded. */
  missionContract?: MissionContract;
}) {
  const theme = useTheme();
  const { t } = useI18n();
  const blue = theme.palette.domain.blue;
  const localities = contract.availability?.localities ?? [];
  const href = missionPathFromSlug(
    missionSlugFromContract(contract.contractDebugName, contractorDisplayName),
  );
  const rewardCount = missionContract?.rewardedBlueprints?.length ?? 0;

  return (
    /* Same split frame as a grind row, in the target's blue. */
    <Box
      sx={{
        display: 'flex',
        alignItems: 'stretch',
        borderRadius: 'var(--sc-radius-panel)',
        border: `1px solid ${alpha(blue, 0.4)}`,
        backgroundColor: alpha(blue, 0.09),
        boxShadow: `inset 2px 0 0 0 ${blue}`,
        overflow: 'hidden',
        transition: motion(['border-color', 'transform']),
        '&:hover': {
          borderColor: alpha(blue, 0.7),
          transform: 'translateX(2px)',
        },
        '&:hover .sc-row-split': { borderLeftColor: alpha(blue, 0.45) },
      }}
    >
      <Box
        component="a"
        href={href}
        onClick={handleMissionClick(href)}
        sx={{
          flex: 1,
          minWidth: 0,
          display: 'block',
          px: 1.125,
          py: 0.875,
          color: 'inherit',
          textDecoration: 'none',
          cursor: 'pointer',
          transition: motion('background-color'),
          '&:hover': { backgroundColor: alpha(blue, 0.14) },
          '&:focus-visible': { outline: `2px solid ${blue}`, outlineOffset: '-2px' },
        }}
      >
        <Typography
          sx={{
            fontFamily: FONT_MONO,
            fontSize: '0.6875rem',
            fontWeight: 700,
            letterSpacing: '0.07em',
            textTransform: 'uppercase',
            color: blue,
            mb: 0.375,
          }}
        >
          {t('Drops the blueprint', 'Peut donner ce blueprint', 'Kann diesen Blueprint geben')}
        </Typography>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.875 }}>
          <ActivityIcon activity={classifyActivity(contract)} />
          <Typography sx={{ fontSize: '0.72rem', fontWeight: 600, color: 'text.primary', minWidth: 0, flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {contractDisplayName(contract)}
          </Typography>
          <Typography sx={{ fontFamily: FONT_MONO, fontSize: '0.72rem', fontWeight: 700, color: blue, flexShrink: 0 }}>
            {formatProbabilityPercent(contract.maxChance ?? contract.blueprintDropChance ?? 0)}
          </Typography>
        </Box>
        {localities.length > 0 && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.4, mt: 0.25 }}>
            <PlaceOutlinedIcon sx={{ fontSize: 10, color: 'text.disabled', flexShrink: 0 }} />
            <Typography
              sx={{
                fontFamily: FONT_MONO,
                fontSize: '0.6875rem',
                color: 'text.secondary',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {localities.join(' · ')}
            </Typography>
          </Box>
        )}
      </Box>

      {missionContract && rewardCount > 0 && (
        <AppOverlayPanel
          ariaLabel={t('Blueprints in the reward pool', 'Blueprints parmi les récompenses possibles', 'Blueprints unter den möglichen Belohnungen')}
          appendTo={typeof document === 'undefined' ? undefined : document.body}
          trigger={
            <ButtonBase
              className="sc-row-split"
              aria-label={t(
                `${rewardCount} blueprints in the reward pool — show them`,
                `${rewardCount} blueprints parmi les récompenses possibles — les afficher`,
              )}
              sx={{
                flexShrink: 0,
                display: 'inline-flex',
                alignItems: 'center',
                px: 0.875,
                borderLeft: '1px solid transparent',
                color: blue,
                fontFamily: FONT_MONO,
                fontSize: '0.6875rem',
                fontWeight: 700,
                cursor: 'pointer',
                transition: motion(['background-color', 'border-color']),
                '&:hover': { backgroundColor: alpha(blue, 0.2) },
                '&:focus-visible': { outline: `2px solid ${blue}`, outlineOffset: '-2px' },
              }}
            >
              +{rewardCount} BP
            </ButtonBase>
          }
        >
          <RewardPool contract={missionContract} />
        </AppOverlayPanel>
      )}
    </Box>
  );
}

interface RoutesProps {
  id?: string;
  blueprintName: string;
  dataset: Pick<GameDataset, 'channel' | 'buildNumber'>;
  lanes: Lane[];
  progress: Record<string, number>;
  onReach: (scopeKey: string, rep: number) => void;
}

export function AcquisitionRoutes({ id, blueprintName, dataset, lanes, progress, onReach }: RoutesProps) {
  const { t, lang } = useI18n();
  const [routeKey, setRouteKey] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const { saved } = useReputationStore();
  const lane = lanes.find(l => l.scopeKey === routeKey) ?? lanes[0];
  if (!lane) return null;

  const compatible = dataset.channel === 'live' && String(dataset.buildNumber) === MISSION_REFERENCE_BUILD;
  const savedScore = compatible && lane.factionGroupId && lane.scope?.guid
    ? saved[`${lane.factionGroupId}:${lane.scope.guid}`]?.value : undefined;
  const points = progress[lane.scopeKey] ?? savedScore;
  const score = Number.isFinite(points) && points >= 0 ? points : null;
  const setScore = (value: number) => onReach(lane.scopeKey, value);
  const targetLabel = t('No rank listed', 'Sans rang indiqué', 'Kein Rang angegeben');
  const label = t('Acquisition routes', 'Routes d’acquisition', 'Beschaffungswege');
  const count = lane.tiers.reduce((sum, tier) => sum + tier.targetContracts.length + tier.grindContracts.length, 0);

  return (
    <BentoPanel id={id} title={label} note={blueprintName} span={12}>
      <div className="acq">
        <div className="acq-toolbar">
          <div className="acq-factions" role="group" aria-label={label}>
            {lanes.map(candidate => {
              const name = candidate.faction.contractorDisplayName ?? t('Faction', 'Faction', 'Fraktion');
              const repeated = lanes.some(other => other !== candidate && other.faction === candidate.faction);
              const scope = candidate.scope?.scopeName ?? candidate.scope?.displayName ?? targetLabel;
              const text = repeated ? `${name} · ${scope}` : name;
              return lanes.length === 1
                ? <strong key={candidate.scopeKey}><i className="pi pi-sitemap" aria-hidden="true" />{text}</strong>
                : <button type="button" key={candidate.scopeKey} aria-pressed={candidate === lane}
                    onClick={() => setRouteKey(candidate.scopeKey)}>{text}</button>;
            })}
          </div>
          {lane.scope && (
            <label className="acq-score">
              {t('My reputation', 'Ma réputation', 'Mein Ruf')}
              <input type="number" min={0} step={1} placeholder="—" value={score ?? ''}
                max={lane.scope.reputationCeiling ?? undefined}
                onChange={event => {
                  const input = event.currentTarget;
                  if (input.validity.valid) setScore(input.value === '' ? -1 : input.valueAsNumber);
                }} />
              {t('pts', 'pts', 'Pkt.')}
            </label>
          )}
        </div>
        <AcquisitionGraph key={lane.scopeKey} lane={lane} compatible={compatible} score={score}
          blueprintName={blueprintName} onReach={setScore} />
        <details className="acq-directory sc-own-marker" open={expanded} onToggle={event => setExpanded(event.currentTarget.open)}>
          <summary>
            {t('All contracts and rewards', 'Tous les contrats et récompenses', 'Alle Aufträge und Belohnungen')} · {count}
          </summary>
          {expanded && lane.tiers.map(({ tier, targetContracts, targetMissionContracts, grindContracts }, index) => {
            const rep = tier.minReputation ?? 0;
            const reached = score !== null && score >= rep;
            const rank = tier.displayName ?? (lane.scope ? t('Entry', 'Départ', 'Einstieg') : targetLabel);
            return (
              <section key={rep} className="acq-rank">
                <header>
                  <strong>{rank}{lane.scope && ` · ${rep.toLocaleString(lang)} ${t('pts', 'pts', 'Pkt.')}`}</strong>
                  {lane.scope && (
                    <button type="button" aria-pressed={reached}
                      aria-label={`${rank} — ${reached ? t('undo reached rank', 'annuler le rang atteint', 'erreichten Rang zurücknehmen') : t('mark as reached', 'marquer comme atteint', 'als erreicht markieren')}`}
                      onClick={() => setScore(reached ? lane.tiers[index - 1]?.tier.minReputation ?? -1 : rep)}>
                      <i className={reached ? 'pi pi-check-circle' : 'pi pi-circle'} aria-hidden="true" />
                      {reached ? t('Reached · undo', 'Atteint · annuler', 'Erreicht · zurücknehmen') : t('Mark as reached', 'Marquer comme atteint', 'Als erreicht markieren')}
                    </button>
                  )}
                </header>
                <div className="acq-contracts">
                  {targetContracts.map((contract, i) => (
                    <TargetRow key={`target-${i}`} contract={contract}
                      contractorDisplayName={lane.faction.contractorDisplayName}
                      missionContract={targetMissionContracts.get(contract)} />
                  ))}
                  {grindContracts.map((contract, i) => <GrindRow key={`mission-${i}`} contract={contract} />)}
                </div>
              </section>
            );
          })}
        </details>
      </div>
    </BentoPanel>
  );
}
