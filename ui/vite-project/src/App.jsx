import { useEffect, useMemo, useState } from "react";
import { api } from "./api.js";
import { GapsChart, median, MpgChart, parseDate, PriceChart, SeasonChart, SpendChart } from "./charts.jsx";

/* ---- marks ---- */
function MastPump() {
  return (
    <svg className="pump" viewBox="0 0 92 112" role="img" aria-label="MPG fuel pump mark">
      <rect x="16" y="6" width="50" height="78" rx="7" fill="var(--red)" />
      <rect x="23" y="16" width="36" height="22" rx="2" fill="var(--paper)" />
      <text x="41" y="32" textAnchor="middle" fontFamily="Archivo Black" fontSize="13.5" fill="var(--red)">MPG</text>
      <rect x="25" y="46" width="32" height="3" rx="1.5" fill="var(--paper)" opacity=".85" />
      <rect x="25" y="54" width="24" height="3" rx="1.5" fill="var(--paper)" opacity=".85" />
      <path d="M66,26 C82,28 86,40 85,52 C84.4,60 82,66 78,71" stroke="var(--red)" strokeWidth="5" fill="none" strokeLinecap="round" />
      <rect x="70" y="68" width="16" height="9" rx="2" fill="var(--red)" transform="rotate(-38 78 72)" />
      <rect x="10" y="84" width="62" height="11" rx="2" fill="var(--red)" />
    </svg>
  );
}

function MiniPump() {
  return (
    <svg viewBox="0 0 22 26" aria-hidden="true">
      <rect x="3" y="1" width="11" height="17" rx="2.5" />
      <rect x="5.5" y="4" width="6" height="4" rx="1" fill="var(--paper)" />
      <path d="M14,6 C18,7 19.5,10 18.5,15" stroke="currentColor" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <rect x="1" y="19" width="15" height="3.5" rx="1" />
    </svg>
  );
}

const PumpRow = () => (
  <div className="pumprow" role="presentation"><MiniPump /><MiniPump /><MiniPump /></div>
);

/* ---- formatting ---- */
const nf0 = new Intl.NumberFormat("en-US");
const nf1 = new Intl.NumberFormat("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const money = (v) => "$" + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (v, d = 1) => (v == null ? "" : v.toFixed(d));

function DateCell({ iso }) {
  const d = parseDate(iso);
  return (
    <td>
      <span className="mo">{d.toLocaleString("en-US", { month: "short" })}</span>{" "}
      {d.getDate()} {d.getFullYear()}
    </td>
  );
}

/* ---- the entry flow: under twenty seconds at the pump ---- */
function FillForm({ vehicles, fills, editing, onDone, onCancel }) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const current = vehicles.find((v) => !v.until) || vehicles[vehicles.length - 1];
  const [form, setForm] = useState(() => ({
    vehicle_id: editing ? String(editing.vehicle_id) : String(current?.id || ""),
    date: editing ? editing.date : todayIso,
    time: editing?.time ? editing.time.slice(0, 5) : new Date().toTimeString().slice(0, 5),
    trip_miles: editing?.trip_miles ?? "",
    gallons: editing?.gallons ?? "",
    price_per_gallon: editing?.price_per_gallon ?? "",
    total_cost: editing?.total_cost ?? "",
    odometer: editing?.odometer ?? "",
    missed_prior_fill: editing?.missed_prior_fill || false,
    station_name: editing?.station || "",
    station_lat: editing?.station_lat ?? null,
    station_lon: editing?.station_lon ?? null,
    notes: editing?.notes || "",
  }));
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);

  const set = (key) => (evt) => setForm((f) => ({ ...f, [key]: evt.target.type === "checkbox" ? evt.target.checked : evt.target.value }));

  const parsed = useMemo(() => {
    const p = (v) => (v === "" || v == null ? null : Number(v));
    let g = p(form.gallons), ppg = p(form.price_per_gallon), tc = p(form.total_cost);
    let derived = null;
    if (g && ppg && tc == null) { tc = Math.round(g * ppg * 100) / 100; derived = "total"; }
    else if (g && tc && ppg == null) { ppg = Math.round((tc / g) * 1000) / 1000; derived = "price"; }
    else if (ppg && tc && g == null) { g = Math.round((tc / ppg) * 1000) / 1000; derived = "gallons"; }
    return { miles: p(form.trip_miles), g, ppg, tc, odo: p(form.odometer), derived };
  }, [form]);

  const mpg = parsed.miles && parsed.g ? parsed.miles / parsed.g : null;
  const trailing = useMemo(() => {
    const same = fills
      .filter((f) => String(f.vehicle_id) === form.vehicle_id && f.trip_miles && f.gallons && f.id !== editing?.id)
      .slice(-5)
      .map((f) => f.trip_miles / f.gallons);
    return same.length >= 3 ? same.reduce((a, b) => a + b, 0) / same.length : null;
  }, [fills, form.vehicle_id, editing]);
  const suspicious = mpg && trailing && Math.abs(mpg - trailing) / trailing > 0.3;

  const locate = () => {
    if (!navigator.geolocation) return setError("No geolocation on this device");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((f) => ({ ...f, station_lat: pos.coords.latitude, station_lon: pos.coords.longitude }));
        setLocating(false);
      },
      () => { setError("Could not read location"); setLocating(false); },
      { timeout: 8000 }
    );
  };

  const submit = async () => {
    setError(null);
    if (!form.vehicle_id || !form.date) return setError("Vehicle and date are required");
    setBusy(true);
    const payload = {
      vehicle_id: Number(form.vehicle_id),
      date: form.date,
      time: form.time ? form.time + ":00" : null,
      trip_miles: parsed.miles,
      gallons: parsed.g,
      price_per_gallon: parsed.ppg,
      total_cost: parsed.tc,
      odometer: parsed.odo,
      is_full: true,
      missed_prior_fill: form.missed_prior_fill,
      station_name: form.station_name || null,
      station_lat: form.station_lat,
      station_lon: form.station_lon,
      notes: form.notes || null,
    };
    try {
      if (editing) await api.updateFill(editing.id, payload);
      else await api.createFill(payload);
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="formpanel">
      <h3>{editing ? "Edit fill-up" : "New fill-up"}</h3>
      <div className="fgrid">
        <div className="fld"><label>Vehicle</label>
          <select value={form.vehicle_id} onChange={set("vehicle_id")}>
            {vehicles.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </div>
        <div className="fld"><label>Date</label><input type="date" value={form.date} onChange={set("date")} /></div>
        <div className="fld"><label>Time</label><input type="time" value={form.time} onChange={set("time")} /></div>
        <div className="fld"><label>Trip miles</label><input inputMode="decimal" value={form.trip_miles} onChange={set("trip_miles")} /></div>
        <div className="fld"><label>Gallons</label><input inputMode="decimal" value={form.gallons} onChange={set("gallons")} placeholder={parsed.derived === "gallons" ? num(parsed.g, 3) : ""} /></div>
        <div className="fld"><label>$ / gallon</label><input inputMode="decimal" value={form.price_per_gallon} onChange={set("price_per_gallon")} placeholder={parsed.derived === "price" ? num(parsed.ppg, 3) : ""} /></div>
        <div className="fld"><label>Total $</label><input inputMode="decimal" value={form.total_cost} onChange={set("total_cost")} placeholder={parsed.derived === "total" ? num(parsed.tc, 2) : ""} />
          <div className="hint">any two of gallons, price, total; the third derives</div>
        </div>
        <div className="fld"><label>Odometer</label><input inputMode="numeric" value={form.odometer} onChange={set("odometer")} /></div>
        <div className="fld"><label>Station</label><input value={form.station_name} onChange={set("station_name")} placeholder="name" />
          <div className="hint">
            <button className="rowbtn locbtn" onClick={locate} disabled={locating} type="button">
              {locating ? "locating…" : form.station_lat ? `pinned ${form.station_lat.toFixed(4)}, ${form.station_lon.toFixed(4)}` : "+ pin my location"}
            </button>
          </div>
        </div>
        <div className="fld"><label>Notes</label><input value={form.notes} onChange={set("notes")} /></div>
      </div>
      <label className="fcheck" style={{ marginTop: 12 }}>
        <input type="checkbox" checked={form.missed_prior_fill} onChange={set("missed_prior_fill")} />
        I missed logging the fill before this one
      </label>
      <div className="preview">
        <div><span className="pk">This fill</span><span className="pv">{mpg ? nf1.format(mpg) + " MPG" : "–"}</span></div>
        <div><span className="pk">Trailing average</span><span className="pv">{trailing ? nf1.format(trailing) + " MPG" : "–"}</span></div>
        <div><span className="pk">Cost</span><span className="pv">{parsed.tc != null ? money(parsed.tc) : "–"}</span></div>
      </div>
      {suspicious && <p className="warnnote">That MPG is a long way from this car's recent average. Saving is fine; typos are worth a second look.</p>}
      {error && <p className="errnote">{error}</p>}
      <div className="formact">
        <button className="newfill" onClick={submit} disabled={busy}>{busy ? "Saving…" : editing ? "Save changes" : "Save fill-up"}</button>
        <button className="ghostbtn" onClick={onCancel} type="button">Cancel</button>
      </div>
    </div>
  );
}

/* ---- the page ---- */
export default function App() {
  const [fills, setFills] = useState(null);
  const [vehicles, setVehicles] = useState([]);
  const [mode, setMode] = useState("observer");
  const [filter, setFilter] = useState({ kind: "all" });
  const [pin, setPin] = useState("");
  const [pinOpen, setPinOpen] = useState(false);
  const [authErr, setAuthErr] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);

  const refresh = () => api.fills().then(setFills);

  useEffect(() => {
    Promise.all([api.fills(), api.vehicles(), api.me()]).then(([f, v, m]) => {
      setFills(f);
      setVehicles(v);
      setMode(m.mode);
    });
  }, []);

  const vehicleName = (id) => vehicles.find((v) => v.id === id)?.name || "";
  const vehicleClass = (id) => (vehicleName(id).includes("Lexus") ? "lex" : "civ");
  const today = new Date();

  const filtered = useMemo(() => {
    if (!fills) return [];
    if (filter.kind === "veh") return fills.filter((f) => f.vehicle_id === filter.vehicleId);
    if (filter.kind === "last12") {
      const cutoff = new Date(today.getFullYear() - 1, today.getMonth(), today.getDate());
      return fills.filter((f) => parseDate(f.date) >= cutoff);
    }
    if (filter.kind === "year") return fills.filter((f) => parseDate(f.date).getFullYear() === filter.year);
    return fills;
  }, [fills, filter]);

  const years = useMemo(() => {
    if (!fills) return [];
    return [...new Set(fills.map((f) => parseDate(f.date).getFullYear()))].sort();
  }, [fills]);

  const stats = useMemo(() => {
    const paired = filtered.filter((f) => f.trip_miles && f.gallons);
    const miles = filtered.reduce((a, f) => a + (f.trip_miles || 0), 0);
    const gallons = filtered.reduce((a, f) => a + (f.gallons || 0), 0);
    const cost = filtered.reduce((a, f) => a + (f.total_cost || 0), 0);
    const pairedMiles = paired.reduce((a, f) => a + f.trip_miles, 0);
    const pairedGallons = paired.reduce((a, f) => a + f.gallons, 0);
    const mpgs = paired.map((f) => f.trip_miles / f.gallons);
    const dates = filtered.map((f) => parseDate(f.date)).sort((a, b) => a - b);
    const gaps = [];
    for (let i = 1; i < dates.length; i++) {
      const d = Math.round((dates[i] - dates[i - 1]) / 86400000);
      if (d > 0) gaps.push(d);
    }
    return {
      miles,
      gallons,
      cost,
      count: filtered.length,
      lifetimeMpg: pairedGallons ? pairedMiles / pairedGallons : null,
      medianMpg: median(mpgs),
      costPerMile: miles ? cost / miles : null,
      medianGap: median(gaps),
      sinceLast: dates.length ? Math.round((today - dates[dates.length - 1]) / 86400000) : null,
    };
  }, [filtered]);

  const bothVehiclesShown = useMemo(() => new Set(filtered.map((f) => f.vehicle_id)).size > 1, [filtered]);
  const seasonFills = useMemo(() => {
    if (!bothVehiclesShown) return filtered;
    const civic = vehicles.find((v) => v.name.includes("Civic"));
    return civic ? filtered.filter((f) => f.vehicle_id === civic.id) : filtered;
  }, [filtered, bothVehiclesShown, vehicles]);
  const latestOverall = fills?.length ? fills[fills.length - 1] : null;
  const includeOpenGap = latestOverall ? filtered.some((f) => f.id === latestOverall.id) : false;

  const login = async () => {
    setAuthErr(false);
    try {
      await api.login(pin);
      setMode("owner");
      setPinOpen(false);
      setPin("");
    } catch {
      setAuthErr(true);
    }
  };

  const remove = async (fill) => {
    if (!window.confirm(`Delete the ${fill.date} fill-up? This cannot be undone.`)) return;
    await api.deleteFill(fill.id);
    refresh();
  };

  if (!fills) return <div className="loading">reading the log…</div>;

  const recent = [...filtered].slice(-8).reverse();

  return (
    <div className="receipt">
      <div className="tear" />
      <div className="inner">
        <div className="topbar">
          {mode === "owner" ? (
            <button className="keeper-link" onClick={() => api.logout().then(() => setMode("observer"))}>keeper · sign out</button>
          ) : pinOpen ? (
            <span className="keeper-form">
              <input
                type="password"
                placeholder="PIN"
                value={pin}
                autoFocus
                onChange={(evt) => setPin(evt.target.value)}
                onKeyDown={(evt) => evt.key === "Enter" && login()}
                style={authErr ? { borderColor: "var(--red)" } : undefined}
              />
              <button className="keeper-link" onClick={login}>enter</button>
              <button className="keeper-link" onClick={() => setPinOpen(false)}>×</button>
            </span>
          ) : (
            <button className="keeper-link" onClick={() => setPinOpen(true)}>keeper mode</button>
          )}
        </div>

        <p className="eyebrow">Fuel logged since 2016</p>
        <div className="mast">
          <MastPump />
          <div>
            <h1>The Fuel <span className="lit">Atlas</span></h1>
            <p className="sub-analysis">Miles per gallon, <em>a running analysis</em></p>
          </div>
        </div>
        <PumpRow />

        <p className="lede">
          I started writing down fill-ups in August 2016, delivering food for BiteSquad.{" "}
          <em>For tax purposes, initially.</em> So far, two cars: my first ever, a 2000 Lexus
          ES 300, and now, my 2012 Honda Civic.
        </p>

        <div className="items">
          <div className="item"><span className="k">Miles driven</span><span className="dots" /><span className="v">{nf0.format(Math.round(stats.miles))}</span></div>
          <div className="item"><span className="k">Gallons pumped</span><span className="dots" /><span className="v">{nf1.format(stats.gallons)}</span></div>
          <div className="item"><span className="k">Recorded fills</span><span className="dots" /><span className="v">{stats.count}</span></div>
          <div className="item"><span className="k">{filter.kind === "all" ? "Lifetime MPG" : "MPG, miles over gallons"}</span><span className="dots" /><span className="v">{num(stats.lifetimeMpg)}</span></div>
          <div className="item"><span className="k">Median fill MPG</span><span className="dots" /><span className="v">{num(stats.medianMpg)}</span></div>
          <div className="item"><span className="k">Cost per mile</span><span className="dots" /><span className="v">{stats.costPerMile ? (stats.costPerMile * 100).toFixed(1) + "¢" : "–"}</span></div>
          <div className="item"><span className="k">Median gap between fills</span><span className="dots" /><span className="v">{stats.medianGap} <small>days</small></span></div>
          <div className="item"><span className="k">Since last fill</span><span className="dots" /><span className="v">{stats.sinceLast} <small>days</small></span></div>
        </div>
        <div className="total"><span className="k">Total, fuel{filter.kind === "all" ? ", to date" : ""}</span><span className="v">{money(stats.cost)}</span></div>

        <div className="filters">
          <button className={`chip ${filter.kind === "all" ? "on" : ""}`} onClick={() => setFilter({ kind: "all" })}>All time</button>
          {vehicles.map((v) => (
            <button
              key={v.id}
              className={`chip ${filter.kind === "veh" && filter.vehicleId === v.id ? "on" : ""}`}
              onClick={() => setFilter({ kind: "veh", vehicleId: v.id })}
            >
              {v.name.replace(/^\d{4} /, "").replace("Honda ", "").replace("Lexus ", "Lexus ")}
            </button>
          ))}
          <button className={`chip ${filter.kind === "last12" ? "on" : ""}`} onClick={() => setFilter({ kind: "last12" })}>Last 12 months</button>
          <select
            className={`chip ${filter.kind === "year" ? "on" : ""}`}
            value={filter.kind === "year" ? filter.year : ""}
            onChange={(evt) => evt.target.value && setFilter({ kind: "year", year: Number(evt.target.value) })}
          >
            <option value="">By year…</option>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>

        <section>
          <div className="sec-head"><h2>MPG at the pump</h2><span className="note">rolling median over 7 recorded fills</span></div>
          {bothVehiclesShown && (
            <div className="legend">
              {vehicles.map((v) => (
                <span key={v.id}><span className="dot" style={{ background: `var(--${vehicleClass(v.id)})` }} />{v.name}</span>
              ))}
            </div>
          )}
          <MpgChart fills={filtered} vehicleName={vehicleName} vehicleClass={vehicleClass} />
        </section>

        <section>
          <div className="sec-head"><h2>The rest of the story</h2><span className="note">computed from every recorded fill</span></div>
          <div className="smgrid">
            <div className="sm"><h3>Price per gallon, as paid</h3><PriceChart fills={filtered} /></div>
            <div className="sm"><h3>Spend by month</h3><SpendChart fills={filtered} /></div>
            <div className="sm"><h3>MPG by month {bothVehiclesShown && <small>· Civic era</small>}</h3><SeasonChart fills={seasonFills} /></div>
            <div className="sm"><h3>Days between fills</h3><GapsChart fills={filtered} includeOpen={includeOpenGap} today={today} /></div>
          </div>
        </section>

        <section className="forward">
          <div className="total" style={{ borderBottom: "2px solid var(--ink)" }}>
            <span className="k">Added to the record from here on</span>
            <span className="v">stations · time of day</span>
          </div>
          <p>Which pumps, where, and when. Recorded with each new fill; mapped and charted once there is something to map.</p>
        </section>

        <section>
          <div className="sec-head"><h2>Recent fill-ups</h2><span className="note">{stats.count} recorded</span></div>
          <table>
            <thead>
              <tr><th>Date</th><th>Miles</th><th>Gal</th><th>$/gal</th><th>MPG</th><th>Total</th>{mode === "owner" && <th />}</tr>
            </thead>
            <tbody>
              {recent.map((f) => (
                <tr key={f.id}>
                  <DateCell iso={f.date} />
                  <td>{num(f.trip_miles)}</td>
                  <td>{num(f.gallons, 3)}</td>
                  <td>{f.price_per_gallon ? f.price_per_gallon.toFixed(f.price_per_gallon < 10 ? 3 : 2) : ""}</td>
                  <td>{f.trip_miles && f.gallons ? num(f.trip_miles / f.gallons) : ""}</td>
                  <td>{f.total_cost != null ? money(f.total_cost) : ""}</td>
                  {mode === "owner" && (
                    <td className="rowact">
                      <button className="rowbtn" onClick={() => { setEditing(f); setFormOpen(true); }}>edit</button>
                      <button className="rowbtn" onClick={() => remove(f)}>del</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {mode === "owner" && !formOpen && (
            <button className="newfill" onClick={() => { setEditing(null); setFormOpen(true); }}>+ New fill-up</button>
          )}
          {mode === "owner" && formOpen && (
            <FillForm
              vehicles={vehicles}
              fills={fills}
              editing={editing}
              onCancel={() => { setFormOpen(false); setEditing(null); }}
              onDone={() => { setFormOpen(false); setEditing(null); refresh(); }}
            />
          )}
        </section>

        <section>
          <div className="sec-head"><h2>Where this started</h2><span className="note">BiteSquad · shift-level data, 2016 to 2018</span></div>
          <div className="origin">
            <p>
              Sophomore year of college, I worked at a pizza place making about $10 an hour. One of
              my roommates started doing BiteSquad (think DoorDash), which at the time guaranteed $15.
              I wondered: after the cost of owning a car and using it for delivery, fuel, repairs,
              insurance, would $15 still beat $10? I would also gain the utility of having a car. A
              preliminary analysis said it was worth trying. <em>And once I started, I had to collect
              the data, of course, to see if the preliminary analysis was true. Did I actually make
              more than I would have at the pizza place?</em> BiteSquad marked pay periods: come in
              under $15 an hour on wage plus tips, and the company topped up the difference.
            </p>
            <div className="items">
              <div className="item"><span className="k">Shifts · Jun 2016 to Apr 2018</span><span className="dots" /><span className="v">190</span></div>
              <div className="item"><span className="k">Deliveries</span><span className="dots" /><span className="v">1,342</span></div>
              <div className="item"><span className="k">Miles on the clock</span><span className="dots" /><span className="v">8,035</span></div>
              <div className="item"><span className="k">Hours</span><span className="dots" /><span className="v">702</span></div>
            </div>
            <div className="items" style={{ marginTop: 20 }}>
              <div className="item"><span className="k">Base wages · $9 × 702 hrs</span><span className="dots" /><span className="v">$6,318.75</span></div>
              <div className="item"><span className="k">Delivery bumps · $1 × 1,342</span><span className="dots" /><span className="v">$1,342.00</span></div>
              <div className="item"><span className="k">Tips</span><span className="dots" /><span className="v">$4,126.05</span></div>
              <div className="wfsub"><span className="k">Gross</span><span className="dots" /><span className="v">$11,786.80 <small>· $16.79 an hour</small></span></div>
              <div className="item"><span className="k">Less · gas</span><span className="dots" /><span className="v">($948.73)</span></div>
              <div className="wfsub"><span className="k">After gas</span><span className="dots" /><span className="v">$10,838.07 <small>· $15.44 an hour</small></span></div>
              <div className="item"><span className="k">Less · repairs, work share</span><span className="dots" /><span className="v">($1,052.19)</span></div>
            </div>
            <div className="answer"><span className="k">After repairs · true hourly</span><span className="v">$13.94</span></div>
            <p className="fn">
              Repairs are allocated by mileage: 40 percent of the miles driven over the period were
              on the job, so 40 percent of each repair bill counts against it. The $15 guarantee
              kicked in on 22 of 42 pay periods, average shortfall $0.99 an hour; top-ups only ever
              raised a period to $15 and are not counted above. The pizza place paid $10. There is
              more in the sheet: shift lengths and times, pay-period wages, and more. See{" "}
              <a href="/bitesquad-shifts.html">the detailed, shift-level data</a>.
            </p>
          </div>
        </section>

        <PumpRow />
        <p className="foot">started 2016. Not every fill-up is recorded.</p>
      </div>
      <div className="tear bottom" />
    </div>
  );
}
