/**
 * Where's the sun, Seattle? — UI & Map Controller
 */

import { SEATTLE_ORIGIN } from './locations.js';
import {
  buildDirectionsUrl,
  evaluateLocations,
  fetchAllWeather,
  findNextSeattleSun,
} from './weather.js';

const state = {
  rawLocations: [],
  evaluated: [],
  mode: 'now', // 'now' | 'tomorrow'
  tab: 'sunny', // 'sunny' | 'all'
  driveableOnly: false,
  selectedId: null,
  winnerId: null,
  lastUpdated: null,
  loading: false,
};

// DOM references
const els = {
  seattleStatus: document.getElementById('seattle-status'),
  heroCard: document.getElementById('hero-card'),
  errorCard: document.getElementById('error-card'),
  errorDetail: document.getElementById('error-detail'),
  retryBtn: document.getElementById('retry-btn'),
  refreshBtn: document.getElementById('refresh-btn'),
  workspaceGrid: document.getElementById('workspace-grid'),
  mapContainer: document.getElementById('sun-map'),
  mapRouteLabel: document.getElementById('map-route-label'),
  mapInspectCard: document.getElementById('map-inspect-card'),
  fitWinnerBtn: document.getElementById('fit-winner-btn'),
  locationsList: document.getElementById('locations-list'),
  sunnyCount: document.getElementById('sunny-count'),
  allCount: document.getElementById('all-count'),
  driveableOnly: document.getElementById('driveable-only'),
  updatedMeta: document.getElementById('updated-meta'),
};

// Leaflet handles
let map = null;
let markersLayer = null;
let routeLayer = null;

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getSkyIcon(tier) {
  switch (tier) {
    case 'sunny':
      return '☀';
    case 'partly':
      return '⛅';
    case 'night':
      return '☾';
    default:
      return '☁';
  }
}

/**
 * Unwrap destination longitude relative to Seattle so Pacific routes
 * (e.g. Seattle -122° to Tokyo +139° or Sydney +151°) draw across the Pacific.
 */
function unwrapLon(fromLon, toLon) {
  let lon = toLon;
  while (lon - fromLon > 180) lon -= 360;
  while (lon - fromLon < -180) lon += 360;
  return lon;
}

/**
 * Generate a smooth curved arc between two lat/lon points for Leaflet.
 */
function buildCurvedArc(fromLat, fromLon, toLat, toLon, segments = 40) {
  const endLon = unwrapLon(fromLon, toLon);
  const dLat = toLat - fromLat;
  const dLon = endLon - fromLon;
  const dist = Math.hypot(dLat, dLon);
  // Subtle perpendicular bulge proportional to distance
  const bulge = Math.min(8, dist * 0.14);
  const midLat = (fromLat + toLat) / 2 + (dLon >= 0 ? bulge * 0.35 : -bulge * 0.35);
  const midLon = (fromLon + endLon) / 2;

  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const inv = 1 - t;
    const lat = inv * inv * fromLat + 2 * inv * t * midLat + t * t * toLat;
    const lon = inv * inv * fromLon + 2 * inv * t * midLon + t * t * endLon;
    pts.push([lat, lon]);
  }
  return { pts, endLon };
}

function initMap() {
  if (map || typeof window.L === 'undefined') return;

  map = window.L.map(els.mapContainer, {
    center: [SEATTLE_ORIGIN.lat, SEATTLE_ORIGIN.lon],
    zoom: 7,
    zoomControl: true,
    worldCopyJump: false,
  });

  window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 16,
  }).addTo(map);

  routeLayer = window.L.layerGroup().addTo(map);
  markersLayer = window.L.layerGroup().addTo(map);
}

function renderFallbackRadar(evaluated, selected) {
  const width = 620;
  const height = 420;
  const cx = width / 2;
  const cy = height / 2;
  const maxDist = Math.max(250, selected?.miles ? selected.miles * 1.35 : 400);

  const dots = evaluated
    .filter((loc) => !loc.isOrigin && loc.miles <= maxDist)
    .slice(0, 40)
    .map((loc) => {
      const r = Math.min(170, (loc.miles / maxDist) * 165);
      const dx = (loc.lon - SEATTLE_ORIGIN.lon) * Math.cos((SEATTLE_ORIGIN.lat * Math.PI) / 180);
      const dy = -(loc.lat - SEATTLE_ORIGIN.lat);
      const angle = Math.atan2(dy, dx);
      const x = cx + Math.cos(angle) * r;
      const y = cy + Math.sin(angle) * r;
      const isSel = selected && loc.id === selected.id;
      const fill = isSel
        ? '#f59e0b'
        : loc.eval.skyTier === 'sunny'
          ? '#fbbf24'
          : loc.eval.skyTier === 'partly'
            ? '#60a5c7'
            : '#98aab2';
      const rad = isSel ? 7 : loc.eval.skyTier === 'sunny' ? 5 : 3.5;
      return `
        <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${rad}" fill="${fill}" stroke="#fff" stroke-width="1.5" />
        ${
          isSel
            ? `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#eb930e" stroke-width="2" stroke-dasharray="5 4" />
               <text x="${(x + 10).toFixed(1)}" y="${(y + 4).toFixed(1)}" font-size="12" font-weight="700" fill="#132328">${escapeHtml(loc.name)}</text>`
            : ''
        }
      `;
    })
    .join('');

  els.mapContainer.innerHTML = `
    <div class="radar-fallback">
      <svg viewBox="0 0 ${width} ${height}" aria-label="Distance radar from Seattle">
        <circle cx="${cx}" cy="${cy}" r="55" fill="none" stroke="rgba(19,35,40,0.1)" />
        <circle cx="${cx}" cy="${cy}" r="110" fill="none" stroke="rgba(19,35,40,0.1)" />
        <circle cx="${cx}" cy="${cy}" r="165" fill="none" stroke="rgba(19,35,40,0.1)" />
        ${dots}
        <circle cx="${cx}" cy="${cy}" r="7" fill="#1b4d3e" stroke="#fff" stroke-width="2" />
        <text x="${cx + 10}" y="${cy + 4}" font-size="12" font-weight="700" fill="#1b4d3e">Seattle</text>
      </svg>
    </div>
  `;
}

function getSunnyCandidates(evaluated) {
  const nonOrigin = evaluated.filter((loc) => !loc.isOrigin);
  const pureSunny = nonOrigin.filter((loc) => loc.eval.isSunny);
  if (pureSunny.length > 0) {
    return { list: pureSunny, fallbackUsed: false };
  }
  const partly = nonOrigin.filter((loc) => loc.eval.isPartlySunny);
  if (partly.length > 0) {
    return { list: partly, fallbackUsed: true };
  }
  return { list: [], fallbackUsed: true };
}

function getBadgeText(loc, mode, fallbackUsed) {
  if (loc.isOrigin) {
    return mode === 'tomorrow' ? 'SUNNY AT HOME TOMORROW' : 'SUNNY RIGHT HERE';
  }
  if (fallbackUsed) {
    return 'CLOSEST SUNBREAKS RIGHT NOW';
  }
  if (mode === 'tomorrow') {
    return loc.tag ? `TOMORROW'S CLOSEST SUN · ${loc.tag.toUpperCase()}` : "TOMORROW'S CLOSEST SUN";
  }
  if (loc.tag) {
    return `CLOSEST SUN · ${loc.tag.toUpperCase()}`;
  }
  if (loc.miles <= 90) return 'CLOSEST SUN · QUICK ESCAPE';
  if (loc.miles <= 220) return 'CLOSEST SUN · EASY DAY TRIP';
  if (loc.miles <= 480) return 'CLOSEST SUN · ROAD TRIP';
  return 'CLOSEST SUN · FLIGHT NEEDED';
}

function renderSeattleStatus(seattle) {
  if (!seattle) return;
  const dotClass =
    seattle.eval.skyTier === 'sunny'
      ? 'is-sunny'
      : seattle.eval.skyTier === 'partly'
        ? 'is-partly'
        : seattle.eval.skyTier === 'night'
          ? 'is-night'
          : '';

  const prefix = state.mode === 'tomorrow' ? 'Seattle tomorrow' : 'Seattle right now';
  const temp = seattle.eval.temp ?? seattle.temp;
  els.seattleStatus.innerHTML = `
    <span class="status-dot ${dotClass}"></span>
    <span>${prefix}: <strong>${temp}°F</strong> · ${escapeHtml(seattle.eval.statusLabel)} (${seattle.eval.clouds}% clouds)</span>
  `;
}

function renderHero(seattle, winner, sunnyCandidates, fallbackUsed) {
  const isNow = state.mode === 'now';
  const isSeattleNight = isNow && !seattle.eval.isDay;
  const seattleIsSunny = seattle.eval.isSunny;
  const nextSeattleSun = findNextSeattleSun(seattle);

  // Set page mood
  if (seattleIsSunny) {
    document.body.dataset.mood = 'sunny';
  } else if (isSeattleNight) {
    document.body.dataset.mood = 'night';
  } else {
    document.body.dataset.mood = 'escape';
  }

  els.heroCard.className = 'hero-card';
  if (seattleIsSunny) els.heroCard.classList.add('is-seattle-sunny');
  else if (isSeattleNight) els.heroCard.classList.add('is-night-mode');
  else if (winner) els.heroCard.classList.add('is-winner');

  // Case 1: Seattle itself IS sunny!
  if (seattleIsSunny) {
    const backup = sunnyCandidates[0];
    const remainingText =
      isNow && seattle.eval.remainingSunHrs > 0
        ? `~${seattle.eval.remainingSunHrs} hr${seattle.eval.remainingSunHrs === 1 ? '' : 's'} left`
        : isNow && seattle.sunset
          ? `Sunset ${seattle.sunset}`
          : seattle.eval.sunshineHrs != null
            ? `${seattle.eval.sunshineHrs} hrs sunshine`
            : 'Sunny';

    els.heroCard.innerHTML = `
      <div class="hero-grid">
        <div>
          <div class="hero-eyebrow-row">
            <span class="eyebrow-pill">${getBadgeText(seattle, state.mode, false)}</span>
            <span class="eyebrow-pill is-evergreen">0 miles away</span>
          </div>
          <h2 class="hero-headline">
            ${isNow ? 'Look outside — Seattle is sunny!' : 'Seattle gets sun tomorrow!'}
          </h2>
          <p class="hero-quip">
            ${
              isNow
                ? 'Drop everything, grab sunglasses, and soak it in before the marine layer changes its mind.'
                : 'Tomorrow is looking legitimately bright right here in Seattle. No pass crossing required.'
            }
          </p>
          <div class="hero-actions">
            ${
              backup
                ? `<button type="button" class="btn-secondary" id="hero-backup-btn">
                     Next closest sun: ${escapeHtml(backup.name)} (${backup.miles} mi)
                   </button>`
                : ''
            }
          </div>
        </div>
        <div class="hero-metrics">
          <div class="metric-box is-highlight">
            <span class="metric-label">Seattle Sky</span>
            <span class="metric-value">${getSkyIcon('sunny')} ${seattle.eval.clouds}%</span>
            <span class="metric-sub">${escapeHtml(seattle.eval.statusLabel)}</span>
          </div>
          <div class="metric-box">
            <span class="metric-label">Temperature</span>
            <span class="metric-value">${seattle.eval.temp ?? seattle.temp}°F</span>
            <span class="metric-sub">${isNow ? `Feels like ${seattle.feelsLike}°F` : `High ${seattle.eval.highTemp ?? seattle.eval.temp}°F`}</span>
          </div>
          <div class="metric-box">
            <span class="metric-label">${isNow ? 'Sun Window' : 'Daily Sun'}</span>
            <span class="metric-value">${remainingText}</span>
            <span class="metric-sub">${seattle.sunset ? `Sunset ${seattle.sunset}` : 'Pacific Time'}</span>
          </div>
          <div class="metric-box">
            <span class="metric-label">Sunny Nearby</span>
            <span class="metric-value">${sunnyCandidates.length}</span>
            <span class="metric-sub">other spots clear</span>
          </div>
        </div>
      </div>
    `;

    const backupBtn = document.getElementById('hero-backup-btn');
    if (backupBtn && backup) {
      backupBtn.addEventListener('click', () => selectLocation(backup.id, true));
    }
    return;
  }

  // Case 2: No sunny spots anywhere in our list (very rare)
  if (!winner) {
    els.heroCard.innerHTML = `
      <div class="hero-grid">
        <div>
          <div class="hero-eyebrow-row">
            <span class="eyebrow-pill is-slate">WALL-TO-WALL CLOUDS</span>
          </div>
          <h2 class="hero-headline">Even the desert is hiding the sun.</h2>
          <p class="hero-quip">
            None of the ${state.evaluated.length - 1} places we checked have clear skies ${isNow ? 'right now' : 'tomorrow'}.
            ${isNow ? 'Try checking <strong>Tomorrow</strong> instead.' : ''}
          </p>
          ${
            isNow
              ? `<div class="hero-actions">
                   <button type="button" class="btn-primary" id="hero-tomorrow-btn">Check tomorrow</button>
                 </div>`
              : ''
          }
        </div>
      </div>
    `;
    document.getElementById('hero-tomorrow-btn')?.addEventListener('click', () => setMode('tomorrow'));
    return;
  }

  // Case 3: Seattle is cloudy/dark and we found a closest sunny destination!
  const winnerIdx = sunnyCandidates.findIndex((c) => c.id === winner.id);
  const nextCandidate = sunnyCandidates[(winnerIdx + 1) % sunnyCandidates.length];
  const dirUrl = buildDirectionsUrl(winner, winner.travel.mode);
  const dirLabel =
    winner.travel.mode === 'flight' ? 'Search Flights from SEA' : 'Directions from Seattle';

  const nightBannerNote = isSeattleNight
    ? `The sun has set in Seattle${seattle.sunset ? ` (sunset ${seattle.sunset})` : ''}. The closest place where it's still shining right now is `
    : '';

  const hasSunLeft = isNow && winner.eval.remainingSunHrs > 0;
  const sunWindowLabel = isNow
    ? hasSunLeft
      ? 'Sun Left'
      : 'Local Sunset'
    : 'Sunshine Total';

  const sunWindowValue = isNow
    ? hasSunLeft
      ? `~${winner.eval.remainingSunHrs} hr${winner.eval.remainingSunHrs === 1 ? '' : 's'}`
      : winner.sunset || 'Daylight'
    : winner.eval.sunshineHrs != null
      ? `${winner.eval.sunshineHrs} hrs`
      : 'Midday';

  const sunWindowSub = isNow
    ? hasSunLeft
      ? `Local ${winner.localTime || ''} · Sunset ${winner.sunset || '—'}`
      : `Local ${winner.localTime || ''} · Passing window`
    : `Tomorrow forecast (11 AM–3 PM)`;

  const nextSeattleHtml = nextSeattleSun
    ? `Next sunny break in Seattle: <strong>${nextSeattleSun.dayLabel} around ${nextSeattleSun.timeLabel}</strong> (${nextSeattleSun.clouds}% clouds, ${nextSeattleSun.temp}°F)`
    : `No clear sunbreaks forecast in Seattle over the next 48 hours.`;

  els.heroCard.innerHTML = `
    <div class="hero-grid">
      <div>
        <div class="hero-eyebrow-row">
          <span class="eyebrow-pill">${escapeHtml(getBadgeText(winner, state.mode, fallbackUsed))}</span>
          ${
            isSeattleNight
              ? `<span class="eyebrow-pill is-night">After dark in Seattle</span>`
              : ''
          }
          <span class="eyebrow-pill is-slate">${winner.miles.toLocaleString()} mi ${winner.bearing}</span>
        </div>

        <h2 class="hero-headline">
          ${escapeHtml(winner.name)}<span class="hero-region">, ${escapeHtml(winner.region)}</span>
        </h2>

        <p class="hero-quip">
          ${nightBannerNote}${escapeHtml(winner.note)}
        </p>

        <div class="hero-actions">
          <a class="btn-primary ${isSeattleNight ? '' : 'btn-sun'}" href="${escapeHtml(dirUrl)}" target="_blank" rel="noopener noreferrer">
            ${escapeHtml(dirLabel)} ↗
          </a>
          ${
            isSeattleNight
              ? `<button type="button" class="btn-primary" id="hero-tomorrow-btn">
                   Check tomorrow's PNW sun →
                 </button>`
              : ''
          }
          <button type="button" class="btn-secondary" id="hero-center-btn">
            Show on map
          </button>
          ${
            nextCandidate && nextCandidate.id !== winner.id
              ? `<button type="button" class="btn-secondary" id="hero-next-btn">
                   Runner-up: ${escapeHtml(nextCandidate.name)} (${nextCandidate.miles.toLocaleString()} mi) →
                 </button>`
              : ''
          }
        </div>
      </div>

      <div class="hero-metrics">
        <div class="metric-box is-highlight">
          <span class="metric-label">${isNow ? 'Sky Right Now' : 'Tomorrow Sky'}</span>
          <span class="metric-value">${getSkyIcon(winner.eval.skyTier)} ${winner.eval.clouds}% clouds</span>
          <span class="metric-sub">${escapeHtml(winner.eval.statusLabel)}</span>
        </div>

        <div class="metric-box">
          <span class="metric-label">Distance &amp; Travel</span>
          <span class="metric-value">${winner.miles.toLocaleString()} mi</span>
          <span class="metric-sub">${escapeHtml(winner.travel.label)}</span>
        </div>

        <div class="metric-box">
          <span class="metric-label">Temperature</span>
          <span class="metric-value">${winner.eval.temp ?? winner.temp}°F</span>
          <span class="metric-sub">${isNow ? `Feels ${winner.feelsLike}°F · Wind ${winner.windMph} mph` : `Daily high ${winner.eval.highTemp ?? winner.eval.temp}°F`}</span>
        </div>

        <div class="metric-box">
          <span class="metric-label">${escapeHtml(sunWindowLabel)}</span>
          <span class="metric-value">${escapeHtml(sunWindowValue)}</span>
          <span class="metric-sub">${escapeHtml(sunWindowSub)}</span>
        </div>
      </div>
    </div>

    <div class="seattle-outlook-bar">
      <span class="outlook-highlight">
        <span>${getSkyIcon(seattle.eval.skyTier)}</span>
        <span>${nextSeattleHtml}</span>
      </span>
      <span>${sunnyCandidates.length} sunny place${sunnyCandidates.length === 1 ? '' : 's'} found out of ${state.evaluated.length - 1} checked</span>
    </div>
  `;

  document.getElementById('hero-center-btn')?.addEventListener('click', () => {
    selectLocation(winner.id, true);
  });

  document.getElementById('hero-tomorrow-btn')?.addEventListener('click', () => {
    setMode('tomorrow');
  });

  document.getElementById('hero-next-btn')?.addEventListener('click', () => {
    if (nextCandidate) selectLocation(nextCandidate.id, true);
  });
}

function renderMap(evaluated, selected, shouldFitBounds = false) {
  if (typeof window.L === 'undefined') {
    renderFallbackRadar(evaluated, selected);
    return;
  }

  initMap();
  markersLayer.clearLayers();
  routeLayer.clearLayers();

  const seattle = evaluated.find((l) => l.isOrigin);

  // Draw route arc from Seattle to selected destination
  if (selected && !selected.isOrigin) {
    const { pts, endLon } = buildCurvedArc(
      SEATTLE_ORIGIN.lat,
      SEATTLE_ORIGIN.lon,
      selected.lat,
      selected.lon
    );

    window.L.polyline(pts, {
      color: '#eb930e',
      weight: 3.2,
      opacity: 0.85,
      dashArray: '7 7',
      lineCap: 'round',
    }).addTo(routeLayer);

    els.mapRouteLabel.textContent = `Seattle → ${selected.name}, ${selected.region} (${selected.miles.toLocaleString()} mi · ${selected.travel.short})`;

    if (shouldFitBounds) {
      const bounds = window.L.latLngBounds([
        [SEATTLE_ORIGIN.lat, SEATTLE_ORIGIN.lon],
        [selected.lat, endLon],
      ]);
      map.fitBounds(bounds, {
        padding: [58, 58],
        maxZoom: selected.miles < 75 ? 9 : 8,
        animate: true,
        duration: 0.65,
      });
    }
  } else {
    els.mapRouteLabel.textContent = 'Centered on Seattle & Puget Sound';
    if (shouldFitBounds) {
      map.setView([SEATTLE_ORIGIN.lat, SEATTLE_ORIGIN.lon], 8, { animate: true });
    }
  }

  // Add markers for all locations (render cloudy first, sunny on top, selected & Seattle highest)
  const sortedForZ = [...evaluated].sort((a, b) => {
    const rank = (loc) => {
      if (loc.id === selected?.id) return 4;
      if (loc.isOrigin) return 3;
      if (loc.eval.skyTier === 'sunny') return 2;
      if (loc.eval.skyTier === 'partly') return 1;
      return 0;
    };
    return rank(a) - rank(b);
  });

  sortedForZ.forEach((loc) => {
    const displayLon = loc.isOrigin ? loc.lon : unwrapLon(SEATTLE_ORIGIN.lon, loc.lon);
    const isSel = selected && loc.id === selected.id && !loc.isOrigin;

    let html = '';
    let iconSize = [14, 14];
    let zIndexOffset = 0;

    if (loc.isOrigin) {
      html = `
        <div class="marker-pin">
          <div class="marker-seattle"></div>
          <span class="marker-label">Seattle</span>
        </div>
      `;
      iconSize = [20, 20];
      zIndexOffset = 600;
    } else if (isSel) {
      html = `
        <div class="marker-pin">
          <div class="marker-winner"></div>
          <span class="marker-label is-sun">☀ ${escapeHtml(loc.name)} · ${loc.miles.toLocaleString()} mi</span>
        </div>
      `;
      iconSize = [26, 26];
      zIndexOffset = 900;
    } else if (loc.eval.skyTier === 'sunny') {
      html = `<div class="marker-pin"><div class="marker-sunny"></div></div>`;
      iconSize = [15, 15];
      zIndexOffset = 300;
    } else if (loc.eval.skyTier === 'partly') {
      html = `<div class="marker-pin"><div class="marker-partly"></div></div>`;
      iconSize = [12, 12];
      zIndexOffset = 150;
    } else {
      html = `<div class="marker-pin"><div class="marker-cloudy"></div></div>`;
      iconSize = [10, 10];
      zIndexOffset = 50;
    }

    const icon = window.L.divIcon({
      html,
      className: 'leaflet-div-icon',
      iconSize,
      iconAnchor: [iconSize[0] / 2, iconSize[1] / 2],
    });

    const marker = window.L.marker([loc.lat, displayLon], { icon, zIndexOffset });
    marker.bindTooltip(
      `<strong>${escapeHtml(loc.name)}, ${escapeHtml(loc.region)}</strong><br/>${getSkyIcon(loc.eval.skyTier)} ${escapeHtml(loc.eval.statusLabel)} · ${loc.eval.clouds}% clouds · ${loc.eval.temp ?? loc.temp}°F${loc.isOrigin ? '' : ` · ${loc.miles.toLocaleString()} mi`}`,
      { direction: 'top', offset: [0, -8] }
    );
    marker.on('click', () => {
      if (!loc.isOrigin) {
        selectLocation(loc.id, true);
      } else if (seattle) {
        renderInspectCard(seattle);
      }
    });
    marker.addTo(markersLayer);
  });

  renderInspectCard(selected || seattle);
}

function renderInspectCard(loc) {
  if (!loc) {
    els.mapInspectCard.hidden = true;
    return;
  }

  const isWinner = loc.id === state.winnerId;
  const dirUrl = buildDirectionsUrl(loc, loc.travel.mode);

  els.mapInspectCard.hidden = false;
  els.mapInspectCard.innerHTML = `
    <div class="inspect-top">
      <div>
        <p class="inspect-name">${escapeHtml(loc.name)}, ${escapeHtml(loc.region)}</p>
        <p class="inspect-sub">${isWinner ? 'Closest sunny spot · ' : ''}${escapeHtml(loc.area)}</p>
      </div>
      <span class="sky-pill tier-${loc.eval.skyTier}">${getSkyIcon(loc.eval.skyTier)} ${escapeHtml(loc.eval.statusLabel)}</span>
    </div>
    <div class="inspect-stats">
      <span class="inspect-chip">${loc.eval.temp ?? loc.temp}°F</span>
      <span class="inspect-chip">${loc.eval.clouds}% clouds</span>
      ${loc.isOrigin ? '' : `<span class="inspect-chip">${loc.miles.toLocaleString()} mi · ${escapeHtml(loc.travel.short)}</span>`}
    </div>
    ${
      loc.isOrigin
        ? ''
        : `<a class="inspect-link" href="${escapeHtml(dirUrl)}" target="_blank" rel="noopener noreferrer">
             ${loc.travel.mode === 'flight' ? 'Check flights from SEA' : 'Open driving directions'} ↗
           </a>`
    }
  `;
}

function renderList(evaluated) {
  const nonOrigin = evaluated.filter((l) => !l.isOrigin);
  const applyDriveFilter = (arr) =>
    state.driveableOnly ? arr.filter((l) => l.travel.mode !== 'flight') : arr;

  const sunnyAll = applyDriveFilter(nonOrigin.filter((l) => l.eval.isSunny));
  const allFiltered = applyDriveFilter(nonOrigin);

  els.sunnyCount.textContent = String(sunnyAll.length);
  els.allCount.textContent = String(allFiltered.length);

  const items = state.tab === 'sunny' ? sunnyAll : allFiltered;

  if (items.length === 0) {
    const suggestion = state.driveableOnly
      ? 'No sunny spots within driving range. Uncheck "Driveable only" or switch to Tomorrow.'
      : state.mode === 'now'
        ? 'No clear skies found right now. Try checking Tomorrow or switch to "All checked".'
        : 'Every spot checked is forecast to be cloudy tomorrow.';

    els.locationsList.innerHTML = `
      <div class="empty-list">
        <p>${escapeHtml(suggestion)}</p>
        ${
          state.driveableOnly
            ? `<button type="button" class="pill-btn" id="clear-drive-filter">Show flights too</button>`
            : state.mode === 'now'
              ? `<button type="button" class="pill-btn" id="empty-tomorrow-btn">Check tomorrow</button>`
              : ''
        }
      </div>
    `;

    document.getElementById('clear-drive-filter')?.addEventListener('click', () => {
      state.driveableOnly = false;
      els.driveableOnly.checked = false;
      renderAll(false);
    });
    document.getElementById('empty-tomorrow-btn')?.addEventListener('click', () => {
      setMode('tomorrow');
    });
    return;
  }

  els.locationsList.innerHTML = items
    .map((loc, idx) => {
      const isSelected = loc.id === state.selectedId;
      const isTopWinner = loc.id === state.winnerId;
      const rowClasses = [
        'loc-row',
        loc.eval.isSunny ? 'is-sunny' : '',
        isTopWinner ? 'is-top-winner' : '',
        isSelected ? 'is-selected' : '',
      ]
        .filter(Boolean)
        .join(' ');

      return `
        <button type="button" class="${rowClasses}" data-id="${escapeHtml(loc.id)}" role="listitem">
          <span class="loc-rank">${idx + 1}</span>
          <span class="loc-main">
            <span class="loc-title-line">
              <span class="loc-name">${escapeHtml(loc.name)}, ${escapeHtml(loc.region)}</span>
              ${loc.tag ? `<span class="loc-tag">${escapeHtml(loc.tag)}</span>` : ''}
            </span>
            <span class="loc-meta">
              <span>${loc.miles.toLocaleString()} mi ${loc.bearing}</span>
              <span>·</span>
              <span>${escapeHtml(loc.travel.short)}</span>
            </span>
          </span>
          <span class="loc-right">
            <span class="sky-pill tier-${loc.eval.skyTier}">${getSkyIcon(loc.eval.skyTier)} ${escapeHtml(loc.eval.statusLabel)}</span>
            <span class="loc-temp-clouds">${loc.eval.temp ?? loc.temp}°F · ${loc.eval.clouds}%</span>
          </span>
        </button>
      `;
    })
    .join('');

  els.locationsList.querySelectorAll('.loc-row').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-id');
      if (id) selectLocation(id, true);
    });
  });
}

function selectLocation(id, fitMap = true) {
  state.selectedId = id;
  const selected = state.evaluated.find((l) => l.id === id);
  renderMap(state.evaluated, selected, fitMap);
  renderList(state.evaluated);

  // Scroll list row into view smoothly if present
  const activeRow = els.locationsList.querySelector(`.loc-row[data-id="${CSS.escape(id)}"]`);
  activeRow?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function renderAll(resetSelectionToWinner = true) {
  if (!state.rawLocations.length) return;

  state.evaluated = evaluateLocations(state.rawLocations, state.mode);
  const seattle = state.evaluated.find((l) => l.isOrigin);
  const { list: sunnyCandidates, fallbackUsed } = getSunnyCandidates(state.evaluated);
  const winner = seattle.eval.isSunny ? seattle : sunnyCandidates[0] ?? null;

  state.winnerId = winner?.id ?? null;

  if (resetSelectionToWinner || !state.selectedId) {
    state.selectedId = winner?.isOrigin ? sunnyCandidates[0]?.id ?? seattle.id : winner?.id ?? seattle.id;
  }

  const selected = state.evaluated.find((l) => l.id === state.selectedId) ?? winner ?? seattle;

  renderSeattleStatus(seattle);
  renderHero(seattle, winner, sunnyCandidates, fallbackUsed);
  renderMap(state.evaluated, selected, resetSelectionToWinner);
  renderList(state.evaluated);
}

function setMode(mode) {
  if (state.mode === mode) return;
  state.mode = mode;
  document.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.mode === mode);
  });
  renderAll(true);
}

function setTab(tab) {
  state.tab = tab;
  document.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.tab === tab);
  });
  renderList(state.evaluated);
}

function updateTimestamp() {
  if (!state.lastUpdated) return;
  const formatted = state.lastUpdated.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
  els.updatedMeta.textContent = `Live scan updated at ${formatted} · ${state.rawLocations.length} locations`;
}

async function loadWeather() {
  if (state.loading) return;
  state.loading = true;
  els.refreshBtn.classList.add('is-spinning');
  els.errorCard.hidden = true;

  try {
    state.rawLocations = await fetchAllWeather();
    state.lastUpdated = new Date();
    updateTimestamp();
    renderAll(true);
  } catch (err) {
    els.errorCard.hidden = false;
    els.errorDetail.textContent =
      err instanceof Error ? err.message : 'Network request failed while checking live skies.';
    els.seattleStatus.innerHTML = `<span class="status-dot"></span><span>Unable to load live skies</span>`;
  } finally {
    state.loading = false;
    els.refreshBtn.classList.remove('is-spinning');
  }
}

function bindEvents() {
  document.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => setMode(btn.dataset.mode));
  });

  document.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => setTab(btn.dataset.tab));
  });

  els.driveableOnly.addEventListener('change', (e) => {
    state.driveableOnly = e.target.checked;
    renderList(state.evaluated);
  });

  els.refreshBtn.addEventListener('click', () => loadWeather());
  els.retryBtn.addEventListener('click', () => loadWeather());

  els.fitWinnerBtn.addEventListener('click', () => {
    if (state.winnerId) {
      selectLocation(state.winnerId, true);
    }
  });
}

// Boot
bindEvents();
initMap();
loadWeather();
