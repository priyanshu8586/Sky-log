"use strict";

const $ = (id) => document.getElementById(id);
const REFRESH_MS = 10 * 60 * 1000;

// WMO weather codes used by Open-Meteo
const CODES = {
  0: "Clear sky", 1: "Mostly clear", 2: "Partly cloudy", 3: "Overcast",
  45: "Fog", 48: "Freezing fog", 51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle",
  56: "Freezing drizzle", 57: "Freezing drizzle", 61: "Light rain", 63: "Rain", 65: "Heavy rain",
  66: "Freezing rain", 67: "Freezing rain", 71: "Light snow", 73: "Snow", 75: "Heavy snow",
  77: "Snow grains", 80: "Light showers", 81: "Showers", 82: "Violent showers",
  85: "Snow showers", 86: "Heavy snow showers", 95: "Thunderstorm",
  96: "Thunderstorm with hail", 99: "Thunderstorm with heavy hail",
};

// State
let unit = load("unit") === "f" ? "f" : "c";
let place = null;
let data = null;
let air = null;
let hours = [];
let selected = 0;
let requestId = 0;
let fetchedAt = 0;

function load(key) {
  try { return JSON.parse(localStorage.getItem("skylog." + key)); } catch { return null; }
}
function save(key, value) {
  try { localStorage.setItem("skylog." + key, JSON.stringify(value)); } catch { /* storage blocked */ }
}

const degrees = (c) => Math.round(unit === "f" ? c * 9 / 5 + 32 : c) + "°";
const value = (n, suffix) => (n == null ? "Not available" : n + suffix);
const clock = (iso) => iso.slice(11, 16);
const dayName = (iso) => new Date(iso + "T12:00:00Z").toLocaleDateString("en", { weekday: "short", day: "numeric", timeZone: "UTC" });
const compass = (deg) => ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(deg / 45) % 8];

function setStatus(message, isError = false) {
  $("status").textContent = message;
  $("status").classList.toggle("error", isError);
}

async function getJSON(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error("HTTP " + response.status);
  return response.json();
}

async function showPlace(next, quiet = false) {
  const id = ++requestId;
  if (!quiet) setStatus("Loading weather for " + next.name);
  const at = `latitude=${next.lat}&longitude=${next.lon}&timezone=auto`;
  try {
    const [forecast, quality] = await Promise.all([
      getJSON(`https://api.open-meteo.com/v1/forecast?${at}&forecast_days=7` +
        "&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m" +
        "&hourly=temperature_2m,precipitation_probability,weather_code,visibility" +
        "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max"),
      getJSON(`https://air-quality-api.open-meteo.com/v1/air-quality?${at}&current=us_aqi,pm2_5`).catch(() => null),
    ]);
    if (id !== requestId) return; // a newer search replaced this one
    place = next;
    data = forecast;
    air = quality;
    fetchedAt = Date.now();
    save("place", place);
    render();
    setStatus("");
  } catch {
    if (id !== requestId) return;
    setStatus(data
      ? "Could not update. Showing the last reading. Check your connection and try again."
      : "Could not load the weather. Check your connection and search again.", true);
  }
}

function render() {
  if (!data) return;
  const now = data.current;
  const daily = data.daily;

  $("report").hidden = false;
  $("place").textContent = place.name;
  $("stamp").textContent = `${place.region ? place.region + " · " : ""}Updated ${clock(now.time)} local time`;
  $("temp").textContent = degrees(now.temperature_2m);
  $("cond").textContent = (CODES[now.weather_code] || "Unknown") + (now.is_day ? "" : ", night");
  $("feels").textContent = `Feels like ${degrees(now.apparent_temperature)} · High ${degrees(daily.temperature_2m_max[0])}, low ${degrees(daily.temperature_2m_min[0])}`;

  $("wind").textContent = Math.round(now.wind_speed_10m) + " km/h";
  $("winddir").textContent = `From ${compass(now.wind_direction_10m)}, gusts ${Math.round(now.wind_gusts_10m)} km/h`;
  // the needle points where the wind is blowing to
  $("needle").style.transform = `rotate(${(now.wind_direction_10m + 180) % 360}deg)`;

  const start = Math.max(0, data.hourly.time.findIndex((t) => t.slice(0, 13) === now.time.slice(0, 13)));
  hours = data.hourly.time.slice(start, start + 24).map((time, i) => ({
    time,
    temp: data.hourly.temperature_2m[start + i],
    rain: data.hourly.precipitation_probability[start + i],
    code: data.hourly.weather_code[start + i],
  }));
  const visibility = data.hourly.visibility[start];

  const readings = [
    ["Humidity", value(now.relative_humidity_2m, "%")],
    ["Rain now", value(now.precipitation, " mm")],
    ["Pressure", value(Math.round(now.surface_pressure), " hPa")],
    ["Visibility", value(visibility == null ? null : (visibility / 1000).toFixed(1), " km")],
    ["UV max today", value(daily.uv_index_max[0], "")],
    ["Air quality (US)", value(air?.current?.us_aqi, " AQI")],
    ["PM2.5", value(air?.current?.pm2_5, " µg/m³")],
    ["Sunrise", value(daily.sunrise[0] && clock(daily.sunrise[0]), "")],
    ["Sunset", value(daily.sunset[0] && clock(daily.sunset[0]), "")],
  ];
  $("readings").replaceChildren(...readings.map(([label, text]) => {
    const row = document.createElement("div");
    const dt = document.createElement("dt");
    const dd = document.createElement("dd");
    dt.textContent = label;
    dd.textContent = text;
    row.append(dt, dd);
    return row;
  }));

  const low = Math.min(...daily.temperature_2m_min);
  const span = Math.max(...daily.temperature_2m_max) - low || 1;
  $("week").replaceChildren(...daily.time.map((day, i) => {
    const min = daily.temperature_2m_min[i];
    const max = daily.temperature_2m_max[i];
    const li = document.createElement("li");
    // every value here is a number or comes from our own tables
    li.innerHTML = `<span>${i === 0 ? "Today" : dayName(day)}</span>
      <span>${CODES[daily.weather_code[i]] || "Unknown"}</span>
      <span class="num pop">${daily.precipitation_probability_max[i] ?? 0}%<span class="sr"> chance of rain</span></span>
      <span class="range" aria-hidden="true"><i style="left:${(min - low) / span * 100}%;width:${Math.max(4, (max - min) / span * 100)}%"></i></span>
      <span class="num">${degrees(min)} / ${degrees(max)}</span>`;
    return li;
  }));

  selected = Math.min(selected, hours.length - 1);
  drawChart();
}

let W = 640;
const H = 200, PAD = 8;
const xAt = (i) => PAD + i * (W - 2 * PAD) / Math.max(1, hours.length - 1);

function drawChart() {
  W = $("chart").clientWidth || 640; // 1:1 scale keeps labels readable on phones
  const temps = hours.map((h) => h.temp);
  const min = Math.min(...temps), span = Math.max(...temps) - min || 1;
  const yAt = (t) => 24 + (1 - (t - min) / span) * 104;

  const grid = hours.map((_, i) => `<line class="grid" x1="${xAt(i)}" x2="${xAt(i)}" y1="0" y2="${H - 24}"/>`).join("") +
    [0, 44, 88, 132, 176].map((y) => `<line class="grid" x1="${PAD}" x2="${W - PAD}" y1="${y}" y2="${y}"/>`).join("");
  const bars = hours.map((h, i) => {
    const height = (h.rain || 0) * 0.4;
    return `<rect class="rain" x="${xAt(i) - 3}" y="${176 - height}" width="6" height="${height}"/>`;
  }).join("");
  const points = hours.map((h, i) => `${xAt(i)},${yAt(h.temp)}`).join(" ");
  const labels = hours.map((h, i) => (i % 6 === 0 ? `<text x="${xAt(i)}" y="${H - 6}" text-anchor="${i ? "middle" : "start"}">${clock(h.time)}</text>` : "")).join("");

  $("chart").innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${grid}${bars}
    <polyline class="curve" points="${points}"/>${labels}
    <line class="cursor" id="cursor" y1="0" y2="176"/><circle class="dot" id="dot" r="5"/></svg>`;
  $("chart").yAt = yAt;
  select(selected);
}

function select(i) {
  if (!hours.length) return;
  selected = Math.max(0, Math.min(hours.length - 1, i));
  const hour = hours[selected];
  $("cursor").setAttribute("x1", xAt(selected));
  $("cursor").setAttribute("x2", xAt(selected));
  $("dot").setAttribute("cx", xAt(selected));
  $("dot").setAttribute("cy", $("chart").yAt(hour.temp));
  $("readout").textContent = `${clock(hour.time)} · ${degrees(hour.temp)} · rain ${hour.rain ?? 0}% · ${CODES[hour.code] || "Unknown"}`;
}

function onPointer(event) {
  const box = $("chart").getBoundingClientRect();
  const x = (event.clientX - box.left) / box.width * W;
  select(Math.round((x - PAD) / (W - 2 * PAD) * (hours.length - 1)));
}
$("chart").addEventListener("pointermove", onPointer);
$("chart").addEventListener("pointerdown", onPointer);
$("chart").addEventListener("keydown", (event) => {
  const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (!step) return;
  event.preventDefault();
  select(selected + step);
});

$("search").addEventListener("submit", async (event) => {
  event.preventDefault();
  const query = $("city").value.trim();
  $("matches").hidden = true;
  if (query.length < 2) return setStatus("Type at least 2 letters of a city name.", true);
  const button = event.submitter || $("search").querySelector("button");
  button.disabled = true;
  setStatus("Searching");
  try {
    const found = await getJSON(`https://geocoding-api.open-meteo.com/v1/search?count=5&language=en&name=${encodeURIComponent(query)}`);
    const results = found.results || [];
    if (!results.length) return setStatus(`No place found for "${query}". Check the spelling or try a nearby city.`, true);
    $("matches").replaceChildren(...results.map((r) => {
      const region = [r.admin1, r.country].filter(Boolean).join(", ");
      const li = document.createElement("li");
      const choice = document.createElement("button");
      choice.type = "button";
      choice.textContent = region ? `${r.name}, ${region}` : r.name;
      choice.addEventListener("click", () => {
        $("matches").hidden = true;
        $("city").value = "";
        selected = 0;
        showPlace({ name: r.name, region, lat: r.latitude, lon: r.longitude });
      });
      li.append(choice);
      return li;
    }));
    $("matches").hidden = false;
    setStatus("Choose a place");
  } catch {
    setStatus("Search failed. Check your connection and try again.", true);
  } finally {
    button.disabled = false;
  }
});

function locate() {
  if (!navigator.geolocation) return setStatus("This browser cannot share location. Search a city instead.", true);
  $("locate").disabled = true;
  setStatus("Finding your location");
  const id = ++requestId;
  navigator.geolocation.getCurrentPosition(async ({ coords }) => {
    $("locate").disabled = false;
    if (id !== requestId) return;
    // about 100 m precision is plenty for weather
    const lat = +coords.latitude.toFixed(3);
    const lon = +coords.longitude.toFixed(3);
    let name = "Your location", region = "";
    try {
      const geo = await getJSON(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`);
      name = geo.city || geo.locality || name;
      region = [geo.principalSubdivision, geo.countryName].filter(Boolean).join(", ");
    } catch { /* weather still works without a place name */ }
    if (id !== requestId) return;
    selected = 0;
    showPlace({ name, region, lat, lon });
  }, (error) => {
    $("locate").disabled = false;
    if (id !== requestId) return;
    setStatus(error.code === 1
      ? "Location permission is off. Allow it in your browser settings, or search a city."
      : "Could not find your location. Try again, or search a city.", true);
  }, { timeout: 10000, maximumAge: 5 * 60 * 1000 });
}
$("locate").addEventListener("click", locate);

function setUnit(next) {
  unit = next;
  save("unit", unit);
  document.querySelectorAll("[data-unit]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.unit === unit)));
  render();
}
document.querySelectorAll("[data-unit]").forEach((b) => b.addEventListener("click", () => setUnit(b.dataset.unit)));

window.addEventListener("resize", () => { if (data) drawChart(); });

// Keep the reading fresh
function refreshIfStale() {
  if (place && !document.hidden && Date.now() - fetchedAt >= REFRESH_MS) showPlace(place, true);
}
setInterval(refreshIfStale, 60 * 1000);
document.addEventListener("visibilitychange", refreshIfStale);

setUnit(unit);
const saved = load("place");
if (saved && Number.isFinite(saved.lat) && Number.isFinite(saved.lon)) showPlace(saved);
else setStatus("Search a city or use your location to see the weather.");
