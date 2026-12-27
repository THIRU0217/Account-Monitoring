/* =====================================================================
   API client (FastAPI backend). The token lives in localStorage; the data does not.
   ===================================================================== */
const TOKEN_KEY = 'mas-token';
const getToken = () => { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; } };
const setToken = t => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch (e) {} };

const FIELD_NAMES = { rate:'Rate', qty:'Quantity', h:'Height', w:'Width', area:'Sq.ft', gst:'GST %', offer:'Offer %', advance:'Advance', discount:'Discount', customer:'Customer name', date:'Date', amount:'Amount', desc:'Description', phone:'Phone' };
function errText(body, status) {
  const d = body && body.detail;
  if (typeof d === 'string') return d;
  if (Array.isArray(d) && d.length) {
    const first = d[0], loc = (first.loc || []).filter(x => x !== 'body'), field = loc.filter(x => typeof x === 'string').slice(-1)[0];
    const li = loc.indexOf('lines'), line = li >= 0 && typeof loc[li + 1] === 'number' ? ` on line ${loc[li + 1] + 1}` : '';
    const name = (FIELD_NAMES[field] || field || 'A value') + line;
    const t = first.type || '', msg = String(first.msg || '').replace(/^Value error, /, '');
    if (t.includes('parsing') || t.includes('type')) return `${name} must be a number.`;
    if (t === 'greater_than_equal') return `${name} can't be negative.`;
    if (t === 'less_than_equal' || t === 'less_than') return `${name} is too high.`;
    if (t === 'string_too_short' || t === 'missing') return `${name} is required.`;
    return `${name}: ${msg || 'Invalid value'}`;
  }
  return status >= 500 ? 'Server problem. Please try again in a moment.' : 'Request failed.';
}

async function api(method, path, body) {
  let res;
  try {
    res = await fetch('/api' + path, {
      method, headers:{ 'Content-Type':'application/json', ...(getToken() ? { Authorization:'Bearer ' + getToken() } : {}) },
      body:body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) {
    const err = new Error('Cannot reach the server. Check the connection and try again.'); err.offline = true; throw err;
  }
  let data = null;
  const text = await res.text();
  try { data = text ? JSON.parse(text) : null; } catch (e) {}
  if (res.status === 401 && path !== '/auth/login') { setToken(''); window.dispatchEvent(new Event('mas-logout')); }
  if (res.status === 403 && data && data.detail === 'password_change_required') window.dispatchEvent(new Event('mas-pwreq')); // a temporary password must be replaced first
  if (!res.ok) { const err = new Error(errText(data, res.status)); err.status = res.status; err.detail = data && data.detail; throw err; }
  return data;
}
const GET = p => api('GET', p), POST = (p, b) => api('POST', p, b === undefined ? {} : b), PUT = (p, b) => api('PUT', p, b), PATCH = (p, b) => api('PATCH', p, b), DEL = p => api('DELETE', p);

async function downloadFile(path, name, failText) {
  const res = await fetch('/api' + path, { headers:{ Authorization:'Bearer ' + getToken() } });
  if (!res.ok) throw new Error(failText);
  const blob = await res.blob(), url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
const downloadBackup = () => downloadFile('/backup', `mas-accounts-backup-${today()}.json`, 'Could not create the backup.');

/* dryRun=true only checks the file and reports what would be added */
async function uploadExcel(file, dryRun) {
  const body = new FormData(); body.append('file', file);
  let res;
  try { res = await fetch('/api/excel/import?dry_run=' + dryRun, { method:'POST', headers:{ Authorization:'Bearer ' + getToken() }, body }); }
  catch (e) { throw new Error('Could not upload. Check the connection; if you edited the file after choosing it, choose it again.'); }
  let data = null;
  try { data = await res.json(); } catch (e) {}
  if (res.status === 401) { setToken(''); window.dispatchEvent(new Event('mas-logout')); }
  if (!res.ok) throw new Error(errText(data, res.status));
  return data;
}
