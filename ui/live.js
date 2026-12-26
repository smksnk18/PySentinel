// Replaces the mock behaviour in dashboard.html with real data from app.py
const $ = s => document.querySelector(s), $$ = s => document.querySelectorAll(s);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const GB = b => (b / 1073741824).toFixed(1) + ' GB';
const set = (s, t) => { const e = $(s); if (e) e.textContent = t; };
const api = async u => { const r = await fetch(u), d = await r.json(); if (!r.ok) throw new Error(d.error); return d; };
let info, history_ = [], range = '7d', logs = [], timer;

async function loadOverview() {
  info = await api('/api/overview');
  set('#metric-total', GB(info.total)); set('#metric-used', GB(info.used)); set('#metric-free', GB(info.free));
  $('#metric-total').nextElementSibling.textContent = info.fstype + ' • ' + info.device;
  $('#metric-free').nextElementSibling.textContent = (100 - info.percent).toFixed(1) + '% free';
  set('#metric-util', info.percent + '%'); set('#radial-percent-text', info.percent + '%');
  $('#metric-util-bar').style.width = info.percent + '%';
  $('#disk-radial-arc').setAttribute('stroke-dashoffset', 515.22 * (1 - info.percent / 100));
  $('#disk-radial-arc').closest('svg').setAttribute('aria-label', `Disk utilization ${info.percent} percent`);
  set('#radial-used-gb', GB(info.used)); set('#radial-free-gb', GB(info.free));
  set('#section-disk-monitor header > span', info.device);
  set('#app-sidebar span.font-mono.text-primary', 'v' + info.python);
  const p = $$('#profile-popover span');
  p[0].textContent = info.user; p[1].textContent = info.host; p[3].textContent = info.os; p[5].textContent = 'Current user';
  const badge = $('header.sticky [role=status]');
  badge.lastElementChild.textContent = info.percent >= 90 ? 'Disk almost full' : info.percent >= 80 ? 'Disk space low' : 'System Healthy';
}

async function loadHistory() {
  [history_, logs] = await Promise.all([api('/api/history'), api('/api/logs')]);
  setTrendRange(range);
  const logRow = (line, compact = false) => {
    const warn = /WARN|warning|almost full/i.test(line);
    const [stamp, ...details] = line.split(' | ');
    const detail = details.join(' • ') || line;
    return `<div class="${compact ? 'p-gutter-sm px-gutter-md' : 'py-gutter-xs'} flex flex-col gap-gutter-xs ${warn ? 'text-warning' : 'text-on-surface'}">
      <span class="font-mono text-mono-sm tabular-nums">${esc(stamp)}</span>
      <span class="font-mono text-mono-sm break-all text-on-surface-variant">${esc(detail)}</span>
    </div>`;
  };
  $('#health-logs-list').innerHTML = logs.slice(0, 4).map(l => logRow(l, true)).join('') || '<p class="p-gutter-md text-body-sm text-on-surface-variant">No scans yet. Run a scan to create your first health log.</p>';
  $('#logs-modal-body').innerHTML = logs.map(l => logRow(l)).join('') || '<div class="text-on-surface-variant">No log entries yet.</div>';
  set('#copy-logs-status', `Showing latest ${logs.length} entries`);
  if (history_.length) set('#last-scan-ts', history_.at(-1).time);
}

function setTrendRange(r) {
  range = r;
  for (const k of ['7d', '30d']) {
    const b = $('#btn-trend-' + k);
    b.classList.toggle('bg-surface-container-high', k === r); b.classList.toggle('text-primary', k === r);
  }
  const days = r === '7d' ? 7 : 30, daily = {};
  const cut = Date.now() - days * 864e5;
  history_.filter(h => new Date(h.time.replace(' ', 'T')) >= cut).forEach(h => daily[h.time.slice(0, 10)] = h);
  const pts = Object.entries(daily);
  const vals = pts.map(([, h]) => h.percent);
  const lo = Math.max(0, Math.floor((Math.min(...vals, 100) - 2) / 5) * 5);
  const hi = Math.min(100, Math.max(lo + 15, Math.ceil((Math.max(...vals, 0) + 2) / 5) * 5));
  $$('#trend-chart-svg > g:first-of-type text').forEach((t, i) => t.textContent = Math.round(hi - i * (hi - lo) / 3) + '%');
  const xy = pts.map(([d, h], i) => ({ x: pts.length === 1 ? 578 : 48 + i * 530 / (pts.length - 1), y: 155 - (h.percent - lo) / (hi - lo) * 135, d: d.slice(5), h }));
  const line = xy.map((p, i) => `${i ? 'L' : 'M'} ${p.x} ${p.y}`).join(' ');
  $('#trend-line-path').setAttribute('d', line);
  $('#trend-area-path').setAttribute('d', xy.length > 1 ? `${line} L 578 155 L 48 155 Z` : '');
  $('#trend-points-group').innerHTML = xy.map(p => `<circle cx="${p.x}" cy="${p.y}" r="4" fill="#0D1322" stroke="${p.h.percent >= 80 ? '#FCD34D' : '#00E5FF'}" stroke-width="2" onmouseenter="showTrendTip(${p.x},${p.y},'${p.d}','${p.h.percent}%','${GB(p.h.used)}')" onmouseleave="hideTrendTip()"/>`).join('');
  const step = Math.ceil(xy.length / 7);
  $('#trend-x-labels').innerHTML = xy.filter((p, i) => (xy.length - 1 - i) % step === 0).map(p => `<text x="${p.x}" y="176" text-anchor="middle">${p.d}</text>`).join('');
  set('#trend-subtitle', `Recorded disk usage, past ${days} days`);
  set('#trend-delta-label', pts.length > 1 ? `${(vals.at(-1) - vals[0]).toFixed(1)} points since ${xy[0].d}` : 'Builds up as you scan on more days');
  $('#section-storage-trend footer .bg-warning').nextElementSibling.textContent = '80% or higher';
}

function renderScan(r) {
  set('#folder-display-path', r.path); set('#folder-size-gb', GB(r.bytes));
  set('#folder-size-mb', Math.round(r.bytes / 1048576).toLocaleString() + ' MB');
  set('#folder-file-count', r.files.toLocaleString());
  set('#folder-scan-duration', `Completed in ${r.seconds}s, ${r.skipped} unreadable`);
  $('#section-largest-files tbody').innerHTML = r.top.map((f, i) => {
    const cut = Math.max(f.path.lastIndexOf('/'), f.path.lastIndexOf('\\'));
    const name = f.path.slice(cut + 1), ext = name.includes('.') ? name.split('.').pop().toUpperCase() : 'File';
    return `<tr>${['#' + (i + 1), name, f.path.slice(0, cut), ext, GB(f.bytes)].map(v => `<td class="p-gutter-sm font-mono text-mono-sm break-all">${esc(v)}</td>`).join('')}</tr>`;
  }).join('');
  set('#section-largest-files header p', 'Top files in ' + r.path);
  $('#section-storage-categories .my-auto').innerHTML = r.categories.map(([n, b]) => {
    const pc = (b / (r.bytes || 1) * 100).toFixed(1);
    return `<div><div class="flex justify-between text-body-sm"><span>${esc(n)}</span><span class="font-mono">${GB(b)} (${pc}%)</span></div><div class="h-2.5 rounded-full bg-surface-container-lowest"><div class="h-full rounded-full bg-primary-container" style="width:${pc}%"></div></div></div>`;
  }).join('');
  set('#section-storage-categories header p', 'Scanned folder by file type');
  set('#section-storage-categories header > span', GB(r.bytes));
  set('#section-storage-categories footer span', 'Largest group: ' + (r.categories[0]?.[0] || 'none'));
  set('#section-storage-categories footer span:last-child', GB(info.free) + ' free');
}

let busy = false;
async function analyzeCurrentFolder() {
  const path = $('#folder-path-input').value.trim();
  if (!path) return clearFolderSelection();
  if (busy) return;
  busy = true;
  const btn = $('#scan-now-btn'), banner = $('#scan-progress-banner');
  btn.disabled = true; set('#scan-btn-label', 'Scanning...'); banner.hidden = false;
  set('#scan-current-path', path); set('#scan-percent-label', 'Working');
  $('#scan-progress-bar').style.width = '100%'; $('#scan-progress-bar').classList.add('skeleton-pulse');
  $('#folder-error-banner').hidden = true; $('#folder-empty-state').hidden = true;
  try {
    const r = await api('/api/scan?path=' + encodeURIComponent(path));
    await loadOverview(); renderScan(r); await loadHistory();
    $('#folder-results-panel').hidden = false;
  } catch (e) {
    $('#folder-results-panel').hidden = true; $('#folder-error-banner').hidden = false;
    set('#folder-error-text', e.message);
  } finally {
    busy = false; btn.disabled = false; set('#scan-btn-label', 'Scan Now'); banner.hidden = true;
  }
}
window.triggerSystemScan = () => analyzeCurrentFolder();
function selectPresetFolder(path) {
  $('#folder-picker-menu').hidden = true;
  $('#folder-path-input').value = path === '/Users/alex/workspace' ? info.root : path;
  analyzeCurrentFolder();
}
async function toggleFolderPicker() {
  const menu = $('#folder-picker-menu');
  if (!(menu.hidden = !menu.hidden)) {
    const typed = $('#folder-path-input').value.trim() || info.root;
    const subs = await api('/api/dirs?path=' + encodeURIComponent(typed)).catch(() => []);
    menu.innerHTML = [...new Set([...info.presets, ...subs])].map(p => `<button type="button" data-p="${esc(p)}" class="text-left p-gutter-xs font-mono text-mono-sm hover:bg-surface-container-highest">${esc(p)}</button>`).join('');
    menu.classList.add('max-h-64', 'overflow-y-auto');
    menu.querySelectorAll('button').forEach(b => b.onclick = () => selectPresetFolder(b.dataset.p));
  }
}
function copyLogsToClipboard() {
  navigator.clipboard.writeText(logs.join('\n')).then(() => set('#copy-logs-status', `Copied ${logs.length} entries`), () => set('#copy-logs-status', 'Copy failed'));
}

// Settings: automatic rescan interval
document.body.insertAdjacentHTML('beforeend', `<dialog id="settings-box" class="p-gutter-lg rounded-md bg-surface-container text-on-surface"><form method="dialog" class="flex flex-col gap-gutter-md"><label>Rescan automatically <select id="auto" class="bg-surface-container-high rounded"><option value="0">Off</option><option value="5">Every 5 minutes</option><option value="30">Every 30 minutes</option><option value="60">Every hour</option></select></label><button class="rounded bg-primary-container text-on-primary-container p-gutter-sm">Done</button></form></dialog>`);
function schedule(min) {
  clearInterval(timer); localStorage.setItem('auto', min);
  if (+min) timer = setInterval(analyzeCurrentFolder, min * 60000);
}
$('#auto').value = localStorage.getItem('auto') || '0';
$('#auto').onchange = e => schedule(e.target.value);
schedule($('#auto').value);
$('[data-nav=settings]').addEventListener('click', () => $('#settings-box').showModal());
$('#folder-path-input').addEventListener('keydown', e => e.key === 'Enter' && analyzeCurrentFolder());
setInterval(() => { loadOverview().catch(() => {}); loadHistory().catch(() => {}); }, 10000);
loadOverview().then(() => { $('#folder-path-input').value = info.root; return analyzeCurrentFolder(); });
