"""Optional: fill the database with demo invoices so you can see the dashboards.
   python -m app.seed_demo            (about 70 invoices over 6 months)
   python -m app.seed_demo --invoices 5000   (stress test)"""
import argparse
import random
from datetime import timedelta

from .core import DEFAULT_ITEMS, DEFAULT_JOBS, today
from .db import SessionLocal
from .main import init_db
from .models import Expense, Invoice, Payment, Target
from .core import invoice_totals, next_number

CUSTOMERS = ["Sri Lakshmi Interiors", "Hotel Bay View", "Arun Kitchens", "Mahalakshmi Homes", "Royal Modular Kitchen", "Sea Breeze Villas", "Pondy Furniture Mart"]
CATS = ["Materials – plywood / laminate", "Hardware & acrylic", "Labour / wages", "Electricity & utilities", "Transport", "Rent"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--invoices", type=int, default=70)
    n = ap.parse_args().invoices
    init_db()
    r = random.Random(7)
    t0 = today()
    span = 180 if n <= 200 else 365 * 3
    with SessionLocal() as db:
        for _ in range(n):
            d = t0 - timedelta(days=r.randint(0, span))
            mode = "sqft" if r.random() < .6 else "item"
            if mode == "sqft":
                lines = [{"desc": (it := r.choice(DEFAULT_ITEMS))[0], "pdesc": "", "h": r.randint(2, 7), "w": r.randint(2, 6), "qty": r.randint(3, 12), "rate": it[1]} for _ in range(r.randint(1, 3))]
            else:
                lines = [{"desc": (jb := r.choice(DEFAULT_JOBS))[0], "pdesc": "", "qty": r.randint(1, 3), "size": "", "rate": jb[1]} for _ in range(r.randint(1, 2))]
            gst = r.random() < .8
            inv = Invoice(no=f"JW-{next_number(db, 'invoice'):04d}", date=d, customer=r.choice(CUSTOMERS), mode=mode, bill_type="gst" if gst else "nongst",
                          gst=18 if gst else 0, discount=0, lines=lines, created_by="demo")
            tot = invoice_totals(inv)["total"]
            p = r.random()
            if p < .7:
                inv.payments.append(Payment(date=d + timedelta(days=2), amount=round(tot, 2), created_by="demo"))
            elif p < .9:
                inv.payments.append(Payment(date=d + timedelta(days=3), amount=round(tot * .5, 2), created_by="demo"))
            db.add(inv)
        for m in range(0, min(36, max(6, n // 12))):
            d = t0.replace(day=1) - timedelta(days=30 * m)
            for cat, lo, hi in [(CATS[2], 20000, 27000), (CATS[0], 15000, 25000), (CATS[5], 15000, 15000), (CATS[3], 2000, 4000)]:
                db.add(Expense(date=d.replace(day=min(28, d.day + 5)), cat=cat, amount=r.randint(lo, hi), created_by="demo"))
        db.commit()
    print(f"Added {n} demo invoices.")


if __name__ == "__main__":
    main()
