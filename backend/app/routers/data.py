import datetime as dt
import re
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session, selectinload

from .. import core
from ..core import (SETTING_KEYS, ColumnError, audit, clean_extra, clean_template, layout_of, counter_value, f, get_settings, invoice_totals, iso, next_number,
                    seed_defaults, ser_expense, ser_invoice, ser_target, ser_user, today, touch)
from ..db import get_db
from ..models import (AppSetting, AuditLog, Counter, Expense, Invoice, Payment, PriceItem, Reminder, Target, User)
from ..security import admin_user, current_user

router = APIRouter(prefix="/api", tags=["data"])


def _num(v):
    if v in ("", None):
        return 0.0
    return v


def _money(v):
    """Typed boxes: '1,500', '₹1500', '18%', ' 12 ' are numbers; '' is 0; real text is left alone so it is refused with a clear message."""
    if isinstance(v, str):
        t = v.replace("₹", "").replace(",", "").replace("%", "").strip()
        if t == "":
            return 0.0
        try:
            return float(t) if re.fullmatch(r"[+-]?(\d+\.?\d*|\.\d+)", t) else v
        except ValueError:
            return v
    return _num(v)


def _num_text(v):
    """Typed boxes: '1,200', '₹ 500', '120 sq.ft' become numbers; text such as 'Nil' or 'NA' becomes 0."""
    if isinstance(v, str):
        m = re.search(r"\d[\d,]*\.?\d*|\.\d+", v.replace("₹", ""))
        return float(m.group().replace(",", "")) if m else 0.0
    return _num(v)


class LineIn(BaseModel):
    desc: str = ""
    pdesc: str = ""
    size: str = ""
    h: float = Field(default=0, ge=0, le=10_000)
    w: float = Field(default=0, ge=0, le=10_000)
    qty: float = Field(default=0, ge=0, le=1_000_000)
    rate: float = Field(default=0, ge=0, le=100_000_000)
    area: float = Field(default=0, ge=0)  # total sq.ft of an item-mode line; shown on the bill, not priced
    extra: dict[str, str] = {}  # values of the client's extra columns, by column key
    _n = field_validator("h", "w", "qty", "rate", mode="before")(_money)
    _a = field_validator("area", mode="before")(_num_text)  # shown on the bill, never priced, so be forgiving
    _x = field_validator("extra", mode="before")(lambda v: {} if not isinstance(v, dict) else {str(k): "" if x is None else str(x) for k, x in list(v.items())[:20]})


class InvoiceIn(BaseModel):
    docType: Literal["invoice", "proforma"] = "invoice"
    billType: Literal["gst", "nongst"] = "gst"
    mode: Literal["factory", "interior", "sqft", "item"] = "sqft"  # the screen always sends factory or interior
    date: dt.date | None = None
    customer: str = Field(min_length=1, max_length=200)
    address: str = ""
    phone: str = ""
    gstin: str = ""
    gst: float = Field(default=0, ge=0, le=100)
    discount: float = Field(default=0, ge=0, le=1_000_000_000)
    offer: float | None = Field(default=None, ge=0, le=100)  # percent; replaces discount when given
    advance: float = Field(default=0, ge=0, le=1_000_000_000)
    advanceMode: str = Field(default="", max_length=30)
    advanceRef: str = Field(default="", max_length=60)
    lines: list[LineIn] = Field(min_length=1, max_length=200)
    _n = field_validator("gst", "discount", "advance", mode="before")(_money)
    _o = field_validator("offer", mode="before")(lambda v: None if isinstance(v, str) and not v.strip() else _money(v))
    _c = field_validator("customer", mode="before")(lambda v: v.strip() if isinstance(v, str) else v)

    @field_validator("date")
    @classmethod
    def _date_ok(cls, v):
        if v is not None and (v > today() + dt.timedelta(days=90) or v < dt.date(2000, 1, 1)):
            raise ValueError("date must be within the next 90 days and not before the year 2000")
        return v


class InvoicePatch(BaseModel):
    phone: str | None = None
    address: str | None = None
    gstin: str | None = None
    customer: str | None = Field(default=None, min_length=1, max_length=200)


class PaymentIn(BaseModel):
    amount: float = Field(gt=0)
    date: dt.date | None = None
    mode: str = Field(default="", max_length=30)
    ref: str = Field(default="", max_length=60)


class ExpenseIn(BaseModel):
    date: dt.date
    cat: str = Field(min_length=1, max_length=80)
    desc: str = ""
    amount: float = Field(gt=0)


class TargetIn(BaseModel):
    type: str = "custom"
    start: dt.date
    end: dt.date
    revenue: float = 0
    profit: float = 0


class PriceRow(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    rate: float = Field(ge=0)


class CountersIn(BaseModel):
    nextNo: int | None = Field(default=None, ge=1)
    nextProNo: int | None = Field(default=None, ge=1)


# ---------------------------------------------------------------- bootstrap / version
def _prices(db: Session, kind: str):
    rows = db.execute(select(PriceItem).where(PriceItem.kind == kind).order_by(PriceItem.position, PriceItem.id)).scalars()
    return [{"name": r.name, "rate": f(r.rate)} for r in rows]


@router.get("/version")
def version(db: Session = Depends(get_db), _: User = Depends(current_user)):
    return {"version": counter_value(db, "version")}


@router.get("/bootstrap")
def bootstrap(db: Session = Depends(get_db), user: User = Depends(current_user)):
    invs = db.execute(select(Invoice).options(selectinload(Invoice.payments), selectinload(Invoice.reminders))
                      .order_by(Invoice.date.desc(), Invoice.id.desc())).scalars().all()
    return {
        "version": counter_value(db, "version"),
        "user": ser_user(user),
        "settings": {k: v for k, v in get_settings(db).items() if k != "partners" or user.role == "admin"},  # profit shares are for the admin only
        "invoices": [ser_invoice(i) for i in invs],
        "expenses": [ser_expense(e) for e in db.execute(select(Expense).order_by(Expense.date.desc(), Expense.id.desc())).scalars()],
        "targets": [ser_target(t) for t in db.execute(select(Target).order_by(Target.start)).scalars()],
        "items": _prices(db, "item"), "jobs": _prices(db, "job"),
        "nextNo": counter_value(db, "invoice"), "nextProNo": counter_value(db, "proforma"),
    }


# ---------------------------------------------------------------- invoices
def _get_invoice(db: Session, no: str) -> Invoice:
    inv = db.execute(select(Invoice).where(Invoice.no == no).options(selectinload(Invoice.payments), selectinload(Invoice.reminders))).scalar_one_or_none()
    if not inv:
        raise HTTPException(404, "Invoice not found.")
    return inv


def _new_no(db: Session, counter: str, prefix: str) -> str:
    while True:
        no = f"{prefix}{next_number(db, counter):04d}"
        if not db.execute(select(Invoice.id).where(Invoice.no == no)).first():
            return no


@router.post("/invoices", status_code=201)
def create_invoice(body: InvoiceIn, db: Session = Depends(get_db), user: User = Depends(current_user)):
    lines = [l.model_dump() for l in body.lines]
    mode = body.mode
    for n, l in enumerate(lines, 1):  # never drop a half-filled line without saying so
        if mode == "factory" and l["rate"] > 0 and l["desc"].strip() and l["area"] <= 0:
            raise HTTPException(400, f"Line {n} needs the Sq.ft.")
        if mode == "interior" and bool(l["h"]) != bool(l["w"]):
            raise HTTPException(400, f"Line {n} needs both Height and Width.")
    lines = [l for l in lines if core.line_amount(l, mode) > 0]
    if not lines:
        raise HTTPException(400, "Add at least one line with an amount.")
    for n, l in enumerate(lines, 1):
        if not l["desc"].strip():
            raise HTTPException(400, f"Line {n} has an amount but no description.")
    s = get_settings(db)
    try:
        for l in lines:
            extra = clean_extra(l.pop("extra", {}), s["customColumns"])
            if extra:
                l["extra"] = extra
    except ValueError as e:
        raise HTTPException(400, str(e))
    pro = body.docType == "proforma"
    inv = Invoice(
        no=_new_no(db, "proforma" if pro else "invoice", s["proPrefix"] if pro else s["prefix"]),
        doc_type=body.docType, bill_type=body.billType, date=body.date or today(), customer=body.customer.strip(),
        address=body.address.strip(), phone=body.phone.strip(), gstin=body.gstin.strip().upper(), mode=mode,
        gst=0 if body.billType == "nongst" else body.gst, discount=max(0.0, body.discount), lines=lines, created_by=user.username, layout=layout_of(s))
    if body.offer is not None:
        inv.discount = round(invoice_totals(inv)["subtotal"] * body.offer / 100, 2)
    total = invoice_totals(inv)["total"]
    if body.advance > total + 0.01:
        raise HTTPException(400, f"The advance (₹{body.advance:,.2f}) is more than the bill total (₹{total:,.2f}).")
    adv = min(body.advance, total)
    if adv > 0:
        inv.payments.append(Payment(date=inv.date, amount=round(adv, 2), created_by=user.username, mode=body.advanceMode.strip(), ref=body.advanceRef.strip()))
    db.add(inv)
    audit(db, user, "invoice.create", inv.no, f"{inv.customer} total {total:.2f}")
    touch(db)
    db.commit()
    return ser_invoice(_get_invoice(db, inv.no))


@router.patch("/invoices/{no:path}")
def patch_invoice(no: str, body: InvoicePatch, db: Session = Depends(get_db), user: User = Depends(current_user)):
    inv = _get_invoice(db, no)
    changes = []
    for k, v in body.model_dump(exclude_none=True).items():
        v, old = v.strip(), getattr(inv, k) or ""
        if v != old:
            changes.append(f"{k}: '{old[:80]}' -> '{v[:80]}'")
            setattr(inv, k, v)
    if changes:
        audit(db, user, "invoice.patch", inv.no, "; ".join(changes))
    touch(db)
    db.commit()
    return ser_invoice(inv)


# This must stay above delete_invoice: that route's {no:path} would also match ".../payments/5" and delete the whole invoice.
@router.delete("/invoices/{no:path}/payments/{payment_id:int}")
def void_payment(no: str, payment_id: int, db: Session = Depends(get_db), admin: User = Depends(admin_user)):
    """Removes a wrongly recorded payment (admin only). The invoice's paid amount, balance and status follow from what is left."""
    inv = _get_invoice(db, no)
    p = next((x for x in inv.payments if x.id == payment_id), None)
    if not p:
        raise HTTPException(404, "Payment not found on this invoice.")
    audit(db, admin, "payment.void", no, f"{f(p.amount):.2f} on {iso(p.date)}, recorded by {p.created_by or 'unknown'}" + (f", {p.mode}" if p.mode else ""))
    inv.payments.remove(p)  # delete-orphan removes the row
    touch(db)
    db.commit()
    return ser_invoice(_get_invoice(db, no))


@router.delete("/invoices/{no:path}")
def delete_invoice(no: str, db: Session = Depends(get_db), admin: User = Depends(admin_user)):
    inv = _get_invoice(db, no)
    audit(db, admin, "invoice.delete", no, f"{inv.customer} total {invoice_totals(inv)['total']:.2f}")
    db.delete(inv)
    touch(db)
    db.commit()
    return {"ok": True}


@router.post("/invoices/{no:path}/payments")
def add_payment(no: str, body: PaymentIn, db: Session = Depends(get_db), user: User = Depends(current_user)):
    inv = _get_invoice(db, no)
    t = invoice_totals(inv)
    if body.amount > t["balance"] + 0.5:
        raise HTTPException(400, f"Amount is more than the balance due ({t['balance']:.2f}).")
    inv.payments.append(Payment(date=body.date or today(), amount=round(body.amount, 2), created_by=user.username, mode=body.mode.strip(), ref=body.ref.strip()))
    audit(db, user, "payment.add", no, f"{body.amount:.2f}")
    touch(db)
    db.commit()
    return ser_invoice(_get_invoice(db, no))


@router.post("/invoices/{no:path}/convert")
def convert(no: str, db: Session = Depends(get_db), user: User = Depends(current_user)):
    inv = _get_invoice(db, no)
    if inv.doc_type != "proforma":
        raise HTTPException(400, "Only a proforma can be converted.")
    old_no, old_date = inv.no, inv.date
    s = get_settings(db)
    inv.no, inv.doc_type, inv.date = _new_no(db, "invoice", s["prefix"]), "invoice", today()
    inv.proforma_no, inv.proforma_date = old_no, old_date
    audit(db, user, "invoice.convert", inv.no, f"from {old_no}")
    touch(db)
    db.commit()
    return ser_invoice(_get_invoice(db, inv.no))


@router.post("/invoices/{no:path}/reminders")
def log_reminder(no: str, db: Session = Depends(get_db), user: User = Depends(current_user)):
    inv = _get_invoice(db, no)
    inv.reminders.append(Reminder(date=today(), sent_by=user.username))
    audit(db, user, "reminder.send", no, inv.customer)
    touch(db)
    db.commit()
    return ser_invoice(_get_invoice(db, no))


# ---------------------------------------------------------------- expenses
@router.post("/expenses", status_code=201)
def add_expense(body: ExpenseIn, db: Session = Depends(get_db), user: User = Depends(current_user)):
    e = Expense(date=body.date, cat=body.cat, desc=body.desc.strip(), amount=round(body.amount, 2), created_by=user.username)
    db.add(e)
    audit(db, user, "expense.add", body.cat, f"{body.amount:.2f}")
    touch(db)
    db.commit()
    return ser_expense(e)


@router.delete("/expenses/{eid}")
def delete_expense(eid: int, db: Session = Depends(get_db), admin: User = Depends(admin_user)):
    e = db.get(Expense, eid)
    if not e:
        raise HTTPException(404, "Expense not found.")
    audit(db, admin, "expense.delete", e.cat, f"{f(e.amount):.2f}")
    db.delete(e)
    touch(db)
    db.commit()
    return {"ok": True}


# ---------------------------------------------------------------- targets (admin only)
@router.put("/targets")
def put_target(body: TargetIn, db: Session = Depends(get_db), admin: User = Depends(admin_user)):
    if body.end < body.start:
        raise HTTPException(400, "End date is before the start date.")
    t = db.execute(select(Target).where(Target.start == body.start, Target.end == body.end)).scalar_one_or_none()
    if body.revenue <= 0:
        if t:
            db.delete(t)
            audit(db, admin, "target.remove", f"{body.start}..{body.end}")
        touch(db)
        db.commit()
        return None
    if t is None:
        t = Target(start=body.start, end=body.end)
        db.add(t)
    t.type, t.revenue, t.profit = body.type, body.revenue, max(0.0, body.profit)
    audit(db, admin, "target.set", f"{body.start}..{body.end}", f"revenue {body.revenue:.0f} profit {body.profit:.0f}")
    touch(db)
    db.commit()
    return ser_target(t)


@router.delete("/targets/{tid}")
def delete_target(tid: int, db: Session = Depends(get_db), admin: User = Depends(admin_user)):
    t = db.get(Target, tid)
    if t:
        db.delete(t)
        audit(db, admin, "target.delete", str(tid))
        touch(db)
        db.commit()
    return {"ok": True}


# ---------------------------------------------------------------- price list & settings (admin only)
def _replace_prices(db: Session, kind: str, rows: list[PriceRow]):
    db.execute(delete(PriceItem).where(PriceItem.kind == kind))
    for pos, r in enumerate(rows):
        db.add(PriceItem(kind=kind, name=r.name.strip(), rate=r.rate, position=pos))


@router.put("/items")
def put_items(rows: list[PriceRow], db: Session = Depends(get_db), admin: User = Depends(admin_user)):
    _replace_prices(db, "item", rows)
    audit(db, admin, "prices.items", detail=f"{len(rows)} rows")
    touch(db)
    db.commit()
    return _prices(db, "item")


@router.put("/jobs")
def put_jobs(rows: list[PriceRow], db: Session = Depends(get_db), admin: User = Depends(admin_user)):
    _replace_prices(db, "job", rows)
    audit(db, admin, "prices.jobs", detail=f"{len(rows)} rows")
    touch(db)
    db.commit()
    return _prices(db, "job")


@router.patch("/settings")
def patch_settings(patch: dict, db: Session = Depends(get_db), admin: User = Depends(admin_user)):
    clean = {k: v for k, v in patch.items() if k in SETTING_KEYS}
    try:
        clean.update(clean_template(clean, get_settings(db)))
        if "partners" in clean:
            clean["partners"] = core.clean_partners(clean["partners"])
    except ColumnError as e:
        raise HTTPException(400, str(e))
    if "logo" in clean and clean["logo"] and (not isinstance(clean["logo"], str) or len(clean["logo"]) > 600_000):
        raise HTTPException(400, "Logo image is too large.")
    row = db.get(AppSetting, 1)
    if not row:
        row = AppSetting(id=1, data={})
        db.add(row)
    row.data = {**(row.data or {}), **clean}
    audit(db, admin, "settings.update", detail=", ".join(k for k in clean if k != "logo") + (" logo" if "logo" in clean else ""))
    touch(db)
    db.commit()
    return get_settings(db)


@router.put("/counters")
def put_counters(body: CountersIn, db: Session = Depends(get_db), admin: User = Depends(admin_user)):
    for name, val in (("invoice", body.nextNo), ("proforma", body.nextProNo)):
        if val:
            c = db.get(Counter, name)
            c.value = val
    audit(db, admin, "counters.set", detail=f"{body.nextNo} {body.nextProNo}")
    touch(db)
    db.commit()
    return {"nextNo": counter_value(db, "invoice"), "nextProNo": counter_value(db, "proforma")}


# ---------------------------------------------------------------- backup / restore / reset (admin only)
@router.get("/backup")
def backup(db: Session = Depends(get_db), admin: User = Depends(admin_user)):
    data = bootstrap(db, admin)
    data.pop("user"), data.pop("version")
    for i in data["invoices"]:
        i["payments"] = [{"date": p["date"], "amount": p["amount"], "mode": p["mode"], "ref": p["ref"], "createdBy": p["createdBy"]} for p in i["payments"]]
    audit(db, admin, "backup.download")
    db.commit()
    return Response(content=__import__("json").dumps(data, ensure_ascii=False), media_type="application/json",
                    headers={"Content-Disposition": f'attachment; filename="mas-accounts-backup-{today()}.json"'})


class RestoreIn(BaseModel):
    invoices: list[dict]
    expenses: list[dict] = []
    targets: list[dict] = []
    items: list[dict] | None = None
    jobs: list[dict] | None = None
    settings: dict | None = None
    nextNo: int | None = None
    nextProNo: int | None = None


def _d(v):
    return dt.date.fromisoformat(str(v)[:10])


def _by(v, admin: User) -> str:
    """The person stored in a backup; old backups have none, so the admin restoring it is used."""
    return str(v or "").strip()[:60] or admin.username


@router.post("/backup/restore")
def restore(body: RestoreIn, db: Session = Depends(get_db), admin: User = Depends(admin_user)):
    """Replaces all invoices, expenses and targets. Also accepts the backup file from the old single-file app."""
    try:
        db.execute(delete(Invoice)); db.execute(delete(Expense)); db.execute(delete(Target))
        seen, n_inv = set(), 0
        for r in body.invoices:
            no = str(r.get("no", "")).strip()
            if not no or no in seen:
                continue
            seen.add(no)
            inv = Invoice(no=no, doc_type="proforma" if r.get("docType") == "proforma" else "invoice",
                          bill_type="nongst" if (r.get("billType") == "nongst" or f(r.get("gst")) == 0) else "gst",
                          date=_d(r["date"]), customer=str(r.get("customer", "")).strip() or "Customer", address=str(r.get("address", "")),
                          phone=str(r.get("phone", "")), gstin=str(r.get("gstin", "")), mode=r.get("mode") if r.get("mode") in ("factory", "interior", "item") else "sqft",
                          gst=f(r.get("gst")), discount=f(r.get("discount")), lines=r.get("lines") or [],
                          proforma_no=r.get("proformaNo"), proforma_date=_d(r["proformaDate"]) if r.get("proformaDate") else None, created_by=_by(r.get("createdBy"), admin),
                          layout=r.get("layout") if isinstance(r.get("layout"), dict) else None)
            for p in r.get("payments") or []:
                inv.payments.append(Payment(date=_d(p["date"]), amount=f(p["amount"]), created_by=_by(p.get("createdBy"), admin), mode=str(p.get("mode") or "")[:30], ref=str(p.get("ref") or "")[:60]))
            for m in r.get("reminders") or []:
                inv.reminders.append(Reminder(date=_d(m["date"]), sent_by=_by(m.get("sentBy"), admin)))
            db.add(inv)
            n_inv += 1
        for e in body.expenses:
            db.add(Expense(date=_d(e["date"]), cat=str(e.get("cat", "Other"))[:80], desc=str(e.get("desc", ""))[:300], amount=f(e.get("amount")), created_by=_by(e.get("createdBy"), admin)))
        seen_t = set()
        for t in body.targets:
            k = (str(t["start"])[:10], str(t["end"])[:10])
            if k in seen_t or f(t.get("revenue")) <= 0:
                continue
            seen_t.add(k)
            db.add(Target(type=t.get("type", "custom"), start=_d(k[0]), end=_d(k[1]), revenue=f(t["revenue"]), profit=f(t.get("profit"))))
        for kind, rows in (("item", body.items), ("job", body.jobs)):
            if rows is not None:
                _replace_prices(db, kind, [PriceRow(name=str(x["name"]), rate=f(x.get("rate"))) for x in rows if x.get("name")])
        if body.settings:
            row = db.get(AppSetting, 1)
            wanted = {k: v for k, v in body.settings.items() if k in SETTING_KEYS}
            if "partners" in wanted:
                try:
                    wanted["partners"] = core.clean_partners(wanted["partners"])
                except ColumnError:
                    wanted.pop("partners")
            for k in ("customColumns", "hiddenColumns", "columnOrder", "paymentModes", "terms"):  # a damaged template setting in a backup is skipped
                try:
                    wanted.update(clean_template({k: wanted[k]} if k in wanted else {}, {**get_settings(db), **{x: wanted[x] for x in ("customColumns", "hiddenColumns", "columnOrder") if x in wanted}}))
                except ColumnError:
                    wanted.pop(k, None)
            row.data = {**(row.data or {}), **wanted}
        db.flush()
        mx = lambda pro: max([int("".join(c for c in n if c.isdigit()) or 0) for n, p in [(i.no, i.doc_type) for i in db.execute(select(Invoice)).scalars()] if (p == "proforma") == pro] + [0])
        db.get(Counter, "invoice").value = max(body.nextNo or 1, mx(False) + 1)
        db.get(Counter, "proforma").value = max(body.nextProNo or 1, mx(True) + 1)
        audit(db, admin, "backup.restore", detail=f"{n_inv} invoices")
        touch(db)
        db.commit()
    except HTTPException:
        raise
    except Exception as exc:  # bad file: roll back everything so no data is lost
        db.rollback()
        raise HTTPException(400, f"That backup could not be read ({type(exc).__name__}). Nothing was changed.")
    return {"ok": True, "invoices": n_inv}


@router.post("/admin/clear")
def clear_all(db: Session = Depends(get_db), admin: User = Depends(admin_user)):
    db.execute(delete(Invoice)); db.execute(delete(Expense)); db.execute(delete(Target))
    db.get(Counter, "invoice").value = 1
    db.get(Counter, "proforma").value = 1
    audit(db, admin, "data.clear")
    touch(db)
    db.commit()
    return {"ok": True}


class ClearRangeIn(BaseModel):
    start: dt.date
    end: dt.date
    invoices: bool = True   # invoices and proformas dated in the range, with their payments and reminders
    expenses: bool = True   # expenses dated in the range
    targets: bool = False   # targets that start and end inside the range
    dryRun: bool = True     # true: only report what would be removed


@router.post("/admin/clear-range")
def clear_range(body: ClearRangeIn, db: Session = Depends(get_db), admin: User = Depends(admin_user)):
    """Removes data between two dates (admin only). The default only reports what would go, so nothing is deleted by accident.
    Invoice numbers are not reused: the counters are left alone."""
    if body.end < body.start:
        raise HTTPException(400, "The end date is before the start date.")
    if not (body.invoices or body.expenses or body.targets):
        raise HTTPException(400, "Choose what to clear: invoices, expenses or targets.")
    out = {"invoices": 0, "proformas": 0, "billed": 0.0, "payments": 0, "paid": 0.0, "reminders": 0, "expenses": 0, "expenseTotal": 0.0, "targets": 0, "sample": []}
    if body.invoices:
        invs = db.execute(select(Invoice).options(selectinload(Invoice.payments), selectinload(Invoice.reminders))
                          .where(Invoice.date.between(body.start, body.end)).order_by(Invoice.date, Invoice.id)).scalars().all()
        for i in invs:
            t = invoice_totals(i)
            out["proformas" if i.doc_type == "proforma" else "invoices"] += 1
            out["billed"] += t["total"] if i.doc_type == "invoice" else 0
            out["payments"] += len(i.payments); out["paid"] += sum(f(p.amount) for p in i.payments); out["reminders"] += len(i.reminders)
            if len(out["sample"]) < 8:
                out["sample"].append({"no": i.no, "date": iso(i.date), "customer": i.customer, "total": round(t["total"], 2)})
    if body.expenses:
        n, amt = db.execute(select(func.count(), func.sum(Expense.amount)).where(Expense.date.between(body.start, body.end))).one()
        out["expenses"], out["expenseTotal"] = n, f(amt)
    if body.targets:
        out["targets"] = db.execute(select(func.count()).select_from(Target).where(Target.start >= body.start, Target.end <= body.end)).scalar_one()
    for k in ("billed", "paid", "expenseTotal"):
        out[k] = round(out[k], 2)
    out["dryRun"] = body.dryRun
    if body.dryRun:
        return out
    if body.invoices:
        db.execute(delete(Invoice).where(Invoice.date.between(body.start, body.end)))
    if body.expenses:
        db.execute(delete(Expense).where(Expense.date.between(body.start, body.end)))
    if body.targets:
        db.execute(delete(Target).where(Target.start >= body.start, Target.end <= body.end))
    audit(db, admin, "data.clear_range", f"{body.start}..{body.end}",
          f"{out['invoices']} invoices, {out['proformas']} proformas, {out['payments']} payments ({out['paid']:.2f}), {out['expenses']} expenses ({out['expenseTotal']:.2f}), {out['targets']} targets")
    touch(db)
    db.commit()
    return out


@router.get("/audit")
def audit_log(user: str = "", action: str = "", date_from: dt.date | None = Query(default=None, alias="from"), date_to: dt.date | None = Query(default=None, alias="to"),
              offset: int = Query(default=0, ge=0), limit: int = Query(default=50, ge=1), db: Session = Depends(get_db), _: User = Depends(admin_user)):
    """The activity log, newest first. Filters are optional; returns one page plus the total, and the action names for the filter list."""
    limit = min(limit, 200)
    cond = []
    if user.strip():
        cond.append(AuditLog.username == user.strip())
    if action.strip():
        cond.append(AuditLog.action == action.strip())
    lo, hi = core.day_bounds(date_from, date_to)
    if lo:
        cond.append(AuditLog.ts >= lo)
    if hi:
        cond.append(AuditLog.ts < hi)
    total = db.execute(select(func.count()).select_from(AuditLog).where(*cond)).scalar_one()
    rows = db.execute(select(AuditLog).where(*cond).order_by(AuditLog.ts.desc(), AuditLog.id.desc()).offset(offset).limit(limit)).scalars()
    return {"items": [{"ts": r.ts.isoformat(), "user": r.username, "action": r.action, "ref": r.ref, "detail": r.detail} for r in rows], "total": total,
            "actions": sorted(db.execute(select(AuditLog.action).distinct()).scalars())}
