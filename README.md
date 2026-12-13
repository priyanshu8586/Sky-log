# Sky Log

A real-time weather app built with plain HTML, CSS and JavaScript. No API key, no build step.

## Android APK

Download [SkyLog.apk](downloads/SkyLog.apk?raw=true) on your phone, open it on your phone and allow installation from that source. Android 7.0 or newer.

To build it yourself, see `android/build.sh`. Keep the signing key out of the repository.

## Install as an app

Open the site over HTTPS (for example GitHub Pages), then:

- **Android (Chrome):** menu > Install app, or Settings screen > Install app
- **iPhone (Safari):** Share > Add to Home Screen
- **Desktop (Chrome or Edge):** install icon in the address bar

## Features

- Installable app (PWA) with its own icon, full-screen window and tabbed screens
- Opens offline and shows the last saved reading

- Asks for location with a popup on open, or search any city
- Dashboard layout with a hand-drawn scene that follows the live sky (day, night, cloud, rain, snow, storm)
- Current temperature, feels like and conditions, in °C or °F (wind in km/h or mph)
- Temperature trend for a day, 7 days or 16 days
- Favorites (heart button under search, with a slide-down list of countries) and popular cities
- Weather map with satellite, hybrid, street, terrain and dark views; wind, temperature, rain, cloud, humidity and pressure layers; 24-hour playback and tap-for-details
- Humidity, wind, gusts, pressure, visibility, UV, air quality, sunrise and sunset
- 16-day forecast
- Refreshes every 10 minutes while open
- Bottom tab bar on phones, side rail on larger screens

## Run locally

```bash
python -m http.server 8000
```

Open http://localhost:8000. Location access needs HTTPS or localhost.

## Deploy with GitHub Pages

In the repository, open **Settings > Pages**, choose **Deploy from a branch**, select `main` and `/ (root)`, then save.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page structure |
| `style.css` | Styles and sky themes |
| `script.js` | API calls, rendering and interactions |
| `manifest.webmanifest`, `icons/` | App name and icons |
| `map.js` | Weather map |
| `vendor/leaflet/` | [Leaflet](https://leafletjs.com/) 1.9.4 map library (BSD-2-Clause) |
| `sw.js` | Offline support |

## Data and privacy

- Forecast, city search and air quality: [Open-Meteo](https://open-meteo.com/) (free API is for non-commercial use)
- Place name for your coordinates: [BigDataCloud](https://www.bigdatacloud.com/)
- Map tiles: OpenStreetMap, Esri World Imagery, OpenTopoMap and CARTO. Each has its own usage terms; check them before commercial use

Your location is sent to these services to fetch the weather. The selected place, favorites and units are saved in your browser. Readings are weather model estimates.
