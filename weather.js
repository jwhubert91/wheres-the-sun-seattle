/**
 * One small forecast request for every place (Open-Meteo, no API key), kept for
 * half an hour so reloads and tab switches cost nothing, plus the rule for
 * what counts as sun.
 */

import { PLACES } from './locations.js';

const ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
const CACHE_KEY = 'sun-forecast-v1';
const PLACE_IDS = PLACES.map((place) => place.id).join();

export const FRESH_FOR_MS = 30 * 60 * 1000;

function readCache() {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY));
    return cached?.ids === PLACE_IDS ? cached : null;
  } catch {
    return null;
  }
}

async function fetchForecast() {
  // Four hourly variables over two days is the smallest request that answers
  // "now" and "tomorrow". Open-Meteo bills one call per place at this size.
  const params = new URLSearchParams({
    latitude: PLACES.map((place) => place.lat.toFixed(2)).join(),
    longitude: PLACES.map((place) => place.lon.toFixed(2)).join(),
    hourly: 'cloud_cover,weather_code,is_day,temperature_2m',
    temperature_unit: 'fahrenheit',
    timezone: 'America/Los_Angeles',
    timeformat: 'unixtime',
    forecast_days: '2',
  });
  const response = await fetch(`${ENDPOINT}?${params}`);
  if (!response.ok) throw new Error(`Open-Meteo answered ${response.status}`);
  const results = [].concat(await response.json());

  return {
    ids: PLACE_IDS,
    checkedAt: Date.now(),
    times: results[0].hourly.time, // unix seconds, the same hours for every place
    places: results.map(({ hourly }) => ({
      cloud: hourly.cloud_cover,
      code: hourly.weather_code,
      day: hourly.is_day,
      temp: hourly.temperature_2m.map(Math.round),
    })),
  };
}

/**
 * The forecast, from the half-hour cache when it is fresh. If the network
 * fails, an older forecast that still covers the present is better than nothing.
 */
export async function getForecast() {
  const cached = readCache();
  if (cached && Date.now() - cached.checkedAt < FRESH_FOR_MS) return cached;
  try {
    const fresh = await fetchForecast();
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(fresh));
    } catch {
      // Private browsing or a full disk: carry on without the cache.
    }
    return fresh;
  } catch (error) {
    if (cached && cached.times.at(-1) * 1000 > Date.now()) return cached;
    throw error;
  }
}

/**
 * 'sun'    daytime, dry, and a quarter of the sky or less in cloud
 * 'breaks' daytime, dry, some sun getting through
 * 'cloud'  everything else, including night
 */
export function skyAt(hours, i) {
  const cloud = hours.cloud[i];
  const code = hours.code[i]; // WMO code: 0-3 describe cloud, 45 and up are fog, rain and snow
  if (hours.day[i] !== 1 || code >= 45) return 'cloud';
  if (cloud <= 25 || (code <= 1 && cloud <= 35)) return 'sun';
  if (cloud <= 65 && code <= 2) return 'breaks';
  return 'cloud';
}

const WET_WORDS = [
  [48, 'foggy'],
  [57, 'drizzly'],
  [67, 'rainy'],
  [77, 'snowy'],
  [82, 'showery'],
  [86, 'snowy'],
  [99, 'stormy'],
];

/** A short phrase like "46° and clear". */
export function describe(hours, i) {
  const sky = skyAt(hours, i);
  const code = hours.code[i];
  let word = 'cloudy';
  if (sky === 'sun') word = hours.cloud[i] <= 10 ? 'clear' : 'sunny';
  else if (sky === 'breaks') word = 'partly sunny';
  else if (hours.day[i] !== 1 && code < 45) word = 'dark';
  else if (code >= 45) word = WET_WORDS.find(([max]) => code <= max)[1];
  else if (code === 3) word = 'overcast';
  return `${hours.temp[i]}° and ${word}`;
}
