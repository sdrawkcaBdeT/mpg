from __future__ import annotations

import datetime as dt

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, model_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import FillUp, Station, User, Vehicle
from app.security import require_owner

router = APIRouter(tags=["record"], dependencies=[Depends(require_owner)])

OWNER_USERNAME = "ted"


class FillIn(BaseModel):
    vehicle_id: int
    date: dt.date
    time: dt.time | None = None
    trip_miles: float | None = None
    gallons: float | None = None
    price_per_gallon: float | None = None
    total_cost: float | None = None
    odometer: float | None = None
    is_full: bool = True
    missed_prior_fill: bool = False
    station_name: str | None = None
    station_lat: float | None = None
    station_lon: float | None = None
    notes: str | None = None

    @model_validator(mode="after")
    def derive_money(self) -> "FillIn":
        """Any two of (gallons, price_per_gallon, total_cost) derive the third."""
        g, p, t = self.gallons, self.price_per_gallon, self.total_cost
        if g and p and t is None:
            self.total_cost = round(g * p, 2)
        elif g and t and p is None:
            self.price_per_gallon = round(t / g, 3)
        elif p and t and g is None:
            self.gallons = round(t / p, 3)
        return self


async def _owner(db: AsyncSession) -> User:
    user = (
        await db.execute(select(User).where(User.username == OWNER_USERNAME))
    ).scalar_one_or_none()
    if user is None:
        user = User(username=OWNER_USERNAME, display_name="Ted Janka")
        db.add(user)
        await db.flush()
    return user


async def _station(db: AsyncSession, user: User, payload: FillIn) -> Station | None:
    if not payload.station_name:
        return None
    name = payload.station_name.strip()
    if not name:
        return None
    station = (
        await db.execute(
            select(Station).where(Station.user_id == user.id, Station.name == name)
        )
    ).scalar_one_or_none()
    if station is None:
        station = Station(user_id=user.id, name=name)
        db.add(station)
        await db.flush()
    if payload.station_lat is not None:
        station.lat = payload.station_lat
    if payload.station_lon is not None:
        station.lon = payload.station_lon
    return station


def _apply(fill: FillUp, payload: FillIn, station: Station | None) -> None:
    fill.vehicle_id = payload.vehicle_id
    fill.filled_at = payload.date
    fill.filled_time = payload.time
    fill.trip_miles = payload.trip_miles
    fill.gallons = payload.gallons
    fill.price_per_gallon = payload.price_per_gallon
    fill.total_cost = payload.total_cost
    fill.odometer = payload.odometer
    fill.is_full = payload.is_full
    fill.missed_prior_fill = payload.missed_prior_fill
    fill.station_id = station.id if station else None
    fill.notes = payload.notes


@router.post("/fills", status_code=status.HTTP_201_CREATED)
async def create_fill(payload: FillIn, db: AsyncSession = Depends(get_db)) -> dict:
    user = await _owner(db)
    vehicle = (
        await db.execute(
            select(Vehicle).where(Vehicle.id == payload.vehicle_id, Vehicle.user_id == user.id)
        )
    ).scalar_one_or_none()
    if vehicle is None:
        raise HTTPException(status_code=404, detail="Unknown vehicle")

    station = await _station(db, user, payload)
    fill = FillUp(user_id=user.id, source="web")
    _apply(fill, payload, station)
    db.add(fill)
    await db.commit()
    return {"id": fill.id}


@router.put("/fills/{fill_id}")
async def update_fill(fill_id: int, payload: FillIn, db: AsyncSession = Depends(get_db)) -> dict:
    user = await _owner(db)
    fill = (
        await db.execute(
            select(FillUp).where(FillUp.id == fill_id, FillUp.user_id == user.id)
        )
    ).scalar_one_or_none()
    if fill is None:
        raise HTTPException(status_code=404, detail="Unknown fill-up")
    station = await _station(db, user, payload)
    _apply(fill, payload, station)
    await db.commit()
    return {"id": fill.id}


@router.delete("/fills/{fill_id}", status_code=status.HTTP_204_NO_CONTENT, response_class=Response)
async def delete_fill(fill_id: int, db: AsyncSession = Depends(get_db)) -> Response:
    user = await _owner(db)
    fill = (
        await db.execute(
            select(FillUp).where(FillUp.id == fill_id, FillUp.user_id == user.id)
        )
    ).scalar_one_or_none()
    if fill is None:
        raise HTTPException(status_code=404, detail="Unknown fill-up")
    await db.delete(fill)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
