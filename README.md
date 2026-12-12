# Sky Log

A real-time weather app built with plain HTML, CSS and JavaScript. No API key, no build step.

## Features

- Weather for your location or any searched city
- Current temperature, feels like and conditions, in °C or °F
- 24-hour temperature and rain-chance chart
- Wind compass, humidity, pressure, visibility, UV, air quality (AQI, PM2.5), sunrise and sunset
- 7-day forecast
- Refreshes every 10 minutes while open
- Dark mode and mobile layout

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
| `style.css` | Styles, light and dark themes |
| `script.js` | API calls, rendering and interactions |

## Data and privacy

- Forecast, city search and air quality: [Open-Meteo](https://open-meteo.com/) (free API is for non-commercial use)
- Place name for your coordinates: [BigDataCloud](https://www.bigdatacloud.com/)

Your location is sent to these services to fetch the weather. The selected place and unit are saved in your browser. Readings are weather model estimates.
