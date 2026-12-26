import { useLayoutEffect, useRef, useState } from 'react';

export interface Connection {
  from: string;
  to: string;
  state: 'chosen' | 'other' | 'done' | 'needed';
  bypass?: boolean;
}

/** Measure the real cards so translations, font loading and the panel width can reflow independently. */
export function RouteConnections({ edges }: { edges: Connection[] }) {
  const svg = useRef<SVGSVGElement>(null);
  const [lines, setLines] = useState<{ path: string; x: number; y: number; state: Connection['state'] }[]>([]);
  useLayoutEffect(() => {
    const canvas = svg.current!;
    const container = canvas.parentElement!;
    const nodes = [...container.querySelectorAll<HTMLElement>('[data-node]')];
    const draw = () => {
      const area = canvas.getBoundingClientRect();
      if (!area.width) return;
      const boxes = new Map(nodes.map(node => [node.dataset.node, node.getBoundingClientRect()]));
      setLines(edges.flatMap(({ from, to, state, bypass }) => {
        const a = boxes.get(from);
        const b = boxes.get(to);
        if (!a || !b) return [];
        const x1 = a.right - area.left;
        const y1 = a.top + a.height / 2 - area.top;
        const x = b.left - area.left;
        // Separate branches at the gate so the dashed endpoint can't hide the active one.
        const offset = to === 'gate' && from.startsWith('option-') && boxes.has('option-1')
          ? (from === 'option-0' ? -16 : 16) : 0;
        const y = b.top + b.height / 2 - area.top + offset;
        const mid = (x1 + x) / 2;
        if (bypass) {
          const start = x1 - a.width / 2;
          const end = x + b.width / 2;
          const bottom = area.height - 9;
          const dest = b.bottom - area.top + 3;
          const path = `M${start} ${a.bottom - area.top} V${bottom - 6} q0 6 6 6 H${end - 6} q6 0 6 -6 V${dest}`;
          return [{ state, path, x: end, y: dest }];
        }
        const path = `M${x1} ${y1} C${mid} ${y1} ${mid} ${y} ${x - 3} ${y}`;
        return [{ state, path, x: x - 3, y }];
      }));
    };
    draw();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(draw);
    observer.observe(container);
    for (const node of nodes) observer.observe(node);
    return () => observer.disconnect();
  }, [edges]);

  return (
    <svg ref={svg} aria-hidden="true" className="acq-wires">
      {lines.map(({ path, state, x, y }, i) => (
        <g key={i} className={`acq-${state}`}>
          <path d={path} fill="none" stroke="currentColor" />
          <circle cx={x} cy={y} r={2.75} fill="currentColor" />
        </g>
      ))}
    </svg>
  );
}
