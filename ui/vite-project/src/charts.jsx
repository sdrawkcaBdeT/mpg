/* Hand-rolled SVG charts for the tournament of fuel. Mark specs follow the
   dataviz skill: 2px lines, thin columns with rounded data-ends and square
   baselines, hairline grids, dots as distribution texture with a rolling
   median as the readable mark, selective direct labels, tooltips that
   enhance but never gate. */
import { useRef, useState } from "react";

export function parseDate(iso) {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d); // local midnight; date-only strings must never shift a day
}

export const SEAM = new Date(2018, 10, 2); // the Civic arrives

const MS_MONTH = 30.44 * 24 * 3600 * 1000;

export function median(values) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function rollingMedian(points, get, window = 7) {
  const half = Math.floor(window / 2);
  return points.map((p, i) => {
    const lo = Math.max(0, i - half);
    const hi = Math.min(points.length, i + half + 1);
    return { d: p.d, v: median(points.slice(lo, hi).map(get)) };
  });
}

function timeTicks(d0, d1) {
  const spanYears = (d1 - d0) / (365.25 * 24 * 3600 * 1000);
  const ticks = [];
  if (spanYears > 2.5) {
    for (let y = d0.getFullYear() + 1; y <= d1.getFullYear(); y++) {
      ticks.push({ d: new Date(y, 0, 1), label: String(y) });
    }
  } else {
    const step = spanYears > 1.2 ? 3 : spanYears > 0.6 ? 2 : 1;
    const cur = new Date(d0.getFullYear(), d0.getMonth() + 1, 1);
    while (cur <= d1) {
      if (cur.getMonth() % step === 0) {
        ticks.push({
          d: new Date(cur),
          label: cur.toLocaleString("en-US", { month: "short" }) + " " + String(cur.getFullYear()).slice(2),
        });
      }
      cur.setMonth(cur.getMonth() + 1);
    }
  }
  return ticks;
}

function niceMax(v, steps = [10, 20, 50, 100, 200, 300, 500, 1000]) {
  for (const s of steps) if (v <= s) return s;
  return Math.ceil(v / 1000) * 1000;
}

export function useTip() {
  const ref = useRef(null);
  const [tip, setTip] = useState(null);
  const show = (evt, text) => {
    const r = ref.current.getBoundingClientRect();
    setTip({ x: evt.clientX - r.left, y: evt.clientY - r.top, text });
  };
  const hide = () => setTip(null);
  return { ref, tip, show, hide };
}

export function Frame({ tipState, children }) {
  return (
    <div className="chartwrap" ref={tipState.ref}>
      {children}
      {tipState.tip && (
        <div className="tipbox t-num" style={{ left: tipState.tip.x, top: tipState.tip.y }}>
          {tipState.tip.text}
        </div>
      )}
    </div>
  );
}

function nearest(points, dataX) {
  let best = null;
  let bestDist = Infinity;
  for (const p of points) {
    const dist = Math.abs(p.d.getTime() - dataX);
    if (dist < bestDist) {
      bestDist = dist;
      best = p;
    }
  }
  return best;
}

const fmtD = (d) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/* ---- MPG at the pump: wide chart ---- */
export function MpgChart({ fills, vehicleName, vehicleClass }) {
  const t = useTip();
  const pts = fills
    .filter((f) => f.trip_miles && f.gallons)
    .map((f) => ({ d: parseDate(f.date), mpg: f.trip_miles / f.gallons, f }));
  if (pts.length < 2) return <p className="fn">Not enough recorded fills in this slice to draw.</p>;

  const W = 760, H = 300, L = 44, R = 14, T = 18, B = 30;
  const d0 = new Date(pts[0].d.getTime() - MS_MONTH);
  const d1 = new Date(pts[pts.length - 1].d.getTime() + MS_MONTH);
  const mpgs = pts.map((p) => p.mpg);
  const y0 = Math.max(4, Math.floor(Math.min(...mpgs)) - 3);
  const y1 = Math.min(48, Math.ceil(Math.max(...mpgs)) + 3);
  const X = (d) => L + ((d - d0) / (d1 - d0)) * (W - L - R);
  const Y = (v) => T + ((y1 - v) / (y1 - y0)) * (H - T - B);
  const step = y1 - y0 > 22 ? 10 : 5;
  const yTicks = [];
  for (let v = Math.ceil(y0 / step) * step; v <= y1; v += step) yTicks.push(v);

  const byVehicle = new Map();
  for (const p of pts) {
    if (!byVehicle.has(p.f.vehicle_id)) byVehicle.set(p.f.vehicle_id, []);
    byVehicle.get(p.f.vehicle_id).push(p);
  }
  const series = [...byVehicle.entries()].map(([vid, vpts]) => ({
    vid,
    cls: vehicleClass(vid),
    name: vehicleName(vid),
    pts: vpts,
    med: rollingMedian(vpts, (p) => p.mpg),
    medianAll: median(vpts.map((p) => p.mpg)),
  }));
  const showSeam = series.length > 1 && d0 < SEAM && SEAM < d1;

  const onMove = (evt) => {
    const rect = evt.currentTarget.getBoundingClientRect();
    const dataX = d0.getTime() + ((evt.clientX - rect.left) / rect.width) * (d1 - d0);
    const p = nearest(pts, dataX);
    if (p) t.show(evt, `${fmtD(p.d)} · ${vehicleName(p.f.vehicle_id)} · ${p.mpg.toFixed(1)} MPG · ${p.f.trip_miles} mi / ${p.f.gallons} gal`);
  };

  return (
    <Frame tipState={t}>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} onMouseMove={onMove} onMouseLeave={t.hide} role="img" aria-label="MPG per recorded fill over time">
        <g className="grid">{yTicks.map((v) => <line key={v} x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} />)}</g>
        <g>{yTicks.map((v) => <text key={v} className="tick" textAnchor="end" x={L - 8} y={Y(v) + 3.5}>{v}</text>)}</g>
        <g>{timeTicks(d0, d1).map((tk) => <text key={tk.label} className="tick" textAnchor="middle" x={X(tk.d)} y={H - 8}>{tk.label}</text>)}</g>
        {showSeam && (
          <>
            <line className="seam" x1={X(SEAM)} x2={X(SEAM)} y1={T} y2={H - B} />
            <text className="seam-t" x={X(SEAM) + 6} y={T + 12}>NOV 2018. THE CIVIC ARRIVES</text>
          </>
        )}
        {series.map((s) => (
          <g key={s.vid}>
            <g>{s.pts.map((p, i) => <circle key={i} className={`dot-${s.cls}`} cx={X(p.d)} cy={Y(p.mpg)} r="2.2" />)}</g>
            <polyline className={`med ${s.cls}`} points={s.med.map((m) => `${X(m.d).toFixed(1)},${Y(m.v).toFixed(1)}`).join(" ")} />
            {series.length > 1 && (
              <text
                className={`era ${s.cls}`}
                x={X(s.pts[Math.floor(s.pts.length / 2)].d)}
                y={s.cls === "lex" ? H - B - 6 : T + 30}
                textAnchor="middle"
              >
                {s.name.toUpperCase()} · {s.medianAll.toFixed(1)} MEDIAN
              </text>
            )}
          </g>
        ))}
      </svg>
    </Frame>
  );
}

/* ---- small chart scaffold ---- */
const SM = { W: 360, H: 230, L: 34, R: 8, T: 14, B: 26 };

function smallAxes(yTicks, Y, xTicks, X, yFmt = (v) => v) {
  const { W, H, L, R } = SM;
  return (
    <>
      <g className="grid">{yTicks.map((v) => <line key={v} x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} />)}</g>
      <g>{yTicks.map((v) => <text key={v} className="tick" textAnchor="end" x={L - 6} y={Y(v) + 3.5}>{yFmt(v)}</text>)}</g>
      <g>{xTicks.map((tk, i) => <text key={i} className="tick" textAnchor="middle" x={X ? X(tk.d) : tk.x} y={H - 8}>{tk.label}</text>)}</g>
    </>
  );
}

function colPath(x, y, w, base, r = 1.5) {
  r = Math.min(r, w / 2);
  return `M${x},${base} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${base} Z`;
}

/* ---- price per gallon ---- */
export function PriceChart({ fills }) {
  const t = useTip();
  const pts = fills.filter((f) => f.price_per_gallon).map((f) => ({ d: parseDate(f.date), v: f.price_per_gallon }));
  if (pts.length < 2) return <p className="fn">No recorded prices in this slice.</p>;
  const { W, H, L, R, T, B } = SM;
  const d0 = new Date(pts[0].d.getTime() - MS_MONTH);
  const d1 = new Date(pts[pts.length - 1].d.getTime() + MS_MONTH);
  const vals = pts.map((p) => p.v);
  const y0 = Math.max(0, Math.floor(Math.min(...vals)) - 0);
  const y1 = Math.max(5, Math.ceil(Math.max(...vals)));
  const X = (d) => L + ((d - d0) / (d1 - d0)) * (W - L - R);
  const Y = (v) => T + ((y1 - v) / (y1 - y0)) * (H - T - B);
  const yTicks = [];
  for (let v = y0; v <= y1; v++) yTicks.push(v);
  const hi = pts.reduce((a, b) => (b.v > a.v ? b : a));
  const lo = pts.reduce((a, b) => (b.v < a.v ? b : a));
  const onMove = (evt) => {
    const rect = evt.currentTarget.getBoundingClientRect();
    const dataX = d0.getTime() + ((evt.clientX - rect.left) / rect.width) * (d1 - d0);
    const p = nearest(pts, dataX);
    if (p) t.show(evt, `${fmtD(p.d)} · $${p.v.toFixed(3)}/gal`);
  };
  return (
    <Frame tipState={t}>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} onMouseMove={onMove} onMouseLeave={t.hide} role="img" aria-label="Price per gallon, as paid">
        {smallAxes(yTicks, Y, timeTicks(d0, d1), X, (v) => `$${v}`)}
        <polyline className="ln" points={pts.map((p) => `${X(p.d).toFixed(1)},${Y(p.v).toFixed(1)}`).join(" ")} />
        <circle className="mk" cx={X(hi.d)} cy={Y(hi.v)} r="3.5" />
        <circle className="mk" cx={X(lo.d)} cy={Y(lo.v)} r="3.5" />
        <text className="lbl" x={X(hi.d) - 6} y={Y(hi.v) - 8} textAnchor="end">${hi.v.toFixed(2)}</text>
        <text className="lbl" x={X(lo.d) + 6} y={Y(lo.v) + 14}>${lo.v.toFixed(2)}</text>
      </svg>
    </Frame>
  );
}

/* ---- spend by month ---- */
export function SpendChart({ fills }) {
  const t = useTip();
  const byMonth = new Map();
  for (const f of fills) {
    if (f.total_cost > 0) {
      const d = parseDate(f.date);
      const key = d.getFullYear() * 12 + d.getMonth();
      byMonth.set(key, (byMonth.get(key) || 0) + f.total_cost);
    }
  }
  const entries = [...byMonth.entries()].sort((a, b) => a[0] - b[0]);
  if (entries.length < 2) return <p className="fn">No recorded spend in this slice.</p>;
  const { W, H, L, R, T, B } = SM;
  const k0 = entries[0][0] - 1, k1 = entries[entries.length - 1][0] + 1;
  const max = Math.max(...entries.map(([, v]) => v));
  const y1 = niceMax(max);
  const X = (k) => L + ((k - k0) / (k1 - k0)) * (W - L - R);
  const Y = (v) => T + ((y1 - v) / y1) * (H - T - B);
  const yTicks = [0, y1 / 2, y1];
  const bw = Math.max(1.6, ((W - L - R) / (k1 - k0)) - 1.2);
  const d0 = new Date(Math.floor(k0 / 12), k0 % 12, 1);
  const d1 = new Date(Math.floor(k1 / 12), k1 % 12, 1);
  const xt = timeTicks(d0, d1).map((tk) => ({ x: X(tk.d.getFullYear() * 12 + tk.d.getMonth()), label: tk.label }));
  const onMove = (evt) => {
    const rect = evt.currentTarget.getBoundingClientRect();
    const k = Math.round(k0 + ((evt.clientX - rect.left) / rect.width) * (k1 - k0));
    const v = byMonth.get(k);
    if (v) {
      const d = new Date(Math.floor(k / 12), k % 12, 1);
      t.show(evt, `${d.toLocaleString("en-US", { month: "short", year: "numeric" })} · $${v.toFixed(2)}`);
    }
  };
  return (
    <Frame tipState={t}>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} onMouseMove={onMove} onMouseLeave={t.hide} role="img" aria-label="Fuel spend by month">
        {smallAxes(yTicks, Y, xt, null, (v) => `$${v}`)}
        {entries.map(([k, v]) => (
          <path key={k} className="bar" d={colPath(X(k) - bw / 2, Y(Math.min(v, y1)), bw, Y(0))} />
        ))}
      </svg>
    </Frame>
  );
}

/* ---- MPG by calendar month ---- */
export function SeasonChart({ fills }) {
  const t = useTip();
  const byMonth = new Map();
  for (const f of fills) {
    if (f.trip_miles && f.gallons) {
      const m = parseDate(f.date).getMonth();
      if (!byMonth.has(m)) byMonth.set(m, []);
      byMonth.get(m).push(f.trip_miles / f.gallons);
    }
  }
  const meds = [...byMonth.entries()].map(([m, arr]) => ({ m, v: median(arr), n: arr.length })).sort((a, b) => a.m - b.m);
  if (meds.length < 4) return <p className="fn">Not enough months in this slice.</p>;
  const { W, H, L, R, T, B } = SM;
  const vals = meds.map((p) => p.v);
  const y0 = Math.floor(Math.min(...vals)) - 2;
  const y1 = Math.ceil(Math.max(...vals)) + 2;
  const X = (m) => L + ((m + 0.5) / 12) * (W - L - R);
  const Y = (v) => T + ((y1 - v) / (y1 - y0)) * (H - T - B);
  const yTicks = [];
  const step = y1 - y0 > 12 ? 4 : 2;
  for (let v = Math.ceil(y0 / step) * step; v <= y1; v += step) yTicks.push(v);
  const MON = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
  const lo = meds.reduce((a, b) => (b.v < a.v ? b : a));
  const hi = meds.reduce((a, b) => (b.v > a.v ? b : a));
  return (
    <Frame tipState={t}>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} onMouseLeave={t.hide} role="img" aria-label="Median MPG by calendar month">
        {smallAxes(yTicks, Y, MON.map((label, m) => ({ x: X(m), label })), null)}
        <polyline className="ln" points={meds.map((p) => `${X(p.m).toFixed(1)},${Y(p.v).toFixed(1)}`).join(" ")} />
        {meds.map((p) => (
          <circle
            key={p.m}
            className="mk"
            cx={X(p.m)}
            cy={Y(p.v)}
            r="3.5"
            onMouseMove={(evt) => t.show(evt, `${["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][p.m]} · ${p.v.toFixed(1)} MPG median · ${p.n} fills`)}
          />
        ))}
        <text className="lbl" x={X(lo.m)} y={Y(lo.v) + 16} textAnchor="middle">{lo.v.toFixed(1)}</text>
        <text className="lbl" x={X(hi.m)} y={Y(hi.v) - 9} textAnchor="middle">{hi.v.toFixed(1)}</text>
      </svg>
    </Frame>
  );
}

/* ---- days between fills ---- */
export function GapsChart({ fills, includeOpen, today }) {
  const t = useTip();
  const dated = fills.map((f) => parseDate(f.date)).sort((a, b) => a - b);
  if (dated.length < 3) return <p className="fn">Not enough fills in this slice.</p>;
  const gaps = [];
  for (let i = 1; i < dated.length; i++) {
    const days = Math.round((dated[i] - dated[i - 1]) / 86400000);
    if (days > 0) gaps.push({ d: dated[i], days });
  }
  const { W, H, L, R, T, B } = SM;
  const d0 = new Date(dated[0].getTime() - MS_MONTH);
  const openDays = Math.round((today - dated[dated.length - 1]) / 86400000);
  const d1 = includeOpen && openDays > 30 ? new Date(today.getTime() + MS_MONTH) : new Date(dated[dated.length - 1].getTime() + MS_MONTH);
  const CLIP = 80;
  const X = (d) => L + ((d - d0) / (d1 - d0)) * (W - L - R);
  const Y = (v) => T + ((CLIP - Math.min(v, CLIP)) / CLIP) * (H - T - B);
  const yTicks = [0, 20, 40, 60, 80];
  const longest = gaps.reduce((a, b) => (b.days > a.days ? b : a));
  const onMove = (evt) => {
    const rect = evt.currentTarget.getBoundingClientRect();
    const dataX = d0.getTime() + ((evt.clientX - rect.left) / rect.width) * (d1 - d0);
    const p = nearest(gaps.map((g) => ({ d: g.d, ...g })), dataX);
    if (p) t.show(evt, `${fmtD(p.d)} · ${p.days} days since the fill before`);
  };
  return (
    <Frame tipState={t}>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} onMouseMove={onMove} onMouseLeave={t.hide} role="img" aria-label="Days between fills">
        {smallAxes(yTicks, Y, timeTicks(d0, d1), X)}
        {gaps.map((g, i) => (
          <path key={i} className="bar" d={colPath(X(g.d) - 1, Y(g.days), 2, Y(0), 1)} />
        ))}
        {includeOpen && openDays > 30 && (
          <>
            <path className="bar open" d={colPath(X(today) - 3, T, 6, Y(0), 1.5)} />
            <text className="lbl" x={X(today) - 8} y={T + 10} textAnchor="end">open: {openDays} days</text>
          </>
        )}
        <text className="lbl" x={X(longest.d) - 5} y={Y(longest.days) - 5} textAnchor="end">{longest.days}</text>
      </svg>
    </Frame>
  );
}
