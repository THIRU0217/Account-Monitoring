"""Shared helpers: defaults, invoice maths, serialisers, counters, audit."""
import math
import re
import secrets
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from .config import settings as cfg
from .models import AppSetting, AuditLog, Counter, Invoice, PriceItem, User

SHARE_TEMPLATE = ('Hello {customer},\n\nThank you for choosing {company}. Please find your {doc} *{invoice}* dated {date}.\n\n'
                  'Total: {total}\nBalance due: {balance}\n\nThe PDF copy is attached. For any questions call {phone}.\n\n{company}\n{tagline}')
REMINDER_TEMPLATE = ('Hello {customer},\n\nA gentle reminder from {company}: invoice {invoice} dated {date} has a pending balance of {balance}.\n\n'
                     'Kindly arrange the payment at your earliest convenience. Please ignore this message if you have already paid.\n\nThank you,\n{company}\n{phone}')

TERMS = "Terms & Conditions\n\n1. Payment: Kindly clear the balance within 7 days of the invoice date. It helps us keep your work on schedule.\n\n2. Measurements: Billing is based on the sq.ft measured at our factory. Please let us know about any query before delivery, and we'll be happy to check it with you.\n\n3. Your material: If you supply your own material, we will take good care of it. Any shortage or defect in the material itself is not covered.\n\n4. Feedback: If anything looks off after delivery, please tell us within 48 hours so we can put it right quickly.\n\n5. Thank you: We appreciate your trust in MAS Interior Factory. Crafted with Care, Built to Last."

DEFAULT_SETTINGS = {
    "company": "MAS Interior Factory", "tagline": "Crafted with Care, Built to Last",
    "address": "", "phone": "7200111006", "email": "", "gstin": "",
    "prefix": "JW-", "proPrefix": "PF-", "defaultGst": 18, "fyStart": 1, "targetMargin": 20,
    "logo": None, "shareTemplate": SHARE_TEMPLATE, "reminderTemplate": REMINDER_TEMPLATE,
    "customColumns": [], "hiddenColumns": [], "columnOrder": [],
    "paymentModes": ["Cash", "GPay", "PhonePe", "UPI", "Net banking", "Cash on delivery", "Cheque", "Card"],
    "terms": TERMS,
    "partners": [{"name": "A", "share": 33.34}, {"name": "B", "share": 33.33}, {"name": "C", "share": 33.33}],
}
DEFAULT_ITEMS = [("16/MM-8/4-2/MM EB", 50), ("2/MM ACRYLIC + PVC", 70), ("16/MM-COM-0.5/MM EB (CARCASE)", 35),
                 ("16/MM-COM-0.8/MM EB (CARCASE)", 40), ("BACK PLY -12/MM-9/MM-6/MM", 25), ("MICA PRESSING 2-SIDE", 540),
                 ("BUTT JOINT", 65), ("25/MM PLYWOOD -2MM-DOOR", 95)]
DEFAULT_JOBS = [("Modular wardrobe (fixed job)", 12000), ("Counter top fabrication", 4500),
                ("Door shutter (per piece)", 1500), ("Site fitting & transport", 3000)]
SETTING_KEYS = set(DEFAULT_SETTINGS)
# same list as CATS in frontend/src/10_data.jsx
CATEGORIES = ["Materials – plywood / laminate", "Hardware & acrylic", "Labour / wages", "Electricity & utilities",
              "Transport", "Rent", "Machinery & maintenance", "Other"]


# ---------- invoice columns the client can add or hide ----------
OPTIONAL_COLUMNS = ("pdesc", "size", "area")  # Product description, Size, Sq.ft: can be hidden. The rest is needed for the maths.
MAX_CUSTOM, MAX_ON_BILL = 6, 3
# names already used by the invoice and its Excel sheet; a custom column may not reuse them
TAKEN_LABELS = {"#", "description", "product description", "particulars", "size", "sq.ft", "sqft", "qty", "quantity", "rate", "amount",
                "height", "width", "height (ft)", "width (ft)", "invoice no", "date", "customer", "doc type", "bill type", "phone",
                "address", "gstin", "mode", "gst", "gst %", "offer", "offer %", "discount", "proforma no", "proforma date", "total",
                "subtotal", "balance", "paid", "type", "name", "category", "note"}


class ColumnError(ValueError):
    pass


BUILTIN_ORDER = ["desc", "pdesc", "hw", "size", "qty", "area", "rate", "amount"]  # hw = height and width, sq.ft bills only


def clean_columns(custom, hidden, order=None) -> tuple[list[dict], list[str], list[str]]:
    """Checks the column settings and returns them in canonical form. New columns get a permanent key."""
    if not isinstance(custom, list) or not isinstance(hidden, list):
        raise ColumnError("Columns could not be read.")
    if len(custom) > MAX_CUSTOM:
        raise ColumnError(f"You can add up to {MAX_CUSTOM} extra columns.")
    out, labels, keys = [], set(), set()
    for c in custom:
        if not isinstance(c, dict):
            raise ColumnError("Columns could not be read.")
        label = " ".join(str(c.get("label", "")).split())
        if not label:
            raise ColumnError("Every extra column needs a name.")
        if len(label) > 30 or re.search(r"[\x00-\x1f\x7f]", label):
            raise ColumnError(f"'{label[:30]}': use up to 30 plain characters for the name.")
        if label.lower() in TAKEN_LABELS:
            raise ColumnError(f"'{label}' is already a column on the invoice. Choose another name.")
        if label.lower() in labels:
            raise ColumnError(f"There are two columns named '{label}'.")
        labels.add(label.lower())
        key = str(c.get("key") or "")
        if not re.fullmatch(r"c[0-9a-f]{6}", key) or key in keys:
            key = "c" + secrets.token_hex(3)
        keys.add(key)
        out.append({"key": key, "label": label, "type": "number" if c.get("type") == "number" else "text", "onBill": c.get("onBill") is not False})
    if sum(c["onBill"] for c in out) > MAX_ON_BILL:
        raise ColumnError(f"Only {MAX_ON_BILL} extra columns fit on the printed bill. Untick 'Print on bill' for the others.")
    bad = [h for h in hidden if h not in OPTIONAL_COLUMNS]
    if bad:
        raise ColumnError("That column cannot be hidden.")
    valid = set(BUILTIN_ORDER) | keys
    seq = [x for x in (order if isinstance(order, list) else []) if x in valid]
    seq = list(dict.fromkeys(seq))
    if not seq:  # no order chosen yet: the standard order, with the extra columns before Rate
        seq = BUILTIN_ORDER[:BUILTIN_ORDER.index("rate")] + [c["key"] for c in out] + ["rate", "amount"]
    seq += [x for x in BUILTIN_ORDER if x not in seq]
    for c in out:  # a new extra column goes in front of Rate unless the order says otherwise
        if c["key"] not in seq:
            seq.insert(seq.index("rate") if "rate" in seq else len(seq), c["key"])
    return out, [h for h in OPTIONAL_COLUMNS if h in hidden], seq


def clean_template(patch: dict, now: dict) -> dict:
    """Validates the invoice-template settings found in a settings patch. Raises ColumnError."""
    out = {}
    if any(k in patch for k in ("customColumns", "hiddenColumns", "columnOrder")):
        out["customColumns"], out["hiddenColumns"], out["columnOrder"] = clean_columns(
            patch.get("customColumns", now["customColumns"]), patch.get("hiddenColumns", now["hiddenColumns"]), patch.get("columnOrder", now["columnOrder"]))
    if "paymentModes" in patch:
        modes = patch["paymentModes"]
        if not isinstance(modes, list) or not all(isinstance(m, str) for m in modes):
            raise ColumnError("Payment modes could not be read.")
        modes = list(dict.fromkeys(" ".join(m.split()) for m in modes if m.strip()))
        if len(modes) > 12 or any(len(m) > 30 for m in modes):
            raise ColumnError("Use up to 12 payment modes, each up to 30 characters.")
        out["paymentModes"] = modes
    if "terms" in patch:
        if not isinstance(patch["terms"], str) or len(patch["terms"]) > 3000:
            raise ColumnError("Terms & conditions can be up to 3000 characters.")
        out["terms"] = patch["terms"].strip()
    return out


# ---------- dashboard layout (one per person) ----------
# The charts a person can add, and the chart styles each one can be drawn in. The first style is the default.
DASH_CHARTS = {
    "rev_vs_exp": ["bar", "line"],            # revenue and expenses by month
    "billed_vs_collected": ["bar", "line"],   # sales billed and money received by month
    "rev_vs_target": ["bar", "line"],         # revenue and the sales target by month
    "exp_by_cat": ["doughnut", "pie", "bar"], # where the expenses went, for the dashboard dates
    "top_customers": ["bar", "pie", "doughnut"],  # biggest customers by revenue, for the dashboard dates
}
DASH_SECTIONS = ("metrics", "quick", "target", "revexp", "targetchart", "mix", "pending", "recent", "partners")  # the sections that can be hidden
MAX_DASH_CHARTS = 12


def clean_dashboard(data) -> dict:
    """Checks a dashboard layout from the browser and returns it in its stored form. Raises ValueError with a readable message."""
    if not isinstance(data, dict):
        raise ValueError("The dashboard layout could not be read.")
    hide = data.get("hide", [])
    if not isinstance(hide, list) or any(h not in DASH_SECTIONS for h in hide):
        raise ValueError("Unknown dashboard section.")
    charts = data.get("charts", [])
    if not isinstance(charts, list):
        raise ValueError("The charts could not be read.")
    if len(charts) > MAX_DASH_CHARTS:
        raise ValueError(f"Add up to {MAX_DASH_CHARTS} charts.")
    out, seen = [], set()
    for c in charts:
        if not isinstance(c, dict) or c.get("kind") not in DASH_CHARTS:
            raise ValueError("Unknown chart.")
        style = c.get("type") or DASH_CHARTS[c["kind"]][0]
        if style not in DASH_CHARTS[c["kind"]]:
            raise ValueError(f"That chart cannot be drawn as a {style} chart.")
        cid = str(c.get("id") or secrets.token_hex(4))[:20]
        if cid in seen:
            raise ValueError("Two charts have the same id.")
        seen.add(cid)
        out.append({"id": cid, "kind": c["kind"], "type": style, "title": " ".join(str(c.get("title") or "").split())[:60]})
    return {"hide": list(dict.fromkeys(hide)), "charts": out}


def clean_extra(extra, columns: list[dict]) -> dict:
    """Keeps the values of the configured extra columns only. A number column must hold a number."""
    extra = extra if isinstance(extra, dict) else {}
    out = {}
    for col in columns:
        v = str(extra.get(col["key"], "") or "").strip()[:200]
        if not v:
            continue
        if col["type"] == "number":
            try:
                ok = math.isfinite(float(v.replace(",", "")))
            except ValueError:
                ok = False
            if not ok:
                raise ValueError(f"'{col['label']}' must be a number.")
        out[col["key"]] = v
    return out


def clean_partners(value) -> list[dict]:
    """Three partners and their share of net profit, in percent. The shares must add up to 100."""
    if not isinstance(value, list) or len(value) != 3:
        raise ColumnError("Enter all three partners.")
    out = []
    for p in value:
        name = str((p or {}).get("name", "")).strip()[:60]
        share = f((p or {}).get("share"))
        if not name:
            raise ColumnError("Every partner needs a name.")
        if not 0 <= share <= 100:
            raise ColumnError("A share must be between 0 and 100%.")
        out.append({"name": name, "share": round(share, 2)})
    if abs(sum(p["share"] for p in out) - 100) > 0.01:
        raise ColumnError("The three shares must add up to 100%.")
    return out


def layout_of(settings: dict) -> dict:
    return {"cols": settings.get("customColumns") or [], "hidden": settings.get("hiddenColumns") or [], "order": settings.get("columnOrder") or []}


def today() -> date:
    return datetime.now(ZoneInfo(cfg.timezone)).date()


def day_bounds(start: date | None, end: date | None) -> tuple[datetime | None, datetime | None]:
    """Timestamps for whole days in the business time zone: from the start of `start` up to (not including) the day after `end`."""
    tz = ZoneInfo(cfg.timezone)
    lo = datetime.combine(start, time.min, tz) if start else None
    hi = datetime.combine(end + timedelta(days=1), time.min, tz) if end else None
    return lo, hi


def f(v) -> float:
    try:
        return float(v or 0)
    except (TypeError, ValueError):
        return 0.0


# ---------- invoice maths (same rules as the UI) ----------
def line_amount(line: dict, mode: str) -> float:
    h, w = f(line.get("h")), f(line.get("w"))
    if mode == "factory":  # cutting work: priced on the sq.ft typed in
        return f(line.get("area")) * f(line.get("rate"))
    if mode == "sqft" or (mode == "interior" and (h or w)):
        return h * w * f(line.get("qty")) * f(line.get("rate"))
    return f(line.get("qty")) * f(line.get("rate"))


def invoice_totals(inv: Invoice, extra_paid: float = 0.0) -> dict:
    subtotal = sum(line_amount(l, inv.mode) for l in inv.lines)
    taxable = max(0.0, subtotal - f(inv.discount))
    rate = 0.0 if inv.bill_type == "nongst" else f(inv.gst)
    total = taxable * (1 + rate / 100)
    paid = sum(f(p.amount) for p in inv.payments) + extra_paid
    return {"subtotal": subtotal, "taxable": taxable, "total": total, "paid": min(total, paid), "balance": max(0.0, total - paid)}


# ---------- serialisers (camelCase, as the UI expects) ----------
def iso(d):
    return d.isoformat() if d else None


def ser_invoice(i: Invoice) -> dict:
    out = {
        "no": i.no, "docType": i.doc_type, "billType": i.bill_type, "date": iso(i.date), "customer": i.customer,
        "address": i.address or "", "phone": i.phone or "", "gstin": i.gstin or "", "mode": i.mode,
        "gst": f(i.gst), "discount": f(i.discount), "lines": i.lines or [],
        "payments": [{"id": p.id, "date": iso(p.date), "amount": f(p.amount), "mode": p.mode or "", "ref": p.ref or "", "createdBy": p.created_by or ""} for p in i.payments],
        "reminders": [{"date": iso(r.date), "sentBy": r.sent_by or ""} for r in i.reminders],
        "createdBy": i.created_by, "layout": i.layout or None,
    }
    if i.proforma_no:
        out["proformaNo"], out["proformaDate"] = i.proforma_no, iso(i.proforma_date)
    return out


def ser_expense(e) -> dict:
    return {"id": e.id, "date": iso(e.date), "cat": e.cat, "desc": e.desc or "", "amount": f(e.amount), "createdBy": e.created_by or ""}


def ser_target(t) -> dict:
    return {"id": t.id, "type": t.type, "start": iso(t.start), "end": iso(t.end), "revenue": f(t.revenue), "profit": f(t.profit)}


def ser_user(u: User) -> dict:
    return {"id": u.id, "username": u.username, "fullName": u.full_name, "role": u.role, "active": u.active, "mustChange": u.must_change,
            "lastLogin": u.last_login.isoformat() if u.last_login else None,
            "dashboard": u.dashboard or {"hide": [], "charts": []}}


# ---------- settings / counters / audit ----------
def get_settings(db: Session) -> dict:
    row = db.get(AppSetting, 1)
    return {**DEFAULT_SETTINGS, **(row.data if row else {})}


def counter_value(db: Session, name: str) -> int:
    c = db.get(Counter, name)
    return c.value if c else 1


def next_number(db: Session, name: str) -> int:
    """Allocate the next number under a row lock so two users never get the same invoice number."""
    c = db.execute(select(Counter).where(Counter.name == name).with_for_update()).scalar_one_or_none()
    if c is None:
        c = Counter(name=name, value=1)
        db.add(c)
        db.flush()
    n = c.value
    c.value = n + 1
    return n


def touch(db: Session):
    """Bump the data version. The UI polls /api/version to know when to refresh."""
    res = db.execute(update(Counter).where(Counter.name == "version").values(value=Counter.value + 1))
    if res.rowcount == 0:
        db.add(Counter(name="version", value=1))


def audit(db: Session, user: "User | str", action: str, ref: str = "", detail: str = ""):
    """user is the signed-in user, or just a name for events with no account (a failed login)."""
    name = user if isinstance(user, str) else user.username
    db.add(AuditLog(username=name[:60], action=action[:40], ref=ref[:80], detail=detail[:1000]))


def seed_defaults(db: Session):
    if not db.get(AppSetting, 1):
        db.add(AppSetting(id=1, data={}))
    if not db.execute(select(PriceItem.id).limit(1)).first():
        for k, rows in (("item", DEFAULT_ITEMS), ("job", DEFAULT_JOBS)):
            for pos, (name, rate) in enumerate(rows):
                db.add(PriceItem(kind=k, name=name, rate=rate, position=pos))
    for n in ("invoice", "proforma", "version"):
        if not db.get(Counter, n):
            db.add(Counter(name=n, value=1))
