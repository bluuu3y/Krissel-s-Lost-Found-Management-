/* =====================================================
   Krissel's Lost and Found Management — frontend
   Talks to the Cloudflare Worker (worker.js), which stores
   everything in your D1 database.
   ===================================================== */

// 👉 Replace with your deployed Worker URL (no trailing slash)
const API_URL = 'https://krissel-lost-and-found-api.YOUR-SUBDOMAIN.workers.dev';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- API helper ---------- */
let token = sessionStorage.getItem('lf_token') || null;
let me = null;
let items = [], claims = [];

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(API_URL + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) { doLogout(false); }
  if (!res.ok) throw new Error(data.error || 'Request failed (' + res.status + ')');
  return data;
}

/* ---------- Galaxy ---------- */
(function () {
  const g = $('galaxy');
  g.innerHTML = ['mercury', 'venus', 'saturn', 'neptune'].map((n) => `<div class="planet ${n}"></div>`).join('');
  const n = window.innerWidth < 700 ? 90 : 170;
  for (let i = 0; i < n; i++) {
    const s = document.createElement('div'); s.className = 'star';
    const size = Math.random() * 2.6 + .8;
    s.style.cssText = `left:${Math.random() * 100}%;top:${Math.random() * 100}%;width:${size}px;height:${size}px;--d:${2 + Math.random() * 4}s;--delay:${Math.random() * 5}s`;
    g.appendChild(s);
  }
})();

/* ---------- Auth ---------- */
function authMsg(t, cls) { const m = $('authMsg'); m.textContent = t; m.className = 'msg ' + (cls || ''); }
function showAuthTab(login) {
  $('loginForm').classList.toggle('hidden', !login); $('registerForm').classList.toggle('hidden', login);
  $('tabLogin').classList.toggle('active', login); $('tabRegister').classList.toggle('active', !login); authMsg('');
}
$('tabLogin').onclick = () => showAuthTab(true);
$('tabRegister').onclick = () => showAuthTab(false);

$('registerForm').onsubmit = async (e) => {
  e.preventDefault();
  if ($('rPass').value !== $('rPass2').value) return authMsg('Passwords do not match.', 'err');
  try {
    const r = await api('/api/register', {
      method: 'POST',
      body: {
        full_name: $('rName').value, contact_number: $('rContact').value, person_type: $('rType').value,
        username: $('rUser').value, password: $('rPass').value,
      },
    });
    e.target.reset(); showAuthTab(true); $('lUser').value = r.username;
    authMsg('Account created! You can log in now.', 'ok');
  } catch (err) { authMsg(err.message, 'err'); }
};

$('loginForm').onsubmit = async (e) => {
  e.preventDefault();
  try {
    const r = await api('/api/login', { method: 'POST', body: { username: $('lUser').value, password: $('lPass').value } });
    token = r.token; sessionStorage.setItem('lf_token', token);
    e.target.reset(); await enterApp();
  } catch (err) { authMsg(err.message, 'err'); }
};

async function doLogout(callApi = true) {
  if (callApi && token) { try { await api('/api/logout', { method: 'POST' }); } catch {} }
  token = null; me = null; sessionStorage.removeItem('lf_token');
  $('appView').classList.add('hidden'); $('authView').classList.remove('hidden'); authMsg('');
}
$('logoutBtn').onclick = () => doLogout(true);

/* ---------- App ---------- */
async function enterApp() {
  try { me = await api('/api/me'); } catch { return; }
  $('whoami').textContent = `👤 ${me.full_name} · ${me.person_type}`;
  $('authView').classList.add('hidden'); $('appView').classList.remove('hidden');
  await renderAll();
}
async function renderAll() {
  try {
    [items, claims] = await Promise.all([api('/api/items'), api('/api/claims')]);
  } catch (err) { alert(err.message); return; }
  renderItems(); renderClaims(); renderDB();
}

document.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => {
  document.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('active', x === b));
  ['items', 'claims', 'db'].forEach((t) => $('tab-' + t).classList.toggle('hidden', t !== b.dataset.tab));
  renderAll();
});

function renderItems() {
  const q = $('search').value.toLowerCase(), f = $('filter').value;
  const rows = items.filter((i) => i.item_name.toLowerCase().includes(q) && (!f || i.item_status === f));
  $('itemsBody').innerHTML = rows.length ? rows.map((i) => {
    const mine = i.person_id === me.person_id; let act = '';
    if (i.item_status === 'Found' && !mine) act += `<button class="small" onclick="claimItem(${i.item_id})">Claim</button> `;
    if (mine && i.item_status === 'Claimed') act += `<button class="small" onclick="markReturned(${i.item_id})">Mark returned</button> `;
    if (mine) act += `<button class="small danger" onclick="deleteItem(${i.item_id})">Delete</button>`;
    return `<tr><td>${i.item_id}</td><td>${esc(i.item_name)}</td><td><span class="badge b-${i.item_status}">${i.item_status}</span></td>
      <td>${esc(i.person_name)}</td><td>${act || '—'}</td></tr>`;
  }).join('') : `<tr><td colspan="5" class="empty">No items yet. Click “+ Report Item” to add one.</td></tr>`;
}
function renderClaims() {
  $('claimsBody').innerHTML = claims.length ? claims.map((c) =>
    `<tr><td>#${c.claim_id}</td><td>${c.item_name ? esc(c.item_name) : '(deleted)'}</td><td>${esc(c.person_name)}</td><td>${esc(c.claim_date)}</td></tr>`
  ).join('') : `<tr><td colspan="4" class="empty">No claims yet.</td></tr>`;
}
let lastDbRows = [];
async function renderDB() {
  const t = $('dbTable').value;
  let rows = [];
  try { rows = await api('/api/db/' + t); } catch (err) { return; }
  lastDbRows = rows;
  const cols = t === 'person' ? ['person_id', 'full_name', 'contact_number', 'person_type']
    : t === 'item' ? ['item_id', 'person_id', 'item_status', 'item_name'] : ['claim_id', 'item_id', 'person_id', 'claim_date'];
  $('dbHead').innerHTML = '<tr>' + cols.map((c) => `<th>${c}</th>`).join('') + '</tr>';
  $('dbBody').innerHTML = rows.length ? rows.map((r) => '<tr>' + cols.map((c) => `<td>${esc(r[c])}</td>`).join('') + '</tr>').join('')
    : `<tr><td colspan="4" class="empty">Table is empty.</td></tr>`;
}
$('search').oninput = renderItems; $('filter').onchange = renderItems; $('dbTable').onchange = renderDB;

/* Item actions */
$('addItemBtn').onclick = () => $('itemModal').classList.remove('hidden');
$('cancelItem').onclick = () => $('itemModal').classList.add('hidden');
$('itemForm').onsubmit = async (e) => {
  e.preventDefault();
  try {
    await api('/api/items', { method: 'POST', body: { item_name: $('iName').value, item_status: $('iStatus').value } });
    e.target.reset(); $('itemModal').classList.add('hidden'); await renderAll();
  } catch (err) { alert(err.message); }
};
window.claimItem = async (id) => {
  const it = items.find((i) => i.item_id === id);
  if (!it || !confirm(`Claim "${it.item_name}"?`)) return;
  try { await api(`/api/items/${id}/claim`, { method: 'POST' }); await renderAll(); } catch (err) { alert(err.message); }
};
window.markReturned = async (id) => {
  try { await api(`/api/items/${id}/return`, { method: 'POST' }); await renderAll(); } catch (err) { alert(err.message); }
};
window.deleteItem = async (id) => {
  if (!confirm('Delete this item and its claims?')) return;
  try { await api(`/api/items/${id}`, { method: 'DELETE' }); await renderAll(); } catch (err) { alert(err.message); }
};
$('exportBtn').onclick = async () => {
  try {
    const [person, item, claim] = await Promise.all(['person', 'item', 'claim'].map((t) => api('/api/db/' + t)));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ person, item, claim }, null, 2)], { type: 'application/json' }));
    a.download = 'lost_and_found_export.json'; a.click();
  } catch (err) { alert(err.message); }
};

/* Restore session on reload */
if (token) enterApp();
