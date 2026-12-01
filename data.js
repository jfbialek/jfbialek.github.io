// --- WEATHER / LOCATION ---
// Free services that need no key and allow browser requests (2026-11-01). The old ones broke:
// ipapi.co rate-limits the shared campus IP, and the scraped weather.com key was throttled.
const FALLBACK = { latitude: 43.0481, longitude: -76.1474, city: 'Syracuse' };

async function getLocation() {
  try {
    const response = await fetch('https://ipwho.is/');
    const data = await response.json();
    if (data.success && data.latitude != null) {
      return { latitude: data.latitude, longitude: data.longitude, city: data.city };
    }
  } catch (e) { console.error('Location lookup failed, using Syracuse'); }
  return FALLBACK;
}

// fetch with a time limit, so one slow service can't leave the bar blank.
async function getJSON(url, ms = 8000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error(url + ' ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

// Open-Meteo first. It went down for days at a time (503 "overloaded",
// 2026-12-01), so the National Weather Service is the backup (US only).
async function getWeather(lat, lon) {
  try {
    const w = await getJSON('https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon +
      '&current=temperature_2m,relative_humidity_2m,wind_speed_10m&daily=sunrise,sunset&timezone=auto&forecast_days=1');
    return {
      temp: w.current.temperature_2m, rh: w.current.relative_humidity_2m, wind: w.current.wind_speed_10m,
      sunrise: (w.daily.sunrise[0] || '').slice(11, 16), sunset: (w.daily.sunset[0] || '').slice(11, 16)
    };
  } catch (e) { console.warn('Open-Meteo failed, trying NWS', e); }
  const pt = await getJSON('https://api.weather.gov/points/' + lat.toFixed(4) + ',' + lon.toFixed(4));
  const st = await getJSON(pt.properties.observationStations);
  let obs = null;
  for (const f of st.features.slice(0, 3)) {     // nearest station that has a temperature
    try {
      const o = (await getJSON(f.id + '/observations/latest')).properties;
      if (o.temperature.value != null) { obs = o; break; }
    } catch (e) { /* next station */ }
  }
  if (!obs) throw new Error('no NWS observation');
  const sun = sunTimes(lat, lon);
  return { temp: obs.temperature.value, rh: obs.relativeHumidity.value, wind: obs.windSpeed.value || 0,
           sunrise: sun.rise, sunset: sun.set };
}

// Sunrise/sunset for today in this computer's time zone (NOAA formula).
function sunTimes(lat, lon) {
  const rad = Math.PI / 180, now = new Date();
  const day = Math.floor((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(now.getFullYear(), 0, 0)) / 864e5);
  const g = 2 * Math.PI / 365 * (day - 1);
  const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const ha = Math.acos(Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl)) - Math.tan(lat * rad) * Math.tan(decl)) / rad;
  const fmt = (utcMin) => {
    const d = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) + utcMin * 60000);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  };
  return { rise: fmt(720 - 4 * (lon + ha) - eqt), set: fmt(720 - 4 * (lon - ha) - eqt) };
}

async function main() {
  const { latitude, longitude, city } = await getLocation();
  document.getElementById('location').textContent = city;
  try {
    const w = await getWeather(latitude, longitude);
    document.getElementById('temperature').textContent = `${Math.round(w.temp)}ºC / ${Math.round(w.temp * 9 / 5 + 32)}ºF`;
    document.getElementById('humidity').textContent = `${Math.round(w.rh)}%`;
    document.getElementById('wind-speed').textContent = `${Math.round(w.wind)} km/h`;
    document.getElementById('sunrise').textContent = w.sunrise || '--:--';
    document.getElementById('sunset').textContent = w.sunset || '--:--';
  } catch (error) {
    console.error('Weather error:', error);
  }
}

// --- RADIO LOGIC ---

async function getWberPlaying() {
  try {
      const response = await fetch('https://widgets.spinitron.com/widget/now-playing?callback=_spinitron02549218178983923171994730400&station=wber&num=1&time=0&nolinks=1');
      const text = await response.text();
      const match = text.match(/_spinitron02549218178983923171994730400\("([\s\S]*)"\)/);
      if (!match) return;
      
      const cleanHtml = match[1].replace(/\\n/g, '').replace(/\\"/g, '"').replace(/\\t/g, '').replace(/\\/g, '');
      const parser = new DOMParser();
      const doc = parser.parseFromString(cleanHtml, 'text/html');
      const song = doc.querySelector('.songpart b');
      const artist = doc.querySelector('.artistpart b');

      if (song && artist) {
          document.getElementById('current-song').textContent = `${song.textContent} by ${artist.textContent}`;
      }
  } catch (e) { console.error('WBER fail'); }
}

async function getFm4Playing() {
  try {
    const response = await fetch(`https://audioapi.orf.at/fm4/json/current/broadcast/onair?_=${Date.now()}`);
    const data = await response.json();
    if (data.item) {
      document.getElementById('current-song').textContent = `${data.item.title} by ${data.item.interpreter}`;
    }
  } catch (e) { console.error('FM4 fail'); }
}

// Show what's on: the station playing on the page, else WBER. Every 60 s.
let currentStation = 'WBER';
function refreshSong() {
  return currentStation === 'FM4' ? getFm4Playing() : getWberPlaying();
}

// --- 3. RUN EVERYTHING ---
main();
refreshSong();
setInterval(refreshSong, 60000);
getWberPlaying();
