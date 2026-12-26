# Where's the sun, Seattle?

A lightweight, live-weather webpage that finds the closest sunny place to Seattle right now — checking 70 destinations radiating outward from Puget Sound and the Olympic rain shadow to the Cascades, Eastern Washington, Oregon, California, the Southwest, and global daylight zones.

## Features

- **Live weather, zero API keys**: Batched real-time cloud cover, temperature, WMO sky condition, wind, sunrise/sunset, and 48-hour forecast via [Open-Meteo](https://open-meteo.com/).
- **Rain shadow & pass-aware escapes**: Includes Sequim, Port Townsend, Whidbey Island, San Juan Islands, Cle Elum, Leavenworth, Ellensburg, Yakima, Wenatchee, Bend, and beyond — with drive, ferry, and flight time estimates plus Google Maps / Google Flights links.
- **Right now & Tomorrow**: Finds clear sunny skies (≤ 25% clouds) right now, handles after-dark Seattle evenings gracefully, and lets you switch to **Tomorrow** to plan ahead.
- **Interactive sun map**: Click any sunny or cloudy spot to inspect live skies and draw the route arc from Seattle.

## Running locally

Because the app uses ES modules (`type="module"`), serve the folder with any static HTTP server:

```bash
python3 -m http.server 8080
```

Then open [http://localhost:8080](http://localhost:8080).
