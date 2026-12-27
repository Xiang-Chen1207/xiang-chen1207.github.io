import { visitorGrid } from './assets/visitor-grid.js';

const report = document.getElementById('visitor-regions');
const site = 'https://xiang-chen1207.github.io';
const dataURL = 'https://raw.githubusercontent.com/Xiang-Chen1207/xiang-chen1207.github.io/visitor-data/regions.json';
const fallbackURL = 'https://api.github.com/repos/Xiang-Chen1207/xiang-chen1207.github.io/contents/regions.json?ref=visitor-data';
const sessionKey = 'xiang-chen:regional-visit';
const numbers = new Intl.NumberFormat('en-US');
const anonymous = { credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' };

// This module never reads or changes the Busuanzi identity.
if (report && location.origin === site) {
  if (reserveVisit()) {
    // Use only the canonical root. No path, query, fragment or visitor ID.
    // An opaque response cannot confirm delivery, so never retry the event.
    fetch('https://librecounter.org/count?url=' + encodeURIComponent(site + '/'), {
      ...anonymous, mode: 'no-cors', cache: 'no-store', keepalive: true
    }).catch(() => {});
  }
  loadRegions();
}

function reserveVisit() {
  if (navigator.globalPrivacyControl || navigator.doNotTrack === '1') return false;
  try {
    if (sessionStorage.getItem(sessionKey)) return false;
    // Reserve one attempt before sending. A timeout can occur after the write commits.
    sessionStorage.setItem(sessionKey, '1');
    return true;
  } catch {
    return false;
  }
}

async function readMap(url, headers = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const response = await fetch(url, { ...anonymous, headers, signal: controller.signal });
    if (!response.ok) throw Error('Region request failed');
    const snapshot = await response.json();
    if (!Array.isArray(snapshot?.places)) throw Error('Invalid map snapshot');
    return snapshot;
  } finally {
    clearTimeout(timer);
  }
}

async function loadRegions() {
  const status = report.querySelector('.region-status');
  report.hidden = false;
  status.textContent = 'Loading regional visits…';
  try {
    // Both paths read the same public snapshot. Neither adds a visit.
    const snapshot = await readMap(dataURL).catch(() =>
      readMap(fallbackURL, { Accept: 'application/vnd.github.raw+json' })
    );
    renderRegions(snapshot);
    status.textContent = '';
  } catch {
    status.textContent = 'Regional visits are temporarily unavailable.';
  }
}

function renderRegions({ since, places }) {
  if (!Array.isArray(places)) throw Error('Missing region counts');
  const regions = new Map();
  const names = Intl.DisplayNames && new Intl.DisplayNames(['en'], { type: 'region' });
  const rows = places.filter(item => item && typeof item.code === 'string' && /^[A-Z]{2}$/.test(item.code)
    && Number.isSafeInteger(item.count) && item.count >= 3)
    .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
  for (const { code, count } of rows) {
    regions.set(code, {
      label: names?.of(code) || code, count: numbers.format(count), share: count / rows[0].count
    });
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(since)) {
    const start = report.querySelector('time');
    const date = new Date(since).toLocaleDateString('en-GB', {
      day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
    });
    start.textContent = 'Since ' + date;
    start.dateTime = since;
    start.hidden = false;
  }

  const body = report.querySelector('.region-body');
  const map = report.querySelector('.region-map');
  const hint = map.querySelector('.region-hint');
  const list = report.querySelector('#region-list');
  const toggle = report.querySelector('.region-toggle');
  const limit = 5;
  let pinned = null;
  let active = null;

  function highlight(code) {
    if (active === code) return;
    const previous = regions.get(active);
    previous?.row.classList.remove('is-selected');
    previous?.shape?.classList.remove('is-selected');
    const item = regions.get(code);
    active = code;
    map.classList.toggle('is-active', !!item?.shape);
    hint.hidden = !item;
    if (!item) return;
    item.row.classList.add('is-selected');
    item.shape?.classList.add('is-selected');
    hint.textContent = item.label + ' · ' + item.count + ' visits';
  }

  function select(code) {
    regions.get(pinned)?.row.setAttribute('aria-pressed', 'false');
    pinned = pinned === code ? null : code;
    regions.get(pinned)?.row.setAttribute('aria-pressed', 'true');
    highlight(pinned);
  }

  function expand(open) {
    [...list.children].forEach((li, i) => { li.hidden = !open && i >= limit; });
    toggle.hidden = regions.size <= limit;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? 'Show less' : 'View all ' + regions.size + ' regions';
    body.classList.toggle('is-expanded', open);
  }

  for (const [code, item] of regions) {
    const li = document.createElement('li');
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'region-row';
    row.setAttribute('aria-pressed', 'false');
    row.setAttribute('aria-label', item.label + ', ' + item.count + ' visits');
    const label = document.createElement('span');
    const bar = document.createElement('i');
    const value = document.createElement('b');
    label.textContent = item.label;
    bar.setAttribute('aria-hidden', 'true');
    bar.style.setProperty('--share', 100 * item.share + '%');
    value.textContent = item.count;
    row.append(label, bar, value);
    row.addEventListener('pointerenter', () => highlight(code));
    row.addEventListener('pointerleave', () => highlight(pinned));
    row.addEventListener('focus', () => highlight(code));
    row.addEventListener('blur', () => highlight(pinned));
    row.addEventListener('click', () => select(code));
    item.row = row;
    li.append(row);
    list.append(li);
  }

  expand(false);
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    select(null);
    expand(open);
    if (open && toggle.matches(':focus-visible')) list.children[limit].firstElementChild.focus();
    if (!open) toggle.scrollIntoView({ block: 'nearest' });
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') select(null); });
  drawMap(map.querySelector('svg'), regions, code => highlight(code || pinned), select);
  report.querySelector('.region-empty').hidden = regions.size > 0;
  report.querySelector('.region-note').hidden = regions.size === 0;
  body.hidden = false;
}

function drawMap(svg, regions, hover, select) {
  const create = tag => document.createElementNS(svg.namespaceURI, tag);
  const land = create('path');
  const points = new Map();
  let background = '';
  svg.append(land);
  for (const [code, runs] of Object.entries(visitorGrid)) {
    const item = regions.get(code);
    let dots = '';
    let size = 0;
    for (let i = 0; i < runs.length; i += 3) {
      const x = runs[i], y = runs[i + 1], length = runs[i + 2];
      for (let offset = 0; offset < length; offset++) {
        dots += 'M' + (x + offset) + ' ' + y + 'h.001';
        if (item) points.set(y * 176 + x + offset, code);
      }
      size += length;
    }
    if (!item) {
      background += dots;
      continue;
    }
    const group = create('g');
    const path = create('path');
    path.setAttribute('d', dots);
    group.dataset.code = code;
    group.append(path);
    group.style.setProperty('--strength', .5 + .5 * Math.sqrt(item.share));
    // Give small islands and city-states a visible mark at phone widths.
    if (size <= 3) {
      const pin = create('circle');
      pin.setAttribute('cx', runs[0]);
      pin.setAttribute('cy', runs[1]);
      pin.setAttribute('r', 1.1);
      group.append(pin);
    }
    item.shape = group;
    svg.append(group);
  }
  land.setAttribute('d', background);

  // Honor the full marker first, then cover the gaps between adjacent dots.
  function regionAt(event) {
    const marker = event.target.closest('g');
    if (marker) return marker.dataset.code;
    const transform = svg.getScreenCTM();
    const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse());
    let code = points.get(Math.round(y) * 176 + Math.round(x)) || null;
    // A dot can be only two pixels across on a phone. Snap near misses to the closest mark.
    if (!code && event.pointerType === 'touch') {
      let closest = 12 / transform.a;
      for (const [index, candidate] of points) {
        const distance = Math.hypot(index % 176 - x, Math.floor(index / 176) - y);
        if (distance < closest) {
          closest = distance;
          code = candidate;
        }
      }
    }
    return code;
  }
  svg.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    const code = regionAt(event);
    svg.style.cursor = code ? 'pointer' : '';
    hover(code);
  });
  svg.addEventListener('pointerleave', () => hover(null));
  svg.addEventListener('click', event => select(regionAt(event)));
}
