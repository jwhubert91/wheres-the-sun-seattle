# Where's the sun, Seattle?

One question, one answer: the closest sunny place to Seattle, right now or at any daylight hour through tomorrow.

The page shows the nearest place with sun, how far it is and how to get there, on a map where the land is overcast grey except for pools of light wherever the sun is out. Pick any hour from the row of blocks under the answer to look ahead, by tapping, dragging or using the arrow keys; the blocks are colored by Seattle's own sky, so they also show when home clears up. Tap any dot on the map to see its sky.

## How it works

- **One weather request.** A single call to [Open-Meteo](https://open-meteo.com/) (no API key) fetches four hourly values for two days at all 42 places: cloud cover, weather code, day or night, and temperature. Open-Meteo counts that as roughly one call per place.
- **Cached for 30 minutes.** The forecast is kept in `localStorage`, so reloading, picking another hour or coming back to the tab makes no new request until it is half an hour old.
- **No map service.** The map is a small SVG outline (`map.js`) generated once from Natural Earth and US Census data. There is no map library and no tiles.
- **What counts as sun.** Daytime, no rain, snow or fog, and a quarter of the sky or less in cloud. If nowhere qualifies, the closest "sunbreaks" (up to 65% cloud) are shown instead.

Apart from the page's own files, a visit loads one web font and makes that one weather request.

## Files

| File | What it holds |
| --- | --- |
| `index.html`, `styles.css` | The page |
| `app.js` | Picks the answer and draws it |
| `weather.js` | The forecast request, its cache, and the rule for sun |
| `locations.js` | The 42 places, with distance, direction and rough travel time from Seattle |
| `map.js` | The map outline and the function that places a latitude and longitude on it |

## Running locally

The app uses ES modules, so serve the folder with any static server:

```bash
python3 -m http.server 8080
```

Then open [http://localhost:8080](http://localhost:8080).
