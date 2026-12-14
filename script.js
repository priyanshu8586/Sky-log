"use strict";

const $ = (id) => document.getElementById(id);
const all = (selector) => document.querySelectorAll(selector);
const REFRESH_MS = 10 * 60 * 1000;
// True inside the Android APK, which ships these files itself
const inApp = location.hostname === "appassets.androidplatform.net";

// WMO weather codes: [label, icon, sky]
const CODES = {
  0: ["Clear sky", "clear", "day"], 1: ["Mostly clear", "clear", "day"], 2: ["Partly cloudy", "partly", "day"], 3: ["Overcast", "cloud", "cloud"],
  45: ["Fog", "fog", "cloud"], 48: ["Freezing fog", "fog", "cloud"],
  51: ["Light drizzle", "rain", "rain"], 53: ["Drizzle", "rain", "rain"], 55: ["Heavy drizzle", "rain", "rain"],
  56: ["Freezing drizzle", "rain", "rain"], 57: ["Freezing drizzle", "rain", "rain"],
  61: ["Light rain", "rain", "rain"], 63: ["Rain", "rain", "rain"], 65: ["Heavy rain", "rain", "rain"],
  66: ["Freezing rain", "rain", "rain"], 67: ["Freezing rain", "rain", "rain"],
  71: ["Light snow", "snow", "snow"], 73: ["Snow", "snow", "snow"], 75: ["Heavy snow", "snow", "snow"], 77: ["Snow grains", "snow", "snow"],
  80: ["Light showers", "rain", "rain"], 81: ["Showers", "rain", "rain"], 82: ["Violent showers", "rain", "rain"],
  85: ["Snow showers", "snow", "snow"], 86: ["Heavy snow showers", "snow", "snow"],
  95: ["Thunderstorm", "storm", "storm"], 96: ["Thunderstorm with hail", "storm", "storm"], 99: ["Heavy thunderstorm", "storm", "storm"],
};
const describe = (code) => CODES[code] || ["Unknown", "cloud", "cloud"];
const icon = (name) => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;

const POPULAR = [
  { name: "Delhi", region: "India", lat: 28.61, lon: 77.21 },
  { name: "Mumbai", region: "India", lat: 19.08, lon: 72.88 },
  { name: "Tokyo", region: "Japan", lat: 35.68, lon: 139.69 },
  { name: "London", region: "United Kingdom", lat: 51.51, lon: -0.13 },
  { name: "New York", region: "United States", lat: 40.71, lon: -74.01 },
  { name: "Sydney", region: "Australia", lat: -33.87, lon: 151.21 },
];

// Countries offered in the heart menu; weather is for the capital
const COUNTRIES = [
  ["India", "New Delhi", 28.61, 77.21], ["Japan", "Tokyo", 35.68, 139.69], ["United States", "Washington, D.C.", 38.9, -77.04],
  ["United Kingdom", "London", 51.51, -0.13], ["United Arab Emirates", "Abu Dhabi", 24.45, 54.38], ["Canada", "Ottawa", 45.42, -75.7],
  ["Australia", "Canberra", -35.28, 149.13], ["France", "Paris", 48.86, 2.35], ["Germany", "Berlin", 52.52, 13.41],
  ["China", "Beijing", 39.9, 116.41], ["Russia", "Moscow", 55.76, 37.62], ["Brazil", "Brasília", -15.79, -47.88],
  ["Nepal", "Kathmandu", 27.72, 85.32], ["Singapore", "Singapore", 1.35, 103.82], ["Saudi Arabia", "Riyadh", 24.71, 46.68],
  ["South Africa", "Pretoria", -25.75, 28.19],
].map(([name, region, lat, lon]) => ({ name, region, lat, lon }));

function load(key) {
  try { return JSON.parse(localStorage.getItem("skylog." + key)); } catch { return null; }
}
function store(key, value) {
  try { localStorage.setItem("skylog." + key, JSON.stringify(value)); } catch { /* storage blocked */ }
}
const validPlace = (p) => p && typeof p.name === "string" && Number.isFinite(p.lat) && Number.isFinite(p.lon);

let unit = load("unit") === "f" ? "f" : "c";
let windUnit = load("windUnit") === "mph" ? "mph" : "kmh";
const storedFavs = load("favs");
let favs = Array.isArray(storedFavs) ? storedFavs.filter(validPlace) : [];
let place = null, data = null, air = null, popularTemps = [];
let day = 0, range = "day", points = [], selected = 0;
let requestId = 0, fetchedAt = 0;

const degrees = (c) => (c == null ? "--°" : Math.round(unit === "f" ? c * 9 / 5 + 32 : c) + "°");
const speed = (kmh) => Math.round(windUnit === "mph" ? kmh / 1.609344 : kmh) + (windUnit === "mph" ? " mph" : " km/h");
const minutes = (iso) => Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));
const time12 = (total) => `${Math.floor(total / 60) % 12 || 12}:${String(total % 60).padStart(2, "0")} ${total < 720 ? "am" : "pm"}`;
const clock = (iso) => (iso ? time12(minutes(iso)) : "Not available");
const dayName = (iso, options = { weekday: "short" }) => new Date(iso + "T12:00:00Z").toLocaleDateString("en", { ...options, timeZone: "UTC" });
const compass = (deg) => ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(deg / 45) % 8];
const samePlace = (a, b) => Math.abs(a.lat - b.lat) < 0.01 && Math.abs(a.lon - b.lon) < 0.01;

function setStatus(message) { $("status").textContent = message; }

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
      getJSON(`https://api.open-meteo.com/v1/forecast?${at}&forecast_days=16` +
        "&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m" +
        "&hourly=temperature_2m,precipitation_probability,weather_code,visibility" +
        "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max"),
      getJSON(`https://air-quality-api.open-meteo.com/v1/air-quality?${at}&current=us_aqi`).catch(() => null),
    ]);
    if (id !== requestId) return; // a newer request replaced this one
    const moved = !place || !samePlace(place, next);
    place = next; data = forecast; air = quality; fetchedAt = Date.now();
    if (moved) { day = 0; selected = 0; }
    store("place", place);
    store("last", { place, data, air, fetchedAt });
    render();
    if (moved) renderMap();
    setStatus("");
  } catch {
    if (id !== requestId) return;
    setStatus(data ? "Could not update. Showing the last reading." : "Could not load the weather. Check your connection and try again.");
  }
}

function render() {
  renderPopular();
  renderFavs();
  if (!data) return;
  const now = data.current, daily = data.daily;
  const [label, symbol, sky] = describe(now.weather_code);

  $("place").textContent = place.name;
  $("temp").textContent = degrees(now.temperature_2m);
  $("cond").textContent = label + (now.is_day ? "" : ", night");
  $("hilo").textContent = `High ${degrees(daily.temperature_2m_max[0])} · Low ${degrees(daily.temperature_2m_min[0])}`;
  const old = Date.now() - fetchedAt > 2 * REFRESH_MS;
  $("stamp").textContent = `${place.region ? place.region + " · " : ""}${old ? "Saved reading from " + dayName(now.time.slice(0, 10), { day: "numeric", month: "short" }) + ", " : ""}${clock(now.time)} local time`;
  $("now-icon").innerHTML = `<use href="#i-${!now.is_day && symbol === "clear" ? "night" : symbol}"/>`;
  $("scene").dataset.sky = !now.is_day && sky === "day" ? "night" : sky;

  $("days").replaceChildren(...daily.time.map((date, i) => {
    const [text, dayIcon] = describe(daily.weather_code[i]);
    const li = document.createElement("li");
    li.style.setProperty("--i", Math.min(i, 8));
    li.innerHTML = `<button type="button" aria-pressed="${i === day}">${icon(dayIcon)}
      <span>${i === 0 ? "Today" : dayName(date, { weekday: "short", day: "numeric" })}</span><small>${text}</small>
      <strong>${degrees(daily.temperature_2m_max[i])}<span>${degrees(daily.temperature_2m_min[i])}</span></strong></button>`;
    li.firstChild.addEventListener("click", () => {
      day = i; range = "day"; selected = 0;
      all("#days button").forEach((b, n) => b.setAttribute("aria-pressed", String(n === i)));
      location.hash = "forecast";
      renderTrend();
    });
    return li;
  }));

  renderDetails();
  renderTip();
  renderTrend();
  SkyMap.refresh(); // unit changes
}

function currentHourIndex() {
  const hour = data.current.time.slice(0, 13);
  return Math.max(0, data.hourly.time.findIndex((t) => t.startsWith(hour)));
}

// Gauges are drawn from numbers only; pathLength=100 lets --p be a percentage
const share = (value, max) => Math.round(Math.max(0, Math.min(1, value / max)) * 100);
const ring = (p) => `<svg viewBox="0 0 64 64"><circle class="track" cx="32" cy="32" r="26"/><circle class="fill" cx="32" cy="32" r="26" pathLength="100" style="--p:${p}" transform="rotate(-90 32 32)"/></svg>`;
const arc = (p, color) => `<svg viewBox="0 0 64 40"><path class="track" d="M6 36a26 26 0 0 1 52 0"/><path class="fill" d="M6 36a26 26 0 0 1 52 0" pathLength="100" style="--p:${p};stroke:${color}"/></svg>`;
const bar = (p) => `<span class="meter"><i style="--p:${p}%"></i></span>`;
const dial = (deg) => `<svg viewBox="0 0 64 64"><circle class="track" cx="32" cy="32" r="26"/><g class="needle" style="--deg:${deg}deg"><path d="M32 10l6 22h-12z"/></g><circle class="hub" cx="32" cy="32" r="3"/></svg>`;
const grade = (value, limits, words) => words[limits.filter((limit) => value > limit).length];

// Sun tile: the sun travels from sunrise to the present time at the selected place
const ARC = "M24 100C70 6 230 6 276 100";
const lasting = (total) => `${Math.floor(total / 60)} h ${total % 60} min`;
let sunFrame = 0;
const sunWatcher = "IntersectionObserver" in window
  ? new IntersectionObserver(([entry]) => { if (entry.isIntersecting) playSun(); }, { threshold: 0.6 })
  : null;

function sunTile(rise, set) {
  if (!rise || !set) return "<p>Not available</p>";
  const stars = [[40, 28], [92, 14], [150, 40], [214, 18], [262, 36]]
    .map(([x, y], i) => `<circle class="star" cx="${x}" cy="${y}" r="1.5" style="--i:${i}"/>`).join("");
  return `<svg class="sunpath" viewBox="0 0 300 116" aria-hidden="true">
    <defs><linearGradient id="daylight" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f0c57a" stop-opacity=".35"/><stop offset="1" stop-color="#f0c57a" stop-opacity="0"/></linearGradient>
    <linearGradient id="moonlight" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fa8e8" stop-opacity=".35"/><stop offset="1" stop-color="#8fa8e8" stop-opacity="0"/></linearGradient>
    <clipPath id="passed"><rect id="passed-rect" x="0" y="0" width="0" height="100"/></clipPath></defs>
    ${stars}<path class="meteor" d="M232 8l-26 14"/><path class="sky-fill" d="${ARC}Z" clip-path="url(#passed)"/>
    <path class="route" d="${ARC}"/><path class="trail" id="trail" d="${ARC}"/>
    <path class="horizon" d="M6 100h288"/><circle class="end" cx="24" cy="100" r="4"/><circle class="end" cx="276" cy="100" r="4"/>
    <g id="orb-sun"><circle class="glow" r="16"/><g class="rays"><path d="M0-17v5M0 12v5M-17 0h5M12 0h5M-12-12l4 4M8 8l4 4M12-12l-4 4M-8 8l-4 4"/></g><circle class="core" r="8"/></g>
    <g id="orb-moon"><circle class="glow" r="16"/><path class="crescent" d="M2-11A11 11 0 1 0 11 5 9 9 0 0 1 2-11z"/></g>
  </svg>
  <p class="theretime" id="there-time"></p>
  <p class="daylight" id="daylight-left"></p>
  <div class="suntimes"><span id="from-time"><em>Sunrise</em>${clock(rise)}</span><span id="to-time"><em>Sunset</em>${clock(set)}</span></div>`;
}

function playSun() {
  const path = $("trail"), daily = data?.daily;
  if (!path || !daily?.sunrise[0]) return;
  const offset = data.utc_offset_seconds;
  const local = offset == null ? data.current.time : new Date(Date.now() + offset * 1000).toISOString();
  const now = minutes(local), rise = minutes(daily.sunrise[0]), set = minutes(daily.sunset[0]);
  const up = now >= rise && now <= set;
  // day: sun goes sunrise to sunset. Night: moon goes sunset to the next sunrise
  const nextRise = daily.sunrise[1] || daily.sunrise[0];
  const night = minutes(nextRise) + 1440 - set;
  const target = up ? (now - rise) / (set - rise) : Math.min(1, ((now - set + 1440) % 1440) / night);
  const tile = path.closest(".tile");
  tile.classList.toggle("night", !up);
  tile.querySelector("h3").textContent = up ? "Sunrise and sunset" : "Night";
  const label = (id, name, iso) => { $(id).innerHTML = `<em>${name}</em>${clock(iso)}`; };
  label("from-time", up ? "Sunrise" : "Sunset", up ? daily.sunrise[0] : daily.sunset[0]);
  label("to-time", up ? "Sunset" : "Sunrise", up ? daily.sunset[0] : nextRise);
  // the place's own clock, which can differ a lot from the phone's
  $("there-time").textContent = `Time in ${place.name} now: ${time12(now)}`;
  $("daylight-left").textContent = up ? `${lasting(set - now)} of daylight left`
    : `It is night. Sunrise in ${lasting((minutes(nextRise) - now + 1440) % 1440)}`;

  const total = path.getTotalLength();
  const draw = (p) => {
    const point = path.getPointAtLength(total * p);
    $(up ? "orb-sun" : "orb-moon").setAttribute("transform", `translate(${point.x} ${point.y})`);
    path.style.strokeDasharray = `${total * p} ${total}`;
    $("passed-rect").setAttribute("width", point.x);
  };
  cancelAnimationFrame(sunFrame);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return draw(target);
  const started = performance.now();
  const step = (time) => {
    const k = Math.min(1, Math.max(0, (time - started) / 2200));
    draw(target * (1 - (1 - k) ** 3));
    if (k < 1) sunFrame = requestAnimationFrame(step);
  };
  draw(0);
  sunFrame = requestAnimationFrame(step);
}

function renderDetails() {
  const now = data.current, daily = data.daily;
  const visibility = data.hourly.visibility[currentHourIndex()];
  const aqi = air?.current?.us_aqi, uv = daily.uv_index_max[0];
  const km = visibility == null ? null : visibility / 1000;
  // [title, drawing, value, short note, wide]
  const tiles = [
    ["Feels like", bar(share(now.apparent_temperature + 10, 60)), degrees(now.apparent_temperature), ""],
    ["Humidity", ring(share(now.relative_humidity_2m, 100)), now.relative_humidity_2m + "%", ""],
    // the needle points where the wind is blowing to
    ["Wind " + compass(now.wind_direction_10m), dial((now.wind_direction_10m + 180) % 360), speed(now.wind_speed_10m), "Gusts " + speed(now.wind_gusts_10m)],
    ["Air quality", aqi == null ? "" : arc(share(aqi, 300), grade(aqi, [50, 100, 150, 200], ["#6fd08c", "#f0d264", "#f5a35c", "#f0705f", "#c08bd6"])), aqi ?? "--", aqi == null ? "Not available" : grade(aqi, [50, 100, 150, 200, 300], ["Good", "Moderate", "Poor for some", "Unhealthy", "Very unhealthy", "Hazardous"])],
    ["UV max", uv == null ? "" : arc(share(uv, 11), "#f0c57a"), uv == null ? "--" : Math.round(uv), uv == null ? "Not available" : grade(uv, [2.99, 5.99, 7.99, 10.99], ["Low", "Moderate", "High", "Very high", "Extreme"])],
    ["Pressure", dial(Math.max(-135, Math.min(135, (now.surface_pressure - 1013) * 4))), Math.round(now.surface_pressure), "hPa"],
    ["Visibility", km == null ? "" : bar(share(km, 20)), km == null ? "--" : km.toFixed(1) + " km", ""],
    ["Rain today", ring(daily.precipitation_probability_max[0] ?? 0), (daily.precipitation_probability_max[0] ?? 0) + "%", "Chance"],
    ["Sunrise and sunset", sunTile(daily.sunrise[0], daily.sunset[0]), "", "", true],
  ];
  $("details").innerHTML = tiles.map(([title, drawing, value, note, wide], i) =>
    `<li class="tile${wide ? " wide sun" : ""}" style="--i:${i}"><h3>${title}</h3>${drawing}${value === "" ? "" : `<strong>${value}</strong>`}${note ? `<small>${note}</small>` : ""}</li>`).join("");
  const sun = $("details").querySelector(".tile.sun");
  if (sunWatcher) { sunWatcher.disconnect(); sunWatcher.observe(sun); } else playSun();
}

function renderTip() {
  const daily = data.daily;
  const rain = daily.precipitation_probability_max[0] ?? 0;
  const aqi = air?.current?.us_aqi;
  let tip = "A comfortable day to be outside.";
  if (describe(data.current.weather_code)[2] === "storm") tip = "Thunderstorm now. Stay indoors.";
  else if (aqi > 150) tip = "Air is unhealthy. Limit time outdoors.";
  else if (rain >= 50) tip = `${rain}% chance of rain today. Carry an umbrella.`;
  else if (daily.temperature_2m_max[0] >= 38) tip = "Very hot today. Drink water and avoid the noon sun.";
  else if (daily.temperature_2m_min[0] <= 12) tip = "Chilly hours ahead. Take a warm layer.";
  else if (daily.uv_index_max[0] >= 6) tip = "Strong sun today. Use sunscreen.";
  $("tip").textContent = tip;
}

const H = 200, LEFT = 36, RIGHT = 12, TOP = 16, BOTTOM = 28;
let width = 600, yAt = () => 0;
const xAt = (i) => LEFT + i * (width - LEFT - RIGHT) / Math.max(1, points.length - 1);

function renderTrend(animate = true) {
  if (!data) return;
  all("[data-range]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.range === range)));
  if (range === "day") {
    const start = day === 0 ? currentHourIndex() : day * 24;
    points = data.hourly.time.slice(start, start + 24).map((time, i) => ({
      label: clock(time),
      temp: data.hourly.temperature_2m[start + i],
      text: `${day === 0 ? "" : dayName(data.daily.time[day], { weekday: "short", day: "numeric" }) + ", "}${clock(time)} · ${degrees(data.hourly.temperature_2m[start + i])} · rain ${data.hourly.precipitation_probability[start + i] ?? 0}%`,
    }));
  } else {
    points = data.daily.time.slice(0, Number(range)).map((date, i) => ({
      label: dayName(date, { day: "numeric", month: "short" }),
      temp: data.daily.temperature_2m_max[i],
      text: `${dayName(date, { weekday: "short", day: "numeric", month: "short" })} · high ${degrees(data.daily.temperature_2m_max[i])} · low ${degrees(data.daily.temperature_2m_min[i])}`,
    }));
  }
  points = points.filter((p) => p.temp != null);
  if (!points.length) {
    $("chart").replaceChildren();
    $("readout").textContent = "No temperature data for this range.";
    return;
  }

  width = $("chart").clientWidth || 600;
  const temps = points.map((p) => p.temp);
  const min = Math.min(...temps) - 2, max = Math.max(...temps) + 2;
  yAt = (t) => TOP + (max - t) / (max - min) * (H - TOP - BOTTOM);
  const grid = [0, 1, 2, 3].map((n) => {
    const t = min + (max - min) * n / 3;
    return `<line class="g" x1="${LEFT}" x2="${width - RIGHT}" y1="${yAt(t)}" y2="${yAt(t)}"/><text x="0" y="${yAt(t) + 4}">${degrees(t)}</text>`;
  }).join("");
  const line = points.map((p, i) => `${xAt(i)},${yAt(p.temp)}`).join(" ");
  const every = Math.max(1, Math.ceil(points.length / (width / 72)));
  const labels = points.map((p, i) => (i % every ? "" : `<text x="${xAt(i)}" y="${H - 6}" text-anchor="${i ? "middle" : "start"}">${p.label}</text>`)).join("");
  $("chart").innerHTML = `<svg class="${animate ? "draw" : ""}" viewBox="0 0 ${width} ${H}" aria-hidden="true">
    <defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f0c57a" stop-opacity=".45"/><stop offset="1" stop-color="#f0c57a" stop-opacity="0"/></linearGradient></defs>
    ${grid}<polygon class="area" points="${xAt(0)},${H - BOTTOM} ${line} ${xAt(points.length - 1)},${H - BOTTOM}"/>
    <polyline class="curve" pathLength="1" points="${line}"/>${labels}
    <line class="cur" id="cur" y1="${TOP}" y2="${H - BOTTOM}"/><circle class="pt" id="pt" r="5"/></svg>`;
  select(selected);
}

function select(i) {
  if (!points.length || !$("cur")) return;
  selected = Math.max(0, Math.min(points.length - 1, i));
  const p = points[selected];
  $("cur").setAttribute("x1", xAt(selected));
  $("cur").setAttribute("x2", xAt(selected));
  $("pt").setAttribute("cx", xAt(selected));
  $("pt").setAttribute("cy", yAt(p.temp));
  $("readout").textContent = p.text;
}

function chip(p, detail) {
  const li = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.innerHTML = `<i>${icon(detail.icon)}</i><span><b></b><small></small></span>`;
  button.querySelector("b").textContent = p.name; // names come from outside, so no HTML
  button.querySelector("small").textContent = detail.text;
  button.addEventListener("click", () => {
    showPlace(p);
    location.hash = "home";
  });
  li.append(button);
  return li;
}

function renderPopular() {
  $("popular").replaceChildren(...POPULAR.map((p, i) => {
    const now = popularTemps[i];
    return chip(p, now
      ? { icon: describe(now.weather_code)[1], text: degrees(now.temperature_2m) }
      : { icon: "partly", text: p.region });
  }));
}

async function loadPopular() {
  const lat = POPULAR.map((p) => p.lat).join(","), lon = POPULAR.map((p) => p.lon).join(",");
  try {
    const list = await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code`);
    popularTemps = list.map((item) => item.current);
    renderPopular();
  } catch { /* the cities stay clickable without temperatures */ }
}

const isFav = (p) => favs.some((f) => samePlace(f, p));
function toggleFav(p) {
  favs = isFav(p) ? favs.filter((f) => !samePlace(f, p)) : [...favs, { name: p.name, region: p.region, lat: p.lat, lon: p.lon }];
  store("favs", favs);
  renderFavs();
}

function heartButton(p) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "heart";
  button.innerHTML = icon("heart");
  button.setAttribute("aria-pressed", String(isFav(p)));
  button.setAttribute("aria-label", `${isFav(p) ? "Remove" : "Add"} ${p.name} ${isFav(p) ? "from" : "to"} favorites`);
  button.addEventListener("click", () => {
    toggleFav(p);
    button.setAttribute("aria-pressed", String(isFav(p)));
  });
  return button;
}

// one row of the slide-down menu: open the place, or heart it
function dropRow(p, i) {
  const li = document.createElement("li");
  li.style.setProperty("--i", Math.min(i, 10));
  const open = document.createElement("button");
  open.type = "button";
  open.className = "open";
  open.innerHTML = "<b></b><small></small>";
  open.querySelector("b").textContent = p.name;
  open.querySelector("small").textContent = p.region || "";
  open.addEventListener("click", () => { openDrop(false); showPlace(p); });
  li.append(open, heartButton(p));
  return li;
}

function renderDrop() {
  $("drop-favs").replaceChildren(...favs.map(dropRow));
  $("drop-countries").replaceChildren(...COUNTRIES.map(dropRow));
  $("drop-empty").hidden = favs.length > 0;
  $("fav-count").textContent = favs.length;
  $("fav-count").hidden = favs.length === 0;
}

function openDrop(open) {
  if (open) { renderDrop(); $("matches").hidden = true; }
  $("fav-drop").classList.toggle("open", open);
  document.querySelector(".hero").classList.toggle("menu-open", open);
  $("fav-toggle").setAttribute("aria-expanded", String(open));
}
$("fav-toggle").addEventListener("click", () => openDrop($("fav-toggle").getAttribute("aria-expanded") !== "true"));

// a tap anywhere outside the search area closes the menu
document.addEventListener("click", (event) => {
  if (!event.composedPath().includes(document.querySelector(".finder"))) openDrop(false);
});

function renderFavs() {
  $("drop-favs").replaceChildren(...favs.map(dropRow));
  $("drop-countries").querySelectorAll(".heart").forEach((b, i) => b.setAttribute("aria-pressed", String(isFav(COUNTRIES[i]))));
  $("drop-empty").hidden = favs.length > 0;
  $("fav-count").textContent = favs.length;
  $("fav-count").hidden = favs.length === 0;
  const saved = Boolean(place) && favs.some((f) => samePlace(f, place));
  $("save-place").disabled = !place;
  $("save-place").setAttribute("aria-pressed", String(saved));
}

function renderMap() {
  SkyMap.setPlace(place);
}

$("save-place").addEventListener("click", () => { if (place) toggleFav(place); });

$("search").addEventListener("submit", async (event) => {
  event.preventDefault();
  const query = $("city").value.trim();
  $("matches").hidden = true;
  openDrop(false);
  if (query.length < 2) return setStatus("Type at least 2 letters of a city name.");
  const button = $("search").querySelector("button");
  button.disabled = true;
  setStatus("Searching");
  try {
    const found = await getJSON(`https://geocoding-api.open-meteo.com/v1/search?count=5&language=en&name=${encodeURIComponent(query)}`);
    const results = found.results || [];
    if (!results.length) return setStatus(`No place found for "${query}". Check the spelling or try a nearby city.`);
    $("matches").replaceChildren(...results.map((r) => {
      const region = [r.admin1, r.country].filter(Boolean).join(", ");
      const li = document.createElement("li");
      const choice = document.createElement("button");
      choice.type = "button";
      choice.textContent = region ? `${r.name}, ${region}` : r.name;
      choice.addEventListener("click", () => {
        $("matches").hidden = true;
        $("city").value = "";
        showPlace({ name: r.name, region, lat: r.latitude, lon: r.longitude });
      });
      li.append(choice, heartButton({ name: r.name, region, lat: r.latitude, lon: r.longitude }));
      return li;
    }));
    $("matches").hidden = false;
    setStatus("Choose a place");
  } catch {
    setStatus("Search failed. Check your connection and try again.");
  } finally {
    button.disabled = false;
  }
});
document.addEventListener("keydown", (event) => { if (event.key === "Escape") { $("matches").hidden = true; openDrop(false); } });

function locate() {
  if (!navigator.geolocation) return setStatus("This browser cannot share location. Search a city instead.");
  $("locate").disabled = true;
  $("matches").hidden = true;
  setStatus("Finding your location");
  const id = ++requestId;
  navigator.geolocation.getCurrentPosition(async ({ coords }) => {
    $("locate").disabled = false;
    if (id !== requestId) return;
    const lat = +coords.latitude.toFixed(3), lon = +coords.longitude.toFixed(3);
    let name = "Your location", region = "";
    try {
      const geo = await getJSON(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`);
      name = geo.city || geo.locality || name;
      region = [geo.principalSubdivision, geo.countryName].filter(Boolean).join(", ");
    } catch { /* weather still works without a place name */ }
    if (id !== requestId) return;
    store("located", true);
    showPlace({ name, region, lat, lon });
  }, async (error) => {
    $("locate").disabled = false;
    if (id !== requestId) return;
    const saved = load("place");
    if (!data && validPlace(saved)) await showPlace(saved);
    setStatus(error.code === 1
      ? "Location permission is off. Allow it in your browser settings, or search a city."
      : "Could not find your location. Try again, or search a city.");
  }, { timeout: 10000, maximumAge: 5 * 60 * 1000 });
}
$("locate").addEventListener("click", locate);
$("allow").addEventListener("click", () => { $("ask").close(); locate(); });

all("[data-range]").forEach((b) => b.addEventListener("click", () => { range = b.dataset.range; selected = 0; renderTrend(); }));
all("[data-scroll]").forEach((b) => b.addEventListener("click", () => $("days").scrollBy({ left: Number(b.dataset.scroll) * $("days").clientWidth * 0.8 })));

function onPointer(event) {
  const box = $("chart").getBoundingClientRect();
  select(Math.round((event.clientX - box.left - LEFT) / (width - LEFT - RIGHT) * (points.length - 1)));
}
$("chart").addEventListener("pointermove", onPointer);
$("chart").addEventListener("pointerdown", onPointer);
$("chart").addEventListener("keydown", (event) => {
  const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (!step) return;
  event.preventDefault();
  select(selected + step);
});

// Each tab is its own screen; the hash makes the phone's back button work
function showScreen() {
  const names = [...all(".screen")].map((s) => s.dataset.screen);
  const name = names.includes(location.hash.slice(1)) ? location.hash.slice(1) : "home";
  all(".screen").forEach((s) => {
    s.hidden = s.dataset.screen !== name;
    if (!s.hidden) s.scrollTop = 0; // every screen opens fresh from its top
  });
  all(".side a:not(.logo)").forEach((l) => {
    if (l.hash === "#" + name) l.setAttribute("aria-current", "page");
    else l.removeAttribute("aria-current");
  });
  openDrop(false);
  if (name === "forecast") renderTrend(); // the chart needs a visible width
  if (name === "map") SkyMap.show();
}
window.addEventListener("hashchange", showScreen);

// Install as an app
let installPrompt = null;
const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
$("install-help").hidden = installed || inApp;
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event;
  $("install").hidden = false;
  $("install-help").hidden = true;
});
$("install").addEventListener("click", async () => {
  if (!installPrompt) return;
  await installPrompt.prompt();
  installPrompt = null;
  $("install").hidden = true;
});
window.addEventListener("appinstalled", () => { $("install").hidden = true; $("install-help").hidden = true; });

if ("serviceWorker" in navigator && location.protocol !== "file:" && !inApp) {
  navigator.serviceWorker.register("sw.js").catch(() => { /* app still works online */ });
}

$("unit").value = unit;
$("wind-unit").value = windUnit;
$("unit").addEventListener("change", () => { unit = $("unit").value; store("unit", unit); render(); });
$("wind-unit").addEventListener("change", () => { windUnit = $("wind-unit").value; store("windUnit", windUnit); render(); });
$("clear").addEventListener("click", () => { favs = []; store("favs", favs); renderFavs(); });

window.addEventListener("resize", () => { if ($("chart").clientWidth && $("chart").clientWidth !== width) renderTrend(false); });
function refreshIfStale() {
  if (place && !document.hidden && Date.now() - fetchedAt >= REFRESH_MS) {
    showPlace(place, true);
    loadPopular();
  }
}
setInterval(refreshIfStale, 60 * 1000);
document.addEventListener("visibilitychange", refreshIfStale);

// Show the last reading at once, so the app opens with content even offline
const last = load("last");
if (last && validPlace(last.place) && last.data?.current) {
  ({ place, data, air, fetchedAt } = last);
  renderMap();
}
render();
showScreen();
loadPopular();
// On open: use the location if already allowed, otherwise ask with a popup
async function start() {
  let permission = "prompt";
  try { permission = (await navigator.permissions.query({ name: "geolocation" })).state; } catch { /* not supported */ }
  // the Android WebView does not report a granted permission, so remember it
  if (inApp && load("located")) permission = "granted";
  if (navigator.geolocation && permission === "granted") return locate();
  const saved = load("place");
  if (navigator.geolocation && permission === "prompt") $("ask").showModal();
  if (validPlace(saved)) await showPlace(saved);
  if (permission === "denied") setStatus("Location permission is off. Allow it in your browser settings, or search a city.");
}
start();
