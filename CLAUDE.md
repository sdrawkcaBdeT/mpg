# MPG - fuel log for mpg.cashbaggins.dev

A fuel/MPG tracker: fill-up entry plus analysis charts, migrated from `data/raw/for car use.xlsx`
("the ol' bitesquad sheet"). Read [design doctrine](https://github.com/CashBaggins/cashbaggins-dev/blob/main/docs/design-doctrine.md) before touching any UI, and
[site playbook](https://github.com/CashBaggins/cashbaggins-dev/blob/main/docs/site-playbook.md) for the family stack/deploy/auth conventions this repo follows.

**Status:** v1 built and verified locally (2026-07-06); awaiting first NAS deploy. FastAPI +
async SQLAlchemy + React/Vite in the family shape (pool-tracker's skeleton; deliberate
deviation from playbook §2: `create_all` on startup instead of Alembic, adopt Alembic at the
first schema change). Importer verified against the workbook: 268 fills (2 dash-only
readings, 1 miles-only fill with gallons unrecorded on 2022-02-24, typo corrected, combined
tanks flagged, 2 empty rows skipped, all reported), 11 repairs, 2 vehicles. Lifetime MPG
computes as 22.8 (paired miles over paired gallons); the sheet's 22.86 mixed one unpaired
trip into the numerator. E2E exercised: owner login, create with money-trio derivation,
edit, delete, 401 on unauthenticated writes, both pages screenshot-verified. Date strings
parse via `parseDate` (local midnight); never `new Date("YYYY-MM-DD")`, it shifts a day.
The design pitch archive stays in `design/directions/`; the shipped exhibit page is
`ui/vite-project/public/bitesquad-shifts.html`.

## Subject and voice

Fuel logged since 2016, when Ted delivered food for BiteSquad. For tax purposes, initially.
It's a **resuming tool**, not an archive: the log rested from Jan 2025 until this site revives it.
Copy in the keeper's voice; provenance in eyebrows; no product-page language.

## The data (profiled 2026-07-05)

Only 2 of the workbook's 23 sheets are fuel data - the rest is a 2016–2018 Bitesquad
delivery-wage analysis (shifts, tips, regressions). Preserve the xlsx untouched; migrate only:

- **`MPG` sheet** - 270 dated fill-ups, 2016-08-01 → 2025-01-04. Trip-meter miles (NOT odometer),
  gallons, $/gal; Cost and MPG are formulas. Totals: 74,074 mi, 3,239.7 gal, $8,084.19,
  22.86 lifetime MPG, $0.109/mi.
- **`Car_Repairs` sheet** - 11 entries, Jun 2016–Jun 2018, $2,811.72. Kept during the gig to
  compute true hourly wage; repairs were attributed to work by mileage share (the stray
  `×0.4` cells). Migrate as historical records attached to the Lexus.

## Locked decisions

**Vehicles (two, confirmed by Ted):**
- **2000 Lexus ES 300** - fills through 2018-10-24 (~15-gal fills; 8–13 MPG during delivery
  duty, 16–23 after the gig ended ~Apr 2018 - same car, different duty cycle).
- **2012 Honda Civic** - fills from 2018-11-11 (~11-gal fills, 26–37 MPG). Still the car.

**Import fixes (all confirmed):**
- Row with date 2026-09-22 → correct to **2024-09-22** (sits between Sep/Oct 2024 rows).
- Drop the empty 2024-10-22 entry ($0, no gallons) and the ~24 formula-dragged junk rows.
- The 628.5 mi / 24.4 gal entry (2018-06-12) is **two tanks combined** (a missed log) -
  import with `missed_prior_fill = true` so MPG series can treat it honestly.
- Two Aug 2016 rows are dash-computer MPG readings (no miles/gallons) - import with a note,
  null gallons; they fall out of aggregates naturally.
- Duplicate dates are legitimate (two fill-ups in a day); surrogate keys, date is not unique.

**Schema direction** (tenant-ready per family convention - every domain row carries `user_id`
FK + `UniqueConstraint(user_id, …)`; single user seeded as Ted in v1):
- `vehicles`: name, since, until (nullable), notes.
- `fill_ups`: vehicle_id, filled_at, trip_miles, odometer (nullable - new entries may supply it,
  history can't), gallons, price_per_gallon, total_cost (entry takes any two, derives the third,
  persists all three), is_full (default true - Ted always fills to full), missed_prior_fill,
  station_id (nullable), notes, source ('import'|'web').
- `stations`: name, lat, lon (nullable) - **the "place left" for location/maps.** v1 stores
  coords (one-tap browser geolocation at entry, no Google dependency); analysis is v2
  (price-vs-region residual using EIA weekly averages as the control, visit frequency).
- `repairs`: vehicle_id, date, cost, description, work_share (nullable - the gig-era 0.4).
- MPG and cost/mile are always computed, never stored.

**Charts (agreed, round two):** MPG at the pump (dots + rolling median over 7, seam at Nov
2018, era direct labels); price per gallon as paid; spend by month (real gaps stay gaps);
MPG by calendar month, Civic era (seasonal: Feb 28.1 to Jul 33.1); days between fills
(median 9; the open gap since the last fill drawn as a dashed running bar). Dashboard must
slice: all time / per vehicle / last 12 months / by year, minimum. Load the dataviz skill
before writing any chart code. Charts tolerate null-cost rows (19 early fills) and respect
`missed_prior_fill`. Never claim "every fill-up": some went unrecorded.

**Captured from here on (new fields, shown as quiet accruing slots, never "coming soon"):**
station (name + coords, one-tap geolocation) and time of day of each fill.

**Copy rules (Ted, 2026-07-05):** no em-dashes, ever, anywhere. Plain sentences. Footer:
"started 2016. Not every fill-up is recorded." Eyebrow: "Fuel logged since 2016". Never
state status in copy ("resting since...") when the data can show it (days-since-last-fill
tile, the open gap bar). Lede: "I started writing down fill-ups in August 2016, delivering
food for BiteSquad. For tax purposes, initially. So far, two cars: my first ever, a 2000
Lexus ES 300, and now, my 2012 Honda Civic." Spelling: BiteSquad.

**The BiteSquad side-exhibit (agreed, financial-statement style):** a "where this started"
panel with Ted's origin story. Copy notes: "Sophomore year of college", "BiteSquad (think
DoorDash)", and the pay-period guarantee explained (under $15/hr on wage plus tips, the
company topped up the difference). The panel is a waterfall from the `Data` sheet
(190 shifts, Jun 2016 to Apr 2018; 1,342 deliveries; 8,035 miles; 702 hours):
base wages $9 × 702 = $6,318.75; delivery bumps $1 × 1,342 = $1,342.00; tips $4,126.05;
GROSS $11,786.80 ($16.79/hr); less gas $948.73; AFTER GAS $10,838.07 ($15.44/hr); less
repairs work share $1,052.19 (the sheet's own 40% work-mile attribution, Car_Repairs D17);
AFTER REPAIRS, true hourly, $13.94. Footnote: the $15 guarantee kicked in on 22 of 42 pay
periods (Sheet1 pivot), average shortfall $0.99/hr; top-ups not counted in the waterfall.
Ted's terminology: weighted-average true hourly (WATH; the sheet has WATH and WATH-Gas
columns, but their final cells are per-pay-period values, not lifetime, so the waterfall
recomputes from raw shift rows). Richer exhibit later: shift-level wage charts, pay-period
wages vs the $15 line, what the guarantee cost the company.

**Design direction (converging, 2026-07-05):** the receipt world (thermal paper, 87-octane
red, Archivo Black / Archivo Narrow / IBM Plex Mono) with a combined masthead laid out
horizontally: fuel-pump mark bearing MPG on the left, THE FUEL ATLAS beside it, and beneath
the title "Miles per gallon, a running analysis" in Fraunces with the italic phrase in red.
Separators are tiny fuel-pump dingbats (no text), the site's ownable mark; the barcode was
cut. Mockup: `design/directions/a-receipt.html`. D and E remain as alternates.

**The shift-level exhibit page (agreed, mocked):** `design/directions/bitesquad-shifts.html`,
linked from the waterfall footnote ("the detailed, shift-level data"). Same receipt world,
but wearing **BiteSquad's kelly green** (`#0f8f43`, validated on the paper surface) instead
of the site's 87-octane red: the era exhibit wears the era's livery, while the Fuel Atlas
main page stays red. Content, all computed from the sheet: pay-period wage+tips dots vs the
dashed $15 guarantee line and dotted $10 pizza line ($12.63 to $17.42; 22 of 42 topped up);
tips/hr as a KDE density (median $5.55, quartile ticks $4.28/$6.66); deliveries/hr as
boxplots by year (medians 1.80/1.88/2.00; 2018 is only 5 shifts, caveat shown);
shift-length histogram with ticks on bin EDGES (0,2,4..10 hours, not bin-center ranges);
and a weekday-by-hour occupancy heatmap adapted from chipping's when-i-chip pattern (same
opacity curve 0.15+0.85·(v/max)^0.6, in-cell counts, hi/lo text flip). A shift lights every
hour it touched, so start AND end times both live in it; typical day 11:43a to 6:23p
(medians). Still to compute for the build: total cost of the guarantee to the company (needs
per-pay-period hours). The waterfall footnote states the repairs methodology: allocated by
mileage, 40% of period miles were on the job, so 40% of each repair counts against it.
Pump-dingbat separator rows use compressed margins (8px top, 14px bottom).

## Stack (inherit, don't reinvent - details in site-playbook.md)

Chipping's variant: FastAPI + async SQLAlchemy + Alembic + Postgres 16, React/Vite UI,
observer/owner auth (owner PIN → signed HTTP-only cookie), pool-tracker-style xlsx importer
(`AUTO_IMPORT` seeds an empty DB only). Docker compose + its own cloudflared token tunnel →
`mpg.cashbaggins.dev`. Hub entry appended to `cashbaggins-dev/site/projects.json` - mpg is
project #5, which drops the hub grid's `roomy` class; check that layout when adding the plaque.
