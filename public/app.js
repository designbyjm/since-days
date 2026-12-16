'use strict';
const $ = (s, el = document) => el.querySelector(s);
const KEY = 'since';
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const pad = n => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const today = () => { const t = new Date(); return iso(t.getFullYear(), t.getMonth() + 1, t.getDate()); };
// Calendar days, counted in UTC so daylight saving never shifts the total.
const stamp = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
const between = (a, b) => Math.max(0, stamp(b) - stamp(a));
const count = c => between(c.start, today());
const days = n => `${n.toLocaleString('en-US')} ${n === 1 ? 'day' : 'days'}`;
const nice = s => { const [y, m, d] = s.split('-').map(Number); return `${MONTHS[m - 1]} ${d}, ${y}`; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const darkDevice = matchMedia('(prefers-color-scheme: dark)');
const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function clean(raw) {
  const okDate = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && new Date(stamp(s) * 864e5).toISOString().slice(0, 10) === s;
  if (!raw || !Array.isArray(raw.counters)) throw new Error('bad data');
  const out = { theme: ['light', 'dark', 'device'].includes(raw.theme) ? raw.theme : 'device', pin: null, counters: [] };
  for (const c of raw.counters) {
    if (!c || typeof c.name !== 'string' || !c.name.trim() || !okDate(c.start)) throw new Error('bad counter');
    const item = { id: uid(), name: c.name.slice(0, 40), start: c.start, history: (Array.isArray(c.history) ? c.history : []).filter(h => h && okDate(h.start) && okDate(h.end)).map(h => ({ start: h.start, end: h.end, note: String(h.note || '').slice(0, 300) })) };
    out.counters.push(item);
    if (c.id === raw.pin) out.pin = item.id;
  }
  out.pin ||= out.counters[0]?.id || null;
  return out;
}
let state = { theme: 'device', pin: null, counters: [] };
try { const saved = localStorage.getItem(KEY); if (saved) state = clean(JSON.parse(saved)); } catch (e) { console.error('Could not read saved data', e); }
let current = state.pin, shownDay = today();
const find = id => state.counters.find(c => c.id === id);

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch { toast('Could not save. Your browser is blocking storage.'); }
  badge();
}
async function badge() {
  if (!navigator.setAppBadge) return;
  const c = find(state.pin);
  try { c && count(c) ? await navigator.setAppBadge(count(c)) : await navigator.clearAppBadge(); } catch {}
}
function theme() {
  const dark = state.theme === 'dark' || (state.theme === 'device' && darkDevice.matches);
  document.documentElement.dataset.mode = dark ? 'dark' : 'light';
  $('meta[name=theme-color]').content = dark ? '#000000' : '#ffffff';
}

/* Home */
function render(animateFrom) {
  const home = $('#home');
  if (!find(current)) current = find(state.pin)?.id || state.counters[0]?.id;
  if (!state.counters.length) {
    const install = isApple && !standalone();
    home.innerHTML = `<section class="page"><div class="count"><div class="num" style="--n:1" aria-hidden="true">0</div>
      <p class="lead">${install ? 'Add Since to your Home Screen first.' : 'Every count starts somewhere.'}</p>
      <p class="facts">${install ? 'Tap Share, then Add to Home Screen, and open it from there. The installed app keeps its own data, so anything you enter here will not&nbsp;follow.' : 'Pick the day it began and Since will keep&nbsp;count.'}</p></div>
      <button class="btn ${install ? '' : 'solid'}" data-do="new">${install ? 'Use it here anyway' : 'Set a start date'}</button></section>`;
  } else {
    const ask = navigator.setAppBadge && 'Notification' in window && Notification.permission === 'default' && (standalone() || !isApple);
    home.innerHTML = state.counters.map(c => {
      const n = count(c), best = Math.max(n, ...c.history.map(h => between(h.start, h.end)));
      return `<section class="page" data-id="${c.id}" aria-label="${esc(c.name)}"><div class="count">
        <div class="num" style="--n:${String(n).length}" aria-hidden="true">${n}</div>
        <h2 class="lead"><span class="sr">${n} </span>${n === 1 ? 'day' : 'days'} ${esc(c.name)}</h2>
        <p class="facts">Started ${nice(c.start)}<br>Longest streak: ${days(best)}</p></div>
        <div class="row"><button class="link" data-do="edit">Edit</button><button class="link" data-do="history">History</button>
        ${state.counters.length > 1 ? (c.id === state.pin ? '<span class="link" style="text-decoration:none;display:flex;align-items:center">On app icon</span>' : '<button class="link" data-do="pin">Show on app icon</button>') : ''}</div>
        ${ask ? '<button class="btn solid" data-do="badge">Show the count on my app icon</button>' : ''}
        ${n ? '<button class="btn" data-do="reset">Reset</button>' : '<p class="btn" style="border-style:dashed">Today is Day 0</p>'}</section>`;
    }).join('');
    const i = state.counters.findIndex(c => c.id === current);
    home.scrollTo({ left: i * home.clientWidth, behavior: 'instant' });
    if (animateFrom != null) roll($('.num', home.children[i]), animateFrom, count(find(current)));
  }
  $('#dots').innerHTML = state.counters.length > 1 ? state.counters.map((c, i) => `<button data-i="${i}" aria-label="${esc(c.name)}" aria-current="${c.id === current}"></button>`).join('') : '';
}
function roll(el, from, to) {
  if (calm.matches || from === to) return;
  const t0 = performance.now(), ms = 900;
  const step = t => {
    const k = Math.min(1, Math.max(0, (t - t0) / ms));
    el.textContent = Math.round(from + (to - from) * (1 - (1 - k) ** 4));
    if (k < 1 && el.isConnected) requestAnimationFrame(step);
  };
  el.textContent = from;
  requestAnimationFrame(step);
}
$('#home').addEventListener('scroll', e => {
  const c = state.counters[Math.round(e.target.scrollLeft / e.target.clientWidth)];
  if (!c || c.id === current) return;
  current = c.id;
  document.querySelectorAll('#dots button').forEach((b, i) => b.setAttribute('aria-current', state.counters[i].id === current));
}, { passive: true });
$('#dots').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  $('#home').scrollTo({ left: b.dataset.i * $('#home').clientWidth, behavior: calm.matches ? 'instant' : 'smooth' });
});
$('#home').addEventListener('click', e => {
  const b = e.target.closest('[data-do]'); if (!b) return;
  const c = find(b.closest('.page').dataset.id);
  ({
    new: () => editor(), edit: () => editor(c), history: () => history(c), reset: () => reset(c), badge: askBadge,
    pin: () => { state.pin = c.id; save(); render(); toast('This count now shows on your app icon.'); }
  })[b.dataset.do]();
});
$('#add').onclick = () => editor();
$('#menu').onclick = () => settings();

async function askBadge() {
  const p = await Notification.requestPermission();
  await badge(); render();
  toast(p === 'granted' ? 'Done. Open Since each day to refresh the number.' : 'Not allowed. You can change this in your device notification settings.');
}

/* Sheets */
const sheet = $('#sheet');
function open(title, html, flip) {
  hideToast();
  sheet.className = flip ? 'flip' : '';
  sheet.setAttribute('aria-label', title);
  sheet.innerHTML = `<div class="bar"><h2>${title}</h2><button data-close aria-label="Close"><svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19"/></svg></button></div><div class="body">${html}</div>`;
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
  $('[data-close]', sheet).onclick = () => sheet.close();
}

function dial(el, items, index, changed) {
  const H = 48;
  let at = index, timer;
  el.innerHTML = items.map(t => `<div><span>${t}</span></div>`).join('');
  const spans = [...el.querySelectorAll('span')];
  el.setAttribute('aria-valuemin', 1); el.setAttribute('aria-valuemax', items.length);
  const paint = () => {
    const pos = el.scrollTop / H, near = Math.min(items.length - 1, Math.max(0, Math.round(pos)));
    for (let i = Math.max(0, near - 5); i <= Math.min(items.length - 1, near + 5); i++) {
      const d = i - pos, a = Math.max(-80, Math.min(80, d * 24));
      spans[i].style.transform = `translateY(${-Math.sign(d) * d * d * 3}px) rotateX(${-a}deg) scale(${1 - Math.min(.35, Math.abs(d) * .12)})`;
      spans[i].classList.toggle('on', i === near);
    }
    el.setAttribute('aria-valuenow', near + 1); el.setAttribute('aria-valuetext', items[near]);
    if (near !== at) { at = near; navigator.vibrate?.(6); changed(); }
  };
  const go = (i, smooth = true) => el.scrollTo({ top: Math.max(0, Math.min(items.length - 1, i)) * H, behavior: smooth && !calm.matches ? 'smooth' : 'instant' });
  el.addEventListener('scroll', () => { paint(); clearTimeout(timer); timer = setTimeout(() => changed(true), 160); }, { passive: true });
  el.addEventListener('click', e => { const i = spans.findIndex(s => s.parentNode.contains(e.target)); if (i >= 0) go(i); });
  el.addEventListener('keydown', e => {
    const to = { ArrowUp: at - 1, ArrowDown: at + 1, PageUp: at - 5, PageDown: at + 5, Home: 0, End: items.length - 1 }[e.key];
    if (to != null) { e.preventDefault(); go(to, false); }
  });
  go(index, false); paint();
  return { get at() { return at; }, go };
}

function editor(c) {
  const [ty] = today().split('-').map(Number);
  const [y, m, d] = (c?.start || today()).split('-').map(Number);
  const first = Math.min(ty - 100, y);
  open(c ? 'Edit' : 'New count', `
    <form novalidate style="display:contents">
      <div><label for="name">What are you counting?</label>
        <input type="text" id="name" maxlength="40" placeholder="sober" autocomplete="off" autocapitalize="none" enterkeyhint="done" aria-describedby="err" value="${esc(c?.name || '')}">
        <p class="error" id="err" role="alert" hidden>Say what you are&nbsp;counting.</p></div>
      <div><p class="label" id="dl">Start date</p>
        <div class="dials" role="group" aria-labelledby="dl">
          <div class="dial" role="spinbutton" tabindex="0" aria-label="Month"></div>
          <div class="dial" role="spinbutton" tabindex="0" aria-label="Day"></div>
          <div class="dial" role="spinbutton" tabindex="0" aria-label="Year"></div></div></div>
      <p class="big" id="live"></p>
      <div class="end"><button class="btn solid">${c ? 'Save' : 'Start counting'}</button>
      ${c ? '<button type="button" class="btn" id="del">Delete this count</button>' : ''}</div>
    </form>`);
  const els = sheet.querySelectorAll('.dial');
  let M, D, Y;
  const value = () => {
    const yy = first + Y.at, mm = M.at + 1, last = new Date(yy, mm, 0).getDate();
    const s = iso(yy, mm, Math.min(D.at + 1, last));
    return s > today() ? today() : s;
  };
  const changed = settled => {
    if (!M || !D || !Y || !sheet.contains(els[0])) return;
    const s = value();
    $('#live', sheet).textContent = `${days(between(s, today()))} ${$('#name', sheet).value.trim() || 'sober'}`;
    if (settled) { // Spin back from dates that do not exist or have not happened yet.
      const [a, b, e] = s.split('-').map(Number);
      if (Y.at !== a - first) Y.go(a - first);
      if (M.at !== b - 1) M.go(b - 1);
      if (D.at !== e - 1) D.go(e - 1);
    }
  };
  M = dial(els[0], MONTHS, m - 1, changed);
  D = dial(els[1], Array.from({ length: 31 }, (_, i) => i + 1), d - 1, changed);
  Y = dial(els[2], Array.from({ length: ty - first + 1 }, (_, i) => first + i), y - first, changed);
  changed();
  const name = $('#name', sheet), err = $('#err', sheet);
  name.oninput = () => { changed(); err.hidden = true; name.removeAttribute('aria-invalid'); };
  name.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); name.blur(); } };
  $('form', sheet).onsubmit = e => {
    e.preventDefault();
    const n = name.value.trim();
    if (!n) { err.hidden = false; name.setAttribute('aria-invalid', 'true'); name.focus(); return; }
    const was = c ? count(c) : 0;
    if (c) { c.name = n; c.start = value(); }
    else {
      const item = { id: uid(), name: n, start: value(), history: [] };
      state.counters.push(item); state.pin ||= item.id; current = item.id;
      navigator.storage?.persist?.().catch(() => {});
    }
    save(); sheet.close(); render(was);
  };
  if (c) $('#del', sheet).onclick = () => {
    open('Delete', `<p class="big">Delete days ${esc(c.name)}?</p><p>This removes the count and its whole history for&nbsp;good.</p>
      <div class="end"><button class="btn solid" id="yes">Delete for good</button><button class="btn" id="no">Keep it</button></div>`, true);
    $('#yes', sheet).onclick = () => {
      state.counters = state.counters.filter(x => x !== c);
      if (state.pin === c.id) state.pin = state.counters[0]?.id || null;
      save(); sheet.close(); render();
    };
    $('#no', sheet).onclick = () => sheet.close();
  };
}

function reset(c) {
  const n = count(c);
  open('Reset', `<p class="big">Start over from today?</p>
    <p>Your ${days(n)} ${esc(c.name)} will be saved in your history. You can undo&nbsp;this.</p>
    <div><label for="note">Note (optional)</label><textarea id="note" maxlength="300" placeholder="Anything you want to remember" autocapitalize="sentences"></textarea></div>
    <div class="end"><button class="btn solid" id="yes">Reset to Day 0</button><button class="btn" id="no">Keep my ${days(n)}</button></div>`, true);
  $('#no', sheet).onclick = () => sheet.close();
  $('#yes', sheet).onclick = () => {
    const was = count(c);
    c.history.unshift({ start: c.start, end: today(), note: $('#note', sheet).value.trim() });
    c.start = today();
    save(); sheet.close(); render(was);
    toast(`Your ${days(was)} ${was === 1 ? 'is' : 'are'} saved.`, 'Undo', () => undo(c));
  };
}
function undo(c) {
  const h = c.history.shift(); if (!h) return;
  const was = count(c);
  c.start = h.start; current = c.id;
  save(); render(was);
}
function history(c) {
  open('History', `<p class="big">Days ${esc(c.name)}</p><ul class="past">
    <li><strong>${days(count(c))}</strong>${nice(c.start)} to now</li>
    ${c.history.map((h, i) => `<li><strong>${days(between(h.start, h.end))}</strong>${nice(h.start)} to ${nice(h.end)}
      ${h.note ? `<p class="note">${esc(h.note)}</p>` : ''}${i ? '' : '<button class="link" id="undo">Undo this reset</button>'}</li>`).join('')}</ul>`);
  if (c.history.length) $('#undo', sheet).onclick = () => { sheet.close(); undo(c); };
}
function settings() {
  const perm = 'Notification' in window ? Notification.permission : 'none';
  const msg = !navigator.setAppBadge ? (isApple && !standalone() ? 'Add Since to your Home Screen to show the count on its&nbsp;icon.' : 'This browser cannot show a number on the app&nbsp;icon.')
    : perm === 'granted' ? 'On. The number refreshes whenever you open&nbsp;Since.'
    : perm === 'denied' ? 'Off. Allow notifications for Since in your device settings to turn it&nbsp;on.'
    : 'Your device asks for notification permission to show the number. Since never sends&nbsp;notifications.';
  open('Settings', `
    <div><p class="label">Appearance</p><div class="seg">${['light', 'dark', 'device'].map(t => `<button data-t="${t}" aria-pressed="${state.theme === t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div></div>
    <div><p class="label">Count on app icon</p><p>${msg}</p>${navigator.setAppBadge && perm === 'default' ? '<button class="btn solid" id="bd" style="margin-top:16px">Turn it on</button>' : ''}</div>
    <div><p class="label">Your data</p><p>Everything stays on this device. Deleting the app deletes your counts, so keep a&nbsp;backup.</p>
      <div style="margin-top:16px"><button class="btn" id="out">Save a backup</button><button class="btn" id="in">Restore a backup</button></div>
      <input type="file" id="file" accept=".txt,.json,text/plain,application/json" aria-label="Backup file" hidden><p class="error" id="ferr" role="alert" hidden>That file is not a Since&nbsp;backup.</p></div>`);
  sheet.querySelectorAll('[data-t]').forEach(b => b.onclick = () => {
    state.theme = b.dataset.t; save(); theme();
    sheet.querySelectorAll('[data-t]').forEach(x => x.setAttribute('aria-pressed', x === b));
  });
  if ($('#bd', sheet)) $('#bd', sheet).onclick = async () => { await askBadge(); settings(); };
  $('#out', sheet).onclick = async () => {
    const file = new File([JSON.stringify(state, null, 2)], `since-backup-${today()}.txt`, { type: 'text/plain' });
    if (isApple && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch {} return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
  };
  const input = $('#file', sheet);
  $('#in', sheet).onclick = () => input.click();
  input.onchange = async () => {
    const f = input.files[0]; if (!f) return;
    let next;
    try { next = clean(JSON.parse(await f.text())); } catch { $('#ferr', sheet).hidden = false; input.value = ''; return; }
    open('Restore', `<p class="big">Replace what is here?</p><p>The backup has ${next.counters.length} ${next.counters.length === 1 ? 'count' : 'counts'}. It replaces everything in the app&nbsp;now.</p>
      <div class="end"><button class="btn solid" id="yes">Restore backup</button><button class="btn" id="no">Cancel</button></div>`, true);
    $('#yes', sheet).onclick = () => { state = next; current = state.pin; save(); theme(); sheet.close(); render(); };
    $('#no', sheet).onclick = () => sheet.close();
  };
}

/* Toast */
let toastTimer;
function hideToast() { clearTimeout(toastTimer); $('#toast').hidden = true; }
function toast(text, action, fn) {
  const t = $('#toast'); clearTimeout(toastTimer);
  t.innerHTML = `<span>${esc(text)}</span>${action ? `<button>${action}</button>` : ''}`;
  t.hidden = false;
  if (action) $('button', t).onclick = () => { hideToast(); fn(); };
  toastTimer = setTimeout(hideToast, action ? 10000 : 5000);
}

/* Keep the day right, even if the app stays open past midnight */
function tick() { badge(); if (today() !== shownDay) { shownDay = today(); render(); } }
document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
setInterval(tick, 30000);
addEventListener('resize', () => { const i = state.counters.findIndex(c => c.id === current); if (i > 0) $('#home').scrollTo({ left: i * $('#home').clientWidth, behavior: 'instant' }); });
darkDevice.addEventListener('change', theme);
theme(); render(0); badge();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
