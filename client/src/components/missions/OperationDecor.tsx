import type { ReactNode } from 'react';

/**
 * A quiet line drawing behind each operation title, in the operation's accent:
 * asteroid rings, cloud bands, range circles, a sealed file, isobars, a lunar horizon.
 * Purely decorative and static (nothing moves, so reduced motion needs nothing).
 */

/** Closed, slightly irregular rings around a low-pressure centre, as on a weather chart. */
function isobar(cx: number, cy: number, radius: number, phase: number): string {
  const points: string[] = [];
  for (let step = 0; step <= 72; step += 1) {
    const angle = (step / 72) * Math.PI * 2;
    const r = radius * (1 + 0.09 * Math.sin(3 * angle + phase) + 0.05 * Math.cos(2 * angle - phase));
    points.push(`${(cx + r * Math.cos(angle) * 1.35).toFixed(1)} ${(cy + r * Math.sin(angle)).toFixed(1)}`);
  }
  return `M${points.join(' L')} Z`;
}

const ISOBARS = [26, 48, 70, 92, 114].map((radius, index) => isobar(290, 118, radius, index * 0.7));

const DRAWINGS: Record<string, ReactNode> = {
  'qv-breaker': <>
    <g transform="rotate(-14 270 120)">
      <ellipse cx="270" cy="120" rx="160" ry="38" />
      <ellipse cx="270" cy="120" rx="124" ry="29" />
      <ellipse cx="270" cy="120" rx="90" ry="20" strokeDasharray="2 7" />
    </g>
    <circle cx="270" cy="120" r="24" fill="currentColor" fillOpacity=".35" />
    <circle cx="132" cy="92" r="5" /><circle cx="398" cy="140" r="7" /><circle cx="186" cy="168" r="3.5" /><circle cx="352" cy="82" r="3" />
  </>,
  'siege-of-orison': <>
    {[48, 82, 118, 152, 188].map((y, index) => <path key={y} d={`M0 ${y} C 70 ${y - 16}, 130 ${y + 14}, 210 ${y} S 340 ${y - 14}, 420 ${y + 2}`} strokeWidth={index % 2 ? 1 : 2.2} strokeOpacity={index % 2 ? 0.6 : 1} />)}
  </>,
  'tactical-strike-groups': <>
    {[30, 60, 90, 120].map((radius) => <circle key={radius} cx="300" cy="120" r={radius} strokeDasharray={radius === 120 ? '3 6' : undefined} />)}
    <path d="M300 -4 V244 M160 120 H440" strokeOpacity=".7" />
    <path d="M300 120 L385 35" strokeWidth="2" />
    <circle cx="352" cy="68" r="4" fill="currentColor" /><circle cx="248" cy="170" r="3" fill="currentColor" />
  </>,
  'asd-onyx': <>
    <path d="M300 120 L300 0 A120 120 0 0 1 404 60 Z" fill="currentColor" fillOpacity=".14" />
    {[40, 80, 120].map((radius) => <circle key={radius} cx="300" cy="120" r={radius} strokeOpacity=".55" />)}
    <g transform="rotate(-9 220 180)">
      <rect x="140" y="156" width="164" height="50" rx="3" strokeWidth="2.4" />
      <rect x="146" y="162" width="152" height="38" rx="2" />
      <text x="222" y="188" textAnchor="middle" fill="currentColor" stroke="none" fontSize="17" fontWeight="800" letterSpacing="3">SITE-B · ASD</text>
    </g>
  </>,
  'storm-breaker': <>
    {ISOBARS.map((d, index) => <path key={index} d={d} strokeWidth={index === 2 ? 2 : 1.1} />)}
    <text x="290" y="125" textAnchor="middle" fill="currentColor" stroke="none" fontSize="18" fontWeight="800">L</text>
  </>,
  hathor: <>
    <path d="M-20 250 Q 210 120 440 250" strokeWidth="2.2" />
    <path d="M-20 250 Q 210 136 440 250" strokeOpacity=".45" />
    <circle cx="120" cy="216" r="9" /><circle cx="236" cy="196" r="5" /><circle cx="318" cy="214" r="12" /><circle cx="176" cy="230" r="4" />
    <circle cx="340" cy="58" r="26" fill="currentColor" fillOpacity=".25" />
  </>,
  jumptown: <>
    {[[150, 120], [236, 120], [322, 120], [193, 52], [279, 52]].map(([x, y]) => <g key={`${x}-${y}`}>
      <rect x={x} y={y} width="80" height="62" rx="3" strokeWidth="2" />
      <path d={`M${x} ${y} L${x + 80} ${y + 62} M${x + 80} ${y} L${x} ${y + 62}`} strokeOpacity=".5" />
    </g>)}
    <path d="M110 200 H420" strokeWidth="14" strokeDasharray="18 18" strokeOpacity=".55" strokeLinecap="butt" />
  </>,
};

/** True when the operation has its own drawing. */
export function hasOperationDecor(operationId: string): boolean {
  return operationId in DRAWINGS;
}

export function OperationDecor({ operationId, className = 'op-decor' }: { operationId: string; className?: string }) {
  const drawing = DRAWINGS[operationId];
  if (!drawing) return null;
  return <svg className={className} viewBox="0 0 420 240" preserveAspectRatio="xMaxYMid meet" aria-hidden="true" focusable="false">
    <g fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">{drawing}</g>
  </svg>;
}
