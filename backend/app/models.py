import datetime as dt
from datetime import datetime, timezone
from sqlalchemy import (JSON, BigInteger, Boolean, Date, DateTime, ForeignKey, Index, Integer,
                        Numeric, String, Text, UniqueConstraint)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship
from .db import Base

Json = JSON().with_variant(JSONB(), "postgresql")
Money = Numeric(14, 2)
PK = BigInteger().with_variant(Integer, "sqlite")  # SQLite only autoincrements INTEGER PKs


def now():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(PK, primary_key=True)
    username: Mapped[str] = mapped_column(String(60), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(120), default="")
    password_hash: Mapped[str] = mapped_column(String(100))
    role: Mapped[str] = mapped_column(String(10), default="staff")  # 'admin' | 'staff'
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    must_change: Mapped[bool] = mapped_column(Boolean, default=False)
    token_version: Mapped[int] = mapped_column(Integer, default=0, server_default="0")  # raised to end every older login token
    last_login: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    dashboard: Mapped[dict | None] = mapped_column(Json, nullable=True)  # this person's own dashboard layout: hidden sections and added charts
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class AppSetting(Base):
    """Single row (id=1): business details, templates, logo."""
    __tablename__ = "app_settings"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    data: Mapped[dict] = mapped_column(Json, default=dict)


class Counter(Base):
    """Row-locked counters: invoice and proforma numbers, plus a data version used for cheap change polling."""
    __tablename__ = "counters"
    name: Mapped[str] = mapped_column(String(30), primary_key=True)
    value: Mapped[int] = mapped_column(BigInteger, default=1)


class Invoice(Base):
    __tablename__ = "invoices"
    id: Mapped[int] = mapped_column(PK, primary_key=True)
    no: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    doc_type: Mapped[str] = mapped_column(String(10), default="invoice")  # invoice | proforma
    bill_type: Mapped[str] = mapped_column(String(10), default="gst")  # gst | nongst
    date: Mapped[dt.date] = mapped_column(Date, index=True)
    customer: Mapped[str] = mapped_column(String(200), index=True)
    address: Mapped[str] = mapped_column(Text, default="")
    phone: Mapped[str] = mapped_column(String(30), default="")
    gstin: Mapped[str] = mapped_column(String(20), default="")
    mode: Mapped[str] = mapped_column(String(10), default="sqft")  # sqft | item
    gst: Mapped[float] = mapped_column(Numeric(6, 2), default=0)
    discount: Mapped[float] = mapped_column(Money, default=0)
    lines: Mapped[list] = mapped_column(Json, default=list)
    proforma_no: Mapped[str | None] = mapped_column(String(40), nullable=True)
    proforma_date: Mapped[dt.date | None] = mapped_column(Date, nullable=True)
    # the extra columns and hidden columns this bill was made with, so a later change to the columns never alters it
    layout: Mapped[dict | None] = mapped_column(Json, nullable=True)
    created_by: Mapped[str] = mapped_column(String(60), default="", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)

    payments: Mapped[list["Payment"]] = relationship(back_populates="invoice", cascade="all, delete-orphan", order_by="Payment.id")
    reminders: Mapped[list["Reminder"]] = relationship(back_populates="invoice", cascade="all, delete-orphan", order_by="Reminder.id")
    __table_args__ = (Index("ix_invoices_doc_date", "doc_type", "date"),)


class Payment(Base):
    __tablename__ = "payments"
    id: Mapped[int] = mapped_column(PK, primary_key=True)
    invoice_id: Mapped[int] = mapped_column(ForeignKey("invoices.id", ondelete="CASCADE"), index=True)
    date: Mapped[dt.date] = mapped_column(Date, index=True)
    amount: Mapped[float] = mapped_column(Money)
    created_by: Mapped[str] = mapped_column(String(60), default="", index=True)
    mode: Mapped[str] = mapped_column(String(30), default="")  # Cash, GPay, PhonePe, UPI, Net banking ...
    ref: Mapped[str] = mapped_column(String(60), default="")  # transaction or cheque number
    invoice: Mapped[Invoice] = relationship(back_populates="payments")


class Reminder(Base):
    __tablename__ = "reminders"
    id: Mapped[int] = mapped_column(PK, primary_key=True)
    invoice_id: Mapped[int] = mapped_column(ForeignKey("invoices.id", ondelete="CASCADE"), index=True)
    date: Mapped[dt.date] = mapped_column(Date)
    sent_by: Mapped[str] = mapped_column(String(60), default="")
    invoice: Mapped[Invoice] = relationship(back_populates="reminders")


class Expense(Base):
    __tablename__ = "expenses"
    id: Mapped[int] = mapped_column(PK, primary_key=True)
    date: Mapped[dt.date] = mapped_column(Date, index=True)
    cat: Mapped[str] = mapped_column(String(80))
    desc: Mapped[str] = mapped_column(String(300), default="")
    amount: Mapped[float] = mapped_column(Money)
    created_by: Mapped[str] = mapped_column(String(60), default="", index=True)


class PriceItem(Base):
    __tablename__ = "price_items"
    id: Mapped[int] = mapped_column(PK, primary_key=True)
    kind: Mapped[str] = mapped_column(String(5), index=True)  # 'item' (per sq.ft) | 'job' (fixed)
    name: Mapped[str] = mapped_column(String(200))
    rate: Mapped[float] = mapped_column(Money)
    position: Mapped[int] = mapped_column(Integer, default=0)


class Target(Base):
    __tablename__ = "targets"
    id: Mapped[int] = mapped_column(PK, primary_key=True)
    type: Mapped[str] = mapped_column(String(10), default="custom")
    start: Mapped[dt.date] = mapped_column(Date)
    end: Mapped[dt.date] = mapped_column(Date)
    revenue: Mapped[float] = mapped_column(Money, default=0)
    profit: Mapped[float] = mapped_column(Money, default=0)
    __table_args__ = (UniqueConstraint("start", "end", name="uq_target_range"),)


class AuditLog(Base):
    """Who did what. Written for every change that touches money or settings."""
    __tablename__ = "audit_log"
    id: Mapped[int] = mapped_column(PK, primary_key=True)
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    username: Mapped[str] = mapped_column(String(60))
    action: Mapped[str] = mapped_column(String(40))
    ref: Mapped[str] = mapped_column(String(80), default="")
    detail: Mapped[str] = mapped_column(Text, default="")
    __table_args__ = (Index("ix_audit_user_ts", "username", "ts"), Index("ix_audit_action_ts", "action", "ts"))
