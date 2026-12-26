/**
 * Live weather fetching (Open-Meteo, no API key required),
 * geographic distance & travel estimates, and sun classification logic.
 */

import { LOCATIONS, SEATTLE_ORIGIN } from './locations.js';

const OPEN_METEO_ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
const BATCH_SIZE = 36;

// WMO Weather Interpretation Codes
export const WMO_LABELS = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Foggy',
  48: 'Freezing fog',
  51: 'Light drizzle',
  53: 'Drizzle',
  55: 'Heavy drizzle',
  56: 'Freezing drizzle',
  57: 'Heavy freezing drizzle',
  61: 'Light rain',
  63: 'Rain',
  65: 'Heavy rain',
  66: 'Freezing rain',
  67: 'Heavy freezing rain',
  71: 'Light snow',
  73: 'Snow',
  75: 'Heavy snow',
  77: 'Snow grains',
  80: 'Rain showers',
  81: 'Moderate showers',
  82: 'Heavy showers',
  85: 'Snow showers',
  86: 'Heavy snow showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm & hail',
  99: 'Severe storm',
};

export function getWmoLabel(code) {
  return WMO_LABELS[code] ?? 'Variable clouds';
}

export function isPrecipitationOrFog(code) {
  return code >= 45;
}

/**
 * Great-circle distance in statute miles using the Haversine formula.
 */
export function haversineMiles(lat1, lon1, lat2, lon2) {
  const R = 3958.7613;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Cardinal compass bearing from point 1 to point 2 (e.g., "ESE", "NW").
 */
export function compassBearing(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const toDeg = (rad) => (rad * 180) / Math.PI;
  const y = Math.sin(toRad(lon2 - lon1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lon2 - lon1));
  const brng = (toDeg(Math.atan2(y, x)) + 360) % 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(brng / 45) % 8];
}

/**
 * Realistic travel time estimate from Seattle.
 * Accounts for Puget Sound ferries, road winding factor (~1.24x), and flights > 480 mi.
 */
export function estimateTravel(loc, miles) {
  if (loc.isOrigin || miles < 1) {
    return { mode: 'here', label: 'Right here', short: '0 min' };
  }

  // Hawaii / overseas / long-haul
  const overseasRegions = new Set(['HI', 'Mexico', 'Japan', 'New Zealand', 'Australia', 'Portugal', 'AK']);
  if (miles > 480 || overseasRegions.has(loc.region)) {
    const flightHours = miles / 490 + 0.55; // cruise + taxi/climb buffer
    const formatted = formatDuration(Math.round(flightHours * 60));
    return {
      mode: 'flight',
      label: `~${formatted} flight`,
      short: `${formatted} flight`,
    };
  }

  // Driving (+ optional ferry for islands / Olympic Peninsula)
  const roadMiles = miles * (loc.ferryMinutes ? 1.15 : 1.24);
  const avgMph = miles < 40 ? 42 : miles < 120 ? 54 : 60;
  const driveMins = Math.round((roadMiles / avgMph) * 60) + (loc.ferryMinutes ?? 0);
  const formatted = formatDuration(driveMins);
  const suffix = loc.ferryMinutes ? 'drive + ferry' : 'drive';
  return {
    mode: loc.ferryMinutes ? 'ferry' : 'drive',
    label: `~${formatted} ${suffix}`,
    short: `${formatted} ${loc.ferryMinutes ? 'w/ ferry' : 'drive'}`,
  };
}

export function formatDuration(totalMinutes) {
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hrs === 0) return `${Math.max(10, Math.round(mins / 5) * 5)} min`;
  const roundedMins = Math.round(mins / 5) * 5;
  if (roundedMins === 60) return `${hrs + 1} hr`;
  if (roundedMins === 0) return `${hrs} hr`;
  return `${hrs} hr ${roundedMins} min`;
}

/**
 * Format an Open-Meteo local ISO timestamp (e.g. "2026-12-26T16:22") into "4:22 PM".
 */
export function formatLocalTime(isoString) {
  if (!isoString || !isoString.includes('T')) return '';
  const [, timePart] = isoString.split('T');
  const [hStr, mStr] = timePart.split(':');
  const h = Number(hStr);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${suffix}`;
}

/**
 * Evaluate whether a location is sunny right now
 * (clear or mainly clear, <= 25% cloud cover, no precip/fog, daytime).
 */
export function evaluateNowSun(current) {
  const isDay = current.is_day === 1;
  const clouds = Math.round(current.cloud_cover ?? 100);
  const code = current.weather_code ?? 3;
  const precip = isPrecipitationOrFog(code);

  const cloudCutoff = 25;
  const maxCode = 1;

  // Consider sunny if daytime, no rain/snow/fog, and either cloud cover is below cutoff
  // OR WMO says clear/mainly clear with clouds slightly near threshold.
  const isSunny =
    isDay &&
    !precip &&
    (clouds <= cloudCutoff || (code <= maxCode && clouds <= cloudCutoff + 10));

  // Partly sunny / sunbreaks (even if not meeting strict bar)
  const isPartlySunny = isDay && !precip && !isSunny && clouds <= 65 && code <= 2;

  // Compute a 0-100 brightness score for tie-breaking & UI meter
  let sunScore = 0;
  if (isDay && !precip) {
    sunScore = Math.max(0, Math.min(100, 100 - clouds));
    if (code === 0) sunScore = Math.min(100, sunScore + 8);
    if (code === 3) sunScore = Math.min(sunScore, 22);
  }

  let statusLabel = getWmoLabel(code);
  let skyTier = 'cloudy'; // 'sunny' | 'partly' | 'cloudy' | 'night'
  if (!isDay) {
    skyTier = 'night';
    statusLabel = precip ? `${getWmoLabel(code)} (night)` : clouds <= 25 ? 'Clear night' : 'After dark';
  } else if (isSunny) {
    skyTier = 'sunny';
    if (clouds <= 10 && code === 0) statusLabel = 'Crystal clear';
    else if (clouds <= 25) statusLabel = 'Sunny';
    else statusLabel = 'Mostly sunny';
  } else if (isPartlySunny) {
    skyTier = 'partly';
    statusLabel = 'Sunbreaks';
  } else {
    skyTier = 'cloudy';
  }

  return {
    isDay,
    isSunny,
    isPartlySunny,
    clouds,
    code,
    sunScore,
    statusLabel,
    skyTier,
  };
}

/**
 * Calculate how many consecutive sunny/clear daytime hours remain from the current hour.
 */
function computeRemainingSunHours(hourly, currentIso) {
  if (!hourly?.time?.length || !currentIso) return 0;
  const currentPrefix = currentIso.slice(0, 13); // "YYYY-MM-DDTHH"
  const startIdx = hourly.time.findIndex((t) => t.startsWith(currentPrefix));
  if (startIdx === -1) return 0;

  const cloudCutoff = 35;
  let count = 0;
  for (let i = startIdx; i < Math.min(hourly.time.length, startIdx + 14); i++) {
    const isDay = hourly.is_day[i] === 1;
    const clouds = hourly.cloud_cover[i] ?? 100;
    const code = hourly.weather_code[i] ?? 3;
    if (!isDay || isPrecipitationOrFog(code) || clouds > cloudCutoff) break;
    count++;
  }
  return count;
}

/**
 * Evaluate tomorrow's midday window (11:00 - 15:00 local time) for a location.
 */
function evaluateTomorrowMidday(hourly, daily) {
  if (!hourly?.time?.length || !daily?.time?.[1]) {
    return null;
  }
  const tomorrowDate = daily.time[1]; // "YYYY-MM-DD"
  const middayIndices = [];
  for (let i = 0; i < hourly.time.length; i++) {
    const t = hourly.time[i];
    if (!t.startsWith(tomorrowDate)) continue;
    const hr = Number(t.slice(11, 13));
    if (hr >= 11 && hr <= 15) middayIndices.push(i);
  }

  if (middayIndices.length === 0) return null;

  const avgClouds = Math.round(
    middayIndices.reduce((sum, idx) => sum + (hourly.cloud_cover[idx] ?? 100), 0) /
      middayIndices.length
  );
  const avgTemp = Math.round(
    middayIndices.reduce((sum, idx) => sum + (hourly.temperature_2m[idx] ?? 50), 0) /
      middayIndices.length
  );
  const worstCode = Math.max(...middayIndices.map((idx) => hourly.weather_code[idx] ?? 3));
  const precip = isPrecipitationOrFog(worstCode);
  const cloudCutoff = 30;
  const isSunny = !precip && avgClouds <= cloudCutoff;
  const isPartlySunny = !precip && !isSunny && avgClouds <= 65;

  const sunshineHrs =
    daily.sunshine_duration?.[1] != null
      ? Math.round((daily.sunshine_duration[1] / 3600) * 10) / 10
      : null;

  let statusLabel = getWmoLabel(worstCode);
  let skyTier = 'cloudy';
  if (isSunny) {
    skyTier = 'sunny';
    statusLabel = avgClouds <= 15 ? 'Sunny' : 'Mostly sunny';
  } else if (isPartlySunny) {
    skyTier = 'partly';
    statusLabel = 'Partly sunny';
  }

  return {
    isDay: true,
    isSunny,
    isPartlySunny,
    clouds: avgClouds,
    temp: avgTemp,
    highTemp: daily.temperature_2m_max?.[1] != null ? Math.round(daily.temperature_2m_max[1]) : avgTemp,
    code: worstCode,
    sunScore: precip ? 0 : Math.max(0, 100 - avgClouds),
    statusLabel,
    skyTier,
    sunshineHrs,
    date: tomorrowDate,
  };
}

/**
 * Find the next sunny hour in Seattle within the next 48 hours.
 */
export function findNextSeattleSun(seattleData) {
  const hourly = seattleData?.raw?.hourly;
  const currentIso = seattleData?.raw?.current?.time;
  if (!hourly?.time?.length || !currentIso) return null;

  const currentPrefix = currentIso.slice(0, 13);
  const startIdx = Math.max(0, hourly.time.findIndex((t) => t.startsWith(currentPrefix)));
  const cloudCutoff = 30;

  for (let i = startIdx + 1; i < hourly.time.length; i++) {
    const isDay = hourly.is_day[i] === 1;
    const clouds = hourly.cloud_cover[i] ?? 100;
    const code = hourly.weather_code[i] ?? 3;
    if (isDay && !isPrecipitationOrFog(code) && clouds <= cloudCutoff) {
      const iso = hourly.time[i];
      const todayDate = currentIso.slice(0, 10);
      const isToday = iso.startsWith(todayDate);
      return {
        iso,
        dayLabel: isToday ? 'Today' : 'Tomorrow',
        timeLabel: formatLocalTime(iso),
        clouds: Math.round(clouds),
        temp: Math.round(hourly.temperature_2m[i]),
      };
    }
  }
  return null;
}

/**
 * Build a Google Maps directions URL from Seattle to the chosen location.
 */
export function buildDirectionsUrl(loc, travelMode) {
  const origin = `${SEATTLE_ORIGIN.lat},${SEATTLE_ORIGIN.lon}`;
  const destination = encodeURIComponent(`${loc.name}, ${loc.region}`);
  if (travelMode === 'flight') {
    return `https://www.google.com/travel/flights?q=Flights+from+Seattle+to+${destination}`;
  }
  return `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${loc.lat},${loc.lon}&travelmode=driving`;
}

/**
 * Fetch live Open-Meteo weather for all curated locations in parallel batches.
 */
export async function fetchAllWeather() {
  const batches = [];
  for (let i = 0; i < LOCATIONS.length; i += BATCH_SIZE) {
    batches.push(LOCATIONS.slice(i, i + BATCH_SIZE));
  }

  const batchResults = await Promise.all(
    batches.map(async (batch) => {
      const lats = batch.map((l) => l.lat.toFixed(4)).join(',');
      const lons = batch.map((l) => l.lon.toFixed(4)).join(',');
      const params = new URLSearchParams({
        latitude: lats,
        longitude: lons,
        current:
          'temperature_2m,apparent_temperature,is_day,cloud_cover,weather_code,wind_speed_10m,direct_radiation',
        hourly: 'cloud_cover,weather_code,is_day,temperature_2m',
        daily: 'sunrise,sunset,sunshine_duration,temperature_2m_max',
        temperature_unit: 'fahrenheit',
        wind_speed_unit: 'mph',
        timezone: 'auto',
        forecast_days: '2',
      });

      const res = await fetch(`${OPEN_METEO_ENDPOINT}?${params.toString()}`);
      if (!res.ok) {
        throw new Error(`Weather API responded with HTTP ${res.status}`);
      }
      const json = await res.json();
      return Array.isArray(json) ? json : [json];
    })
  );

  const rawByIndex = batchResults.flat();

  return LOCATIONS.map((loc, idx) => {
    const raw = rawByIndex[idx];
    const miles = loc.isOrigin
      ? 0
      : Math.round(haversineMiles(SEATTLE_ORIGIN.lat, SEATTLE_ORIGIN.lon, loc.lat, loc.lon));
    const bearing = loc.isOrigin
      ? ''
      : compassBearing(SEATTLE_ORIGIN.lat, SEATTLE_ORIGIN.lon, loc.lat, loc.lon);
    const travel = estimateTravel(loc, miles);

    const current = raw?.current ?? {};
    const daily = raw?.daily ?? {};

    return {
      ...loc,
      miles,
      bearing,
      travel,
      raw,
      temp: Math.round(current.temperature_2m ?? 0),
      feelsLike: Math.round(current.apparent_temperature ?? current.temperature_2m ?? 0),
      windMph: Math.round(current.wind_speed_10m ?? 0),
      directRadiation: Math.round(current.direct_radiation ?? 0),
      localTime: formatLocalTime(current.time),
      sunrise: formatLocalTime(daily.sunrise?.[0]),
      sunset: formatLocalTime(daily.sunset?.[0]),
      timezoneAbbr: raw?.timezone_abbreviation ?? '',
    };
  });
}

/**
 * Derive view-ready weather evaluations for all locations given mode & strictness.
 */
export function evaluateLocations(enrichedLocations, mode = 'now') {
  return enrichedLocations
    .map((loc) => {
      const evalData =
        mode === 'tomorrow'
          ? evaluateTomorrowMidday(loc.raw?.hourly, loc.raw?.daily) ??
            evaluateNowSun(loc.raw?.current ?? {})
          : {
              ...evaluateNowSun(loc.raw?.current ?? {}),
              temp: loc.temp,
              remainingSunHrs: computeRemainingSunHours(
                loc.raw?.hourly,
                loc.raw?.current?.time
              ),
            };

      return {
        ...loc,
        eval: evalData,
      };
    })
    .sort((a, b) => a.miles - b.miles);
}
