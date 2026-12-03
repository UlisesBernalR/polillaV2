'use strict';
const TOTAL = 52, ITER = 150000, SAVE = 'polilla2-v1';
const NIGHTS = ['Ceniza', 'Azogue', 'Bronce', 'Acero', 'Cera', 'Hora'];
const $ = s => document.querySelector(s);
const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);
const norm = s => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
const bytes = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
const pad = n => String(n).padStart(2, '0');

const cache = [];             // capítulos descifrados en esta visita
let keys = [];                // llaves escritas por el jugador
let urls = [];

const store = {
  get() { try { return JSON.parse(localStorage.getItem(SAVE)) || {}; } catch { return {}; } },
  set(patch) { try { localStorage.setItem(SAVE, JSON.stringify({ ...this.get(), ...patch })); } catch {} },
  clear() { try { localStorage.removeItem(SAVE); } catch {} }
};

function load(n) {
  const id = pad(n);
  if (window.SEALED && SEALED[id]) return Promise.resolve(SEALED[id]);
  return new Promise((ok, no) => {
    const s = el('script', { src: `f/${id}.js` });
    s.onload = () => ok(SEALED[id]);
    s.onerror = () => { s.remove(); no(new Error('red')); };
    document.head.append(s);
  });
}

async function open(n, secret) {
  const box = await load(n);
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: bytes(box.s), iterations: ITER },
    base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(box.i) }, key, bytes(box.d));
  return JSON.parse(new TextDecoder().decode(plain));
}

const night = i => Math.min(Math.floor(i / 10), 5);
const unlocked = () => Math.min(keys.length + 1, TOTAL);

function nav(current) {
  const row = () => el('div', { className: 'row' });
  const tabs = row(), list = row(), n = night(current);
  for (let v = 0; v <= night(unlocked() - 1); v++) {
    const b = el('button', { textContent: NIGHTS[v], onclick: () => show(Math.min(v * 10 + 9, unlocked() - 1)) });
    b.setAttribute('aria-current', v === n);
    tabs.append(b);
  }
  for (let i = n * 10; i < Math.min(unlocked(), n === 5 ? TOTAL : n * 10 + 10); i++) {
    const b = el('button', { textContent: i === TOTAL - 1 ? '☀' : i + 1, onclick: () => show(i) });
    if (i < keys.length) b.className = 'done';
    b.setAttribute('aria-current', i === current);
    list.append(b);
  }
  $('#nav').replaceChildren(tabs, list);
}

async function show(i) {
  const turn = ++show.turn;
  let c;
  try {
    c = cache[i] || (cache[i] = await open(i + 1, i ? keys[i - 1] : 'polilla2'));
  } catch {
    $('#main').textContent = 'No pude abrir este frasco. Revisa tu conexión y recarga.';
    return;
  }
  if (turn !== show.turn) return;
  render(i, c);
}
show.turn = 0;

function render(i, c) {
  const main = $('#main');
  urls.forEach(URL.revokeObjectURL); urls = [];
  store.set({ at: i });
  nav(i);
  main.replaceChildren(el('h2', { textContent: c.title }));
  main.append(el('p', { className: 'ej', textContent: i === TOTAL - 1 ? '' : `Frasco ${i + 1} de ${TOTAL - 1}` }));
  const story = el('div', { innerHTML: c.html });
  main.append(story);

  const box = el('div'); main.append(box);
  const assets = () => c.assets.forEach(a => {
    const url = URL.createObjectURL(new Blob([bytes(a.b64)], { type: a.mime }));
    urls.push(url);
    const f = el('figure');
    if (a.kind === 'image') f.append(el('img', { src: url, alt: a.name }));
    if (a.kind === 'audio') f.append(el('audio', { src: url, controls: true }));
    f.append(el('a', { className: 'dl', href: url, download: a.name, textContent: `Descargar ${a.name}` }));
    box.append(f);
  });
  assets();
  if (c.gadget === 'walk') walk(box, c.wings);

  if (c.hints.length) hints(main, c, i);
  if (i === TOTAL - 1) return;
  if (i < keys.length) {
    main.append(el('p', { className: 'aviso', textContent: `Frasco abierto. Tu llave: ${keys[i].toUpperCase()}` }));
    return;
  }
  const form = el('form');
  const input = el('input', { placeholder: 'Escribe la llave', autocomplete: 'off', autocapitalize: 'off', spellcheck: false });
  input.setAttribute('aria-label', 'Llave');
  const btn = el('button', { textContent: 'Abrir' });
  const msg = el('p', { id: 'msg' });
  msg.setAttribute('role', 'status');
  form.append(input, btn); main.append(form, msg);
  form.onsubmit = async e => {
    e.preventDefault();
    const k = norm(input.value);
    if (!k) return;
    btn.disabled = true; msg.textContent = 'Probando la llave…';
    try {
      cache[i + 1] = await open(i + 2, k);
      keys[i] = k; store.set({ keys });
      await show(i + 1); scrollTo(0, 0);
    } catch (err) {
      btn.disabled = false;
      msg.textContent = err.message === 'red' ? 'No pude cargar el frasco. Revisa tu conexión.' : 'La cerradura no se mueve.';
    }
  };
}

function hints(main, c, i) {
  const wrap = el('div', { className: 'hints' });
  const used = store.get().hints || {};
  let n = used[i] || 0, sure = false;
  const btn = el('button', { className: 'link' });
  const all = [...c.hints, `La llave es ${c.solution}.`];
  const paint = () => {
    wrap.replaceChildren(...all.slice(0, n).map(t => el('p', { textContent: t })));
    btn.textContent = n >= all.length ? '' : n === all.length - 1
      ? (sure ? '¿Seguro? Toca otra vez para ver la solución' : 'Rendirme en este frasco') : `Pedir pista ${n + 1} de ${all.length - 1}`;
    btn.hidden = n >= all.length;
    wrap.append(btn);
  };
  btn.onclick = () => {
    if (n === all.length - 1 && !sure) { sure = true; return paint(); }
    n++; sure = false; used[i] = n; store.set({ hints: used }); paint();
  };
  paint(); main.append(wrap);
}

function walk(box, wings) {
  const state = () => store.get().walk || { step: 0, pts: [] };
  const out = el('div'), status = el('p', { className: 'aviso' }), btn = el('button');
  status.setAttribute('role', 'status');
  const dist = (a, b) => {
    const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
    return 12742000 * Math.asin(Math.sqrt(h));
  };
  const texts = ['Marca la primera esquina donde estás.', 'Aléjate al menos 150 metros.',
    'Busca la tercera esquina: a 150 metros o más de las dos anteriores.', 'Vuelve a la primera esquina.', 'Tienes las tres piezas.'];
  const paint = () => {
    const { step } = state();
    out.replaceChildren(...wings.slice(0, Math.max(0, step - 1)).map(t => el('p', { className: 'cifra', textContent: t })));
    btn.hidden = step >= 4;
    btn.textContent = step ? 'Estoy en la esquina' : 'Marcar mi punto de partida';
    status.textContent = texts[step];
  };
  btn.onclick = () => {
    if (!navigator.geolocation) { status.textContent = 'Este navegador no puede saber dónde estás. Prueba en tu teléfono.'; return; }
    btn.disabled = true; status.textContent = 'Buscándote…';
    navigator.geolocation.getCurrentPosition(pos => {
      btn.disabled = false;
      const { latitude: lat, longitude: lon, accuracy } = pos.coords;
      if (accuracy > 80) { status.textContent = 'La señal es muy imprecisa. Sal a cielo abierto e inténtalo de nuevo.'; return; }
      const { step, pts } = state(), here = { lat, lon };
      const ok = step === 0 || (step === 3 ? dist(pts[0], here) <= 60 : pts.every(p => dist(p, here) >= 150));
      if (!ok) { status.textContent = 'Todavía no es aquí. ' + texts[step]; return; }
      store.set({ walk: { step: step + 1, pts: step === 3 ? [] : [...pts, here] } });
      paint();
    }, () => { btn.disabled = false; status.textContent = 'No pude leer tu ubicación. Revisa el permiso del navegador.'; },
    { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  };
  box.append(status, btn, out);
  paint();
}

$('#reset').onclick = e => {
  const b = e.target;
  if (b.dataset.sure) { store.clear(); location.reload(); return; }
  b.dataset.sure = 1; b.textContent = '¿Seguro? Toca otra vez para borrar todo';
  setTimeout(() => { delete b.dataset.sure; b.textContent = 'Borrar mi progreso'; }, 4000);
};

(async () => {
  if (!window.crypto || !crypto.subtle) {
    $('#main').textContent = 'Abre esta página por https o desde un navegador actualizado.';
    return;
  }
  const saved = store.get();
  keys = (saved.keys || []).slice(0, TOTAL - 1);
  show(Math.min(saved.at ?? unlocked() - 1, unlocked() - 1));
})();
