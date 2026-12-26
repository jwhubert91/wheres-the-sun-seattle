/**
 * The places we check, from the Sound out to the desert, plus everything about
 * them that never changes: distance, direction and a rough travel time from Seattle.
 */

const SEATTLE = { id: 'seattle', name: 'Seattle', lat: 47.6062, lon: -122.3321 };

// `in` is only set outside Washington. `ferry` is minutes on the boat.
const SPOTS = [
  // Puget Sound and the Olympic rain shadow
  { id: 'tacoma', name: 'Tacoma', lat: 47.2529, lon: -122.4443, note: 'Sometimes escapes the Puget Sound Convergence Zone entirely.' },
  { id: 'everett', name: 'Everett', lat: 47.979, lon: -122.2021, note: 'North of the city on Port Gardner Bay.' },
  { id: 'olympia', name: 'Olympia', lat: 47.0379, lon: -122.9007, note: 'South end of Puget Sound, often clearer when storms hug the north.' },
  { id: 'port-townsend', name: 'Port Townsend', lat: 48.117, lon: -122.7604, ferry: 40, note: 'Victorian seaport tucked right inside the Olympic rain shadow.' },
  { id: 'whidbey', name: 'Whidbey Island', lat: 48.219, lon: -122.6863, ferry: 25, note: 'Central Whidbey sits in the sweet spot of the Olympic rain shadow.' },
  { id: 'sequim', name: 'Sequim', lat: 48.0795, lon: -123.1018, ferry: 40, note: 'Famous Olympic rain shadow magic — gets only ~16 inches of rain a year.' },
  { id: 'port-angeles', name: 'Port Angeles', lat: 48.1181, lon: -123.4307, ferry: 40, note: 'Strait of Juan de Fuca views with Hurricane Ridge overhead.' },
  { id: 'anacortes', name: 'Anacortes', lat: 48.5126, lon: -122.6127, note: 'Gateway to the San Juans on the edge of the rain shadow.' },
  { id: 'friday-harbor', name: 'Friday Harbor', lat: 48.5343, lon: -123.0171, ferry: 75, note: 'San Juan Island averages ~247 sunny days a year.' },
  { id: 'bellingham', name: 'Bellingham', lat: 48.7519, lon: -122.4787, note: 'Coastal college town near Mt. Baker and Bellingham Bay.' },
  { id: 'victoria', name: 'Victoria', in: 'British Columbia', lat: 48.4284, lon: -123.3656, ferry: 165, note: 'Clipper ferry away — sheltered by the Olympics just like Sequim.' },
  { id: 'vancouver-bc', name: 'Vancouver', in: 'British Columbia', lat: 49.2827, lon: -123.1207, note: 'Across the border — sometimes clears up before Puget Sound does.' },

  // Over the passes
  { id: 'snoqualmie-pass', name: 'Snoqualmie Pass', lat: 47.4245, lon: -121.4137, note: 'At 3,000 ft, sometimes right above the marine layer.' },
  { id: 'cle-elum', name: 'Cle Elum', lat: 47.1954, lon: -120.9392, note: 'First sunny town east of Snoqualmie Pass — pine trees and blue sky.' },
  { id: 'leavenworth', name: 'Leavenworth', lat: 47.5962, lon: -120.6615, note: 'Bavarian village on the dry side of Stevens Pass.' },
  { id: 'ellensburg', name: 'Ellensburg', lat: 46.9965, lon: -120.5478, note: 'Just past Snoqualmie Pass, where Seattle’s clouds famously break up.' },
  { id: 'wenatchee', name: 'Wenatchee', lat: 47.4235, lon: -120.3103, note: 'Over 200 days of sun a year along the Columbia River.' },
  { id: 'chelan', name: 'Lake Chelan', lat: 47.8409, lon: -120.0167, note: 'Glacial lake flanked by sunny vineyards and dry hillsides.' },
  { id: 'winthrop', name: 'Winthrop', lat: 48.4779, lon: -120.1862, note: 'Crisp Methow Valley sunshine in the North Cascades rain shadow.' },
  { id: 'yakima', name: 'Yakima', lat: 46.6021, lon: -120.5059, note: 'Claims 300 days of sunshine a year — classic Seattle sun-escape.' },
  { id: 'moses-lake', name: 'Moses Lake', lat: 47.1301, lon: -119.2781, note: 'Wide-open high desert skies straight east on I-90.' },
  { id: 'tri-cities', name: 'Tri-Cities', lat: 46.2112, lon: -119.1372, note: 'Desert wine country with some of the clearest skies in Washington.' },
  { id: 'walla-walla', name: 'Walla Walla', lat: 46.0646, lon: -118.343, note: 'Rolling wheat hills, vineyards, and bright southeastern WA skies.' },
  { id: 'spokane', name: 'Spokane', lat: 47.6588, lon: -117.426, note: 'Four distinct seasons and way fewer drizzle days than the coast.' },

  // Oregon
  { id: 'astoria', name: 'Astoria', in: 'Oregon', lat: 46.1879, lon: -123.8313, note: 'Sometimes the coast clears out before the inland fog lifts.' },
  { id: 'portland', name: 'Portland', in: 'Oregon', lat: 45.5152, lon: -122.6784, note: 'Down I-5 — occasionally steals the sun while Seattle sits under gray.' },
  { id: 'hood-river', name: 'Hood River', in: 'Oregon', lat: 45.7054, lon: -121.5215, note: 'Where the Gorge transitions from rainforest to sunny orchard country.' },
  { id: 'newport-or', name: 'Newport', in: 'Oregon', lat: 44.6368, lon: -124.0535, note: 'Central Oregon coast beaches and sea lions.' },
  { id: 'eugene', name: 'Eugene', in: 'Oregon', lat: 44.0521, lon: -123.0868, note: 'Southern Willamette Valley — clears faster than the north.' },
  { id: 'bend', name: 'Bend', in: 'Oregon', lat: 44.0582, lon: -121.3153, note: 'High desert pine air, craft breweries, and ~260 sunny days a year.' },
  { id: 'medford', name: 'Medford', in: 'Oregon', lat: 42.3265, lon: -122.8756, note: 'Rogue Valley warmth well south of the PNW storm track.' },
  { id: 'klamath-falls', name: 'Klamath Falls', in: 'Oregon', lat: 42.2249, lon: -121.7817, note: 'Oregon’s “City of Sunshine” — nearly 300 sunny days a year.' },

  // Farther out, so there is always an answer
  { id: 'boise', name: 'Boise', in: 'Idaho', lat: 43.615, lon: -116.2023, note: 'Dry Treasure Valley air and bright foothills.' },
  { id: 'redding', name: 'Redding', in: 'California', lat: 40.5865, lon: -122.3917, note: 'One of the sunniest cities in the entire United States.' },
  { id: 'reno', name: 'Reno', in: 'Nevada', lat: 39.5296, lon: -119.8138, note: 'Sierra Nevada rain shadow keeps Reno bright most of the year.' },
  { id: 'sacramento', name: 'Sacramento', in: 'California', lat: 38.5816, lon: -121.4944, note: 'Reliable Central Valley sunshine.' },
  { id: 'san-francisco', name: 'San Francisco', in: 'California', lat: 37.7749, lon: -122.4194, note: 'Quick 2-hour flight south — watch out for Karl the Fog, though.' },
  { id: 'las-vegas', name: 'Las Vegas', in: 'Nevada', lat: 36.1699, lon: -115.1398, note: 'Over 300 sunny days a year — direct flight from Sea-Tac.' },
  { id: 'los-angeles', name: 'Los Angeles', in: 'California', lat: 34.0522, lon: -118.2437, note: 'Classic winter Vitamin D rescue flight out of SEA.' },
  { id: 'palm-springs', name: 'Palm Springs', in: 'California', lat: 33.8303, lon: -116.5453, note: 'Mid-century pools and practically guaranteed desert sunshine.' },
  { id: 'phoenix', name: 'Phoenix', in: 'Arizona', lat: 33.4484, lon: -112.074, note: 'The sunniest major metro in the U.S. — pure Vitamin D.' },
];

const rad = (deg) => (deg * Math.PI) / 180;

function milesFromSeattle({ lat, lon }) {
  const a =
    Math.sin(rad(lat - SEATTLE.lat) / 2) ** 2 +
    Math.cos(rad(SEATTLE.lat)) * Math.cos(rad(lat)) * Math.sin(rad(lon - SEATTLE.lon) / 2) ** 2;
  return Math.round(2 * 3958.76 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function directionFromSeattle({ lat, lon }) {
  const y = Math.sin(rad(lon - SEATTLE.lon)) * Math.cos(rad(lat));
  const x =
    Math.cos(rad(SEATTLE.lat)) * Math.sin(rad(lat)) -
    Math.sin(rad(SEATTLE.lat)) * Math.cos(rad(lat)) * Math.cos(rad(lon - SEATTLE.lon));
  const bearing = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  const names = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
  return names[Math.round(bearing / 45) % 8];
}

function duration(minutes) {
  const rounded = Math.max(10, Math.round(minutes / 5) * 5);
  const hr = Math.floor(rounded / 60);
  const min = rounded % 60;
  if (!hr) return `${min} min`;
  return min ? `${hr} hr ${min} min` : `${hr} hr`;
}

/** Rough door-to-door time: roads wind about 24% past the straight line, and past 480 miles you fly. */
function travelFromSeattle(miles, ferry = 0) {
  if (miles > 480) {
    return { byPlane: true, text: `about ${duration((miles / 490 + 0.55) * 60)} by plane` };
  }
  const mph = miles < 40 ? 42 : miles < 120 ? 54 : 60;
  const minutes = ((miles * (ferry ? 1.15 : 1.24)) / mph) * 60 + ferry;
  return { byPlane: false, text: `about ${duration(minutes)} ${ferry ? 'with the ferry' : 'by car'}` };
}

/** Seattle first, then everywhere else from nearest to farthest. */
export const PLACES = [
  { ...SEATTLE, home: true, miles: 0 },
  ...SPOTS.map((spot) => {
    const miles = milesFromSeattle(spot);
    return { ...spot, miles, direction: directionFromSeattle(spot), travel: travelFromSeattle(miles, spot.ferry) };
  }).sort((a, b) => a.miles - b.miles),
];

export function directionsUrl(place) {
  if (place.travel.byPlane) {
    return `https://www.google.com/travel/flights?q=${encodeURIComponent(`Flights from Seattle to ${place.name}`)}`;
  }
  return `https://www.google.com/maps/dir/?api=1&origin=${SEATTLE.lat},${SEATTLE.lon}&destination=${place.lat},${place.lon}&travelmode=driving`;
}
