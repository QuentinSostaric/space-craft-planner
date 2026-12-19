import raw from '../../data/missionRoutes.json?raw';
import { useI18n } from '../../i18n/I18nContext';
import { Stack, Typography } from '../../ui/system';
import { matchesMissionReference } from '../../data/missionReference';

type Stop = {
  role: 'pickup' | 'delivery' | 'objective';
  filters?: { exclude: boolean; values: string[] }[];
  areas: string[];
};
export type Route = {
  board?: 'Career' | 'Notice';
  guild?: string;
  scope?: string;
  hidden?: boolean;
  variants: { stops: Stop[]; cargo: string[]; requirements: [string, string][] }[];
  blueprints?: string[];
  payout?: { isCalculatedAtRuntime: boolean; explicitRewardUec?: number | null };
};
const data: { build: Parameters<typeof matchesMissionReference>[0]; routes: Record<string, Route>; halls: string[] } = JSON.parse(raw);
export const routes = matchesMissionReference(data.build) ? data.routes : {};
export function boardName(route?: Route) {
  return route?.board === 'Career' ? 'Guild Hall' : route?.board === 'Notice' ? 'Notice Board' : '';
}
export function MissionRoute({ route }: { route?: Route }) {
  const { t } = useI18n();
  if (!route || (!route.board && !route.variants.some(v => v.stops.length))) return null;
  const labels: Record<string, string> = {
    pickup: t('Pickup', 'Récupération', 'Abholung'), delivery: t('Delivery', 'Livraison', 'Lieferung'),
    objective: t('Objective', 'Objectif', 'Ziel'), Hostile: t('Hostile', 'Hostile', 'Feindlich'),
    Neutral: t('Neutral', 'Neutre', 'Neutral'), ClusterHub: t('Cluster hub', 'Centre du cluster', 'Clusterzentrum'),
    Location: t('Site', 'Site', 'Ort'), Sector: t('Sector', 'Secteur', 'Sektor'),
    Cluster: 'Cluster', PlanetaryBody: t('Planetary body', 'Corps planétaire', 'Himmelskörper'),
    SolarSystem: t('System', 'Système', 'System'), ExtraSmall: 'XS', Small: 'S', Medium: 'M', Large: 'L', ExtraLarge: 'XL',
    mercenary_guild: 'Mercenary Guild', unitedresourceworkers_guild: 'United Resource Workers',
    academyofsciences_guild: 'Academy of Sciences', interstellartransport_guild: 'Interstellar Transport Guild',
  };
  const display = (s: string) => labels[s] ?? s.replace(/([a-z])([A-Z])/g, '$1 $2');
  const stopText = (stop: Stop) => [
    ...(stop.filters ?? []).map(f => (f.exclude ? t('Except ', 'Sauf ', 'Außer ') : '') + f.values.map(display).join(' / ')),
    ...stop.areas,
  ].join(' · ') || t('Assigned in game', 'Attribué en jeu', 'Im Spiel zugewiesen');
  return <Stack spacing={0.75}>
    {route.board && <Typography variant="body2" sx={{ fontWeight: 650 }}>
      {t('Acquisition', 'Acquisition', 'Annahme')} · {boardName(route)}
      {route.guild && ' · ' + display(route.guild)}{!route.hidden && ' · mobiGlas'}
    </Typography>}
    {route.board === 'Career' && <details>
      <summary>{t('Guild Halls on Nyx I', 'Guild Halls de Nyx I', 'Guild Halls auf Nyx I')} ({data.halls.length})</summary>
      <Typography variant="caption">{t('Offers vary by hall and reputation.', 'Les offres varient selon le hall et la réputation.', 'Angebote variieren je nach Halle und Ruf.')} {data.halls.join(' · ')}</Typography>
    </details>}
    <Typography variant="body2" sx={{ fontWeight: 650 }}>
      {t('Mission sites', 'Lieux d’exécution', 'Einsatzorte')}{route.scope && ' · ' + display(route.scope)}
    </Typography>
    <Typography variant="caption">{t('Possible criteria only. Follow the active objective for your assigned destination.',
      'Ces critères indiquent les lieux possibles. L’objectif actif précise la destination attribuée en jeu.',
      'Mögliche Kriterien. Das aktive Ziel zeigt den zugewiesenen Ort.')}</Typography>
    {route.variants.map((v, i) => <Stack key={i} spacing={0.25}>
      {route.variants.length > 1 && <Typography variant="caption">{t('Variant', 'Variante', 'Variante')} {i + 1}</Typography>}
      {v.requirements.map(([min,max], j) => <Typography key={j} variant="body2">CrimeStat · {min}–{max}</Typography>)}
      {[...new Set(v.stops.map(s => display(s.role) + ' · ' + stopText(s)))].map(line => <Typography key={line} variant="body2">{line}</Typography>)}
      {v.cargo.length > 0 && <Typography variant="body2">{t('Cargo', 'Cargaison', 'Fracht')} · {v.cargo.join(', ')}</Typography>}
    </Stack>)}
    {route.payout?.isCalculatedAtRuntime && <Typography variant="body2">{t('Payout calculated in game', 'Paiement calculé en jeu', 'Auszahlung im Spiel berechnet')}</Typography>}
    {!!route.blueprints?.length && <Typography variant="body2">{t('Possible blueprints', 'Plans possibles', 'Mögliche Baupläne')} · {route.blueprints.join(', ')}</Typography>}
  </Stack>;
}
