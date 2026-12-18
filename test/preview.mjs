// Vorschau-Bilder mit ausgedachten Beispieldaten: npm run build && node test/preview.mjs  → docs/vorschau*.png
// Standort, Flughafen und Flugplatz sind erfunden (51,0 / 10,0, „Musterstadt“, „Musterfeld“).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const card = readFileSync('dist/ha-flights-card.js', 'utf8');
const NOW = new Date('2026-12-18T20:14:32+01:00');
const ts = (hhmm) => Math.floor(new Date(`2026-12-18T${hhmm}:00+01:00`).getTime() / 1000);
const KM_LAT = 1 / 111.2;
const KM_LON = 1 / (111.2 * Math.cos((51 * Math.PI) / 180));
// Punkt aus Entfernung (km) nach Osten/Norden
const at = (east, north) => ({ latitude: 51.0 + north * KM_LAT, longitude: 10.0 + east * KM_LON });
// Spur: rückwärts entlang des Kurses
const trail = (east, north, track, km, n = 8) => Array.from({ length: n }, (_, i) => {
  const d = (km * (n - i)) / n;
  const p = at(east - Math.sin((track * Math.PI) / 180) * d, north - Math.cos((track * Math.PI) / 180) * d);
  return [p.latitude, p.longitude];
});
const fl = (o) => ({ ...at(o.e, o.n), coordinates: trail(o.e, o.n, o.heading, o.tk || 4), ...o });

const FLIGHTS = [
  fl({ e: 3.6, n: 2.1, heading: 60, tk: 4, flight_number: 'EW582', callsign: 'EWG582', aircraft_registration: 'D-AEWM', aircraft_code: 'A320', aircraft_model: 'Airbus A320', airline_short: 'Eurowings', altitude: 6070, ground_speed: 221, vertical_speed: 2360, on_ground: 0, airport_origin_code_iata: 'MUS', airport_origin_city: 'Musterstadt', airport_destination_code_iata: 'PMI', airport_destination_city: 'Palma', time_scheduled_departure: ts('19:55'), time_real_departure: ts('20:05'), time_estimated_arrival: ts('22:15') }),
  fl({ e: 4.1, n: -3.9, heading: 314, tk: 2, aircraft_registration: 'D-EMFT', callsign: 'DEMFT', aircraft_code: 'C172', aircraft_model: 'Cessna 172', altitude: 1970, ground_speed: 103, vertical_speed: 0, on_ground: 0, airport_origin_code_icao: 'EDXX', airport_destination_code_icao: 'EDXX' }),
  fl({ e: -7.0, n: 4.8, heading: 140, tk: 6, flight_number: 'FR3127', callsign: 'RYR3127', aircraft_registration: 'EI-DCL', aircraft_code: 'B738', aircraft_model: 'Boeing 737-800', airline_short: 'Ryanair', altitude: 3940, ground_speed: 162, vertical_speed: -900, on_ground: 0, airport_origin_code_iata: 'DUB', airport_origin_city: 'Dublin', airport_destination_code_iata: 'MUS', airport_destination_city: 'Musterstadt' }),
  fl({ e: 5.9, n: 9.6, heading: 340, tk: 8, flight_number: 'LH924', callsign: 'DLH924', aircraft_registration: 'D-AIEA', aircraft_code: 'A21N', aircraft_model: 'Airbus A321neo', airline_short: 'Lufthansa', altitude: 30800, ground_speed: 443, vertical_speed: 0, on_ground: 0, airport_origin_code_iata: 'FRA', airport_origin_city: 'Frankfurt', airport_destination_code_iata: 'LHR', airport_destination_city: 'London' }),
  fl({ e: -11.1, n: -7.6, heading: 230, tk: 7, flight_number: '5X237', callsign: 'UPS237', aircraft_registration: 'N312UP', aircraft_code: 'B763', aircraft_model: 'Boeing 767-300F', airline_short: 'UPS', altitude: 10170, ground_speed: 281, vertical_speed: 1800, on_ground: 0, airport_origin_code_iata: 'MUS', airport_origin_city: 'Musterstadt', airport_destination_code_iata: 'PHL', airport_destination_city: 'Philadelphia' }),
  fl({ e: -2.5, n: -9.0, heading: 20, tk: 3, callsign: 'CHX3', aircraft_registration: 'D-HXAA', aircraft_code: 'EC35', aircraft_model: 'Airbus H135', aircraft_category: 'Helicopter', airline_short: 'Luftrettung', altitude: 1400, ground_speed: 120, vertical_speed: 0, on_ground: 0 }),
  fl({ e: 8.6, n: 10.4, heading: 320, tk: 5, flight_number: 'EW9751', callsign: 'EWG9751', aircraft_registration: 'D-AEWB', aircraft_code: 'A319', aircraft_model: 'Airbus A319', airline_short: 'Eurowings', altitude: 2100, ground_speed: 150, vertical_speed: -700, on_ground: 0, airport_origin_code_iata: 'MUC', airport_destination_code_iata: 'MUS' }),
  fl({ e: 11.2, n: 7.2, heading: 320, tk: 5, flight_number: 'TK1671', callsign: 'THY1671', aircraft_registration: 'TC-LSA', aircraft_code: 'A21N', aircraft_model: 'Airbus A321neo', airline_short: 'Turkish Airlines', altitude: 3400, ground_speed: 170, vertical_speed: -800, on_ground: 0, airport_origin_code_iata: 'IST', airport_destination_code_iata: 'MUS' }),
  fl({ e: 13.5, n: 5.0, heading: 320, tk: 5, flight_number: 'FR1542', callsign: 'RYR1542', aircraft_registration: 'EI-EBA', aircraft_code: 'B738', aircraft_model: 'Boeing 737-800', airline_short: 'Ryanair', altitude: 4300, ground_speed: 190, vertical_speed: -800, on_ground: 0, airport_origin_code_iata: 'BGY', airport_destination_code_iata: 'MUS' }),
  fl({ e: 8.3, n: 9.2, heading: 50, tk: 0, flight_number: 'EW9752', callsign: 'EWG9752', aircraft_registration: 'D-AEWC', aircraft_code: 'A320', aircraft_model: 'Airbus A320', airline_short: 'Eurowings', altitude: 0, ground_speed: 0, vertical_speed: 0, on_ground: 1 }),
  fl({ e: 7.9, n: 9.6, heading: 50, tk: 0, flight_number: 'TK1672', callsign: 'THY1672', aircraft_registration: 'TC-LSB', aircraft_code: 'A21N', aircraft_model: 'Airbus A321neo', airline_short: 'Turkish Airlines', altitude: 0, ground_speed: 0, vertical_speed: 0, on_ground: 1 }),
  fl({ e: 7.4, n: 8.3, heading: 140, tk: 0, flight_number: 'PC1021', callsign: 'PGT1021', aircraft_registration: 'TC-NBA', aircraft_code: 'A20N', aircraft_model: 'Airbus A320neo', airline_short: 'Pegasus', altitude: 0, ground_speed: 0, vertical_speed: 0, on_ground: 1, airport_origin_code_iata: 'AYT', airport_destination_code_iata: 'MUS' }),
  fl({ e: -18.0, n: 3.0, heading: 80, tk: 6, callsign: 'GAF581', aircraft_registration: '', aircraft_code: 'A400', aircraft_model: 'Airbus A400M', airline_short: 'German Air Force', altitude: 5200, ground_speed: 230, vertical_speed: 0, on_ground: 0 }),
  fl({ e: 14.0, n: -12.0, heading: 200, tk: 3, callsign: 'PIROL21', aircraft_registration: 'D-HVBP', aircraft_code: 'EC35', aircraft_model: 'Airbus H135', aircraft_category: 'Helicopter', airline_short: 'Bundespolizei', altitude: 900, ground_speed: 70, vertical_speed: 0, on_ground: 0 }),
  fl({ e: -6.0, n: 16.0, heading: 170, tk: 3, callsign: 'CHX8', aircraft_registration: 'D-HYAA', aircraft_code: 'EC45', aircraft_model: 'Airbus H145', aircraft_category: 'Helicopter', airline_short: 'ADAC Luftrettung', altitude: 1600, ground_speed: 125, vertical_speed: 0, on_ground: 0 }),
  fl({ e: -15.5, n: -10.5, heading: 60, tk: 3, callsign: 'HERON1', aircraft_registration: '', aircraft_code: 'HRON', aircraft_model: 'IAI Heron TP', aircraft_category: 'B6', airline_short: '', altitude: 4200, ground_speed: 110, vertical_speed: 0, on_ground: 0 }),
  fl({ e: 22.0, n: 20.0, heading: 250, tk: 6, flight_number: 'LH1012', callsign: 'DLH1012', aircraft_registration: 'D-AIZA', aircraft_code: 'A320', aircraft_model: 'Airbus A320', airline_short: 'Lufthansa', altitude: 14000, ground_speed: 300, vertical_speed: -1500, on_ground: 0, airport_origin_code_iata: 'FRA', airport_destination_code_iata: 'MUS' }),
];

const board = (list) => ({ flights: list });
const DEPS = board([
  { flight_number: 'EW9752', airport_city: 'Berlin', time_scheduled_departure: ts('20:30'), status: 'scheduled', gate: 'B12' },
  { flight_number: 'TK1672', airport_city: 'Istanbul', airport_code_iata: 'IST', time_scheduled_departure: ts('20:45'), time_estimated_departure: ts('21:10'), status: 'estimated', gate: 'C04' },
  { flight_number: 'FR1543', airport_city: 'Mailand Bergamo', time_scheduled_departure: ts('21:00'), status: 'scheduled', gate: 'D21' },
  { flight_number: 'EW466', airport_city: 'Wien', time_scheduled_departure: ts('21:15'), status: 'canceled', status_text: 'Canceled' },
  { flight_number: 'PC1022', airport_city: 'Antalya', airport_code_iata: 'AYT', time_scheduled_departure: ts('21:40'), status: 'scheduled', gate: 'B07' },
  { flight_number: 'EW788', airport_city: 'Hamburg', time_scheduled_departure: ts('21:55'), status: 'scheduled', gate: 'B03' },
]);

function makeHass(dark) {
  const s = (entity_id, state, attributes = {}) => [entity_id, { entity_id, state, attributes, last_changed: new Date(NOW).toISOString(), last_updated: new Date(NOW).toISOString() }];
  return {
    states: Object.fromEntries([
      s('sensor.flightradar24_current_in_area', String(FLIGHTS.length), { flights: FLIGHTS }),
      s('sensor.flightradar24_airport_departures', '6', DEPS),
      s('sensor.flightradar24_airport_arrivals', '0', board([])),
      s('sensor.flightradar24_airport_departures_on_time', '142'),
      s('sensor.flightradar24_airport_departures_delayed', '23'),
      s('sensor.flightradar24_airport_departures_canceled', '2'),
      s('sensor.flightradar24_airport_departures_delay_average', '14'),
      s('sensor.flightradar24_airport_wind_direction', '300'),
    ]),
    config: { latitude: 51.0, longitude: 10.0 },
    themes: { darkMode: dark },
  };
}

const CONFIG = {
  height: '1024px',
  sources: ['sensor.flightradar24_current_in_area'],
  radius_km: 30,
  airfields: [
    { name: 'Musterstadt', icao: 'EDXM', iata: 'MUS', latitude: 51.0 + 9 * KM_LAT, longitude: 10.0 + 8 * KM_LON, runways: [140, 320] },
    { name: 'Musterfeld', icao: 'EDXX', latitude: 51.0 - 2.4 * KM_LAT, longitude: 10.0 + 5.6 * KM_LON, runways: [110, 290], watch: true },
  ],
  airport: {
    name: 'Musterstadt',
    code: 'MUS',
    icao: 'EDXM',
    departures: 'sensor.flightradar24_airport_departures',
    arrivals: 'sensor.flightradar24_airport_arrivals',
    on_time: 'sensor.flightradar24_airport_departures_on_time',
    delayed: 'sensor.flightradar24_airport_departures_delayed',
    canceled: 'sensor.flightradar24_airport_departures_canceled',
    delay_average: 'sensor.flightradar24_airport_departures_delay_average',
    wind_direction: 'sensor.flightradar24_airport_wind_direction',
  },
  photos: false,
};

// Logbuch so, als liefe die Karte schon seit dem Morgen.
const t = (hhmm) => new Date(`2026-12-18T${hhmm}:00+01:00`).getTime();
const FIELD_LOG = { Musterfeld: { day: '2026-12-18', seen: {}, starts: 14, landings: 13, events: [
  { t: t('19:52'), kind: 'start', label: 'D-EMFT', type: 'Cessna 172' },
  { t: t('19:40'), kind: 'landing', label: 'D-MXKL', type: 'Comco Ikarus C42' },
] } };
const DAY_LOG = { day: '2026-12-18', keys: {}, types: { A320: 30, B738: 12, C172: 6 }, count: 187, lowest: { alt: 350, label: 'D-EMFT', t: t('15:10') } };

const shots = (process.env.SHOTS ? JSON.parse(process.env.SHOTS) : [['docs/vorschau.png', false], ['docs/vorschau-dunkel.png', true]]);
const browser = await chromium.launch();
for (const [file, dark] of shots) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1024 }, deviceScaleFactor: Number(process.env.DSF || 1), timezoneId: 'Europe/Berlin', locale: 'de-DE' });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOW);
  page.on('pageerror', (e) => console.log('Seitenfehler:', e.message));
  page.on('console', (m) => m.type() === 'error' && console.log('Konsole:', m.text()));
  await page.route('**/*', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><meta charset="utf-8"><body></body>' }));
  await page.goto('http://preview.local/');
  await page.setContent(`<html><head><meta charset="utf-8"></head><body style="margin:0"><div id="w" style="width:1280px;height:1024px"></div>
    <script>
    localStorage.setItem('ha-flights-card.fields', ${JSON.stringify(JSON.stringify(FIELD_LOG))});
    localStorage.setItem('ha-flights-card.routes', ${JSON.stringify(JSON.stringify({ dep: { IST: { seen: 6, near: 5 }, AYT: { seen: 4, near: 3 } }, arr: {}, keys: {} }))});
    localStorage.setItem('ha-flights-card.over', ${JSON.stringify(JSON.stringify({ day: '2026-12-18', keys: {}, events: [
      { t: t('19:58'), label: 'CHX3', type: 'Airbus H135', alt: 420, km: 0.6, kind: 'rescue' },
      { t: t('19:31'), label: 'EW9751', type: 'Airbus A319', alt: 1150, km: 1.1, kind: '' },
      { t: t('18:47'), label: 'D-EMFT', type: 'Cessna 172', alt: 350, km: 0.4, kind: '' },
      { t: t('17:12'), label: 'PIROL21', type: 'Airbus H135', alt: 300, km: 0.9, kind: 'police' },
      { t: t('16:40'), label: 'FR1542', type: 'Boeing 737-800', alt: 1600, km: 1.3, kind: '' },
    ] }))});
    localStorage.setItem('ha-flights-card.album', ${JSON.stringify(JSON.stringify({
      calls: { JOKER: { name: 'Militär', first: t('11:03'), last: t('11:35'), count: 8 }, PIROL: { name: 'Polizei', first: t('17:12'), last: t('17:12'), count: 1 }, CHX: { name: 'Rettung', first: t('09:40') - 86400000 * 3, last: t('19:58'), count: 6 } },
      fields: { EDXX: { name: 'Musterfeld', first: t('08:15') - 86400000 * 9, last: t('16:20'), count: 23 }, EDXN: { name: 'Nebenwiese', first: t('14:05'), last: t('14:05'), count: 1 } },
      types: { A320: { name: 'Airbus A320', first: t('06:10') - 86400000 * 5, last: t('20:05'), count: 140 }, A400: { name: 'Airbus A400M', first: t('14:22'), last: t('14:22'), count: 1 }, C172: { name: 'Cessna 172', first: t('08:00') - 86400000 * 4, last: t('19:52'), count: 31 } },
      ops: { EWG: { name: 'Eurowings', first: t('06:10') - 86400000 * 5, last: t('20:05'), count: 210 }, UPS: { name: 'UPS', first: t('02:30') - 86400000, last: t('19:40'), count: 12 } },
    }))});
    localStorage.setItem('ha-flights-card.log', ${JSON.stringify(JSON.stringify(DAY_LOG))});
    </script><script>${card}</script><script>
    const el = document.createElement('ha-flights-card');
    el.setConfig(${JSON.stringify({ ...CONFIG, theme: dark ? 'dark' : 'light', ...(process.env.MARKERS ? { markers: process.env.MARKERS } : {}) })});
    document.getElementById('w').appendChild(el);
    el.hass = ${JSON.stringify(makeHass(dark))};
    ${process.env.FIELD ? `el._selField = ${JSON.stringify(process.env.FIELD)}; el._selAt = Date.now() + 1e9;` : ''}
    ${process.env.ZOOM ? 'el._zoom = true;' : ''}
    ${process.env.TAB ? `el._tab = ${JSON.stringify(process.env.TAB)};` : ''}
    el._queue();
    </script></body></html>`);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: file });
  await ctx.close();
  console.log(file);
}
await browser.close();
