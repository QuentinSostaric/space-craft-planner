import type { Lang } from '../types';
import type { PlannerSummary } from './planner/protocol';

export type OverlayPlace = { id: string; name: string };
export type OverlayContract = {
  id: string;
  title: string;
  giver: string;
  objective: string;
  completed: number;
  total: number;
  remainingSeconds: number | null;
};
export type OverlayFrame = {
  contract: OverlayContract | null;
  locations: OverlayPlace[];
  destination: OverlayPlace | null;
  routeId?: string | null;
  build: string | null;
  channel: string | null;
};
export type OverlayNeed = { name: string; quantity: number; unit: 'scu' | 'count' | 'mixed' };
export type OverlayContext = {
  lang: Lang;
  planner?: PlannerSummary | null;
  reputation?: Record<string, number>;
  build: string;
  channel: string;
};

export type HudPosition = { x: number; y: number };
export type HudMonitor = {
  id: string;
  name: string;
  width: number;
  height: number;
  scale: number;
  primary: boolean;
};
export type HudViewport = {
  monitor: string | null;
  width: number;
  height: number;
  scale: number;
  hudWidth: number;
  hudHeight: number;
  game: boolean;
};
export type OverlayOptions = {
  opacity: number;
  mission: boolean;
  reputation: boolean;
  blueprints: boolean;
  questResources: boolean;
  interactionKey: number;
  blueprintLimit: number;
  materialLimit: number;
};

export type MapPreferences = {
  mode: 'off' | 'target' | 'nearby';
  missions: boolean;
  blueprints: boolean;
  resources: boolean;
  solo: boolean;
  route: boolean;
  area: boolean;
  regional: boolean;
  lines: number;
};
// The chosen place lives only in this ItemFab session.
export type MapOptions = MapPreferences & { pinned: string | null };

export type HudCustomization = {
  options: OverlayOptions;
  map: MapOptions;
  mirror: boolean;
};
