"""Tenant-ready schema: every domain row carries user_id (family convention).

Single user in v1 (the keeper). MPG and cost-per-mile are always computed,
never stored. Trip miles and gallons are nullable because two 2016 rows are
dash-computer readings with no pump numbers; charts skip nulls naturally.
"""
from __future__ import annotations

from datetime import date, datetime, time, timezone

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    String,
    Text,
    Time,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(64), unique=True)
    display_name: Mapped[str] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Vehicle(Base):
    __tablename__ = "vehicles"
    __table_args__ = (UniqueConstraint("user_id", "name"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    name: Mapped[str] = mapped_column(String(120))
    since: Mapped[date | None] = mapped_column(Date)
    until: Mapped[date | None] = mapped_column(Date)
    notes: Mapped[str | None] = mapped_column(Text)

    fill_ups: Mapped[list[FillUp]] = relationship(back_populates="vehicle")


class Station(Base):
    __tablename__ = "stations"
    __table_args__ = (UniqueConstraint("user_id", "name"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    name: Mapped[str] = mapped_column(String(160))
    lat: Mapped[float | None] = mapped_column(Float)
    lon: Mapped[float | None] = mapped_column(Float)


class FillUp(Base):
    __tablename__ = "fill_ups"
    __table_args__ = (Index("ix_fill_ups_user_date", "user_id", "filled_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id"))
    filled_at: Mapped[date] = mapped_column(Date)
    filled_time: Mapped[time | None] = mapped_column(Time)
    trip_miles: Mapped[float | None] = mapped_column(Float)
    gallons: Mapped[float | None] = mapped_column(Float)
    price_per_gallon: Mapped[float | None] = mapped_column(Float)
    total_cost: Mapped[float | None] = mapped_column(Float)
    odometer: Mapped[float | None] = mapped_column(Float)
    is_full: Mapped[bool] = mapped_column(Boolean, default=True)
    missed_prior_fill: Mapped[bool] = mapped_column(Boolean, default=False)
    station_id: Mapped[int | None] = mapped_column(ForeignKey("stations.id"))
    notes: Mapped[str | None] = mapped_column(Text)
    source: Mapped[str] = mapped_column(String(16), default="web")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    vehicle: Mapped[Vehicle] = relationship(back_populates="fill_ups")
    station: Mapped[Station | None] = relationship()


class Repair(Base):
    __tablename__ = "repairs"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id"))
    repaired_on: Mapped[date] = mapped_column(Date)
    cost: Mapped[float] = mapped_column(Float)
    description: Mapped[str] = mapped_column(Text)
    work_share: Mapped[float | None] = mapped_column(Float)
