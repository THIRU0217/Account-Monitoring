/* =====================================================================
   MAS Interior Factory · Accounts
   Data layer, targets logic, WhatsApp helpers, PDF invoice
   ===================================================================== */
const { useState, useEffect, useRef, useMemo, useCallback } = React;

const NOTIFY_KEY = 'mas-notify-day';
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const MONTHS_LONG = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const CATS = ['Materials – plywood / laminate','Hardware & acrylic','Labour / wages','Electricity & utilities','Transport','Rent','Machinery & maintenance','Other'];

// Job work price list (per sq.ft) from the 17/09/26 sheet
const DEFAULT_ITEMS = [
  { name:'16/MM-8/4-2/MM EB', rate:50 }, { name:'2/MM ACRYLIC + PVC', rate:70 },
  { name:'16/MM-COM-0.5/MM EB (CARCASE)', rate:35 }, { name:'16/MM-COM-0.8/MM EB (CARCASE)', rate:40 },
  { name:'BACK PLY -12/MM-9/MM-6/MM', rate:25 }, { name:'MICA PRESSING 2-SIDE', rate:540 },
  { name:'BUTT JOINT', rate:65 }, { name:'25/MM PLYWOOD -2MM-DOOR', rate:95 },
];
// Item / fixed-rate jobs (sample values until real rates are entered)
const DEFAULT_JOBS = [
  { name:'Modular wardrobe (fixed job)', rate:12000 }, { name:'Counter top fabrication', rate:4500 },
  { name:'Door shutter (per piece)', rate:1500 }, { name:'Site fitting & transport', rate:3000 },
];

const DEFAULT_SHARE_TEMPLATE =
'Hello {customer},\n\nThank you for choosing {company}. Please find your {doc} *{invoice}* dated {date}.\n\nTotal: {total}\nBalance due: {balance}\n\nThe PDF copy is attached. For any questions call {phone}.\n\n{company}\n{tagline}';
const DEFAULT_REMINDER_TEMPLATE =
'Hello {customer},\n\nA gentle reminder from {company}: invoice {invoice} dated {date} has a pending balance of {balance}.\n\nKindly arrange the payment at your earliest convenience. Please ignore this message if you have already paid.\n\nThank you,\n{company}\n{phone}';

const DEFAULT_SETTINGS = {
  company:'MAS Interior Factory', tagline:'Crafted with Care, Built to Last',
  address:'', phone:'7200111006', email:'', gstin:'',
  prefix:'JW-', proPrefix:'PF-', defaultGst:18, fyStart:1,
  targetMargin:20, logo:null, customColumns:[], hiddenColumns:[], columnOrder:[],
  paymentModes:['Cash', 'GPay', 'PhonePe', 'UPI', 'Net banking', 'Cash on delivery', 'Cheque', 'Card'],
  terms:`Terms & Conditions\n\n1. Payment: Kindly clear the balance within 7 days of the invoice date. It helps us keep your work on schedule.\n\n2. Measurements: Billing is based on the sq.ft measured at our factory. Please let us know about any query before delivery, and we'll be happy to check it with you.\n\n3. Your material: If you supply your own material, we will take good care of it. Any shortage or defect in the material itself is not covered.\n\n4. Feedback: If anything looks off after delivery, please tell us within 48 hours so we can put it right quickly.\n\n5. Thank you: We appreciate your trust in MAS Interior Factory. Crafted with Care, Built to Last.`,
  shareTemplate:DEFAULT_SHARE_TEMPLATE, reminderTemplate:DEFAULT_REMINDER_TEMPLATE,
};

/* ---------- dates (all dates are local 'YYYY-MM-DD' strings) ---------- */
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const parseD = s => { const [y, m, d] = String(s).slice(0,10).split('-').map(Number); return new Date(y, (m||1)-1, d||1); };
const today = () => ymd(new Date());
const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return ymd(d); };
const diffDays = (a, b) => Math.round((parseD(b) - parseD(a)) / 86400000);
const fmtDate = s => { const d = parseD(s); return `${pad(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
const fmtShort = s => { const d = parseD(s); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
const monthRange = (y, m) => ({ start:ymd(new Date(y, m, 1)), end:ymd(new Date(y, m+1, 0)) });

function rangeFor(type, anchor, fyStart = 1) {
  const d = parseD(anchor);
  if (type === 'week') {
    const dow = (d.getDay() + 6) % 7;
    const s = addDays(anchor, -dow);
    return { type, start:s, end:addDays(s, 6) };
  }
  if (type === 'month') return { type, ...monthRange(d.getFullYear(), d.getMonth()) };
  if (type === 'quarter') {
    const off = ((d.getMonth() - (fyStart - 1)) + 12) % 12;
    const qs = d.getMonth() - (off % 3);
    return { type, start:ymd(new Date(d.getFullYear(), qs, 1)), end:ymd(new Date(d.getFullYear(), qs + 3, 0)) };
  }
  if (type === 'year') {
    const sy = d.getMonth() >= fyStart - 1 ? d.getFullYear() : d.getFullYear() - 1;
    return { type, start:ymd(new Date(sy, fyStart - 1, 1)), end:ymd(new Date(sy + 1, fyStart - 1, 0)) };
  }
  return { type:'custom', start:anchor, end:anchor };
}
function shiftRange(r, dir, fyStart) {
  if (r.type === 'custom') {
    const len = diffDays(r.start, r.end) + 1;
    return { type:'custom', start:addDays(r.start, dir * len), end:addDays(r.end, dir * len) };
  }
  return rangeFor(r.type, dir > 0 ? addDays(r.end, 1) : addDays(r.start, -1), fyStart);
}
function rangeLabel(r, fyStart = 1) {
  const s = parseD(r.start), e = parseD(r.end);
  if (r.type === 'month') return `${MONTHS_LONG[s.getMonth()]} ${s.getFullYear()}`;
  if (r.type === 'quarter') {
    const off = ((s.getMonth() - (fyStart - 1)) + 12) % 12;
    return `Q${Math.floor(off / 3) + 1} · ${MONTHS[s.getMonth()]}–${MONTHS[e.getMonth()]} ${e.getFullYear()}`;
  }
  if (r.type === 'year') return fyStart === 1 ? `${s.getFullYear()}` : `FY ${s.getFullYear()}–${String(e.getFullYear()).slice(2)}`;
  return `${fmtShort(r.start)} – ${fmtDate(r.end)}`;
}
const rangeDays = r => diffDays(r.start, r.end) + 1;

/* ---------- money ---------- */
const sum = (arr, f) => arr.reduce((a, x) => a + f(x), 0);
const inr = n => (+n < 0 ? '−' : '') + '₹' + Math.abs(Math.round(+n || 0)).toLocaleString('en-IN');
const inr2 = n => { const v = Math.abs(Math.round((+n || 0) * 100) / 100); return (+n < 0 ? '−' : '') + '₹' + v.toLocaleString('en-IN', Number.isInteger(v) ? { maximumFractionDigits:0 } : { minimumFractionDigits:2, maximumFractionDigits:2 }); };
const inrShort = n => {
  const v = Math.abs(+n || 0), s = +n < 0 ? '−' : '';
  if (v >= 1e7) return s + '₹' + (v / 1e7).toFixed(v >= 1e8 ? 0 : 1).replace(/\.0$/, '') + 'Cr';
  if (v >= 1e5) return s + '₹' + (v / 1e5).toFixed(1).replace(/\.0$/, '') + 'L';
  if (v >= 1e3) return s + '₹' + (v / 1e3).toFixed(v >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'k';
  return s + '₹' + Math.round(v);
};
const num = v => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[₹,%\s]/g, '')); return isFinite(n) ? n : 0; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ---------- invoices ---------- */
const isPro = i => i.docType === 'proforma';
const salesOf = db => db.invoices.filter(i => !isPro(i));

// Two kinds of new bill: factory (cutting, priced per sq.ft) and interior (height × width, or a fixed price). sqft/item are older bills.
const MODE_LABEL = { factory:'Factory job work', interior:'Interior job work', sqft:'Sq.ft job work', item:'Item bill' };
const hasHW = m => m === 'sqft' || m === 'interior';
const isFactory = m => m === 'factory' || m === 'sqft';
const lineOf = (l, mode) => {
  if (mode === 'factory') return { ...l, sqft:num(l.area), amount:num(l.area) * num(l.rate) };
  if (mode === 'interior') { // the area is used for the price only, it is never shown
    const h = num(l.h), w = num(l.w);
    return { ...l, sqft:0, amount:(h || w ? h * w : 1) * num(l.qty) * num(l.rate) };
  }
  if (mode === 'sqft') {
    const sqft = num(l.w) * num(l.h) * num(l.qty);
    return { ...l, sqft, amount:sqft * num(l.rate) };
  }
  return { ...l, sqft:num(l.area), amount:num(l.qty) * num(l.rate) };
};
function calc(inv) {
  const lines = inv.lines.map(l => lineOf(l, inv.mode));
  const subtotal = sum(lines, l => l.amount);
  // a form carries the offer as a percentage; a saved invoice carries the rupee amount (inv.discount)
  const discount = Math.min(subtotal, inv.offer !== undefined ? Math.round(subtotal * num(inv.offer)) / 100 : num(inv.discount));
  const offer = subtotal > 0 ? Math.round(discount / subtotal * 10000) / 100 : 0;
  const taxable = subtotal - discount;
  const rate = inv.billType === 'nongst' ? 0 : num(inv.gst);
  const gst = taxable * rate / 100;
  const total = taxable + gst;
  const paid = Math.min(total, sum(inv.payments || [], p => num(p.amount)));
  const balance = total - paid;
  const status = total <= 0.5 || balance <= 0.5 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
  return { lines, subtotal, discount, offer, taxable, gst, rate, total, paid, balance, status, sqft:sum(lines, l => l.sqft) };
}
const docLabel = inv => isPro(inv) ? 'proforma invoice' : inv.billType === 'nongst' ? 'invoice' : 'tax invoice';
const docTitle = inv => docLabel(inv).toUpperCase();
const STATUS_RANK = { unpaid:0, partial:1, paid:2 };
const STATUS_TEXT = { paid:'Paid', partial:'Partial', unpaid:'Unpaid' };

// Order of the invoice columns. Bills made before an order was chosen use the standard one.
const BUILTIN_ORDER = ['desc', 'pdesc', 'hw', 'size', 'qty', 'area', 'rate', 'amount'];
function orderOf(cols, order) {
  const keys = (cols || []).map(c => c.key), valid = new Set([...BUILTIN_ORDER, ...keys]);
  let seq = [...new Set((order || []).filter(x => valid.has(x)))];
  if (!seq.length) seq = [...BUILTIN_ORDER.slice(0, 6), ...keys, 'rate', 'amount'];
  BUILTIN_ORDER.forEach(x => { if (!seq.includes(x)) seq.push(x); });
  keys.forEach(k => { if (!seq.includes(k)) seq.splice(seq.includes('rate') ? seq.indexOf('rate') : seq.length, 0, k); });
  return seq;
}
const newLine = (mode, items) => mode === 'factory'
  ? { desc:items[0]?.name || '', pdesc:'', qty:1, area:'', rate:items[0]?.rate ?? 0, extra:{} }
  : { desc:'', pdesc:'', h:'', w:'', qty:1, rate:'', extra:{} };
const blankDraft = (s, items, jobs, keep = {}) => ({
  docType:'invoice', billType:'gst', mode:'factory',
  customer:'', address:'', phone:'', gstin:'',
  date:today(), gst:s.defaultGst, offer:'', advance:'', advanceMode:'',
  lines:[], ...keep,
});
const withLines = (d, items, jobs) => d.lines.length ? d : { ...d, lines:[newLine(d.mode, items, jobs)] };

function normInvoice(i) {
  return {
    docType:'invoice', billType:num(i.gst) > 0 ? 'gst' : 'nongst',
    address:'', phone:'', gstin:'', reminders:[], payments:[], discount:0,
    ...i,
    lines:(i.lines || []).map(l => ({ pdesc:'', ...l })),
  };
}
function fromServer(raw) {
  const settings = { ...DEFAULT_SETTINGS, ...(raw.settings || {}) };
  settings.defaultGst = num(settings.defaultGst);
  return {
    invoices:(raw.invoices || []).map(normInvoice), expenses:raw.expenses || [],
    items:raw.items || [], jobs:raw.jobs || [], targets:raw.targets || [], settings,
    nextNo:raw.nextNo || 1, nextProNo:raw.nextProNo || 1,
  };
}

/* ---------- stats ---------- */
function rangeStats(db, start, end) {
  const inv = salesOf(db).filter(i => i.date >= start && i.date <= end).map(i => ({ inv:i, c:calc(i) }));
  const exp = db.expenses.filter(e => e.date >= start && e.date <= end);
  const revenue = sum(inv, x => x.c.taxable), billed = sum(inv, x => x.c.total), collected = sum(inv, x => x.c.paid);
  const byCust = {}, byProd = {};
  inv.forEach(({ inv: i, c }) => {
    byCust[i.customer] = (byCust[i.customer] || 0) + c.taxable;
    c.lines.forEach(l => { const k = l.desc || '(unnamed)'; byProd[k] = (byProd[k] || 0) + l.amount; });
  });
  const top = o => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const proOpen = db.invoices.filter(i => isPro(i) && i.date >= start && i.date <= end);
  return {
    inv, revenue, gst:sum(inv, x => x.c.gst), billed, collected, outstanding:billed - collected,
    expenses:sum(exp, e => num(e.amount)), profit:revenue - sum(exp, e => num(e.amount)),
    count:inv.length, sqft:sum(inv, x => x.c.sqft), avg:inv.length ? revenue / inv.length : 0,
    openCount:inv.filter(x => x.c.status !== 'paid').length,
    topCustomers:top(byCust), topProducts:top(byProd),
    proCount:proOpen.length, proValue:sum(proOpen, i => calc(i).total),
  };
}
function monthlySeries(db, year) {
  const rows = Array.from({ length:12 }, (_, m) => {
    const r = monthRange(year, m), s = rangeStats(db, r.start, r.end), t = effectiveTarget(db, r.start, r.end);
    return { m, ...s, target:t ? t.value : null, targetSource:t ? t.source : null };
  });
  return rows;
}

/* ---------- targets (set by admin) ---------- */
function effectiveTarget(db, start, end) {
  const t = db.targets.find(x => x.start === start && x.end === end);
  if (t && num(t.revenue) > 0) return { value:num(t.revenue), profit:num(t.profit), source:'set', target:t };
  const days = diffDays(start, end) + 1;
  const covers = db.targets.filter(x => num(x.revenue) > 0 && x.start <= start && x.end >= end && !(x.start === start && x.end === end))
    .sort((a, b) => diffDays(a.start, a.end) - diffDays(b.start, b.end))[0];
  if (covers) {
    const cd = diffDays(covers.start, covers.end) + 1;
    return { value:Math.round(num(covers.revenue) * days / cd), profit:Math.round(num(covers.profit) * days / cd), source:'prorated', target:covers };
  }
  return null;
}
function suggestMonthly(db) {
  const key = d => d.slice(0, 7), cur = key(today());
  const rev = {}, exp = {};
  salesOf(db).forEach(i => { const k = key(i.date); rev[k] = (rev[k] || 0) + calc(i).taxable; });
  db.expenses.forEach(e => { const k = key(e.date); exp[k] = (exp[k] || 0) + num(e.amount); });
  let keys = [...new Set([...Object.keys(rev), ...Object.keys(exp)])].sort();
  const complete = keys.filter(k => k < cur);
  if (complete.length) keys = complete;
  if (!keys.length) return null;
  const avg = (obj, ks) => ks.length ? sum(ks, k => obj[k] || 0) / ks.length : 0;
  const expAvg = avg(exp, keys.slice(-6)), revAvg = avg(rev, keys.slice(-3));
  const margin = Math.min(0.85, Math.max(0, num(db.settings.targetMargin) / 100));
  const needForMargin = expAvg > 0 ? expAvg / (1 - margin) : 0;
  const growth = revAvg * 1.10;
  const monthly = Math.ceil(Math.max(needForMargin, growth) / 1000) * 1000;
  if (monthly <= 0) return null;
  return { monthly, expAvg, revAvg, needForMargin, growth, margin:margin * 100, months:keys.length, basis:needForMargin >= growth ? 'margin' : 'growth' };
}
const suggestFor = (sug, r) => sug ? Math.max(500, Math.ceil(sug.monthly * rangeDays(r) / 30.4375 / 500) * 500) : 0;

function pendingList(db) {
  const t = today();
  return salesOf(db).map(i => ({ inv:i, c:calc(i), age:Math.max(0, diffDays(i.date, t)) }))
    .filter(x => x.c.balance > 0.5).sort((a, b) => b.age - a.age);
}
function dailyNotice(db) {
  const t = today(), r = rangeFor('month', t, 1);
  const eff = effectiveTarget(db, r.start, r.end), sug = suggestMonthly(db);
  const target = eff ? eff.value : suggestFor(sug, r); // same figure as the Target card
  const so = rangeStats(db, r.start, t);
  const daysLeft = diffDays(t, r.end) + 1;
  const remaining = Math.max(0, target - so.revenue);
  const pend = pendingList(db);
  return {
    target, source:eff ? 'set' : sug ? 'suggested' : 'none', achieved:so.revenue,
    pct:target ? Math.min(999, so.revenue / target * 100) : 0, remaining, daysLeft,
    perDay:remaining / Math.max(1, daysLeft), pendCount:pend.length, pendTotal:sum(pend, x => x.c.balance),
    oldest:pend[0] || null, monthLabel:MONTHS_LONG[parseD(t).getMonth()],
  };
}

/* ---------- WhatsApp ---------- */
const waPhone = p => {
  let d = String(p || '').replace(/\D/g, '');
  if (d.length === 11 && d[0] === '0') d = d.slice(1);
  if (d.length === 10) d = '91' + d;
  return d;
};
const validPhone = p => { const d = waPhone(p); return d.length >= 11 && d.length <= 15; };
const waLink = (phone, text) => `https://wa.me/${waPhone(phone)}?text=${encodeURIComponent(text)}`;
const fillT = (t, v) => String(t || '').replace(/\{(\w+)\}/g, (m, k) => k in v ? v[k] : m);
function msgVars(inv, s) {
  const c = calc(inv);
  return { customer:inv.customer, company:s.company, tagline:s.tagline, invoice:inv.no, doc:docLabel(inv), date:fmtDate(inv.date), total:inr2(c.total), balance:inr2(c.balance), phone:s.phone };
}
const shareText = (inv, s) => fillT(s.shareTemplate, msgVars(inv, s));
const reminderText = (inv, s) => fillT(s.reminderTemplate, msgVars(inv, s));
const openWhatsApp = (phone, text) => { window.open(waLink(phone, text), '_blank', 'noopener'); };
const pdfName = inv => `${inv.no}-${String(inv.customer).replace(/[^\w]+/g, '_').slice(0, 30)}.pdf`;

/* ---------- PDF invoice (jsPDF) ---------- */
const imgFormat = url => /^data:image\/jpe?g/i.test(url) ? 'JPEG' : 'PNG';
const money = n => 'Rs. ' + (Math.round((+n || 0) * 100) / 100).toLocaleString('en-IN', { minimumFractionDigits:2, maximumFractionDigits:2 });

function makeInvoicePdf(inv, s) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit:'mm', format:'a4' });
  const c = calc(inv), sq = hasHW(inv.mode), mode = inv.mode;
  const W = 210, M = 14, R = W - M;
  const NAVY = [17, 27, 46], GOLD = [154, 116, 50], GOLDL = [223, 198, 148], GREY = [90, 96, 112], LINE = [232, 229, 223], SAND = [244, 243, 240];
  const logo = s.logo || DEFAULT_LOGO;

  // header band
  doc.setFillColor(...NAVY); doc.rect(0, 0, W, 38, 'F');
  doc.setFillColor(...GOLDL); doc.rect(0, 38, W, 0.8, 'F');
  try { doc.addImage(logo, imgFormat(logo), M, 6, 26, 26); } catch (e) {}
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(17);
  doc.text(String(s.company || ''), M + 31, 15);
  doc.setFont('helvetica', 'italic'); doc.setFontSize(9); doc.setTextColor(...GOLDL);
  doc.text(String(s.tagline || ''), M + 31, 21);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(220, 224, 232);
  const contact = [s.address, s.phone ? 'Phone: ' + s.phone : '', s.email, s.gstin ? 'GSTIN: ' + s.gstin : ''].filter(Boolean).join('  |  ');
  doc.text(doc.splitTextToSize(contact, 100), M + 31, 27);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(255, 255, 255);
  doc.text(docTitle(inv), R, 16, { align:'right' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...GOLDL);
  doc.text(`No: ${inv.no}`, R, 23, { align:'right' });
  doc.text(`Date: ${fmtDate(inv.date)}`, R, 28, { align:'right' });

  // bill to
  let y = 48;
  doc.setTextColor(...GOLD); doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.text('BILL TO', M, y);
  doc.setTextColor(...NAVY); doc.setFontSize(12); doc.text(String(inv.customer || ''), M, y + 6);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...GREY);
  let by = y + 11;
  const bl = [inv.address ? doc.splitTextToSize(inv.address, 90) : [], inv.phone ? ['Phone: ' + inv.phone] : [], inv.gstin ? ['GSTIN: ' + inv.gstin] : []].flat();
  bl.forEach(t => { doc.text(t, M, by); by += 4.5; });
  const stText = STATUS_TEXT[c.status].toUpperCase();
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...GOLD); doc.text('PAYMENT STATUS', R, y, { align:'right' });
  doc.setFontSize(12); doc.setTextColor(...(c.status === 'paid' ? [20, 130, 90] : c.status === 'partial' ? [200, 130, 20] : [200, 70, 50]));
  doc.text(stText, R, y + 6, { align:'right' });
  y = Math.max(by, y + 14) + 4;

  // table: the columns come from this bill's own layout (extra and hidden columns chosen in Settings when it was made)
  const lay = inv.layout || {}, hid = lay.hidden || [], xcols = (lay.cols || []).filter(x => x.onBill);
  const showP = !hid.includes('pdesc'), showSize = mode === 'item' && !hid.includes('size'), showArea = mode === 'factory' || mode === 'sqft' || (mode === 'item' && !hid.includes('area') && c.sqft > 0);
  const defs = {
    desc:{ t:'Description', w:0, a:'l', desc:true },
    hw:{ t:'H x W (ft)', w:18, a:'l', get:l => num(l.h) || num(l.w) ? `${l.h || 0} x ${l.w || 0}` : '-' },
    size:{ t:'Size', w:26, a:'l', wrap:true, get:l => String(l.size || '-') },
    qty:{ t:'Qty', w:12, a:'r', get:l => String(l.qty || 0) },
    area:{ t:'Sq.ft', w:16, a:'r', get:l => sq || l.sqft ? l.sqft.toFixed(2) : '-' },
    rate:{ t:'Rate', w:25, a:'r', get:l => money(l.rate) },
    amount:{ t:'Amount', w:29, a:'r', bold:true, get:l => money(l.amount) },
  };
  const on = { desc:true, hw:sq, size:showSize, qty:mode !== 'factory', area:showArea, rate:true, amount:true };
  xcols.forEach(x => { defs[x.key] = { t:x.label, w:0, a:x.type === 'number' ? 'r' : 'l', wrap:true, small:true, custom:true, get:l => String((l.extra || {})[x.key] ?? '') }; on[x.key] = true; });
  const cols = [{ t:'#', w:7, a:'l', get:(l, i) => String(i + 1) }, ...orderOf(lay.cols, lay.order).filter(id => on[id]).map(id => ({ ...defs[id] }))];
  const xw = xcols.length ? Math.max(12, Math.min(30, (R - M - cols.filter(k => !k.custom && !k.desc).reduce((a, k) => a + k.w, 0) - 34) / xcols.length)) : 0;
  cols.forEach(k => { if (k.custom) k.w = xw; });
  const dc = cols.find(k => k.desc);
  dc.w = R - M - cols.reduce((a, k) => a + k.w, 0);
  let cx = M;
  cols.forEach((k, n) => { k.x = cx; cx += k.w; k.tx = k.a === 'l' ? k.x + 1.5 : k.x + k.w - (n === cols.length - 1 ? 0 : 1.5); });
  const small = xcols.length >= 3 ? 7.5 : 8; // three extra columns leave little room, so their text is a little smaller
  // wraps at spaces, and breaks a word that is still too wide for its column
  const wrapCell = (t, w) => doc.splitTextToSize(String(t), w).flatMap(line => {
    const out = [];
    while (line.length > 1 && doc.getTextWidth(line) > w) { let n = line.length - 1; while (n > 1 && doc.getTextWidth(line.slice(0, n)) > w) n--; out.push(line.slice(0, n)); line = line.slice(n); }
    return [...out, line];
  });
  const head = () => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8);
    const names = cols.map(k => k.desc || k.t === '#' ? [k.t.toUpperCase()] : wrapCell(k.t.toUpperCase(), k.w - 2));
    const hh = Math.max(8, Math.max(...names.map(x => x.length)) * 3.6 + 4.4);
    doc.setFillColor(...SAND); doc.rect(M, y, R - M, hh, 'F'); doc.setTextColor(...GREY);
    cols.forEach((k, n) => doc.text(names[n], k.tx, y + 5.3, { align:k.a === 'l' ? 'left' : 'right' }));
    y += hh;
  };
  head();
  c.lines.forEach((l, i) => {
    const dw = dc.w - 3;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
    const dl = doc.splitTextToSize(String(l.desc || ''), dw);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
    const pl = showP && l.pdesc ? doc.splitTextToSize(String(l.pdesc), dw) : [];
    const cells = cols.map(k => {
      if (k.desc) return null;
      doc.setFont('helvetica', k.bold ? 'bold' : 'normal'); doc.setFontSize(k.small ? small : 9);
      return k.wrap ? wrapCell(k.get(l, i), k.w - 2) : [k.get(l, i)];
    });
    const h = Math.max(8, dl.length * 4.2 + pl.length * 3.8 + 4, ...cells.map(x => x ? x.length * 4 + 4 : 0));
    if (y + h > 255) { doc.addPage(); y = 16; head(); }
    cols.forEach((k, n) => {
      doc.setTextColor(...NAVY);
      if (k.desc) {
        doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.text(dl, k.tx, y + 5.5);
        if (pl.length) { doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...GREY); doc.text(pl, k.tx, y + 5.5 + dl.length * 4.2); }
      } else {
        doc.setFont('helvetica', k.bold ? 'bold' : 'normal'); doc.setFontSize(k.small ? small : 9);
        doc.text(cells[n], k.tx, y + 5.5, { align:k.a === 'l' ? 'left' : 'right' });
      }
    });
    y += h; doc.setDrawColor(...LINE); doc.line(M, y, R, y);
  });

  // totals
  if (y + 58 > 285) { doc.addPage(); y = 16; }
  y += 6;
  const tx = 122, rows = [['Subtotal', money(c.subtotal)]];
  if (c.sqft > 0) rows.unshift(['Total sq.ft', c.sqft.toFixed(2)]);
  if (c.discount > 0) rows.push([`Offer (${c.offer}%)`, '- ' + money(c.discount)]);
  if (inv.billType !== 'nongst') { rows.push(['Taxable value', money(c.taxable)]); rows.push([`GST @ ${c.rate}%`, money(c.gst)]); }
  doc.setFontSize(9);
  rows.forEach(([a, b]) => { doc.setFont('helvetica', 'normal'); doc.setTextColor(...GREY); doc.text(a, tx, y); doc.setTextColor(...NAVY); doc.text(b, R, y, { align:'right' }); y += 6; });
  doc.setFillColor(...NAVY); doc.roundedRect(tx - 4, y - 4.5, R - tx + 8, 10, 2, 2, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); doc.setTextColor(255, 255, 255);
  doc.text('TOTAL', tx, y + 2); doc.setTextColor(...GOLDL); doc.text(money(c.total), R, y + 2, { align:'right' });
  y += 13; doc.setFontSize(9);
  doc.setFont('helvetica', 'normal'); doc.setTextColor(...GREY); doc.text(isPro(inv) ? 'Advance received' : 'Received', tx, y);
  doc.setTextColor(...NAVY); doc.text(money(c.paid), R, y, { align:'right' }); y += 6;
  const modes = [...new Set((inv.payments || []).map(p => p.mode).filter(Boolean))];
  if (modes.length) { const ml = doc.splitTextToSize('Paid by: ' + modes.join(', '), R - tx); doc.setFont('helvetica', 'italic'); doc.setFontSize(8); doc.setTextColor(...GREY); doc.text(ml, R, y - 1, { align:'right' }); y += ml.length * 3.6 + 2; doc.setFontSize(9); }
  doc.setFont('helvetica', 'bold'); doc.setTextColor(...GOLD); doc.text('Balance due', tx, y); doc.text(money(c.balance), R, y, { align:'right' });

  // terms & conditions, from Settings, at the bottom of every invoice
  const terms = String(s.terms || '').split('\n').map(t => t.trim()).filter(Boolean);
  if (terms.length && /^terms/i.test(terms[0]) && !/^\d/.test(terms[0])) terms.shift(); // the heading is printed separately
  if (terms.length) {
    y += 12; doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
    const blocks = terms.map(t => doc.splitTextToSize(t, R - M));
    if (y + 6 + blocks.reduce((a, b) => a + b.length * 3.5 + 1.5, 0) > 276) { doc.addPage(); y = 16; }
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...GOLD); doc.text('TERMS & CONDITIONS', M, y); y += 5;
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...GREY);
    blocks.forEach(b => { doc.text(b, M, y); y += b.length * 3.5 + 1.5; });
  }

  // footer on every page
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...GOLDL); doc.line(M, 281, R, 281);
    doc.setFont('helvetica', 'italic'); doc.setFontSize(8); doc.setTextColor(...GREY);
    doc.text(isPro(inv) ? 'Proforma invoice - not a tax invoice and not a demand for payment.' : 'This is a computer generated invoice.', M, 286);
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...GOLD);
    doc.text(`${s.company || ''}  -  ${s.tagline || ''}`, R, 286, { align:'right' });
    if (pages > 1) { doc.setFont('helvetica', 'normal'); doc.setTextColor(...GREY); doc.text(`Page ${p} of ${pages}`, W / 2, 291, { align:'center' }); }
  }
  return doc;
}
