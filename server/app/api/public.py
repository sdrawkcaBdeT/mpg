from __future__ import annotations

import datetime as dt

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.database import get_db
from app.models import FillUp, Vehicle

router = APIRouter(tags=["public"])


class VehicleOut(BaseModel):
    id: int
    name: str
    since: dt.date | None
    until: dt.date | None


class FillOut(BaseModel):
    id: int
    vehicle_id: int
    date: dt.date
    time: dt.time | None
    trip_miles: float | None
    gallons: float | None
    price_per_gallon: float | None
    total_cost: float | None
    odometer: float | None
    is_full: bool
    missed_prior_fill: bool
    station: str | None
    station_lat: float | None
    station_lon: float | None
    notes: str | None
    source: str


@router.get("/vehicles", response_model=list[VehicleOut])
async def vehicles(db: AsyncSession = Depends(get_db)) -> list[VehicleOut]:
    rows = (await db.execute(select(Vehicle).order_by(Vehicle.id))).scalars().all()
    return [VehicleOut(id=v.id, name=v.name, since=v.since, until=v.until) for v in rows]


@router.get("/fills", response_model=list[FillOut])
async def fills(db: AsyncSession = Depends(get_db)) -> list[FillOut]:
    rows = (
        (
            await db.execute(
                select(FillUp)
                .options(selectinload(FillUp.station))
                .order_by(FillUp.filled_at, FillUp.id)
            )
        )
        .scalars()
        .all()
    )
    return [
        FillOut(
            id=f.id,
            vehicle_id=f.vehicle_id,
            date=f.filled_at,
            time=f.filled_time,
            trip_miles=f.trip_miles,
            gallons=f.gallons,
            price_per_gallon=f.price_per_gallon,
            total_cost=f.total_cost,
            odometer=f.odometer,
            is_full=f.is_full,
            missed_prior_fill=f.missed_prior_fill,
            station=f.station.name if f.station else None,
            station_lat=f.station.lat if f.station else None,
            station_lon=f.station.lon if f.station else None,
            notes=f.notes,
            source=f.source,
        )
        for f in rows
    ]
