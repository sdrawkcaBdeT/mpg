"""One-shot migration of the founding workbook into the schema.

Every transformation is deterministic and reported; nothing is silently
altered. Original values land in the fill's notes whenever a correction is
applied. Decisions locked with Ted 2026-07-05 (see CLAUDE.md):

- Only the `MPG` and `Car_Repairs` sheets are fuel data; the other 21 sheets
  are the 2016-2018 BiteSquad wage analysis and stay in the raw workbook.
- The row dated 2026-09-22 sits between Sep and Oct 2024 rows: a typo for
  2024-09-22. Corrected, noted.
- The 2024-10-22 row ($0, no gallons) is a dead entry: skipped.
- The 2018-06-12 row (628.5 mi / 24.438 gal) is two tanks logged as one after
  a missed entry: imported with missed_prior_fill=True, noted.
- Two Aug 2016 rows are dash-computer MPG readings with no pump numbers:
  imported with null miles/gallons, the dash MPG preserved in notes.
- Vehicles: fills through 2018-10-24 belong to the 2000 Lexus ES 300; fills
  from 2018-11-11 belong to the 2012 Honda Civic. Nothing falls between.
- Repairs (11 rows, Jun 2016 to Jun 2018) attach to the Lexus with the
  sheet's own 40% work-mile share recorded.
"""
from __future__ import annotations

import argparse
import asyncio
from dataclasses import dataclass, field
from datetime import date, datetime
from pathlib import Path

import openpyxl
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import REPO_ROOT, get_settings
from app.database import create_tables, get_sessionmaker
from app.models import FillUp, Repair, Station, User, Vehicle

OWNER_USERNAME = "ted"
OWNER_DISPLAY = "Ted Janka"

LEXUS = "2000 Lexus ES 300"
CIVIC = "2012 Honda Civic"
LEXUS_LAST_FILL = date(2018, 10, 24)
CIVIC_FIRST_FILL = date(2018, 11, 11)

DATE_TYPO = {date(2026, 9, 22): date(2024, 9, 22)}
COMBINED_TANKS = {date(2018, 6, 12)}  # 628.5 mi / 24.438 gal: two tanks, one row
REPAIR_WORK_SHARE = 0.4  # the sheet's own work-mile attribution (Car_Repairs D17)


@dataclass
class ImportReport:
    fills: int = 0
    dash_readings: int = 0
    corrected_dates: list[str] = field(default_factory=list)
    flagged: list[str] = field(default_factory=list)
    skipped: list[str] = field(default_factory=list)
    repairs: int = 0

    def print(self) -> None:
        print("=== import report ===")
        print(f"fill-ups imported: {self.fills} (of which dash-only readings: {self.dash_readings})")
        print(f"repairs imported:  {self.repairs}")
        for label, entries in (
            ("corrected dates", self.corrected_dates),
            ("flagged", self.flagged),
            ("skipped", self.skipped),
        ):
            print(f"{label}: {len(entries)}")
            for entry in entries:
                print(f"  - {entry}")


@dataclass
class ParsedFill:
    filled_at: date
    trip_miles: float | None
    gallons: float | None
    price_per_gallon: float | None
    total_cost: float | None
    missed_prior_fill: bool
    notes: str | None


@dataclass
class ParsedRepair:
    repaired_on: date
    cost: float
    description: str


def _num(value) -> float | None:
    return float(value) if isinstance(value, (int, float)) else None


def parse_workbook(xlsx_path: Path, report: ImportReport) -> tuple[list[ParsedFill], list[ParsedRepair]]:
    workbook = openpyxl.load_workbook(xlsx_path, data_only=True)

    fills: list[ParsedFill] = []
    sheet = workbook["MPG"]
    for row in sheet.iter_rows(min_row=2, values_only=True):
        raw_date, miles, gallons, mpg, cpg, cost = row[0], row[1], row[2], row[3], row[4], row[5]
        if not isinstance(raw_date, datetime):
            if any(v is not None for v in (miles, gallons, cpg)):
                report.skipped.append(f"MPG row without a date: {row[:6]!r}")
            continue  # formula drag-down junk carries no date

        filled_at = raw_date.date()
        notes: list[str] = []
        if filled_at in DATE_TYPO:
            corrected = DATE_TYPO[filled_at]
            notes.append(f"date corrected from {filled_at.isoformat()} (sheet typo)")
            report.corrected_dates.append(f"{filled_at.isoformat()} -> {corrected.isoformat()}")
            filled_at = corrected

        miles_n, gallons_n, cpg_n, cost_n = _num(miles), _num(gallons), _num(cpg), _num(cost)
        if cost_n == 0 and gallons_n is None and cpg_n is None:
            cost_n = None  # the sheet's drag-down $0, not a recorded price
        if miles_n is None and gallons_n is None:
            if _num(mpg) is not None:
                notes.append(f"dash computer reading; sheet recorded MPG {float(mpg):g} with no pump numbers")
                report.dash_readings += 1
            else:
                report.skipped.append(f"{filled_at.isoformat()}: empty entry (no miles, gallons, or MPG)")
                continue
        elif gallons_n is None:
            notes.append("gallons and price went unrecorded for this fill")
            report.flagged.append(f"{filled_at.isoformat()}: miles only ({miles_n:g} mi); gallons/price unrecorded")

        missed = filled_at in COMBINED_TANKS
        if missed:
            notes.append("two tanks logged as one after a missed entry; per-fill MPG not valid here")
            report.flagged.append(f"{filled_at.isoformat()}: combined tanks, missed_prior_fill=True")

        fills.append(
            ParsedFill(
                filled_at=filled_at,
                trip_miles=miles_n,
                gallons=gallons_n,
                price_per_gallon=cpg_n,
                total_cost=cost_n,
                missed_prior_fill=missed,
                notes="; ".join(notes) or None,
            )
        )

    repairs: list[ParsedRepair] = []
    sheet = workbook["Car_Repairs"]
    for row in sheet.iter_rows(min_row=2, values_only=True):
        raw_date, cost = row[0], row[1]
        if not isinstance(raw_date, datetime) or _num(cost) is None:
            continue  # the stray depreciation scratch cells carry no date
        parts = [str(part).strip() for part in row[2:5] if part]
        repairs.append(
            ParsedRepair(
                repaired_on=raw_date.date(),
                cost=float(cost),
                description=" · ".join(parts) if parts else "(unlabeled)",
            )
        )

    fills.sort(key=lambda f: f.filled_at)
    return fills, repairs


def vehicle_for(filled_at: date) -> str:
    if filled_at <= LEXUS_LAST_FILL:
        return LEXUS
    if filled_at >= CIVIC_FIRST_FILL:
        return CIVIC
    raise ValueError(f"fill on {filled_at.isoformat()} falls between the vehicles; decide by hand")


async def run_import(
    db: AsyncSession, fills: list[ParsedFill], repairs: list[ParsedRepair], report: ImportReport, replace: bool
) -> None:
    user = (
        await db.execute(select(User).where(User.username == OWNER_USERNAME))
    ).scalar_one_or_none()
    if user is None:
        user = User(username=OWNER_USERNAME, display_name=OWNER_DISPLAY)
        db.add(user)
        await db.flush()

    existing = (
        await db.execute(select(FillUp.id).where(FillUp.user_id == user.id).limit(1))
    ).scalar_one_or_none()
    if existing is not None:
        if not replace:
            raise SystemExit("Fill-ups already imported for this user; rerun with --replace")
        for model in (FillUp, Repair, Station, Vehicle):
            await db.execute(delete(model).where(model.user_id == user.id))
        await db.flush()

    vehicles: dict[str, Vehicle] = {}
    for name, since, until in (
        (LEXUS, None, LEXUS_LAST_FILL),
        (CIVIC, CIVIC_FIRST_FILL, None),
    ):
        vehicle = Vehicle(user_id=user.id, name=name, since=since, until=until)
        db.add(vehicle)
        vehicles[name] = vehicle
    await db.flush()

    for parsed in fills:
        db.add(
            FillUp(
                user_id=user.id,
                vehicle_id=vehicles[vehicle_for(parsed.filled_at)].id,
                filled_at=parsed.filled_at,
                trip_miles=parsed.trip_miles,
                gallons=parsed.gallons,
                price_per_gallon=parsed.price_per_gallon,
                total_cost=parsed.total_cost,
                is_full=True,  # Ted always fills to full
                missed_prior_fill=parsed.missed_prior_fill,
                notes=parsed.notes,
                source="import",
            )
        )
        report.fills += 1

    for parsed in repairs:
        db.add(
            Repair(
                user_id=user.id,
                vehicle_id=vehicles[LEXUS].id,
                repaired_on=parsed.repaired_on,
                cost=parsed.cost,
                description=parsed.description,
                work_share=REPAIR_WORK_SHARE,
            )
        )
        report.repairs += 1

    await db.commit()


async def import_if_empty() -> None:
    """Startup hook (AUTO_IMPORT=true): seed from the bundled workbook when the
    owner has no fill-ups yet. A populated database is left untouched."""
    xlsx_path = get_settings().workbook_path
    if not xlsx_path.exists():
        print(f"auto-import: workbook not found at {xlsx_path}; skipping")
        return

    async with get_sessionmaker()() as db:
        user = (
            await db.execute(select(User).where(User.username == OWNER_USERNAME))
        ).scalar_one_or_none()
        if user is not None:
            has_fills = (
                await db.execute(select(FillUp.id).where(FillUp.user_id == user.id).limit(1))
            ).scalar_one_or_none()
            if has_fills is not None:
                return
        report = ImportReport()
        fills, repairs = parse_workbook(xlsx_path, report)
        await run_import(db, fills, repairs, report, replace=False)
        report.print()


async def main_async(xlsx_path: Path, replace: bool) -> None:
    await create_tables()
    report = ImportReport()
    fills, repairs = parse_workbook(xlsx_path, report)
    async with get_sessionmaker()() as db:
        await run_import(db, fills, repairs, report, replace)
    report.print()


def main() -> None:
    parser = argparse.ArgumentParser(description="Import the founding fuel workbook")
    parser.add_argument("--xlsx", type=Path, default=REPO_ROOT / "data" / "raw" / "for car use.xlsx")
    parser.add_argument("--replace", action="store_true")
    args = parser.parse_args()
    asyncio.run(main_async(args.xlsx, args.replace))


if __name__ == "__main__":
    main()
