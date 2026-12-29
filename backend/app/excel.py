"""Excel template, export and import. One column layout is shared by all three, so an exported
file can be edited and uploaded again. Import only ADDS records; it never edits or deletes invoices."""
import io
import math
import re
import zipfile
from collections import Counter as Tally
from datetime import date, datetime

from openpyxl import Workbook, load_workbook
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.utils.exceptions import InvalidFileException
from openpyxl.worksheet.datavalidation import DataValidation
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from .core import CATEGORIES, audit, clean_extra, f, get_settings, invoice_totals, layout_of, line_amount, touch
from .models import Counter, Expense, Invoice, Payment, PriceItem, User

MAX_ROWS = 20000  # per sheet
MAX_ERRORS = 50

# (header, key, kind, width, required, help)
INVOICE_COLS = [
    ("Invoice No", "no", "text", 14, True, "Your bill number. Rows with the same number become one invoice (one row per item)."),
    ("Date", "date", "date", 13, True, "Bill date, DD-MM-YYYY."),
    ("Customer", "customer", "text", 26, True, "Customer name."),
    ("Doc Type", "docType", "text", 11, False, "invoice (default) or proforma."),
    ("Bill Type", "billType", "text", 10, False, "gst or nongst. Blank: gst when GST % is above 0."),
    ("Phone", "phone", "text", 15, False, "WhatsApp number."),
    ("Address", "address", "text", 28, False, ""),
    ("GSTIN", "gstin", "text", 18, False, ""),
    ("Mode", "mode", "text", 8, False, "factory or interior. Blank: interior when Height and Width are filled, factory when Sq.ft is filled without Qty."),
    ("Description", "desc", "text", 34, False, "Material or job."),
    ("Particulars", "pdesc", "text", 20, False, "Colour, finish and so on."),
    ("Size", "size", "text", 10, False, "Free text, for item mode."),
    ("Height (ft)", "h", "num", 11, False, "Interior job work (leave blank for a fixed price)."),
    ("Width (ft)", "w", "num", 11, False, "Interior job work (leave blank for a fixed price)."),
    ("Sq.ft", "area", "num", 9, False, "Factory job work: the sq.ft of the line, priced at Rate."),
    ("Qty", "qty", "num", 8, True, "Quantity."),
    ("Rate", "rate", "num", 10, True, "Rate per sq.ft, or per piece / job."),
    ("GST %", "gst", "num", 8, False, "Example: 18. Blank with Bill Type gst: your default GST."),
    ("Offer %", "offer", "num", 10, False, "Offer percentage on the whole invoice, for example 10 (fill on its first row)."),
    ("Proforma No", "proformaNo", "text", 14, False, "Only if this invoice came from a proforma."),
    ("Proforma Date", "proformaDate", "date", 14, False, ""),
    ("Created By", "by", "text", 14, False, "Who entered it. Blank: the person importing the file."),
]
PAYMENT_COLS = [
    ("Invoice No", "no", "text", 14, True, "Must be on the Invoices sheet or already in the app."),
    ("Date", "date", "date", 13, False, "Date received. Blank: the invoice date."),
    ("Amount", "amount", "num", 14, True, "Amount received in rupees."),
    ("Mode", "mode", "text", 16, False, "Cash, GPay, PhonePe, UPI, Net banking, Cheque ..."),
    ("Reference", "ref", "text", 20, False, "Transaction or cheque number."),
    ("Created By", "by", "text", 14, False, "Who entered it. Blank: the person importing the file."),
]
EXPENSE_COLS = [
    ("Date", "date", "date", 13, True, "DD-MM-YYYY."),
    ("Category", "cat", "text", 32, True, "Pick from the list, or type your own."),
    ("Note", "desc", "text", 40, False, ""),
    ("Amount", "amount", "num", 14, True, "Rupees."),
    ("Created By", "by", "text", 14, False, "Who entered it. Blank: the person importing the file."),
]
PRICE_COLS = [
    ("Type", "kind", "text", 8, True, "item (per sq.ft) or job (fixed rate)."),
    ("Name", "name", "text", 40, True, "An existing name gets the new rate; a new name is added."),
    ("Rate", "rate", "num", 12, True, "Rupees."),
]
SHEETS = {"Invoices": INVOICE_COLS, "Payments": PAYMENT_COLS, "Expenses": EXPENSE_COLS, "Price List": PRICE_COLS}


def sheets_for(custom: list[dict]) -> dict:
    """The sheet layout, with the client's extra columns added at the end of the Invoices sheet."""
    extra = [(c["label"], "x:" + c["key"], "text", 16, False, "Extra column added in Settings.") for c in custom]
    return {**SHEETS, "Invoices": INVOICE_COLS + extra}


CHOICES = {"docType": ["invoice", "proforma"], "billType": ["gst", "nongst"], "mode": ["factory", "interior", "sqft", "item"],
           "cat": CATEGORIES, "kind": ["item", "job"]}

NAVY, GOLD = "1B2B4B", "C9A96E"


# ---------------------------------------------------------------- writing
def _put(ws, row: int, col: int, value):
    if isinstance(value, str):
        value = ILLEGAL_CHARACTERS_RE.sub("", value)
    cell = ws.cell(row=row, column=col, value=value)
    if isinstance(value, str):
        cell.data_type = "s"  # never let a customer name such as "=1+1" run as a formula
    return cell


def _sheet(wb: Workbook, title: str, cols: list, rows: list[dict]):
    ws = wb.create_sheet(title)
    for c, (header, key, kind, width, required, _) in enumerate(cols, 1):
        letter = get_column_letter(c)
        head = _put(ws, 1, c, header)
        head.font = Font(bold=True, color="FFFFFF" if required else NAVY)
        head.fill = PatternFill("solid", fgColor=NAVY if required else GOLD)
        head.alignment = Alignment(vertical="center")
        fmt = {"date": "dd-mm-yyyy", "num": "General", "text": "@"}[kind]
        ws.column_dimensions[letter].width = width
        ws.column_dimensions[letter].number_format = fmt  # applies to rows the user types later
        for r, row in enumerate(rows, 2):
            _put(ws, r, c, row.get(key)).number_format = fmt
        if key in CHOICES:
            dv = DataValidation(type="list", formula1=f'"{",".join(CHOICES[key])}"', allow_blank=True,
                                showErrorMessage=key != "cat")
            ws.add_data_validation(dv)
            dv.add(f"{letter}2:{letter}5000")
    ws.row_dimensions[1].height = 22
    ws.freeze_panes = "B2"  # header row and first column stay visible while scrolling
    ws.auto_filter.ref = f"A1:{get_column_letter(len(cols))}{max(2, len(rows) + 1)}"
    return ws


def _instructions(wb: Workbook, sheets: dict):
    ws = wb.create_sheet("Instructions")
    ws.column_dimensions["A"].width, ws.column_dimensions["B"].width = 14, 16
    ws.column_dimensions["C"].width, ws.column_dimensions["D"].width = 12, 90
    lines = [
        ("How to upload your records", "", "", ""),
        ("1. Fill the Invoices, Payments, Expenses and Price List sheets. Leave a sheet empty if you do not need it.", "", "", ""),
        ("2. Do not rename the sheets or the headers in row 1. Dark headers are required.", "", "", ""),
        ("3. In the app: Settings → Excel → Upload Excel. Check the preview, then press Import.", "", "", ""),
        ("Upload only adds records. Invoice numbers already in the app are skipped, so the same file can be uploaded twice.", "", "", ""),
        ("Example: two rows with Invoice No OLD-101 make one invoice with two items. A row on Payments with OLD-101 records money received.", "", "", ""),
        ("", "", "", ""),
        ("Sheet", "Column", "Required", "What to enter"),
    ]
    head = len(lines)
    for title, cols in sheets.items():
        lines += [(title, header, "Yes" if required else "", text) for header, _, _, _, required, text in cols]
    for r, line in enumerate(lines, 1):
        for c, value in enumerate(line, 1):
            cell = _put(ws, r, c, value)
            if r in (1, head):
                cell.font = Font(bold=True, color=NAVY, size=14 if r == 1 else 11)
    ws.freeze_panes = f"A{head + 1}"


def _to_bytes(wb: Workbook) -> bytes:
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


def build_workbook(data: dict[str, list[dict]] | None = None, summary: list[dict] | None = None, custom: list[dict] | None = None) -> bytes:
    """data maps sheet name -> row dicts keyed like the column keys. No data gives the blank template."""
    data = data or {}
    wb = Workbook()
    wb.remove(wb.active)
    sheets = sheets_for(custom or [])
    for title, cols in sheets.items():
        _sheet(wb, title, cols, data.get(title, []))
    if summary is not None:
        _sheet(wb, "Summary", [
            ("Invoice No", "no", "text", 14, True, ""), ("Date", "date", "date", 13, True, ""),
            ("Customer", "customer", "text", 26, True, ""), ("Doc Type", "docType", "text", 11, True, ""),
            ("Total Sq.ft", "sqft", "num", 12, True, ""), ("Subtotal", "subtotal", "num", 14, True, ""),
            ("Offer %", "offer", "num", 9, True, ""), ("Offer Amount", "discount", "num", 13, True, ""),
            ("GST Amount", "gstAmount", "num", 13, True, ""), ("Total", "total", "num", 14, True, ""),
            ("Paid", "paid", "num", 14, True, ""), ("Balance", "balance", "num", 14, True, ""),
        ], summary)
    _instructions(wb, sheets)
    return _to_bytes(wb)


def _offer(inv: Invoice, digits: int = 2) -> float:
    """The stored rupee discount as a percentage. Export keeps 8 decimals so the amount survives a re-upload."""
    subtotal = invoice_totals(inv)["subtotal"]
    return round(min(f(inv.discount), subtotal) / subtotal * 100, digits) if subtotal else 0


def export_workbook(db: Session) -> bytes:
    custom = get_settings(db)["customColumns"]
    invoices = db.execute(select(Invoice).options(selectinload(Invoice.payments)).order_by(Invoice.date, Invoice.id)).scalars().all()
    inv_rows, pay_rows, summary = [], [], []
    for i in invoices:
        for n, line in enumerate(i.lines or []):
            inv_rows.append({
                "no": i.no, "date": i.date, "customer": i.customer, "docType": i.doc_type, "billType": i.bill_type,
                "phone": i.phone, "address": i.address, "gstin": i.gstin, "mode": i.mode,
                "desc": line.get("desc", ""), "pdesc": line.get("pdesc", ""), "size": line.get("size", ""),
                "h": f(line.get("h")) or None, "w": f(line.get("w")) or None, "qty": f(line.get("qty")), "rate": f(line.get("rate")),
                "area": f(line.get("area")) or None, "gst": f(i.gst), "offer": _offer(i, 8) if n == 0 else None,
                "proformaNo": i.proforma_no, "proformaDate": i.proforma_date, "by": i.created_by,
                **{"x:" + c["key"]: (line.get("extra") or {}).get(c["key"]) for c in custom},
            })
        pay_rows += [{"no": i.no, "date": p.date, "amount": f(p.amount), "mode": p.mode, "ref": p.ref, "by": p.created_by} for p in i.payments]
        t = invoice_totals(i)
        summary.append({"no": i.no, "date": i.date, "customer": i.customer, "docType": i.doc_type,
                        "sqft": round(sum(f(l.get("h")) * f(l.get("w")) * f(l.get("qty")) if i.mode == "sqft" else 0 if i.mode == "interior" else f(l.get("area")) for l in i.lines), 2),
                        "subtotal": round(t["subtotal"], 2), "offer": _offer(i), "discount": f(i.discount),
                        "gstAmount": round(t["total"] - t["taxable"], 2), "total": round(t["total"], 2),
                        "paid": round(t["paid"], 2), "balance": round(t["balance"], 2)})
    expenses = db.execute(select(Expense).order_by(Expense.date, Expense.id)).scalars()
    prices = db.execute(select(PriceItem).order_by(PriceItem.kind, PriceItem.position, PriceItem.id)).scalars()
    return build_workbook({
        "Invoices": inv_rows, "Payments": pay_rows,
        "Expenses": [{"date": e.date, "cat": e.cat, "desc": e.desc, "amount": f(e.amount), "by": e.created_by} for e in expenses],
        "Price List": [{"kind": p.kind, "name": p.name, "rate": f(p.rate)} for p in prices],
    }, summary, custom)


# ---------------------------------------------------------------- reading
class ImportFileError(ValueError):
    """The file as a whole cannot be used."""


class _Bad(ValueError):
    pass


def _text(v) -> str:
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)  # phone and bill numbers typed as numbers
    return str(v).strip()


def _number(v) -> float | None:
    if v is None or (isinstance(v, str) and not v.strip()):
        return None
    if isinstance(v, str):
        v = re.sub(r"(?i)rs\.?|₹|,|\s", "", v)
    try:
        n = float(v)
    except (TypeError, ValueError):
        raise _Bad("is not a number")
    if not math.isfinite(n) or n < 0 or n >= 1e10:
        raise _Bad("must be zero or more, and below 1000 crore")
    return n


def _date(v) -> date | None:
    if v is None or (isinstance(v, str) and not v.strip()):
        return None
    d = v.date() if isinstance(v, datetime) else v if isinstance(v, date) else None
    if d is None:
        for fmt in ("%d-%m-%Y", "%d/%m/%Y", "%d.%m.%Y", "%Y-%m-%d", "%d-%b-%Y", "%d %b %Y", "%d-%m-%y", "%d/%m/%y"):
            try:
                d = datetime.strptime(str(v).strip(), fmt).date()
                break
            except ValueError:
                continue
    if d is None or not 2000 <= d.year <= 2100:
        raise _Bad("is not a date (use DD-MM-YYYY)")
    return d


_PARSE = {"text": _text, "num": _number, "date": _date}


def _header(v) -> str:
    return " ".join(_text(v).replace("*", "").split()).lower()


def _read(content: bytes, errors: list[str], notes: list[str], sheets: dict) -> dict[str, list[tuple[int, dict]]]:
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as z:
            if sum(i.file_size for i in z.infolist()) > 60_000_000:
                raise ImportFileError("That workbook is too large. Split it into smaller files.")
        wb = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    except (zipfile.BadZipFile, InvalidFileException, KeyError):
        raise ImportFileError("That is not a readable .xlsx file. In Excel use Save As → Excel Workbook (.xlsx).")
    by_name = {ws.title.strip().lower(): ws for ws in wb.worksheets}
    if not any(t.lower() in by_name for t in sheets):
        raise ImportFileError("No sheet named Invoices, Payments, Expenses or Price List. Download the template and use that layout.")
    out = {}
    for title, cols in sheets.items():
        out[title] = []
        ws = by_name.get(title.lower())
        if ws is None:
            continue
        ws.reset_dimensions()  # some programs record the wrong sheet size
        rows = ws.iter_rows(values_only=True)
        found = {_header(v): i for i, v in enumerate(next(rows, ())) if _header(v)}
        missing = [h for h, _, _, _, required, _ in cols if required and h.lower() not in found]
        extra = [h for h in found if h not in {c[0].lower() for c in cols}]
        rupees = title == "Invoices" and "discount" in found  # earlier template: discount in rupees
        if rupees:
            extra.remove("discount")
        if extra:
            notes.append(f"{title}: ignored unknown column(s) {', '.join(sorted(extra))}.")
        pending_missing = bool(missing)
        for r, values in enumerate(rows, 2):
            if all(v is None or str(v).strip() == "" for v in values):
                continue
            if pending_missing:
                errors.append(f"{title}: missing column(s) {', '.join(missing)} in row 1.")
                break
            if r > MAX_ROWS + 1:
                raise ImportFileError(f"{title} has more than {MAX_ROWS} rows. Split the file.")
            row = {}
            for header, key, kind, *_ in cols:
                i = found.get(header.lower())
                raw = values[i] if i is not None and i < len(values) else None
                try:
                    row[key] = _PARSE[kind](raw)
                except _Bad as e:
                    errors.append(f"{title} row {r}: {header} '{raw}' {e}.")
                    row[key] = None
                    row["_bad"] = True
            if rupees:
                raw = values[found["discount"]] if found["discount"] < len(values) else None
                try:
                    row["discount"] = _number(raw)
                except _Bad as e:
                    errors.append(f"{title} row {r}: Discount '{raw}' {e}.")
                    row["_bad"] = True
            out[title].append((r, row))
    wb.close()
    return out


def _choice(row: dict, key: str, default: str) -> str:
    v = row.get(key, "").lower().replace("-", "").replace(" ", "").replace(".", "")
    if not v:
        return default
    if v not in CHOICES[key]:
        raise _Bad(f"'{row[key]}' must be {' or '.join(CHOICES[key])}")
    return v


def _category(v: str) -> str:
    norm = lambda s: " ".join(s.replace("–", "-").split()).lower()
    return next((c for c in CATEGORIES if norm(c) == norm(v)), v)


def _invoice(rows: list[tuple[int, dict]], settings: dict, user: User) -> Invoice:
    first_row, first = rows[0]
    for r, row in rows[1:]:
        for key in ("date", "customer", "docType", "billType", "mode", "gst", "offer", "discount", "phone"):
            if row.get(key) not in (None, "") and row[key] != first.get(key):
                label = next((c[0] for c in INVOICE_COLS if c[1] == key), "Discount")
                raise _Bad(f"row {r}: {label} differs from row {first_row} of the same invoice")
    for key, label, limit in (("no", "Invoice No", 40), ("customer", "Customer", 200), ("phone", "Phone", 30),
                              ("gstin", "GSTIN", 20), ("proformaNo", "Proforma No", 40)):
        if len(first[key]) > limit:
            raise _Bad(f"{label} is longer than {limit} characters")
    if not first["customer"]:
        raise _Bad(f"row {first_row}: Customer is blank")
    if not first["date"]:
        raise _Bad(f"row {first_row}: Date is blank")

    mode = _choice(first, "mode", "interior" if first["h"] and first["w"] else "factory" if first["area"] and not first["qty"] else "item")
    lines = []
    for r, row in rows:
        line = {k: row[k] for k in ("desc", "pdesc", "size")} | {k: row[k] or 0 for k in ("h", "w", "qty", "rate", "area")}
        try:
            extra = clean_extra({k[2:]: v for k, v in row.items() if k.startswith("x:")}, settings["customColumns"])
        except ValueError as e:
            raise _Bad(f"row {r}: {e}")
        if extra:
            line["extra"] = extra
        if line_amount(line, mode) <= 0:
            need = {"sqft": "Height, Width, Qty and Rate", "factory": "Sq.ft and Rate", "interior": "Qty and Rate (and both Height and Width, or neither)"}.get(mode, "Qty and Rate")
            raise _Bad(f"row {r}: {need} must be above 0")
        lines.append(line)

    gst = first["gst"]
    bill = _choice(first, "billType", "gst" if gst else "nongst")
    if bill == "nongst":
        gst = 0
    elif gst is None:
        gst = f(settings["defaultGst"])
    if gst > 100:
        raise _Bad("GST % is above 100")
    discount = first.get("discount") or 0
    if first["offer"] is not None:
        if first["offer"] > 100:
            raise _Bad("Offer % is above 100")
        discount = round(sum(line_amount(l, mode) for l in lines) * first["offer"] / 100, 2)
    return Invoice(no=first["no"], doc_type=_choice(first, "docType", "invoice"), bill_type=bill, date=first["date"],
                   customer=first["customer"], address=first["address"], phone=first["phone"], gstin=first["gstin"].upper(),
                   mode=mode, gst=gst, discount=discount, lines=lines, layout=layout_of(settings),
                   proforma_no=first["proformaNo"] or None, proforma_date=first["proformaDate"], created_by=(first["by"] or user.username)[:60])


def _bump_counter(db: Session, name: str, prefix: str, numbers: list[str]):
    """Move the next bill number past imported numbers that use the app's own prefix."""
    found = [int(m.group(1)) for n in numbers if (m := re.fullmatch(re.escape(prefix) + r"(\d{1,12})", n))]
    c = db.get(Counter, name)
    if found and c.value <= max(found):
        c.value = max(found) + 1


def import_workbook(db: Session, content: bytes, user: User, dry_run: bool) -> dict:
    errors: list[str] = []
    notes: list[str] = []
    data = _read(content, errors, notes, sheets_for(get_settings(db)["customColumns"]))
    if not dry_run:  # holds back other invoice saves and imports until this one commits
        db.execute(select(Counter).where(Counter.name.in_(["invoice", "proforma"])).with_for_update()).all()
    settings = get_settings(db)
    added = {"invoices": 0, "payments": 0, "expenses": 0, "prices": 0}
    skipped = {"invoices": 0, "payments": 0, "expenses": 0, "prices": 0}

    existing = {i.no: i for i in db.execute(select(Invoice).options(selectinload(Invoice.payments))).scalars()}
    groups: dict[str, list] = {}
    for r, row in data["Invoices"]:
        if not row["no"]:
            errors.append(f"Invoices row {r}: Invoice No is blank.")
            continue
        groups.setdefault(row["no"], []).append((r, row))

    new: dict[str, Invoice] = {}
    failed: set[str] = set()
    for no, rows in groups.items():
        if no in existing:
            skipped["invoices"] += 1
        elif any(row.get("_bad") for _, row in rows):
            failed.add(no)
        else:
            try:
                new[no] = _invoice(rows, settings, user)
            except _Bad as e:
                failed.add(no)
                errors.append(f"Invoice {no}: {e}.")

    # payments already stored for an existing invoice are matched off, so a re-upload never double counts
    stored = {no: Tally((p.date, round(f(p.amount), 2)) for p in i.payments) for no, i in existing.items()}
    pay_add: list[tuple[Invoice, Payment]] = []
    extra_paid: Tally = Tally()
    for r, row in data["Payments"]:
        no = row["no"]
        if row.get("_bad") or no in failed:
            continue
        inv = existing.get(no) or new.get(no)
        if inv is None:
            errors.append(f"Payments row {r}: invoice '{no}' is not on the Invoices sheet or in the app.")
            continue
        if not row["amount"]:
            errors.append(f"Payments row {r}: Amount must be above 0.")
            continue
        key = (row["date"] or inv.date, round(row["amount"], 2))
        if stored.get(no, {}).get(key, 0) > 0:
            stored[no][key] -= 1
            skipped["payments"] += 1
            continue
        t = invoice_totals(inv, extra_paid=extra_paid[no])
        already = sum(f(p.amount) for p in inv.payments) + extra_paid[no]
        if already + key[1] > t["total"] + 0.5:
            errors.append(f"Payments row {r}: invoice '{no}' would be paid more than its total {t['total']:.2f}.")
            continue
        extra_paid[no] += key[1]
        pay_add.append((inv, Payment(date=key[0], amount=key[1], created_by=(row["by"] or user.username)[:60], mode=row["mode"][:30], ref=row["ref"][:60])))

    have = Tally((e.date, e.cat, e.desc or "", round(f(e.amount), 2)) for e in db.execute(select(Expense)).scalars())
    expenses = []
    for r, row in data["Expenses"]:
        if row.get("_bad"):
            continue
        if not row["date"] or not row["cat"] or not row["amount"]:
            errors.append(f"Expenses row {r}: Date, Category and Amount are required.")
            continue
        cat = _category(row["cat"])
        if len(cat) > 80 or len(row["desc"]) > 300:
            errors.append(f"Expenses row {r}: Category (80) or Note (300) is too long.")
            continue
        key = (row["date"], cat, row["desc"], round(row["amount"], 2))
        if have[key] > 0:
            have[key] -= 1
            skipped["expenses"] += 1
            continue
        expenses.append(Expense(date=key[0], cat=cat, desc=key[2], amount=key[3], created_by=(row["by"] or user.username)[:60]))

    prices = {(p.kind, p.name.lower()): p for p in db.execute(select(PriceItem)).scalars()}
    price_changes: dict[tuple, tuple[str, float]] = {}
    for r, row in data["Price List"]:
        if row.get("_bad"):
            continue
        try:
            kind = _choice(row, "kind", "")
        except _Bad as e:
            errors.append(f"Price List row {r}: Type {e}.")
            continue
        if not kind or not row["name"] or row["rate"] is None or len(row["name"]) > 200:
            errors.append(f"Price List row {r}: Type, Name (up to 200 characters) and Rate are required.")
            continue
        key = (kind, row["name"].lower())
        old = prices.get(key)
        if old is not None and f(old.rate) == round(row["rate"], 2):
            skipped["prices"] += 1
        else:
            price_changes[key] = (row["name"], round(row["rate"], 2))

    added.update(invoices=len(new), payments=len(pay_add), expenses=len(expenses), prices=len(price_changes))
    if skipped["invoices"]:
        notes.append("Invoice numbers already in the app are left unchanged.")
    changed_rates = [name for key, (name, _) in price_changes.items() if key in prices]
    if changed_rates:
        notes.append(f"Price list: the rate will change for {', '.join(changed_rates[:8])}{'…' if len(changed_rates) > 8 else ''}.")
    if len(errors) > MAX_ERRORS:
        errors = errors[:MAX_ERRORS] + [f"…and {len(errors) - MAX_ERRORS} more."]
    result = {"ok": not errors, "dryRun": dry_run, "added": added, "skipped": skipped, "errors": errors, "notes": notes}
    if dry_run or errors or not any(added.values()):
        db.rollback()
        return result

    for inv, payment in pay_add:
        inv.payments.append(payment)
    db.add_all(new.values())
    db.add_all(expenses)
    position = len(prices)
    for key, (name, rate) in price_changes.items():
        if key in prices:
            prices[key].rate = rate
        else:
            position += 1
            db.add(PriceItem(kind=key[0], name=name, rate=rate, position=position))
    for name, doc_type, prefix in (("invoice", "invoice", settings["prefix"]), ("proforma", "proforma", settings["proPrefix"])):
        _bump_counter(db, name, prefix, [i.no for i in new.values() if i.doc_type == doc_type])
    audit(db, user, "excel.import", detail=", ".join(f"{v} {k}" for k, v in added.items()))
    touch(db)
    db.commit()
    return result
