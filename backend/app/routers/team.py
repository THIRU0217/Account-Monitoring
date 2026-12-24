import datetime as dt
from types import SimpleNamespace

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..core import day_bounds, f, invoice_totals, today
from ..db import get_db
from ..models import AuditLog, Expense, Invoice, Payment, Reminder, User
from ..security import admin_user

router = APIRouter(prefix="/api/admin", tags=["team"])


@router.get("/team-activity")
def team_activity(date_from: dt.date | None = Query(default=None, alias="from"), date_to: dt.date | None = Query(default=None, alias="to"),
                  db: Session = Depends(get_db), _: User = Depends(admin_user)):
    """What each person did in a date range. Defaults to this month. Admin only.

    Invoices count by bill date, payments and expenses by their own date, reminders by the day they were logged.
    Counts and sums are grouped in SQL; only the billed total reads the lines of the invoices in the range,
    because it must use the same invoice maths as the rest of the app.
    """
    end = date_to or today()
    start = date_from or end.replace(day=1)
    if end < start:
        raise HTTPException(400, "The end date is before the start date.")
    rows: dict[str, dict] = {}

    def row(name: str) -> dict:
        return rows.setdefault(name, {"username": name, "invoices": 0, "billed": 0.0, "payments": 0, "collected": 0.0, "expenses": 0, "expenseTotal": 0.0,
                                      "converted": 0, "reminders": 0})

    for name, n, amt in db.execute(select(Payment.created_by, func.count(), func.sum(Payment.amount)).where(Payment.date.between(start, end)).group_by(Payment.created_by)):
        r = row(name or ""); r["payments"], r["collected"] = n, f(amt)
    for name, n, amt in db.execute(select(Expense.created_by, func.count(), func.sum(Expense.amount)).where(Expense.date.between(start, end)).group_by(Expense.created_by)):
        r = row(name or ""); r["expenses"], r["expenseTotal"] = n, f(amt)
    for name, n in db.execute(select(Reminder.sent_by, func.count()).where(Reminder.date.between(start, end)).group_by(Reminder.sent_by)):
        row(name or "")["reminders"] = n
    lo, hi = day_bounds(start, end)
    for name, n in db.execute(select(AuditLog.username, func.count()).where(AuditLog.action == "invoice.convert", AuditLog.ts >= lo, AuditLog.ts < hi).group_by(AuditLog.username)):
        row(name)["converted"] = n
    for name, n in db.execute(select(Invoice.created_by, func.count()).where(Invoice.doc_type == "invoice", Invoice.date.between(start, end)).group_by(Invoice.created_by)):
        row(name or "")["invoices"] = n
    cols = select(Invoice.created_by, Invoice.mode, Invoice.lines, Invoice.discount, Invoice.gst, Invoice.bill_type).where(Invoice.doc_type == "invoice", Invoice.date.between(start, end))
    for name, mode, lines, discount, gst, bill_type in db.execute(cols):
        total = invoice_totals(SimpleNamespace(mode=mode, lines=lines or [], discount=discount, gst=gst, bill_type=bill_type, payments=[]))["total"]
        row(name or "")["billed"] += total

    users = {u.username: u for u in db.execute(select(User)).scalars()}
    last = dict(db.execute(select(AuditLog.username, func.max(AuditLog.ts)).group_by(AuditLog.username)).all())
    out = []
    for name in set(rows) | {n for n, u in users.items() if u.active}:  # everyone active, and anyone else (a disabled account, an imported name) who did something
        r, u = rows.get(name) or row(name), users.get(name)
        if u is None and not any(r[k] for k in ("invoices", "payments", "expenses", "converted", "reminders")):
            continue
        if u is not None and not u.active and not any(r[k] for k in ("invoices", "payments", "expenses", "converted", "reminders")):
            continue
        out.append({**r, "billed": round(r["billed"], 2), "collected": round(r["collected"], 2), "expenseTotal": round(r["expenseTotal"], 2),
                    "fullName": u.full_name if u else "", "role": u.role if u else "", "active": u.active if u else None,
                    "lastLogin": u.last_login.isoformat() if u and u.last_login else None, "lastActivity": last[name].isoformat() if name in last else None})
    out.sort(key=lambda r: (-r["billed"], r["username"].lower()))
    keys = ("invoices", "billed", "payments", "collected", "expenses", "expenseTotal", "converted", "reminders")
    return {"from": start.isoformat(), "to": end.isoformat(), "users": out, "totals": {k: round(sum(r[k] for r in out), 2) for k in keys}}
