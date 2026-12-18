import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  distKm,
  bearing,
  compass,
  normalize,
  merge,
  silhouette,
  special,
  specialCodes,
  enrich,
  approach,
  group,
  isCargo,
  isDrone,
  pathOver,
  routeMemory,
  learnedOver,
  overLog,
  album,
  mergeAlbum,
  hiddenBy,
  overview,
  airfields,
  atField,
  runwayInUse,
  fieldLog,
  dayLog,
  boardRows,
  routeText,
  fmtAlt,
  fmtKm,
} from '../src/logic.js';

// Ausgedachter Standort, keine echte Adresse.
const HOME = { lat: 51.0, lon: 10.0 };
const FIELD = airfields([{ name: 'Musterfeld', icao: 'EDXX', latitude: 51.0, longitude: 10.1, runways: [110, 290], watch: true }])[0];

const fr24 = (o) => ({
  id: 'x1',
  flight_number: 'EW582',
  callsign: 'EWG582',
  aircraft_registration: 'D-AEWM',
  aircraft_code: 'A320',
  aircraft_model: 'Airbus A320',
  airline_short: 'Eurowings',
  latitude: 51.02,
  longitude: 10.03,
  altitude: 6000,
  ground_speed: 220,
  vertical_speed: 2000,
  heading: 60,
  on_ground: 0,
  airport_origin_code_iata: 'AAA',
  airport_origin_city: 'Musterstadt',
  airport_destination_code_iata: 'PMI',
  airport_destination_city: 'Palma',
  ...o,
});

test('Entfernung und Richtung', () => {
  assert.ok(Math.abs(distKm(HOME, { lat: 51.1, lon: 10.0 }) - 11.12) < 0.05);
  assert.ok(Math.abs(bearing(HOME, { lat: 51.0, lon: 10.1 }) - 90) < 0.1);
  assert.equal(compass(135), 'Südosten');
  assert.equal(compass(350, true), 'N');
});

test('Flightradar24-Flug wird umgerechnet', () => {
  const f = normalize(fr24({}), 'fr24');
  assert.equal(f.label, 'EW582');
  assert.equal(f.altM, 1829);
  assert.equal(f.kmh, 407);
  assert.equal(f.vs, 10.2);
  assert.equal(f.ground, false);
  assert.equal(f.to.iata, 'PMI');
});

test('ADS-B-Empfänger (readsb) wird verstanden', () => {
  const f = normalize({ hex: '3c4b26', flight: 'DEMFT ', r: 'D-EMFT', t: 'C172', alt_baro: 2000, gs: 100, track: 300, lat: 51.0, lon: 10.09, baro_rate: -300 }, 'adsb');
  assert.equal(f.hex, '3c4b26');
  assert.equal(f.callsign, 'DEMFT');
  assert.equal(f.altM, 610);
  assert.equal(silhouette(f), 'light');
  assert.equal(normalize({ hex: 'abc', alt_baro: 'ground', lat: 1, lon: 1 }).ground, true);
  assert.equal(normalize({ hex: 'abc' }), null);
});

test('Zwei Quellen derselben Maschine werden zusammengeführt', () => {
  const a = normalize(fr24({ aircraft_icao_24bit: '3C6DC8' }), 'fr24');
  const b = normalize({ hex: '3c6dc8', flight: 'EWG582', lat: 51.021, lon: 10.031, alt_baro: 6100, squawk: '1000' }, 'adsb');
  const c = normalize({ hex: '4b1234', lat: 51.2, lon: 10.2, alt_baro: 30000 }, 'adsb');
  const out = merge([[a], [b, c]]);
  assert.equal(out.length, 2);
  assert.equal(out[0].squawk, '1000');
  assert.deepEqual(out[0].sources, ['fr24', 'adsb']);
  assert.equal(out[0].to.iata, 'PMI');
});

test('Silhouetten', () => {
  const s = (o) => silhouette(normalize({ lat: 1, lon: 1, ...o }));
  assert.equal(s({ aircraft_code: 'EC35' }), 'heli');
  assert.equal(s({ aircraft_code: 'ZZZZ' }), 'jet'); // unbekannter Code: Jet
  assert.equal(s({ aircraft_code: 'EC135' }), 'heli');
  assert.equal(s({ aircraft_category: 'Helicopter' }), 'heli');
  assert.equal(s({ aircraft_registration: 'D-HDRV' }), 'heli');
  assert.equal(s({ aircraft_code: 'AT76' }), 'prop');
  assert.equal(s({ aircraft_registration: 'D-MXKL' }), 'light');
  assert.equal(s({ aircraft_registration: 'D-1234' }), 'glider');
  assert.equal(s({ aircraft_code: 'B738' }), 'jet');
});

test('Sonderflüge', () => {
  const sp = (o, codes) => special(normalize({ lat: 1, lon: 1, ...o }), codes);
  assert.equal(sp({ callsign: 'CHX3' }).kind, 'rescue');
  assert.equal(sp({ callsign: 'CHRISTOPH3' }).kind, 'rescue');
  assert.equal(sp({ callsign: 'GAF681' }).kind, 'military');
  assert.equal(sp({ callsign: 'XYZ1' }, specialCodes({ military: ['XYZ'] })).kind, 'military');
  assert.equal(sp({ callsign: 'BPO12' }).kind, 'police');
  assert.equal(sp({ callsign: 'HUMMEL1' }).kind, 'police');
  assert.equal(sp({ callsign: 'X1', airline_icao: 'PHH' }).kind, 'police');
  assert.equal(sp({ airline: 'Bundespolizei' }).kind, 'police');
  assert.equal(sp({ squawk: '7700', callsign: 'DLH1' }).kind, 'emergency');
  assert.equal(sp({ callsign: 'DLH400' }), null);
  assert.equal(sp({ callsign: 'SAMBA1' }), null); // nur Wort-Kennungen mit Ziffer danach bei 3 Buchstaben
  assert.equal(sp({ callsign: 'GAFX' }), null);
});

test('Kopfzeile: normal, tief über uns, Notfall, leer', () => {
  const list = (...fs) => enrich(fs.map((o) => normalize(fr24(o))), HOME, { radius: 15 });
  let ov = overview(list({}), {});
  assert.equal(ov.level, 'normal');
  assert.equal(ov.title, '1 Flugzeug in der Nähe');
  assert.match(ov.sub, /Eurowings EW582 · Musterstadt → Palma · 3,1 km · 1.850 m, steigt/);
  ov = overview(list({}, { flight_number: 'LH1', aircraft_registration: 'D-AIAA', latitude: 51.005, longitude: 10.0, altitude: 2000 }), {});
  assert.equal(ov.level, 'low');
  assert.equal(ov.title, 'Tief über uns: LH1');
  ov = overview(list({ squawk: '7700' }), {});
  assert.equal(ov.level, 'emergency');
  const g = enrich([normalize(fr24({ on_ground: 1, altitude: 0 }))], HOME);
  ov = overview(g, {});
  assert.equal(ov.title, 'Gerade kein Flugzeug in der Nähe');
  assert.match(ov.sub, /^1 Flugzeug am Boden, am nächsten Eurowings EW582 · 3,1 km$/);
  assert.equal(ov.focus.label, 'EW582');
  ov = overview([], {});
  assert.equal(ov.title, 'Gerade kein Flugzeug in der Nähe');
});

test('Platzrunde am beobachteten Flugplatz', () => {
  const f = enrich([normalize({ lat: 51.005, lon: 10.11, r: 'D-EMFT', t: 'C172', alt_baro: 1500, hex: 'a1' })], HOME)[0];
  assert.equal(atField(f, FIELD), true);
  const high = enrich([normalize({ lat: 51.005, lon: 10.11, hex: 'a2', alt_baro: 20000 })], HOME)[0];
  assert.equal(atField(high, FIELD), false);
  const loop = normalize({ lat: 51.0, lon: 10.1, flight_number: 'X', airport_origin_code_icao: 'EDXX', airport_destination_code_icao: 'EDXX' });
  assert.equal(routeText(loop, { byIcao: { EDXX: FIELD } }), 'Platzrunde Musterfeld');
});

test('Betriebsrichtung aus dem Verkehr, sonst aus dem Wind', () => {
  const arr = enrich([normalize({ hex: 'b1', lat: 51.0, lon: 10.05, alt_baro: 2000, track: 112 })], HOME);
  const r = runwayInUse(FIELD, arr, 290);
  assert.equal(r.name, '11');
  assert.equal(r.how, 'Verkehr');
  assert.equal(r.approachFrom, 'Westen');
  const w = runwayInUse(FIELD, [], 300);
  assert.equal(w.name, '29');
  assert.equal(w.how, 'Wind');
  assert.equal(runwayInUse(FIELD, [], null), null);
});

test('Logbuch des Flugplatzes zählt Starts und Landungen', () => {
  const t0 = new Date('2026-12-18T10:00:00+01:00');
  const at = (min) => new Date(t0.getTime() + min * 60000);
  const pos = (alt, vs = 0) => enrich([normalize({ hex: 'c1', r: 'D-EABC', t: 'C172', lat: 51.0, lon: 10.1, alt_baro: alt, baro_rate: vs, alt_baro_ground: 0 })], HOME);
  let s = fieldLog(null, enrich([normalize({ hex: 'c1', r: 'D-EABC', t: 'C172', lat: 51.0, lon: 10.1, alt_baro: 'ground' })], HOME), FIELD, at(0));
  s = fieldLog(s, pos(800, 500), FIELD, at(1));
  assert.equal(s.starts, 1);
  assert.equal(s.events[0].kind, 'start');
  s = fieldLog(s, pos(2800), FIELD, at(10));
  s = fieldLog(s, [], FIELD, at(20)); // verschwunden, aber nicht tief genug: keine Landung
  assert.equal(s.landings, 0);
  s = fieldLog(s, pos(2800), FIELD, at(30));
  s = fieldLog(s, enrich([normalize({ hex: 'c1', r: 'D-EABC', lat: 51.0, lon: 10.1, alt_baro: 'ground' })], HOME), FIELD, at(35));
  assert.equal(s.landings, 1);
  // Neuer Tag: alles von vorn
  assert.equal(fieldLog(s, [], FIELD, new Date('2026-12-19T08:00:00+01:00')).starts, 0);
});

test('Tageslogbuch', () => {
  const now = new Date('2026-12-18T12:00:00+01:00');
  const fl = enrich([normalize(fr24({})), normalize(fr24({ aircraft_icao_24bit: 'ff', flight_number: 'B', aircraft_registration: 'D-B', callsign: 'B', latitude: 51.001, altitude: 1000 }))], HOME);
  let s = dayLog(null, fl, now);
  s = dayLog(s, fl, now);
  assert.equal(s.count, 2);
  assert.equal(s.lowest.label, 'B');
});

test('Abflugtafel', () => {
  const now = new Date('2026-12-18T20:20:00+01:00');
  const ts = (h, m) => Math.floor(new Date(`2026-12-18T${h}:${m}:00+01:00`).getTime() / 1000);
  const st = { attributes: { flights: [
    { flight_number: 'EW1', airport_city: 'Berlin', time_scheduled_departure: ts('20', '30'), status: 'scheduled', gate: 'B12' },
    { flight_number: 'TK2', airport_city: 'Istanbul', time_scheduled_departure: ts('20', '45'), time_estimated_departure: ts('21', '10'), status: 'estimated' },
    { flight_number: 'EW3', airport_city: 'Wien', time_scheduled_departure: ts('21', '15'), status: 'canceled' },
    { flight_number: 'OLD', airport_city: 'Alt', time_scheduled_departure: ts('18', '00'), time_real_departure: ts('18', '05') },
  ] } };
  const rows = boardRows(st, 'departures', now);
  assert.deepEqual(rows.map((r) => [r.time, r.flight, r.tone, r.word]), [
    ['20:30', 'EW1', 'good', 'pünktlich'],
    ['20:45', 'TK2', 'warn', '21:10'],
    ['21:15', 'EW3', 'bad', 'annulliert'],
  ]);
});

test('Formate', () => {
  assert.equal(fmtAlt(1829), '1.850 m');
  assert.equal(fmtKm(4.23), '4,2 km');
  assert.equal(fmtKm(null), '–');
});

test('Ultraleichte aus Renés Liste und Stammgäste', async () => {
  const { regulars, isRegular, silhouette: sil } = await import('../src/logic.js');
  for (const c of ['FK9', 'SAVG', 'C42', 'VL3', 'PIPA', 'BR23']) assert.equal(sil(normalize({ lat: 1, lon: 1, aircraft_code: c })), 'light', c);
  assert.equal(sil(normalize({ lat: 1, lon: 1, aircraft_code: 'C425' })), 'prop');
  const f = () => enrich([normalize({ hex: 'd1', r: 'D-MABC', t: 'C42', lat: 51.0, lon: 10.1, alt_baro: 1000 })], HOME);
  let s = null;
  for (const d of ['2026-12-01', '2026-12-05', '2026-12-05', '2026-12-09']) s = regulars(s, f(), FIELD, new Date(`${d}T12:00:00+01:00`));
  assert.equal(s['D-MABC'].days.length, 3);
  assert.equal(isRegular('D-MABC', s), 'Stammgast');
  assert.equal(isRegular('D-EXYZ', s), null);
  assert.equal(isRegular('D-EXYZ', s, { 'D-EXYZ': 'Vereinsflieger' }), 'Vereinsflieger');
});

test('Verdeckte Flüge und taktische Rufzeichen werden trotzdem gezeigt', () => {
  const b = normalize({ lat: 1, lon: 1, callsign: 'BLOCKED', aircraft_code: 'EC35' });
  assert.equal(b.label, 'verdeckt');
  assert.equal(b.hidden, true);
  assert.equal(silhouette(b), 'heli');
  const t = normalize({ lat: 1, lon: 1, hex: '3f8a21', flight: 'TIGER11', t: 'EUFI' });
  assert.equal(t.label, 'TIGER11');
  assert.equal(special(t).kind, 'military');
  assert.equal(special(normalize({ lat: 1, lon: 1, hex: '3c6dc8', flight: 'TIGER11' })), null);
});

test('Kreisen erkennen (z. B. Polizeihubschrauber über der Autobahn)', async () => {
  const { circling } = await import('../src/logic.js');
  const ring = Array.from({ length: 14 }, (_, i) => [51 + 0.01 * Math.cos((i * Math.PI) / 6), 10 + 0.016 * Math.sin((i * Math.PI) / 6)]);
  assert.equal(circling(ring), true);
  const line = Array.from({ length: 14 }, (_, i) => [51 + 0.01 * i, 10]);
  assert.equal(circling(line), false);
  const heli = enrich([normalize({ lat: 51.0, lon: 10.02, callsign: 'BLOCKED', aircraft_code: 'EC35', altitude: 1000, hex: '3dd001' })], HOME);
  heli[0].circling = true;
  const ov = overview(heli, {});
  assert.equal(ov.title, 'Hubschrauber kreist: verdeckt');
});

test('Kommt auf uns zu: Kurs zeigt aufs Zuhause', () => {
  // 6 km westlich (x = -6), fliegt nach Osten mit 240 km/h (4 km/min), 600 m hoch
  const f = { ground: false, altM: 600, kmh: 240, track: 90, km: 6, x: -6, y: 0.5 };
  const a = approach(f);
  assert.ok(a);
  assert.equal(Math.round(a.min * 10) / 10, 1.5);
  assert.equal(Math.round(a.km * 10) / 10, 0.5);
  // fliegt weg
  assert.equal(approach({ ...f, track: 270 }), null);
  // zu hoch
  assert.equal(approach({ ...f, altM: 9000 }), null);
  // fliegt nördlich vorbei (y zeigt nach Süden, also -4 = 4 km nördlich)
  assert.equal(approach({ ...f, y: -4 }), null);
});

test('Gruppen für die Chips, Notfall bleibt sichtbar', () => {
  assert.equal(group({ airline: 'Eurowings', number: 'EW582', callsign: 'EWG582' }), 'line');
  assert.equal(group({ airline: '', number: '', callsign: 'DEMFT' }), 'private');
  assert.equal(group({ special: { kind: 'adac' } }), 'rescue');
  assert.equal(group({ special: { kind: 'police' } }), 'police');
  const hide = new Set(['private']);
  assert.equal(hiddenBy({ airline: '', number: '', callsign: 'DEMFT' }, hide), true);
  assert.equal(hiddenBy({ airline: '', number: '', callsign: 'DEMFT', special: { kind: 'emergency' } }, hide), false);
});

test('ADAC wird am Betreiber erkannt', () => {
  const f = { squawk: '', callsign: 'CHX8', op: '', airline: 'ADAC Luftrettung', hex: '' };
  assert.equal(special(f).kind, 'adac');
  assert.equal(special({ ...f, airline: 'DRF Luftrettung' }).kind, 'rescue');
});

test('Cargo an Kürzel, Name oder Frachter-Typ', () => {
  assert.equal(isCargo({ callsign: 'BCS4AB', op: '', airline: '' }), true);
  assert.equal(isCargo({ callsign: 'SRR1234', op: '', airline: '' }), true);
  assert.equal(isCargo({ callsign: 'UPS237', op: 'UPS', airline: 'UPS' }), true);
  assert.equal(isCargo({ callsign: 'XYZ1', op: '', airline: '', model: 'Boeing 767-300F' }), true);
  assert.equal(isCargo({ callsign: 'EWG582', op: 'EWG', airline: 'Eurowings', model: 'Airbus A320' }), false);
  assert.equal(group({ callsign: 'UPS237', op: 'UPS', airline: 'UPS', number: '5X237' }), 'cargo');
});

test('Drohnen an ADS-B-Kategorie, Typ oder Name', () => {
  assert.equal(isDrone({ category: 'B6', code: '', model: '' }), true);
  assert.equal(isDrone({ category: '', code: 'HRON', model: '' }), true);
  assert.equal(isDrone({ category: '', code: '', model: 'MQ-9 Reaper' }), true);
  assert.equal(isDrone({ category: '', code: 'A320', model: 'Airbus A320' }), false);
  assert.equal(silhouette({ category: 'B6', code: '', reg: '' }), 'drone');
});

test('Route-Vorhersage: Bahnrichtung und gelernte Strecken', () => {
  const field = { lat: 51.0, lon: 10.0 };
  // Zuhause 6 km südöstlich des Platzes
  const home = { lat: 51.0 - 6 * Math.cos(Math.PI / 4) / 111.2, lon: 10.0 + (6 * Math.sin(Math.PI / 4)) / (111.2 * Math.cos((51 * Math.PI) / 180)) };
  const rw14 = { heading: 135, name: '14' };
  const rw32 = { heading: 315, name: '32' };
  assert.equal(pathOver(field, home, rw14, 'departures').level, 'over');
  assert.equal(pathOver(field, home, rw14, 'arrivals'), null);
  assert.equal(pathOver(field, home, rw32, 'arrivals').level, 'over');
  assert.equal(pathOver(field, home, rw32, 'departures'), null);
  let mem = null;
  for (let i = 0; i < 3; i++) mem = routeMemory(mem, [{ key: `a${i}`, from: { iata: 'MUS' }, to: { iata: 'PMI' }, km: 1.2 }], 'MUS');
  assert.deepEqual(mem.dep.PMI, { seen: 3, near: 3 });
  // derselbe Flug zählt nur einmal
  mem = routeMemory(mem, [{ key: 'b', from: { iata: 'MUS' }, to: { iata: 'PMI' }, km: 9 }], 'MUS');
  mem = routeMemory(mem, [{ key: 'b', from: { iata: 'MUS' }, to: { iata: 'PMI' }, km: 8 }], 'MUS');
  assert.deepEqual(mem.dep.PMI, { seen: 4, near: 3 });
  assert.ok(learnedOver(mem, 'departures', 'pmi'));
  assert.equal(learnedOver(mem, 'arrivals', 'PMI'), null);
});

test('Heute über uns: jeder Flug einmal, nur nah und tief genug', () => {
  const now = new Date('2026-12-18T20:00:00+01:00');
  const a = { key: 'a', label: 'D-EABC', model: 'Cessna 172', ground: false, altM: 400, km: 0.8, special: null };
  const b = { key: 'b', label: 'LH1', model: 'A320', ground: false, altM: 9000, km: 0.5, special: null };
  let s = overLog(null, [a, b], now);
  s = overLog(s, [a], now);
  assert.equal(s.events.length, 1);
  assert.equal(s.events[0].label, 'D-EABC');
  const next = overLog(s, [a], new Date('2026-12-19T08:00:00+01:00'));
  assert.equal(next.events.length, 1);
  assert.equal(next.day, '2026-12-19');
});

test('Rufzeichen aus Nörvenich: JOKER = Militär, RESQ = Rettung', () => {
  const f = { squawk: '', op: '', airline: '', hex: '' };
  assert.equal(special({ ...f, callsign: 'JOKER75' }).kind, 'military');
  assert.equal(special({ ...f, callsign: 'RESQ41' }).kind, 'rescue');
});

test('Sammelalbum: neue Funde, jeder Flug einmal am Tag, Zusammenführen', () => {
  const now = new Date('2026-12-18T12:00:00+01:00');
  const j = { key: 'j', label: 'JOKER75', callsign: 'JOKER75', op: '', airline: '', code: 'EUFI', model: 'Eurofighter', special: { kind: 'military', text: 'Militär' } };
  const e = { key: 'e', callsign: 'EWG582', op: 'EWG', airline: 'Eurowings', code: 'A320', model: 'Airbus A320', special: null };
  let r = album(null, [j, e], now);
  assert.deepEqual(r.added.map((x) => x.key).sort(), ['A320', 'EUFI', 'EWG', 'JOKER']);
  r = album(r.state, [j], now);
  assert.equal(r.added.length, 0);
  assert.equal(r.state.calls.JOKER.count, 1);
  r = album(r.state, [{ ...j, key: 'j2', label: 'JOKER76', callsign: 'JOKER76' }], now);
  assert.equal(r.state.calls.JOKER.count, 2);
  const m = mergeAlbum(r.state, { types: { B738: { name: 'Boeing 737-800', first: 1, last: 2, count: 5 } } });
  assert.ok(m.types.B738 && m.types.A320);
  assert.equal(r.state.log.length, 3);
  assert.deepEqual(r.state.log[0].slice(1), ['JOKER76', 'EUFI', 'JOKER']);
  assert.equal(r.state.log[0][0], Math.round(now.getTime() / 1000));
  assert.equal(album(r.state, [{ ...e, key: 'x' }], now, 2).state.log.length, 2);
  // Neuer Monat: alter Verlauf kommt als closed zurück, der neue beginnt leer
  const jan = album(r.state, [{ ...e, key: 'y' }], new Date('2027-01-01T09:00:00+01:00'));
  assert.equal(jan.closed.month, '2026-12');
  assert.equal(jan.closed.log.length, 3);
  assert.equal(jan.state.month, '2027-01');
  assert.equal(jan.state.log.length, 1);
  assert.equal(jan.state.types.A320.count, 2);
});

test('Sammelalbum: Besuche von eingetragenen Flugplätzen, auch ohne Radar-Anzeige', () => {
  const now = new Date('2026-12-18T12:00:00+01:00');
  const fields = airfields([{ name: 'Musterfeld', icao: 'EDXX', latitude: 51.0, longitude: 10.0, radar: false }]);
  assert.equal(fields[0].radar, false);
  const g = { key: 'g', label: 'D-EXMP', reg: 'D-EXMP', code: 'C172', model: 'Cessna 172', from: { icao: 'EDXX' }, to: { icao: '' }, special: null };
  const r = album(null, [g, { ...g, key: 'h', from: { icao: 'EDXM' } }], now, undefined, fields);
  assert.equal(r.state.fields.EDXX.count, 1);
  assert.ok(r.added.some((x) => x.group === 'fields' && x.name === 'Musterfeld'));
  assert.equal(mergeAlbum(r.state, { fields: { EDXX: { name: 'Musterfeld', first: 1, last: 2, count: 4 } } }).fields.EDXX.count, 4);
});
