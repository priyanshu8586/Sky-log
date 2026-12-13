"use strict";
// Weather map: switchable base maps, forecast layers from Open-Meteo, 24-hour timeline and tap-for-details.
// Uses degrees(), speed(), compass(), time12(), describe(), getJSON() and showPlace() from script.js.
const SkyMap = (() => {
  const el = (id) => document.getElementById(id);
  const esri = "https://server.arcgisonline.com/ArcGIS/rest/services/";
  const OSM = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
  const imagery = () => L.tileLayer(esri + "World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 18, attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics" });
  const BASES = {
    street: () => [L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: OSM })],
    satellite: () => [imagery()],
    hybrid: () => [imagery(), L.tileLayer(esri + "Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", { maxZoom: 18 })],
    terrain: () => [L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", { maxZoom: 17, attribution: OSM + ', SRTM, &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)' })],
    dark: () => [L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png", { maxZoom: 19, attribution: OSM + ', &copy; <a href="https://carto.com/attributions">CARTO</a>' })],
  };

  // Each layer: hourly field, colour stops [value, r, g, b, alpha] and how to print a value
  const LAYERS = {
    wind: { field: "wind_speed_10m", label: (v) => speed(v), stops: [[0, 70, 110, 190, 90], [10, 60, 170, 190, 130], [20, 110, 200, 110, 150], [35, 240, 200, 80, 170], [55, 235, 110, 80, 190], [90, 190, 80, 190, 200]] },
    temp: { field: "temperature_2m", label: (v) => degrees(v), stops: [[-20, 130, 110, 220, 170], [0, 80, 150, 230, 150], [15, 90, 200, 170, 140], [25, 240, 205, 90, 150], [33, 240, 140, 70, 170], [45, 200, 60, 60, 190]] },
    rain: { field: "precipitation", label: (v) => `${v.toFixed(1)} mm`, stops: [[0, 90, 160, 240, 0], [0.1, 90, 180, 240, 110], [1, 60, 130, 230, 170], [4, 50, 80, 210, 200], [10, 150, 60, 200, 220]] },
    clouds: { field: "cloud_cover", label: (v) => `${Math.round(v)}%`, stops: [[0, 255, 255, 255, 0], [50, 215, 222, 235, 110], [100, 235, 238, 245, 215]] },
    humidity: { field: "relative_humidity_2m", label: (v) => `${Math.round(v)}%`, stops: [[0, 200, 150, 90, 150], [40, 220, 200, 120, 130], [65, 100, 190, 170, 140], [100, 50, 100, 210, 190]] },
    pressure: { field: "pressure_msl", label: (v) => `${Math.round(v)}`, stops: [[980, 180, 80, 180, 180], [1000, 90, 120, 210, 140], [1013, 110, 190, 160, 110], [1025, 240, 190, 90, 140], [1040, 220, 100, 70, 180]] },
  };
  const COLS = 6, ROWS = 8;

  let map, baseLayers = [], overlay, labels, pin, grid = null, place = null;
  let layer = "wind", hour = 0, playing = 0, gridRequest = 0, pointRequest = 0, debounce = 0, frame = 0, particles = [], canvas, tapped = null;

  const mercY = (lat) => L.CRS.EPSG3857.project(L.latLng(lat, 0)).y;
  const mercLat = (y) => L.CRS.EPSG3857.unproject(L.point(0, y)).lat;
  const wrap = (lon) => ((lon + 540) % 360) - 180;

  function colour(value, stops) {
    let i = stops.findIndex((s) => value <= s[0]);
    if (i === 0) return stops[0].slice(1);
    if (i < 0) return stops[stops.length - 1].slice(1);
    const a = stops[i - 1], b = stops[i], k = (value - a[0]) / (b[0] - a[0]);
    return [1, 2, 3, 4].map((n) => a[n] + (b[n] - a[n]) * k);
  }

  // bilinear value from the grid; fx and fy run 0..1 from the north-west corner
  function sample(values, fx, fy) {
    const x = Math.max(0, Math.min(COLS - 1, fx * (COLS - 1))), y = Math.max(0, Math.min(ROWS - 1, fy * (ROWS - 1)));
    const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(COLS - 1, x0 + 1), y1 = Math.min(ROWS - 1, y0 + 1);
    const at = (c, r) => values[r * COLS + c] ?? 0;
    const top = at(x0, y0) + (at(x1, y0) - at(x0, y0)) * (x - x0);
    const bottom = at(x0, y1) + (at(x1, y1) - at(x0, y1)) * (x - x0);
    return top + (bottom - top) * (y - y0);
  }
  const series = (field) => grid.points.map((p) => p[field]?.[hour]);

  async function loadGrid() {
    if (!map || !layer || el("map-screen").hidden) return;
    const bounds = map.getBounds().pad(0.15);
    const north = Math.min(80, bounds.getNorth()), south = Math.max(-80, bounds.getSouth());
    const west = bounds.getWest(), east = Math.min(west + 359, bounds.getEast());
    const top = mercY(north), bottom = mercY(south);
    const lats = [], lons = [];
    for (let r = 0; r < ROWS; r += 1) for (let c = 0; c < COLS; c += 1) {
      lats.push(mercLat(top + (bottom - top) * r / (ROWS - 1)).toFixed(3));
      lons.push(wrap(west + (east - west) * c / (COLS - 1)).toFixed(3));
    }
    const id = ++gridRequest;
    note("Loading weather layer");
    try {
      const list = await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${lats.join(",")}&longitude=${lons.join(",")}` +
        `&hourly=${Object.values(LAYERS).map((l) => l.field).join(",")},wind_direction_10m&forecast_hours=24&timeformat=unixtime`);
      if (id !== gridRequest) return;
      grid = { north, south, west, east, top, bottom, zoom: map.getZoom(), times: list[0].hourly.time, points: list.map((item) => item.hourly) };
      note("");
      draw();
    } catch {
      if (id === gridRequest) note("Weather layer unavailable. Check your connection, then tap the layer again.");
    }
  }

  function note(text) { el("map-note").textContent = text; }

  function clearWeather() {
    overlay?.remove(); overlay = null;
    labels?.clearLayers();
    stopWind();
  }

  function draw() {
    clearWeather();
    el("timeline").hidden = !layer;
    el("legend").hidden = !layer;
    if (!layer || !grid) return;
    const spec = LAYERS[layer], values = series(spec.field);

    const picture = document.createElement("canvas");
    picture.width = 90; picture.height = 120;
    const ctx = picture.getContext("2d");
    const image = ctx.createImageData(picture.width, picture.height);
    for (let y = 0; y < picture.height; y += 1) for (let x = 0; x < picture.width; x += 1) {
      const rgba = colour(sample(values, x / (picture.width - 1), y / (picture.height - 1)), spec.stops);
      image.data.set(rgba, (y * picture.width + x) * 4);
    }
    ctx.putImageData(image, 0, 0);
    overlay = L.imageOverlay(picture.toDataURL(), [[grid.south, grid.west], [grid.north, grid.east]], { opacity: 0.72 }).addTo(map);

    // readings on the map at alternate grid points
    for (let r = 1; r < ROWS - 1; r += 2) for (let c = 1; c < COLS - 1; c += 2) {
      const i = r * COLS + c;
      if (values[i] == null) continue;
      const arrow = layer === "wind" ? `<b style="transform:rotate(${grid.points[i].wind_direction_10m[hour] + 180}deg)">&#8593;</b>` : "";
      labels.addLayer(L.marker([mercLat(grid.top + (grid.bottom - grid.top) * r / (ROWS - 1)), grid.west + (grid.east - grid.west) * c / (COLS - 1)], {
        interactive: false, icon: L.divIcon({ className: "reading-tag", html: `${arrow}<span>${spec.label(values[i])}</span>`, iconSize: [0, 0] }),
      }));
    }

    const marks = spec.stops.map((s) => `rgb(${s[1]},${s[2]},${s[3]})`).join(",");
    el("legend").innerHTML = `<span>${spec.label(spec.stops[0][0])}</span><i style="background:linear-gradient(90deg,${marks})"></i><span>${spec.label(spec.stops[spec.stops.length - 1][0])}</span>`;
    showTime();
    if (layer === "wind") startWind();
  }

  function showTime() {
    if (!grid) return;
    const offset = data?.utc_offset_seconds ?? -new Date().getTimezoneOffset() * 60;
    const at = new Date((grid.times[hour] + offset) * 1000);
    el("hour").value = hour;
    el("hour-label").textContent = `${hour === 0 ? "Now" : "+" + hour + " h"}, ${time12(at.getUTCHours() * 60 + at.getUTCMinutes())}`;
  }

  // Wind particles flow in the direction the wind is blowing
  function stopWind() {
    cancelAnimationFrame(frame);
    canvas?.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
  }
  function startWind() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !grid) return;
    const size = map.getSize();
    canvas.width = size.x; canvas.height = size.y;
    const ctx = canvas.getContext("2d");
    const speeds = series("wind_speed_10m"), dirs = series("wind_direction_10m");
    const u = speeds.map((s, i) => -Math.sin(dirs[i] * Math.PI / 180) * s);
    const v = speeds.map((s, i) => Math.cos(dirs[i] * Math.PI / 180) * s); // screen y points down
    const spawn = () => ({ x: Math.random() * size.x, y: Math.random() * size.y, age: Math.random() * 80 });
    particles = Array.from({ length: Math.min(260, Math.round(size.x * size.y / 1100)) }, spawn);
    const step = () => {
      if (el("map-screen").hidden || document.hidden) return;
      ctx.globalCompositeOperation = "destination-in";
      ctx.fillStyle = "rgba(0,0,0,.9)";
      ctx.fillRect(0, 0, size.x, size.y);
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = "rgba(255,255,255,.85)";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      particles.forEach((p, i) => {
        const at = map.containerPointToLatLng([p.x, p.y]);
        const fx = (at.lng - grid.west) / (grid.east - grid.west), fy = (grid.top - mercY(at.lat)) / (grid.top - grid.bottom);
        const dx = sample(u, fx, fy) * 0.09, dy = sample(v, fx, fy) * 0.09;
        ctx.moveTo(p.x, p.y);
        p.x += dx; p.y += dy; p.age += 1;
        ctx.lineTo(p.x, p.y);
        if (p.age > 90 || p.x < 0 || p.y < 0 || p.x > size.x || p.y > size.y) particles[i] = spawn();
      });
      ctx.stroke();
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }

  function pause() {
    clearInterval(playing); playing = 0;
    el("play").textContent = "▶";
    el("play").setAttribute("aria-label", "Play the next 24 hours");
  }

  // Tap anywhere: full current readings for that spot
  async function inspect(lat, lon, title, region) {
    const id = ++pointRequest;
    tapped = { name: title || "Pinned place", region: region ?? `${lat.toFixed(2)}, ${lon.toFixed(2)}`, lat: +lat.toFixed(3), lon: +lon.toFixed(3) };
    el("spot").hidden = false;
    el("spot-title").textContent = `${tapped.name} (${tapped.region})`;
    el("spot-data").innerHTML = "<li>Loading</li>";
    try {
      const { current: c } = await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${tapped.lat}&longitude=${tapped.lon}` +
        "&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,cloud_cover,pressure_msl,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m");
      if (id !== pointRequest) return;
      el("spot-data").innerHTML = [
        ["Sky", describe(c.weather_code)[0]], ["Temp", degrees(c.temperature_2m)], ["Feels", degrees(c.apparent_temperature)],
        ["Wind " + compass(c.wind_direction_10m), speed(c.wind_speed_10m)], ["Gusts", speed(c.wind_gusts_10m)], ["Rain", c.precipitation + " mm"],
        ["Clouds", c.cloud_cover + "%"], ["Humidity", c.relative_humidity_2m + "%"], ["Pressure", Math.round(c.pressure_msl) + " hPa"],
      ].map(([name, value]) => `<li><small>${name}</small>${value}</li>`).join("");
    } catch {
      if (id === pointRequest) el("spot-data").innerHTML = "<li>Could not load. Tap the map again.</li>";
    }
  }

  function setBase(name) {
    baseLayers.forEach((l) => l.remove());
    baseLayers = BASES[name]().map((l) => l.addTo(map));
    document.querySelectorAll("[data-base]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.base === name)));
    store("base", name);
  }

  function placePin() {
    if (!map || !place) return;
    pin?.remove();
    pin = L.marker([place.lat, place.lon], { interactive: false, icon: L.divIcon({ className: "here", iconSize: [18, 18] }) }).addTo(map);
    map.setView([place.lat, place.lon], map.getZoom() || 8, { animate: false });
  }

  // Built the first time the screen is visible, so Leaflet measures the real size
  function show() {
    if (map) {
      map.invalidateSize();
      if (!grid) { placePin(); loadGrid(); } else if (layer === "wind") { stopWind(); startWind(); }
      return;
    }
    map = L.map("leaflet", { center: place ? [place.lat, place.lon] : [22.5, 79], zoom: place ? 8 : 4, minZoom: 3, maxZoom: 18, zoomControl: false, worldCopyJump: true });
    L.control.zoom({ position: "topleft" }).addTo(map);
    labels = L.layerGroup().addTo(map);
    canvas = document.createElement("canvas");
    canvas.className = "wind-canvas";
    map.getContainer().append(canvas);
    const saved = load("base");
    setBase(Object.hasOwn(BASES, saved) ? saved : "satellite");
    placePin();
    map.on("movestart zoomstart", () => { stopWind(); clearTimeout(debounce); });
    map.on("moveend", () => { clearTimeout(debounce); debounce = setTimeout(loadGrid, 700); });
    map.on("click", (event) => { el("bases").hidden = true; const p = event.latlng.wrap(); inspect(p.lat, p.lng); });
    loadGrid();
  }

  document.querySelectorAll("[data-layer]").forEach((button) => button.addEventListener("click", () => {
    layer = button.dataset.layer;
    document.querySelectorAll("[data-layer]").forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
    pause();
    if (!layer) { clearWeather(); note(""); el("timeline").hidden = true; el("legend").hidden = true; return; }
    el("timeline").hidden = false;
    if (grid && grid.zoom === map.getZoom() && L.latLngBounds([grid.south, grid.west], [grid.north, grid.east]).contains(map.getBounds())) draw();
    else loadGrid();
  }));
  document.querySelectorAll("[data-base]").forEach((b) => b.addEventListener("click", () => { setBase(b.dataset.base); el("bases").hidden = true; }));
  el("base-toggle").addEventListener("click", () => { el("bases").hidden = !el("bases").hidden; });
  el("recenter").addEventListener("click", () => { if (place) { placePin(); inspect(place.lat, place.lon, place.name, place.region); } });
  el("hour").addEventListener("input", () => { pause(); hour = Number(el("hour").value); draw(); });
  el("play").addEventListener("click", () => {
    if (playing) return pause();
    el("play").textContent = "❚❚";
    el("play").setAttribute("aria-label", "Pause");
    playing = setInterval(() => {
      if (el("map-screen").hidden) return pause();
      if (!grid) return;
      hour = (hour + 1) % 24;
      draw();
    }, 900);
  });
  el("spot-close").addEventListener("click", () => { el("spot").hidden = true; pointRequest += 1; });
  el("spot-use").addEventListener("click", () => {
    if (!tapped) return;
    el("spot").hidden = true;
    showPlace(tapped);
    location.hash = "home";
  });
  window.addEventListener("resize", () => { if (map && !el("map-screen").hidden) { map.invalidateSize(); if (layer === "wind") { stopWind(); startWind(); } } });

  return {
    show,
    setPlace(next) {
      place = next; grid = null; clearTimeout(debounce);
      if (map) { clearWeather(); if (!el("map-screen").hidden) { placePin(); loadGrid(); } }
    },
    refresh() { if (map && grid) draw(); },
  };
})();
