# Sky Log

A real-time weather app built with plain HTML, CSS and JavaScript. No API key, no build step.

## Features

- Asks for location with a popup on open, or search any city
- Dashboard layout with a hand-drawn scene that follows the live sky (day, night, cloud, rain, snow, storm)
- Current temperature, feels like and conditions, in °C or °F (wind in km/h or mph)
- Temperature trend for a day, 7 days or 16 days
- Favorites, popular cities and a map
- Humidity, wind, gusts, pressure, visibility, UV, air quality, sunrise and sunset
- 16-day forecast
- Refreshes every 10 minutes while open
- Mobile layout with bottom navigation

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

## Data and privacy

- Forecast, city search and air quality: [Open-Meteo](https://open-meteo.com/) (free API is for non-commercial use)
- Place name for your coordinates: [BigDataCloud](https://www.bigdatacloud.com/)
- Map: [OpenStreetMap](https://www.openstreetmap.org/copyright)

Your location is sent to these services to fetch the weather. The selected place, favorites and units are saved in your browser. Readings are weather model estimates.
