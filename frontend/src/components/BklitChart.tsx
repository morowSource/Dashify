/*
 * Chart primitives inspired by bklit-ui (MIT): d3 scales/shapes,
 * flat area fills, quiet grid, no gradients or glow.
 */
import * as React from "react";
import { scaleLinear } from "d3-scale";
import { area, line, curveMonotoneX } from "d3-shape";
import { max } from "d3-array";

export type ChartPoint = { ts: string; rx: number; tx: number };

function useWidth<T extends HTMLElement>() {
  const ref = React.useRef<T | null>(null);
  const [w, setW] = React.useState(720);
  React.useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver((entries) => {
      const cr = entries[0]?.contentRect;
      if (cr) setW(Math.max(240, Math.min(cr.width, 2000)));
    });
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

const fmt = (n: number) => {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}G`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(0)}K`;
  return `${Math.round(n)}`;
};

export function BklitChart({ data, height = 240 }: { data: ChartPoint[]; height?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const pad = { l: 38, r: 10, t: 14, b: 24 };
  const iw = Math.max(10, width - pad.l - pad.r);
  const ih = Math.max(10, height - pad.t - pad.b);
  const yMax = Math.max(1, max(data, (d) => Math.max(d.rx, d.tx)) ?? 1);

  const x = scaleLinear().domain([0, Math.max(1, data.length - 1)]).range([pad.l, pad.l + iw]);
  const y = scaleLinear().domain([0, yMax]).nice().range([pad.t + ih, pad.t]);

  const mk = (key: "rx" | "tx") =>
    line<ChartPoint>()
      .x((_, i) => x(i))
      .y((d) => y(d[key]))
      .curve(curveMonotoneX)(data) ?? "";

  const mkArea = (key: "rx" | "tx") =>
    area<ChartPoint>()
      .x((_, i) => x(i))
      .y0(pad.t + ih)
      .y1((d) => y(d[key]))
      .curve(curveMonotoneX)(data) ?? "";

  const ticks = y.ticks(4);
  const labelEvery = Math.max(1, Math.floor(data.length / 5));
  const [hover, setHover] = React.useState<number | null>(null);
  const hv = hover != null ? data[hover] : null;

  return (
    <div ref={ref} className="w-full min-w-0 overflow-hidden">
      <svg width="100%" height={height} viewBox={`0 0 ${Math.max(280, width)} ${height}`} className="block max-w-full" role="img" aria-label="График трафика">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={pad.l + iw} y1={y(t)} y2={y(t)} stroke="rgba(255,255,255,.06)" />
            <text x={pad.l - 8} y={y(t) + 3.5} textAnchor="end" fontSize="9.5" fill="var(--dim)" fontFamily="var(--font-mono)">{fmt(t)}</text>
          </g>
        ))}
        <path d={mkArea("rx")} fill="var(--accent)" opacity="0.08" />
        <path d={mkArea("tx")} fill="#9aa1ad" opacity="0.05" />
        <path d={mk("tx")} fill="none" stroke="#9aa1ad" strokeWidth="1.4" opacity="0.75" />
        <path d={mk("rx")} fill="none" stroke="var(--accent)" strokeWidth="1.8" />
        {data.map((d, i) => i % labelEvery === 0 ? (
          <text key={i} x={x(i)} y={height - 6} textAnchor="middle" fontSize="9" fill="var(--dim)" fontFamily="var(--font-mono)">
            {new Date(d.ts).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}
          </text>
        ) : null)}
        {hv && hover != null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ih} stroke="rgba(255,255,255,.18)" strokeDasharray="3 4" />
            <circle cx={x(hover)} cy={y(hv.rx)} r="3" fill="var(--accent)" />
          </g>
        )}
      </svg>
      <div className="mt-1 flex items-center gap-4 text-[10.5px] text-[var(--dim)]">
        <span className="inline-flex items-center gap-1.5"><i className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" /> RX</span>
        <span className="inline-flex items-center gap-1.5"><i className="h-1.5 w-1.5 rounded-full bg-[#9aa1ad]" /> TX</span>
        {hv && <span className="mono ml-auto">{new Date(hv.ts).toLocaleTimeString("ru-RU")} · ↓{fmt(hv.rx)} · ↑{fmt(hv.tx)}</span>}
      </div>
    </div>
  );
}

export function Sparkline({ values, className }: { values: number[]; className?: string }) {
  const w = 120, h = 32;
  const m = Math.max(1, ...values);
  const path = line<number>().x((_, i) => (i / Math.max(1, values.length - 1)) * w).y((v) => h - (v / m) * (h - 4) - 2).curve(curveMonotoneX)(values) ?? "";
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={className} preserveAspectRatio="none" aria-hidden="true">
      <path d={path} fill="none" stroke="var(--accent)" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
