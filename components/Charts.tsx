// Small SVG charts in the app's own colors: a donut and a half-circle gauge.

export type Slice = { key: string; value: number; color: string; label: string };

/** A donut chart with the total (or any text) in the middle. Slices under 0.5% still show as a sliver. */
export function Donut({ slices, size = 150, thick = 20, center, sub, label }: {
  slices: Slice[]; size?: number; thick?: number; center?: string; sub?: string; label: string;
}) {
  const total = slices.reduce((s, x) => s + x.value, 0);
  const r = (size - thick) / 2, c = 2 * Math.PI * r;
  let at = 0;
  return (
    <svg className="donut" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth={thick} />
      {total > 0 && slices.filter(s => s.value > 0).map(s => {
        const len = Math.max((s.value / total) * c, 1.5);
        const gap = slices.length > 1 ? Math.min(2, len / 3) : 0;
        const el = (
          <circle key={s.key} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={s.color} strokeWidth={thick}
            strokeDasharray={`${Math.max(len - gap, 0.5)} ${c}`} strokeDashoffset={-at} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        );
        at += len;
        return el;
      })}
      {center && <text x="50%" y={sub ? '47%' : '50%'} textAnchor="middle" dominantBaseline="middle" className="donut-c">{center}</text>}
      {sub && <text x="50%" y="62%" textAnchor="middle" dominantBaseline="middle" className="donut-s">{sub}</text>}
    </svg>
  );
}

/** A half-circle gauge from 0 to 100%+, colored by how close to the limit it is. */
export function Gauge({ pct, center, sub, label }: { pct: number; center: string; sub?: string; label: string }) {
  const w = 220, h = 124, r = 92, cx = w / 2, cy = 110, len = Math.PI * r;
  const p = Math.max(0, Math.min(1, pct / 100));
  const color = pct > 100 ? 'var(--owe)' : pct >= 80 ? 'var(--mango)' : 'var(--pine)';
  const arc = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`;
  return (
    <svg className="gauge" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
      <path d={arc} fill="none" stroke="var(--line)" strokeWidth="14" strokeLinecap="round" />
      {p > 0 && <path d={arc} fill="none" stroke={color} strokeWidth="14" strokeLinecap="round" strokeDasharray={`${p * len} ${len}`} />}
      <text x={cx} y={cy - 30} textAnchor="middle" className="gauge-c">{center}</text>
      {sub && <text x={cx} y={cy - 6} textAnchor="middle" className="gauge-s">{sub}</text>}
    </svg>
  );
}
