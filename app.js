/**
 * Where's the sun, Seattle?
 * One question, one answer: the nearest place with sun at the hour you pick.
 */

import { PLACES, directionsUrl } from './locations.js';
import { BORDER_PATH, LAND_PATH, project } from './map.js';
import { FRESH_FOR_MS, describe, getForecast, skyAt } from './weather.js';

const $ = (id) => document.getElementById(id);
const els = {
  lead: $('lead'),
  place: $('place'),
  detail: $('detail'),
  note: $('note'),
  go: $('go'),
  retry: $('retry'),
  when: $('when'),
  track: $('track'),
  hour: $('hour'),
  ticks: $('ticks'),
  credit: $('credit'),
  map: $('map'),
  light: $('light'),
  route: $('route'),
  spots: $('spots'),
  labels: $('labels'),
  picked: $('picked'),
  zoom: $('zoom'),
};

const TIME_ZONE = 'America/Los_Angeles';
const hourText = new Intl.DateTimeFormat('en-US', { hour: 'numeric', timeZone: TIME_ZONE });
const dateText = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE });
const clockText = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

// Every place with its position on the map. `index` matches the forecast rows.
const SPOTS = PLACES.map((place, index) => {
  const [x, y] = project(place.lat, place.lon);
  return { ...place, index, x, y };
});
const HOME = SPOTS[0];

const [westX, northY] = project(50.3, -126.6);
const [eastX, southY] = project(32.1, -110.4);
const WHOLE_WEST = [westX, northY, eastX - westX, southY - northY];
const AROUND_HOME = [HOME.x - 95, HOME.y - 85, 170, 170];

const state = {
  forecast: null,
  nowIndex: 0, // the forecast hour we are in
  hours: [], // forecast hours on offer: daylight in Seattle, from now through tomorrow
  position: 0, // where the slider sits in `hours`
  picked: null, // id of a place tapped on the map
  wide: false, // zoomed out to the whole West
  frame: null, // the map's current viewBox
  loading: false,
};

/* ---------- Time ---------- */

function findHours() {
  const { times, places } = state.forecast;
  const chosen = state.position > 0 ? state.hours[state.position] : null;
  const now = Date.now() / 1000;

  let nowIndex = 0;
  while (nowIndex + 1 < times.length && times[nowIndex + 1] <= now) nowIndex++;

  const hours = [];
  for (let i = nowIndex; i < times.length; i++) {
    if (places[0].day[i] === 1) hours.push(i);
  }

  state.nowIndex = nowIndex;
  state.hours = hours.length ? hours : [nowIndex];
  state.position = Math.max(0, state.hours.indexOf(chosen));
}

const isTomorrow = (i) =>
  dateText.format(state.forecast.times[i] * 1000) !== dateText.format(Date.now());

function when(i) {
  if (i === state.nowIndex) return 'right now';
  const hour = hourText.format(state.forecast.times[i] * 1000);
  return `${isTomorrow(i) ? 'tomorrow' : 'today'} at ${hour}`;
}

function renderSlider() {
  const { hours } = state;
  const last = hours.length - 1;
  const seattle = state.forecast.places[0];
  const colors = { sun: 'var(--sun)', breaks: 'var(--sun-pale)', cloud: 'var(--cloud)' };

  els.hour.max = String(Math.max(1, last));
  els.hour.value = String(state.position);
  els.hour.disabled = last < 1;

  // The track shows Seattle's own sky hour by hour, so you can see when home clears up.
  const stops = hours.map((i, j) => {
    const from = last ? Math.max(0, (j - 0.5) / last) : 0;
    const to = last ? Math.min(1, (j + 0.5) / last) : 1;
    return `${colors[skyAt(seattle, i)]} ${from * 100}% ${to * 100}%`;
  });
  els.track.style.background = `linear-gradient(to right, ${stops.join(', ')})`;

  const startsNow = hours[0] === state.nowIndex;
  const firstTomorrow = hours.findIndex(isTomorrow);
  const first = startsNow ? 'Now' : `${when(hours[0]).replace(' at', ',')}`;
  let ticks = `<span style="--at:0">${first.charAt(0).toUpperCase()}${first.slice(1)}</span>`;
  if (firstTomorrow > 0) ticks += `<span style="--at:${firstTomorrow / last}">Tomorrow</span>`;
  els.ticks.innerHTML = ticks;
  els.when.hidden = false;
}

/* ---------- The answer ---------- */

function renderAnswer(i, skies, winner) {
  const { places } = state.forecast;
  const isNow = i === state.nowIndex;
  const time = when(i);
  const sundown = places[0].day[state.nowIndex] === 1 ? '' : 'The sun’s down in Seattle. ';
  const seattle = describe(places[0], i);

  let lead;
  let place;
  let detail;
  let note = '';
  let link = null;

  if (!winner) {
    lead = `${sundown}Cloud everywhere ${time}.`;
    place = 'No sun';
    detail = `None of the ${SPOTS.length - 1} places we check, from Vancouver to Phoenix, has clear sky. Drag the sun along the day to find the next break.`;
  } else {
    const closest =
      skies[winner.index] === 'sun'
        ? `The closest sun ${time} is`
        : `No full sun ${time}. The closest sunbreaks are`;
    if (winner.home) {
      lead = `${sundown}${closest}`;
      place = 'Right here';
      detail = isNow ? `Seattle is ${seattle}. Go outside.` : `Expect ${seattle} in Seattle.`;
    } else {
      const there = describe(places[winner.index], i);
      const where = `${winner.miles.toLocaleString()} miles ${winner.direction}${winner.in ? ` in ${winner.in}` : ''}, ${winner.travel.text}.`;
      lead = `${sundown}${closest} in`;
      place = winner.name;
      detail = isNow
        ? `${where} It’s ${there} there. Seattle is ${seattle}.`
        : `${where} Expect ${there} there, ${seattle} in Seattle.`;
      note = winner.note;
      link = winner;
    }
  }

  els.lead.textContent = lead;
  els.place.textContent = place;
  els.detail.textContent = detail;
  els.note.textContent = note;
  els.retry.hidden = true;
  els.go.hidden = !link;
  if (link) {
    els.go.href = directionsUrl(link);
    els.go.textContent = link.travel.byPlane ? 'Find flights' : 'Get directions';
  }
  els.hour.setAttribute('aria-valuetext', time);
}

function renderCredit() {
  const checked = clockText.format(state.forecast.checkedAt);
  const old = Date.now() - state.forecast.checkedAt > FRESH_FOR_MS;
  els.credit.innerHTML = `Forecast from <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>, checked at ${checked}${
    old ? ' (couldn’t refresh just now)' : ''
  }. Distances are straight lines from downtown Seattle and travel times are estimated.`;
}

function renderError() {
  els.lead.textContent = 'Couldn’t load the forecast.';
  els.place.textContent = '';
  els.detail.textContent = 'Check your connection, then try again.';
  els.note.textContent = '';
  els.go.hidden = true;
  els.retry.hidden = false;
  els.when.hidden = true;
}

/* ---------- The map ---------- */

const RAYS = Array.from({ length: 8 }, (_, n) => {
  const a = (n * Math.PI) / 4;
  const p = (r) => `${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`;
  return `M${p(12)}L${p(16.5)}`;
}).join('');

const at = (spot) => `style="--x:${spot.x.toFixed(1)};--y:${spot.y.toFixed(1)}"`;

function renderMap(i, skies, winner) {
  const { places } = state.forecast;
  const rank = (spot) =>
    spot === winner ? 4 : spot.home ? 3 : { sun: 2, breaks: 1, cloud: 0 }[skies[spot.index]];
  const drawn = [...SPOTS].sort((a, b) => rank(a) - rank(b));

  // Pools of light on the land wherever there is sun.
  els.light.innerHTML = drawn
    .filter((spot) => skies[spot.index] !== 'cloud')
    .map((spot) => `<circle class="pool ${skies[spot.index]}" ${at(spot)} r="64" fill="url(#sunlight)" />`)
    .join('');

  els.spots.innerHTML = drawn
    .map((spot) => {
      const sky = skies[spot.index];
      const about = `${spot.name}, ${describe(places[spot.index], i)}${spot.home ? '' : `, ${spot.miles} miles away`}`;
      let mark = `<circle class="dot ${sky}" r="${{ sun: 6, breaks: 5, cloud: 3.5 }[sky]}" />`;
      if (spot === winner) {
        mark = `<circle class="pulse" r="9" /><path class="rays" d="${RAYS}" /><circle class="dot sun" r="8.5" />`;
      } else if (spot.home) {
        mark = `<circle class="dot home" r="6.5" />`;
      }
      return `<g class="spot" ${at(spot)} data-id="${spot.id}" tabindex="0" role="button" aria-label="${about}"><circle class="hit" r="15" />${mark}</g>`;
    })
    .join('');

  // Labels only for Seattle, the answer, and whatever you tapped. The answer's name
  // sits above or below its sun, away from Seattle; the others sit beside their dots.
  const frame = state.wide ? WHOLE_WEST : frameAround(winner);
  const picked = SPOTS.find((spot) => spot.id === state.picked);
  const beside = (spot, onLeft) =>
    `<text class="label" ${at(spot)} x="${onLeft ? -13 : 13}" y="5" text-anchor="${onLeft ? 'end' : 'start'}">${spot.name}</text>`;
  let labels = '';
  if (winner) {
    const above = winner.y < HOME.y;
    labels += `<text class="label strong" ${at(winner)} y="${above ? -25 : 37}" text-anchor="middle">${winner.name}</text>`;
  }
  if (winner !== HOME) labels += beside(HOME, winner ? winner.x >= HOME.x : false);
  if (picked && picked !== winner && picked !== HOME) labels += beside(picked, picked.x > frame[0] + frame[2] / 2);
  els.labels.innerHTML = labels;

  // What you tapped, spelled out in the corner of the map.
  els.picked.hidden = !picked;
  if (picked) {
    els.picked.textContent = `${picked.name}: ${describe(places[picked.index], i)}${picked.home ? '' : `, ${picked.miles.toLocaleString()} miles away`}`;
  }

  // A dotted hop from Seattle to the answer.
  if (winner && !winner.home) {
    const dx = winner.x - HOME.x;
    const dy = winner.y - HOME.y;
    const cx = HOME.x + dx / 2 - dy * 0.14;
    const cy = HOME.y + dy / 2 + dx * 0.14;
    els.route.setAttribute('d', `M${HOME.x},${HOME.y}Q${cx},${cy} ${winner.x},${winner.y}`);
  } else {
    els.route.setAttribute('d', '');
  }

  els.zoom.hidden = false;
  els.zoom.textContent = state.wide ? 'Zoom in' : 'Zoom out';
  moveTo(frame);
}

/** A square around Seattle and the answer, with room for their labels. */
function frameAround(winner) {
  if (!winner || winner.home) return AROUND_HOME;
  const side = Math.max(170, Math.max(Math.abs(winner.x - HOME.x), Math.abs(winner.y - HOME.y)) * 1.75);
  return [(winner.x + HOME.x - side) / 2, (winner.y + HOME.y - side) / 2, side, side];
}

function showFrame(frame) {
  state.frame = frame;
  els.map.setAttribute('viewBox', frame.map((n) => n.toFixed(2)).join(' '));
  // --k is map units per screen pixel, so dots and labels keep their size at any zoom.
  const box = els.map.getBoundingClientRect();
  const pixelsPerUnit = Math.min(box.width / frame[2], box.height / frame[3]) || 1;
  els.map.style.setProperty('--k', (1 / pixelsPerUnit).toFixed(4));
}

let glide = 0;
function moveTo(target) {
  cancelAnimationFrame(glide);
  const from = state.frame;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!from || still || from.every((n, j) => Math.abs(n - target[j]) < 0.01)) {
    showFrame(target);
    return;
  }
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / 550);
    const ease = 1 - (1 - t) ** 3;
    showFrame(from.map((n, j) => n + (target[j] - n) * ease));
    if (t < 1) glide = requestAnimationFrame(step);
  };
  glide = requestAnimationFrame(step);
}

/* ---------- Putting it together ---------- */

function render() {
  const i = state.hours[state.position];
  const skies = state.forecast.places.map((hours) => skyAt(hours, i));
  // SPOTS run nearest to farthest with Seattle first, so the first match is the closest.
  const winner =
    SPOTS.find((spot) => skies[spot.index] === 'sun') ??
    SPOTS.find((spot) => skies[spot.index] === 'breaks') ??
    null;
  renderAnswer(i, skies, winner);
  renderMap(i, skies, winner);
}

async function refresh() {
  if (state.loading) return;
  state.loading = true;
  try {
    state.forecast = await getForecast();
  } catch {
    // Keep showing what we have; only a first load with nothing to show is an error.
    if (!state.forecast) renderError();
    return;
  } finally {
    state.loading = false;
  }
  findHours();
  renderSlider();
  renderCredit();
  render();
}

function pick(target) {
  const id = target.closest?.('.spot')?.dataset.id;
  if (!id || !state.forecast) return;
  state.picked = state.picked === id ? null : id;
  render();
}

$('land').setAttribute('d', LAND_PATH);
$('land-clip').setAttribute('d', LAND_PATH);
$('borders').setAttribute('d', BORDER_PATH);
showFrame(AROUND_HOME);

els.hour.addEventListener('input', () => {
  state.position = Number(els.hour.value);
  render();
});
els.zoom.addEventListener('click', () => {
  state.wide = !state.wide;
  render();
});
els.spots.addEventListener('click', (event) => pick(event.target));
els.spots.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  pick(event.target);
  // The map is redrawn on every change, so hand focus back to the same place.
  els.spots.querySelector(`[data-id="${event.target.dataset.id}"]`)?.focus();
});
els.retry.addEventListener('click', refresh);
window.addEventListener('resize', () => state.frame && showFrame(state.frame));
// Coming back to the tab re-reads the clock, and the network only if the cache has gone stale.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refresh();
});

refresh();
