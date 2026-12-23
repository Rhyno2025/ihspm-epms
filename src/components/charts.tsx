import { compactMoney } from "@/lib/format";

type Seg = { value: number; color: string; label: string };

export function Donut({ segments, size = 168, thickness = 20, center, sub }: { segments: Seg[]; size?: number; thickness?: number; center?: string; sub?: string }) {
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0);
  const r = 40;
  const c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" width={size} height={size} className="-rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="#e5eaf1" strokeWidth={thickness} />
        {total > 0 && segments.map((s, i) => {
          const frac = Math.max(0, s.value) / total;
          if (frac <= 0) return null;
          const dash = frac * c;
          const el = (
            <circle key={i} cx="50" cy="50" r={r} fill="none" stroke={s.color} strokeWidth={thickness}
              strokeDasharray={`${Math.max(dash - (frac < 1 ? 0.8 : 0), 0)} ${c}`} strokeDashoffset={-acc * c} strokeLinecap="butt">
              <title>{s.label}: {s.value}</title>
            </circle>
          );
          acc += frac;
          return el;
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {center && <span className="text-[24px] font-extrabold leading-none text-[#0b2a5b]">{center}</span>}
        {sub && <span className="mt-1 text-[11.5px] font-medium text-slate-500">{sub}</span>}
      </div>
    </div>
  );
}

function niceMax(v: number): number {
  if (v <= 0) return 100;
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / exp;
  const nf = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nf * exp;
}

export function BarLineChart({ data, symbol = "" }: { data: { label: string; income: number; target: number }[]; symbol?: string }) {
  const W = 660, H = 252, padL = 46, padR = 14, padT = 14, padB = 28;
  const max = niceMax(Math.max(1, ...data.map(d => Math.max(d.income, d.target))));
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const n = Math.max(1, data.length);
  const step = plotW / n;
  const barW = Math.min(26, step * 0.46);
  const y = (v: number) => padT + plotH - (v / max) * plotH;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(t => t * max);
  const pts = data.map((d, i) => `${padL + step * i + step / 2},${y(d.target)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Rental income trend chart">
      <defs>
        <linearGradient id="barBlue" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1d7ad6" />
          <stop offset="100%" stopColor="#0f4f8f" />
        </linearGradient>
      </defs>
      {ticks.map((t, i) => (
        <g key={i}>
          <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="#e2e8f0" strokeWidth="1" strokeDasharray={i === 0 ? "0" : "3 4"} />
          <text x={padL - 8} y={y(t) + 3.5} textAnchor="end" fontSize="10.5" fill="#64748b">{compactMoney(t, symbol)}</text>
        </g>
      ))}
      {data.map((d, i) => {
        const cx = padL + step * i + step / 2;
        const top = y(d.income);
        const h = Math.max(0, padT + plotH - top);
        return (
          <g key={d.label + i}>
            <rect x={cx - barW / 2} y={top} width={barW} height={h} rx="2.5" fill="url(#barBlue)">
              <title>{d.label}: {symbol}{d.income.toLocaleString()}</title>
            </rect>
            <text x={cx} y={H - 8} textAnchor="middle" fontSize="10.5" fill="#475569" fontWeight={600}>{d.label}</text>
          </g>
        );
      })}
      {data.some(d => d.target > 0) && (
        <g>
          <polyline points={pts} fill="none" stroke="#d62027" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
          {data.map((d, i) => (
            <circle key={i} cx={padL + step * i + step / 2} cy={y(d.target)} r="3.4" fill="#d62027" stroke="#fff" strokeWidth="1.4">
              <title>{d.label} target: {symbol}{d.target.toLocaleString()}</title>
            </circle>
          ))}
        </g>
      )}
    </svg>
  );
}

export function HBars({ items, color = "#1668b3" }: { items: { label: string; value: number; display?: string }[]; color?: string }) {
  const max = Math.max(1, ...items.map(i => i.value));
  return (
    <div className="space-y-3">
      {items.map((it, i) => (
        <div key={i}>
          <div className="mb-1 flex items-center justify-between text-[12px]">
            <span className="truncate font-medium text-slate-600">{it.label}</span>
            <span className="ml-2 font-semibold text-slate-700">{it.display ?? it.value}</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full" style={{ width: `${Math.max(2, (it.value / max) * 100)}%`, background: color }} />
          </div>
        </div>
      ))}
    </div>
  );
}
