/* ha-flights-card – erzeugt aus src/, nicht von Hand ändern */
(() => {
// Reine Rechenlogik der Flug-Karte: ohne DOM, ohne Home Assistant, damit sie sich testen lässt.

const FT = 0.3048; // Fuß → Meter
const KN = 1.852; // Knoten → km/h
const FPM = 0.00508; // Fuß pro Minute → m/s
const R = 6371; // Erdradius in km

const num = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const str = (v) => (v === null || v === undefined ? '' : String(v).trim());
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

// ---------- Geometrie ----------

/** Entfernung zweier Punkte {lat, lon} in km (Großkreis). */
function distKm(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Richtung von a nach b in Grad (0 = Nord, 90 = Ost). */
function bearing(a, b) {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

/** Punkt relativ zur Mitte in km: x nach Osten, y nach Süden (wie im SVG). */
function offsetKm(center, p) {
  const d = distKm(center, p);
  const b = rad(bearing(center, p));
  return { x: d * Math.sin(b), y: -d * Math.cos(b) };
}

const WINDS = ['Norden', 'Nordosten', 'Osten', 'Südosten', 'Süden', 'Südwesten', 'Westen', 'Nordwesten'];
const WIND_SHORT = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];
/** Himmelsrichtung als Wort („Südosten“) oder kurz („SO“). */
function compass(d, short = false) {
  const i = Math.round((((d % 360) + 360) % 360) / 45) % 8;
  return (short ? WIND_SHORT : WINDS)[i];
}

/** Kleinster Winkel zwischen zwei Richtungen (0–180). */
function angleDiff(a, b) {
  const d = Math.abs((((a - b) % 360) + 360) % 360);
  return d > 180 ? 360 - d : d;
}

// ---------- Flüge einlesen ----------

/**
 * Einen Flug aus einer Quelle in eine einheitliche Form bringen.
 * Versteht die Flightradar24-Integration (flight_number, aircraft_registration, altitude in ft …)
 * und ADS-B-Empfänger im readsb/tar1090-Format (hex, flight, r, t, alt_baro, gs, track …),
 * damit später ein eigener Empfänger als zweite Quelle dazukommen kann.
 */
function normalize(raw, source = '') {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw.properties && raw.geometry ? { ...raw.properties, lon: raw.geometry.coordinates?.[0], lat: raw.geometry.coordinates?.[1] } : raw;
  const lat = num(p.latitude ?? p.lat);
  const lon = num(p.longitude ?? p.lon);
  const altFt = p.alt_baro === 'ground' ? 0 : num(p.altitude ?? p.alt_baro ?? p.alt_geom);
  const ground = p.alt_baro === 'ground' || Number(p.on_ground) === 1 || p.on_ground === true;
  const hex = str(p.aircraft_icao_24bit || p.hex || p.icao24).toLowerCase().replace(/^~/, '');
  const reg = str(p.aircraft_registration || p.r || p.registration).toUpperCase();
  let callsign = str(p.callsign || p.flight).toUpperCase();
  // Von Flightradar24 verdeckte Flüge: trotzdem zeigen, nur ohne Namen.
  const hidden = /^(BLOCKED|N\/A)$/.test(callsign);
  if (hidden) callsign = '';
  const number = str(p.flight_number);
  const vs = num(p.vertical_speed ?? p.baro_rate ?? p.geom_rate);
  const f = {
    key: hex || reg || callsign || str(p.id),
    id: str(p.id),
    source,
    hex,
    reg,
    callsign,
    number,
    hidden,
    label: hidden && !number && !reg ? 'verdeckt' : number || (reg && callsign.replace(/-/g, '') === reg.replace(/-/g, '') ? reg : callsign) || reg || hex.toUpperCase() || '?',
    model: str(p.aircraft_model || p.desc),
    code: str(p.aircraft_code || p.t).toUpperCase(),
    category: str(p.aircraft_category || p.category),
    airline: str(p.airline_short || p.airline || p.ownOp),
    op: str(p.airline_icao).toUpperCase(),
    lat,
    lon,
    altM: altFt === null ? null : Math.max(0, Math.round(altFt * FT)),
    ground,
    kmh: num(p.ground_speed ?? p.gs) === null ? null : Math.round(num(p.ground_speed ?? p.gs) * KN),
    // FR24 liefert die Steigrate in ft/min, readsb ebenfalls.
    vs: vs === null ? null : Math.round(vs * FPM * 10) / 10,
    track: num(p.heading ?? p.track ?? p.true_heading),
    squawk: str(p.squawk),
    from: { iata: str(p.airport_origin_code_iata), icao: str(p.airport_origin_code_icao).toUpperCase(), city: str(p.airport_origin_city || p.airport_origin_name) },
    to: { iata: str(p.airport_destination_code_iata), icao: str(p.airport_destination_code_icao).toUpperCase(), city: str(p.airport_destination_city || p.airport_destination_name) },
    dep: num(p.time_real_departure ?? p.time_estimated_departure ?? p.time_scheduled_departure),
    depPlan: num(p.time_scheduled_departure),
    arr: num(p.time_estimated_arrival ?? p.time_scheduled_arrival),
    photo: str(p.aircraft_photo_medium || p.aircraft_photo_small),
    trail: Array.isArray(p.coordinates) ? p.coordinates.filter((c) => Array.isArray(c) && c.length >= 2).map((c) => [Number(c[0]), Number(c[1])]) : [],
    distance: num(p.distance),
  };
  if (f.lat === null || f.lon === null) return null;
  return f;
}

/** Flüge aus mehreren Quellen zusammenführen: gleiche Maschine (Kennung, Kennzeichen, Rufzeichen) nur einmal, Lücken auffüllen. */
function merge(lists) {
  const out = new Map();
  const keys = (f) => [f.hex && `h:${f.hex}`, f.reg && `r:${f.reg}`, f.callsign && `c:${f.callsign}`].filter(Boolean);
  const index = new Map();
  for (const list of lists) {
    for (const f of list || []) {
      if (!f) continue;
      const hit = keys(f).map((k) => index.get(k)).find(Boolean);
      if (!hit) {
        const copy = { ...f, sources: [f.source] };
        out.set(copy, copy);
        keys(f).forEach((k) => index.set(k, copy));
        continue;
      }
      for (const [k, v] of Object.entries(f)) {
        const empty = hit[k] === null || hit[k] === '' || hit[k] === undefined || (Array.isArray(hit[k]) && !hit[k].length);
        if (k === 'from' || k === 'to') {
          if (!hit[k].iata && !hit[k].icao && (v.iata || v.icao)) hit[k] = v;
        } else if (empty && !(v === null || v === '' || (Array.isArray(v) && !v.length))) hit[k] = v;
      }
      if (!hit.sources.includes(f.source)) hit.sources.push(f.source);
      keys(f).forEach((k) => index.set(k, hit));
    }
  }
  return [...out.values()];
}

/** Flüge aus Home-Assistant-Zuständen lesen: Attribut flights (FR24), aircraft (readsb) oder features (GeoJSON). */
function flightsFromState(st, source) {
  if (!st || !st.attributes) return [];
  const a = st.attributes;
  const list = a.flights || a.aircraft || (a.features && Array.isArray(a.features) ? a.features : null) || [];
  return Array.isArray(list) ? list.map((r) => normalize(r, source)).filter(Boolean) : [];
}

// ---------- Was für ein Flugzeug? ----------

const HELI = /^(EC\d{2,3}|H1[2-7]\d|B(K|O)1\d{2}|AS\d{2,3}|A1(09|19|39|69)|AW\d{3}|R(22|44|66)|S(70|76|92)|UH\d+|CH\d+|NH90|TIGR|EH10|B(06|07|412|429|505)|H60|MI\d+)$/;
const PROP = /^(C42[15]|C340|C310|PA31|PA34|PA44|DA42|DA62|BE58|BE55|P68|AT[4-7]\d|DH8[A-D]|F50|SF34|D328|JS\d\d|C130|C30J|A400|E120|L410|P180|PC12|BE20|BE9L|B350|DHC6|SW4)$/;
// Kleinflugzeuge und Ultraleichte (ICAO-Typenkürzel). Grundstock: Renés Liste aus dem Flugradar, ergänzt.
const LIGHT_TYPES = [
  // aus Renés Liste
  'FK9', 'FK12', 'FK14', 'FK70', 'C42', 'ULAC', 'BREZ', 'FA01', 'FA04', 'FDCT', 'AP22', 'A22', 'AP32', 'A225', 'BCS1', 'BCS3', 'EV97', 'WT9',
  'B23', 'BR23', 'B23E', 'NG5', 'NG6', 'TL20', 'TL30', 'STRE', 'SVNH', 'VNTR', 'ECHO', 'GOLF', 'SIRA', 'PIVI', 'PIAT', 'PISI', 'J600', 'KP5',
  'SD4', 'NNJA', 'SKRA', 'SKYR', 'CH60', 'CH65', 'CH75', 'SAVG', 'BRAV', 'P06T', 'P208', 'SHRK', 'RS12', 'RS20', 'RS21', 'SAKO', 'VTRA',
  'COY2', 'CRER', 'FOX', 'EFOX', 'G70', 'D18', 'VL3', 'PIPA',
  // ergänzt: weitere Ultraleichte
  'CRUZ', 'PS28', 'ZEPH', 'DYNA', 'SINU', 'VIRU', 'PNR2', 'PNR3', 'PNR4', 'TL96', 'TL2K', 'FK11', 'FK13', 'IR23', 'AVID', 'M10', 'B600',
  'P92', 'P96', 'P2002', 'P212', 'SUPX', 'SPTC', 'MCR1', 'MCR4', 'DR10', 'LSA', 'ALPI', 'SKCT', 'AT3', 'AT4', 'AAT3', 'PULR', 'GLAS', 'TAMP',
  // ergänzt: einmotorige Kleinflugzeuge der Allgemeinen Luftfahrt
  'C150', 'C152', 'C162', 'C170', 'C172', 'C177', 'C180', 'C182', 'C185', 'C206', 'C207', 'C210', 'P28A', 'P28B', 'P28R', 'P28T', 'P32R',
  'PA18', 'PA20', 'PA22', 'PA24', 'PA28', 'PA32', 'PA38', 'PA46', 'DA20', 'DA40', 'DV20', 'DR40', 'DR22', 'DR30', 'R200', 'R300', 'TB9',
  'TB10', 'TB20', 'TB21', 'SR20', 'SR22', 'S22T', 'M20P', 'M20T', 'BE33', 'BE35', 'BE36', 'BL8', 'CH7A', 'CH7B', 'J3', 'PC6', 'AA5', 'AC11',
  'ROBI', 'Z42', 'Z43', 'Z242', 'ZLIN', 'D140', 'D150', 'GA8', 'AQUI', 'G115', 'GROB', 'E400', 'EXTR', 'EA30', 'EA50', 'YK52', 'CAP2', 'CP10',
];
const LIGHT_SET = new Set(LIGHT_TYPES);
const LIGHT = /^(C1[5-9]\d|C2[01]\d|PA\d{2}|P28[A-Z]?|DA[24]\d|DR\d{2}|TB\d{1,2}|SR2\d|M20[A-Z]?|BE3\d|FK\d+|TL\d+|CH\d{2}|RS\d{2})$/;
const GLIDER = /^(DG\d+|ASK\d+|ASW\d+|ASG\d+|LS\d|DISC|DUO|ARCP|VENT|NIMB|GLID|G10\d|G103|SZD\d+|ANTA)$/;

/** Silhouette: heli, glider, light (Kleinflugzeug, UL), prop (Turboprop) oder jet. */
/** Drohnen-Typen (große Drohnen mit Transponder; kleine Hobby-Drohnen senden kein ADS-B). */
const DRONE_TYPES = ['Q1', 'Q4', 'Q9', 'Q25', 'MQ1', 'MQ9', 'RQ4', 'RQ7', 'HRON', 'HERN', 'PRDT', 'REAP', 'LUNA', 'EUHK', 'UAV', 'DRON', 'UAS'];

/** Drohne? ADS-B-Kategorie B6 (UAV), Drohnen-Typ oder „drone/UAV/unbemannt“ in Kategorie, Modell oder Betreiber. */
function isDrone(f) {
  if (/^B6$/i.test(f.category || '')) return true;
  if (DRONE_TYPES.includes((f.code || '').toUpperCase())) return true;
  return /dro(ne|hne)|\bUAV\b|\bUAS\b|unmanned|unbemannt|reaper|heron|global hawk/i.test([f.category, f.model, f.airline].filter(Boolean).join(' '));
}

function silhouette(f) {
  const c = f.code;
  const reg = f.reg;
  if (isDrone(f)) return 'drone';
  if (/heli/i.test(f.category) || HELI.test(c) || /^D-H/.test(reg)) return 'heli';
  if (GLIDER.test(c) || /^D-(\d|K)/.test(reg)) return 'glider';
  if (LIGHT_SET.has(c) || LIGHT.test(c) || /^D-[EM]/.test(reg)) return 'light';
  if (PROP.test(c) || /^D-[CIG]/.test(reg)) return 'prop';
  return 'jet';
}

// Kennungen besonderer Betreiber: dreistelliger ICAO-Code (vorne im Rufzeichen, bei FR24 auch als airline_icao)
// oder ein Rufzeichen-Wort. Grundstock: Renés Sammlung, ergänzt um bekannte ICAO-Codes. Eigene Codes per special_codes.
const SPECIAL_CODES = {
  police: [
    'BPO', // Bundespolizei-Fliegergruppe (PIROL)
    'PBW', // Polizei Baden-Württemberg (BUSSARD)
    'EDL', // Polizei Bayern (EDELWEISS)
    'PBB', // Polizei Brandenburg (ADEBAR)
    'PHH', // Polizei Hessen (IBIS)
    'PMV', // Polizei Mecklenburg-Vorpommern (MERLIN)
    'PPH', // Polizei Niedersachsen (PHOENIX)
    'SRP', // Polizei Rheinland-Pfalz (SPERBER)
    'PHS', // Polizei Sachsen (PASSAT)
    'PIK', // Polizei Sachsen-Anhalt (IKARUS)
    'HBT', // Polizei Thüringen (HABICHT)
    'LIB', // Polizei Hamburg (LIBELLE)
    'NRW', // Polizei Nordrhein-Westfalen (HUMMEL)
    'BPOL', 'PIROL', 'BUSSARD', 'EDELWEISS', 'ADEBAR', 'IBIS', 'MERLIN', 'PHOENIX', 'SPERBER', 'PASSAT', 'IKARUS', 'HABICHT', 'LIBELLE', 'HUMMEL',
  ],
  rescue: [
    'CHX', // Luftrettung (CHRISTOPH)
    'AMB', // Ambulanzflüge, z. B. DRF Luftrettung
    'CHRISTOPH', 'LIFELN', // Christoph-Rufname, Lifeliner-Rettungshubschrauber
    'RESQ', // SAR-Hubschrauber der Bundeswehr (z. B. RESQ41)
  ],
  military: [
    'GAF', 'GAM', 'GNY', 'DCN', 'PCT', 'OCC', // Luftwaffe/Flugbereitschaft, Heer, Marine, Bundeswehr
    'NAG', 'NATO', 'MMF', // NATO AWACS, Multinational MRTT Fleet
    'JOKER', // Rufzeichen der Luftwaffe (z. B. Platzrunden in Nörvenich)
    'RCH', 'AIO', 'PAT', 'CNV', 'SPAR', 'SAM', 'VALOR', 'FORTE', 'HOMER', 'JAKE', 'DUKE', // USA
    'RRR', 'RFR', 'ASCOT', // Royal Air Force
    'CFC', 'ASY', // Kanada, Australien
    'BAF', 'NAF', 'FAF', 'CTM', 'FNY', 'IAM', 'AME', 'SUI', 'CEF', 'PLF', 'PNY', 'HUF', 'ROF', 'HAF', 'HVK', 'DAF', 'SVF', 'FNF', 'NOW', 'LAF', 'IAF', 'HKY',
    'RRF', 'RFF', 'CCC', 'DAR', // aus Renés Liste, Betreiber nicht sicher zugeordnet
  ],
};
// ICAO-Adressbereiche (hex) von Militärmaschinen: so werden auch Flüge mit taktischem Rufzeichen oder ohne Namen erkannt.
const MILITARY_HEX = [
  [0xae0000, 0xafffff], // USA
  [0x3ea000, 0x3ebfff], // Deutschland
  [0x3f4000, 0x3fbfff], // Deutschland
  [0x43c000, 0x43cfff], // Großbritannien
  [0x3aa000, 0x3affff], // Frankreich
  [0x3b7000, 0x3bffff], // Frankreich
];
function militaryHex(hex) {
  const n = parseInt(hex, 16);
  return Number.isFinite(n) && hex.length === 6 && MILITARY_HEX.some(([a, b]) => n >= a && n <= b);
}
const KIND_TEXT = { police: 'Polizei', rescue: 'Rettung', adac: 'ADAC', military: 'Militär', other: 'Sonderflug' };

/** Codes vereinigen: eingebaut plus eigene (special_codes: { military: [...], police: [...], rescue: [...], adac: [...], other: [...] }). */
function specialCodes(extra = {}) {
  const out = {};
  for (const k of ['police', 'rescue', 'adac', 'military', 'other']) {
    out[k] = [...new Set([...(SPECIAL_CODES[k] || []), ...((extra && extra[k]) || [])].map((s) => String(s).toUpperCase().replace(/\s/g, '')).filter(Boolean))];
  }
  return out;
}
const DEFAULT_CODES = specialCodes();

/** Besonderer Flug? Gibt { kind, text } zurück: emergency, adac, rescue, police, military, other – oder null. */
function special(f, codes = DEFAULT_CODES) {
  const sq = f.squawk;
  if (sq === '7700') return { kind: 'emergency', text: 'Notfall' };
  if (sq === '7600') return { kind: 'emergency', text: 'Funkausfall' };
  if (sq === '7500') return { kind: 'emergency', text: 'Entführung' };
  const cs = f.callsign.replace(/\s/g, '');
  const op = (f.op || (/^[A-Z]{3}\d/.test(cs) ? cs.slice(0, 3) : '')).toUpperCase();
  const hit = (list) => list.some((c) => (c.length === 3 ? op === c || (cs.length > 3 && cs.startsWith(c) && /\d/.test(cs[3])) : cs.startsWith(c)));
  const name = f.airline || '';
  // ADAC Luftrettung fliegt wie die anderen als „Christoph“; erkennbar am Betreiber oder an eigenen Codes.
  if (/\bADAC\b/i.test(name) || (codes.adac && codes.adac.length && hit(codes.adac))) return { kind: 'adac', text: KIND_TEXT.adac };
  for (const kind of ['rescue', 'police', 'military', 'other']) {
    if (codes[kind] && hit(codes[kind])) return { kind, text: KIND_TEXT[kind] };
  }
  if (f.hex && militaryHex(f.hex)) return { kind: 'military', text: KIND_TEXT.military };
  if (/rettung|ambulan|rescue|christoph|rega\b/i.test(name)) return { kind: 'rescue', text: KIND_TEXT.rescue };
  if (/polizei|police/i.test(name)) return { kind: 'police', text: KIND_TEXT.police };
  if (/air force|luftwaffe|army|navy|military|bundeswehr|nato|marine/i.test(name)) return { kind: 'military', text: KIND_TEXT.military };
  return null;
}

/** ICAO-Kürzel von Fracht-Airlines (DHL, UPS, FedEx, Post …). Eigene über cargo_codes. */
const CARGO_CODES = [
  'DHK', 'BCS', 'DHX', 'DAE', 'EAT', 'DHL', // DHL (European Air Transport Leipzig, DHL Air UK …)
  'UPS', 'FDX', 'TAY', 'ABR', 'SWN', 'BOX', 'GEC', 'CLX', 'ICV', 'MPH', 'CKS', 'GTI', 'PAC', 'NCA', 'ABW', 'CLU',
  'AHK', 'CAO', 'CKK', 'CSS', 'SQC', 'KZR', 'TPA', 'NPT', 'RCF', 'MNB', 'BSC', 'LCO', 'QAC', 'ETC', 'CHG', 'JOS',
  'SRR', 'SRN', 'SAR', 'CGF', // Star Air (UPS), SprintAir, Cargo Air – oft in Köln/Bonn
];

/** Frachtflug? Am Kürzel, am Airline-Namen oder an Frachter-Typen („767-300F“, „Freighter“). */
function isCargo(f, extra = []) {
  const cs = (f.callsign || '').replace(/\s/g, '').toUpperCase();
  const op = (f.op || (/^[A-Z]{3}\d/.test(cs) ? cs.slice(0, 3) : '')).toUpperCase();
  if (op && (CARGO_CODES.includes(op) || extra.map((c) => String(c).toUpperCase()).includes(op))) return true;
  if (/cargo|fracht|freight|\bDHL\b|\bUPS\b|fedex|logistic|\bpost\b/i.test(f.airline || '')) return true;
  return /freighter|\d[0-9A-Z-]*F$/i.test((f.model || '').trim());
}

/** Gruppen für die Filter-Chips, in Anzeige-Reihenfolge. */
const GROUPS = [
  ['line', 'Linie'],
  ['cargo', 'Cargo'],
  ['drone', 'Drohne'],
  ['private', 'Privat'],
  ['police', 'Polizei'],
  ['rescue', 'Rettung'],
  ['military', 'Militär'],
];

/** Gruppe eines (angereicherten) Flugs: Linie, Cargo, Drohne, Privat, Polizei, Rettung (mit ADAC) oder Militär. */
function group(f) {
  if (f.cargo === undefined) f.cargo = isCargo(f);
  const k = f.special && f.special.kind;
  if (k === 'police' || k === 'military') return k;
  if (k === 'rescue' || k === 'adac') return 'rescue';
  if (f.shape === 'drone' || isDrone(f)) return 'drone';
  if (f.cargo) return 'cargo';
  return f.airline || f.number || /^[A-Z]{3}\d/.test(f.callsign || '') ? 'line' : 'private';
}

/** Ausgeblendet über die Chips? Notfälle (Squawk 7700/7600/7500) bleiben immer sichtbar. */
function hiddenBy(f, hide) {
  return !!(hide && hide.size && !(f.special && f.special.kind === 'emergency') && hide.has(group(f)));
}

// ---------- Lage ----------

/** Flüge um einen Mittelpunkt anreichern: Entfernung, Lage, Silhouette, Sonderflug; nach Entfernung sortiert. */
function enrich(flights, home, opt = {}) {
  return flights
    .map((f) => {
      const d = distKm(home, f);
      const o = offsetKm(home, f);
      const e = { ...f, km: Math.round(d * 10) / 10, x: o.x, y: o.y, shape: silhouette(f), special: special(f, opt.codes) };
      e.approach = approach(e, opt.approach);
      e.cargo = isCargo(e, opt.cargo);
      return e;
    })
    .filter((f) => !opt.radius || f.km <= opt.radius * 1.5)
    .sort((a, b) => a.km - b.km);
}

/**
 * Kreist das Flugzeug? Summe der Kursänderungen entlang der Spur [[lat, lon], …] (älteste zuerst).
 * Ab etwa einer vollen Runde (300°) gilt es als kreisend, z. B. ein Polizeihubschrauber über der Autobahn.
 */
function circling(trail, min = 300) {
  if (!trail || trail.length < 5) return false;
  let sum = 0;
  let prev = null;
  for (let i = 1; i < trail.length; i++) {
    const a = { lat: trail[i - 1][0], lon: trail[i - 1][1] };
    const b = { lat: trail[i][0], lon: trail[i][1] };
    if (distKm(a, b) < 0.03) continue;
    const brg = bearing(a, b);
    if (prev !== null) {
      let d = brg - prev;
      if (d > 180) d -= 360;
      if (d < -180) d += 360;
      sum += d;
    }
    prev = brg;
  }
  return Math.abs(sum) >= min;
}

/** Tief über uns: nah und niedrig in der Luft. */
function isLow(f, low = {}) {
  const km = low.distance_km ?? 2;
  const m = low.altitude_m ?? 900;
  return !f.ground && f.altM !== null && f.altM <= m && f.km <= km;
}

/**
 * Kommt es auf uns zu? Aus Kurs und Tempo den nächsten Punkt der Flugbahn zum Zuhause schätzen.
 * Gibt { min, km, x, y } zurück (Minuten bis dahin, Abstand dort, Lage des Punkts in km wie offsetKm), sonst null.
 * Standard: innerhalb von 5 Minuten näher als 2 km und nicht höher als 3000 m.
 */
function approach(f, opt = {}) {
  const maxMin = opt.minutes ?? 5;
  const maxKm = opt.distance_km ?? 2;
  const maxM = opt.altitude_m ?? 3000;
  if (f.ground || f.altM === null || f.altM > maxM || !f.kmh || f.kmh < 30 || f.track === null || f.track === undefined) return null;
  if (f.km <= maxKm) return null; // ist schon da: das zeigt „Tief über uns“
  const r = (f.track * Math.PI) / 180;
  const vx = (Math.sin(r) * f.kmh) / 60;
  const vy = (-Math.cos(r) * f.kmh) / 60; // y zeigt wie bei offsetKm nach Süden
  const t = -(f.x * vx + f.y * vy) / (vx * vx + vy * vy);
  if (!(t > 0) || t > maxMin) return null;
  const x = f.x + vx * t;
  const y = f.y + vy * t;
  const km = Math.hypot(x, y);
  return km <= maxKm ? { min: t, km, x, y } : null;
}

/** Trend der Höhe als Pfeil. */
function trend(f) {
  if (f.vs === null || f.vs === undefined || Math.abs(f.vs) < 1) return '–';
  return f.vs > 0 ? '↑' : '↓';
}

/** Kopfzeile: Titel, Unterzeile und Stufe (normal, low, special, emergency). */
function overview(flights, opt = {}) {
  const air = flights.filter((f) => !f.ground);
  const emergency = air.find((f) => f.special && f.special.kind === 'emergency');
  const low = air.filter((f) => isLow(f, opt.low)).sort((a, b) => a.altM - b.altM)[0];
  const coming = air.map((f) => ({ f, a: f.approach || approach(f, opt.approach) })).filter((x) => x.a).sort((a, b) => a.a.min - b.a.min)[0];
  const sp = air.find((f) => f.special && f.special.kind !== 'emergency' && f.km <= (opt.radius || 15));
  const circ = air.find((f) => f.circling && (f.special || f.shape === 'heli'));
  const near = air[0];
  const n = air.length;
  const count = n === 0 ? 'Gerade kein Flugzeug in der Nähe' : n === 1 ? '1 Flugzeug in der Nähe' : `${n} Flugzeuge in der Nähe`;
  const desc = (f) => [who(f), routeText(f), fmtKm(f.km), f.altM !== null ? `${fmtAlt(f.altM)}${f.vs > 1 ? ', steigt' : f.vs < -1 ? ', sinkt' : ''}` : ''].filter(Boolean).join(' · ');
  if (emergency) return { level: 'emergency', title: `${emergency.special.text}: ${emergency.label}`, sub: `Squawk ${emergency.squawk} · ${desc(emergency)}`, focus: emergency };
  if (circ) return { level: 'special', title: `${circ.special ? circ.special.text : 'Hubschrauber'} kreist: ${circ.label}`, sub: desc(circ), focus: circ };
  if (low) return { level: 'low', title: `Tief über uns: ${low.label}`, sub: desc(low), focus: low };
  if (coming) {
    const m = Math.max(1, Math.round(coming.a.min));
    const where = coming.a.km < 0.4 ? 'direkt über uns' : `${fmtKm(coming.a.km)} neben uns`;
    const f = coming.f;
    return { level: 'low', title: `Kommt auf uns zu: ${f.label}`, sub: [`in ${m === 1 ? 'etwa 1 Minute' : `etwa ${m} Minuten`} ${where}`, who(f), f.altM !== null ? fmtAlt(f.altM) : ''].filter(Boolean).join(' · '), focus: f };
  }
  if (sp) return { level: 'special', title: `${sp.special.text} in der Nähe: ${sp.label}`, sub: desc(sp), focus: sp };
  if (!near) {
    const gnd = flights.filter((f) => f.ground);
    if (gnd.length) {
      const g = gnd[0];
      return { level: 'normal', title: count, sub: `${gnd.length === 1 ? '1 Flugzeug' : `${gnd.length} Flugzeuge`} am Boden, am nächsten ${who(g)} · ${fmtKm(g.km)}`, focus: g };
    }
  }
  return { level: 'normal', title: count, sub: near ? `Am nächsten: ${desc(near)}` : opt.empty || 'Der Himmel ist frei.', focus: near || null };
}

/** „Eurowings EW 582“ oder „Cessna 172 D-EMFT“. */
function who(f) {
  if (f.airline && f.number) return `${f.airline} ${f.number}`;
  return [f.model || f.code, f.reg || f.label].filter(Boolean).join(' ');
}

/** Route als Text: „Köln/Bonn → Palma“, „nach Palma“, „aus Dublin“ oder leer. */
function routeText(f, fields = {}) {
  const name = (a) => a.city || a.iata || a.icao;
  const from = name(f.from);
  const to = name(f.to);
  const local = (fields.byIcao || {})[f.from.icao] || (fields.byIcao || {})[f.to.icao];
  if (local && f.from.icao && f.from.icao === f.to.icao) return `Platzrunde ${local.name}`;
  if (from && to) return `${from} → ${to}`;
  if (to) return `nach ${to}`;
  if (from) return `aus ${from}`;
  return '';
}

// ---------- Flugplätze ----------

/** Flugplatz-Konfiguration vereinheitlichen. */
function airfields(list) {
  return (list || [])
    .map((a, i) => ({
      name: str(a.name) || `Flugplatz ${i + 1}`,
      icao: str(a.icao).toUpperCase(),
      iata: str(a.iata).toUpperCase(),
      lat: num(a.latitude ?? a.lat),
      lon: num(a.longitude ?? a.lon),
      runways: (a.runways || []).map((r) => num(r)).filter((r) => r !== null),
      watch: !!a.watch,
      radar: a.radar !== false,
      radius: num(a.radius_km) ?? 4,
      ceiling: num(a.ceiling_m) ?? 900,
    }))
    .filter((a) => a.lat !== null && a.lon !== null);
}

/** Gehört der Flug zum Flugplatz? Start oder Ziel dort, oder tief in seiner Nähe (Platzrunde). */
function atField(f, field) {
  if (field.icao && (f.from.icao === field.icao || f.to.icao === field.icao)) return true;
  if (field.iata && (f.from.iata === field.iata || f.to.iata === field.iata)) {
    if (distKm(field, f) <= field.radius * 3) return true;
  }
  return distKm(field, f) <= field.radius && (f.ground || (f.altM !== null && f.altM <= field.ceiling));
}

/**
 * Betriebsrichtung eines Flugplatzes mit Bahnen (runways: Kursen in Grad, z. B. [140, 320]).
 * Zuerst aus dem Verkehr: tiefe Flüge nahe am Platz zeigen, in welche Richtung gelandet und gestartet wird.
 * Sonst aus dem Wind: gestartet und gelandet wird gegen den Wind.
 */
function runwayInUse(field, flights, windFrom) {
  if (!field.runways.length) return null;
  const votes = new Map();
  for (const f of flights) {
    if (f.ground || f.track === null || f.altM === null || f.altM > 1200) continue;
    if (distKm(field, f) > 12) continue;
    const best = field.runways.map((r) => ({ r, d: angleDiff(r, f.track) })).sort((a, b) => a.d - b.d)[0];
    if (best.d <= 25) votes.set(best.r, (votes.get(best.r) || 0) + 1);
  }
  let rwy = null;
  let how = '';
  if (votes.size) {
    rwy = [...votes.entries()].sort((a, b) => b[1] - a[1])[0][0];
    how = 'Verkehr';
  } else if (windFrom !== null && windFrom !== undefined && windFrom >= 0) {
    rwy = field.runways.map((r) => ({ r, d: angleDiff(r, windFrom) })).sort((a, b) => a.d - b.d)[0].r;
    how = 'Wind';
  }
  if (rwy === null) return null;
  const name = String(Math.round(rwy / 10) % 36 || 36).padStart(2, '0');
  // Gelandet wird in Richtung rwy: die Anflüge kommen also aus der Gegenrichtung.
  return { heading: rwy, name, how, approachFrom: compass(rwy + 180), departTo: compass(rwy) };
}

/**
 * Lage des Zuhauses zur Bahn: along = km entlang der Richtung heading ab Platz (+ voraus), lateral = km seitlich.
 */
function corridor(field, home, heading) {
  const o = offsetKm(field, home);
  const north = -o.y;
  const r = (heading * Math.PI) / 180;
  return { along: o.x * Math.sin(r) + north * Math.cos(r), lateral: Math.abs(o.x * Math.cos(r) - north * Math.sin(r)) };
}

/**
 * Kommen Starts bzw. Landungen bei dieser Betriebsrichtung über uns?
 * Starts fliegen nach dem Abheben erst geradeaus in Richtung rw.heading, Landungen kommen auf der Verlängerung von hinten.
 * Gibt { level: 'over' | 'near', km, lateral } oder null.
 */
function pathOver(field, home, rw, kind, opt = {}) {
  if (!field || !home || !rw) return null;
  const c = corridor(field, home, rw.heading);
  const along = kind === 'departures' ? c.along : -c.along;
  const maxAlong = opt.max_km ?? 25;
  if (along < 0.5 || along > maxAlong) return null;
  // Der Korridor wird mit der Entfernung breiter, weil die Flugzeuge früher oder später abdrehen.
  const over = (opt.over_km ?? 1.5) + along * 0.05;
  const near = (opt.near_km ?? 3) + along * 0.1;
  if (c.lateral <= over) return { level: 'over', km: Math.round(along * 10) / 10, lateral: Math.round(c.lateral * 10) / 10 };
  if (c.lateral <= near) return { level: 'near', km: Math.round(along * 10) / 10, lateral: Math.round(c.lateral * 10) / 10 };
  return null;
}

/**
 * Gedächtnis, welche Ziele bzw. Herkünfte über uns führen: aus den Live-Flügen lernen.
 * state: { dep: { CODE: { seen, near } }, arr: { … }, keys: { flugKey: 'dep:CODE' } }
 * Ein Flug zählt einmal als gesehen; kommt er dem Zuhause näher als nearKm, zählt er auch als „nah“.
 */
function routeMemory(state, flights, airportCode, nearKm = 3) {
  const s = state ? { dep: { ...state.dep }, arr: { ...state.arr }, keys: { ...state.keys } } : { dep: {}, arr: {}, keys: {} };
  const code = String(airportCode || '').toUpperCase();
  if (!code) return s;
  const live = new Set();
  for (const f of flights) {
    const from = (f.from && (f.from.iata || '')).toUpperCase();
    const to = (f.to && (f.to.iata || '')).toUpperCase();
    let side = null;
    let other = '';
    if (from === code && to) [side, other] = ['dep', to];
    else if (to === code && from) [side, other] = ['arr', from];
    if (!side) continue;
    live.add(f.key);
    const k = `${side}:${other}`;
    const rec = { ...(s[side][other] || { seen: 0, near: 0 }) };
    const was = s.keys[f.key];
    if (!was) {
      rec.seen += 1;
      s.keys[f.key] = `${k}:0`;
    }
    if (f.km <= nearKm && !String(s.keys[f.key]).endsWith(':1')) {
      rec.near += 1;
      s.keys[f.key] = `${k}:1`;
    }
    s[side][other] = rec;
  }
  for (const k of Object.keys(s.keys)) if (!live.has(k)) delete s.keys[k];
  return s;
}

/** Aus dem Gedächtnis: führt die Strecke meist über uns? Ab 3 Beobachtungen und der Hälfte nah. */
function learnedOver(mem, kind, code) {
  const rec = mem && mem[kind === 'departures' ? 'dep' : 'arr'] && mem[kind === 'departures' ? 'dep' : 'arr'][String(code || '').toUpperCase()];
  if (!rec || rec.seen < 3) return null;
  const share = rec.near / rec.seen;
  return share >= 0.5 ? { share, seen: rec.seen } : null;
}

/**
 * Logbuch „Heute über uns“: jeder Flug, der näher als km am Zuhause und tiefer als maxM vorbeikam, einmal am Tag.
 * state: { day, keys: {key: true}, events: [{t, label, type, alt, km, kind}] } – neueste zuerst, höchstens 30.
 */
function overLog(state, flights, now, opt = {}) {
  const day = dayKey(now);
  const s = state && state.day === day ? { ...state, keys: { ...state.keys }, events: [...state.events], close: [...(state.close || [])] } : { day, keys: {}, events: [], close: [] };
  const km = opt.distance_km ?? 1.5;
  const maxM = opt.altitude_m ?? 3000;
  // Knappste Vorbeiflüge des Tages (je Flug der kleinste Abstand), für die Füllzeilen unter „Heute über uns“
  for (const f of flights) {
    if (f.ground || f.altM === null || f.km === null || f.km > 10) continue;
    const i = s.close.findIndex((x) => x.key === f.key);
    if (i >= 0 && s.close[i].km <= f.km) continue;
    const e = { key: f.key, t: now.getTime(), label: f.label, type: f.model || f.code || '', alt: f.altM, km: f.km, kind: f.special ? f.special.kind : '' };
    if (i >= 0) s.close[i] = e;
    else s.close.push(e);
  }
  s.close = s.close.sort((a, b) => a.km - b.km).slice(0, 8);
  for (const f of flights) {
    if (f.ground || f.altM === null || f.altM > maxM || f.km > km || s.keys[f.key]) continue;
    s.keys[f.key] = true;
    s.events.unshift({ t: now.getTime(), label: f.label, type: f.model || f.code || '', alt: f.altM, km: f.km, kind: f.special ? f.special.kind : '' });
  }
  s.events = s.events.slice(0, 30);
  return s;
}

/**
 * Sammelalbum: jeder Typ, jede Airline und jedes besondere Rufzeichen, das die Karte je im Umkreis gesehen hat.
 * state: { types: {CODE: e}, ops: {ICAO: e}, calls: {WORT: e}, seen: {day, keys: {flugKey: true}} }
 * mit e = { name, first, last, count }; count zählt jeden Flug einmal am Tag.
 * Dazu log: jede Sichtung des laufenden Monats (month, „2026-12“) mit Zeit (Unix-Sekunden), Kennung, Typ
 * und Betreiber/Rufzeichen-Familie, neueste zuerst. Beginnt ein neuer Monat, kommt der alte Verlauf als closed zurück,
 * damit die Karte ihn getrennt ablegt.
 * Gibt { state, added: [{ group, key, name }], closed: { month, log } | null } zurück.
 */
function album(state, flights, now, maxLog = 50000, fields = []) {
  const month = monthKey(now);
  const day = dayKey(now);
  const t = now.getTime();
  const s = {
    types: { ...((state && state.types) || {}) },
    ops: { ...((state && state.ops) || {}) },
    calls: { ...((state && state.calls) || {}) },
    fields: { ...((state && state.fields) || {}) },
    seen: state && state.seen && state.seen.day === day ? { day, keys: { ...state.seen.keys } } : { day, keys: {} },
    month,
    log: state && state.month === month ? [...(state.log || [])] : [],
  };
  const closed = state && state.month && state.month !== month && state.log && state.log.length ? { month: state.month, log: state.log } : null;
  const added = [];
  const fresh = [];
  const put = (group, key, name) => {
    if (!key) return;
    const e = s[group][key];
    if (!e) {
      s[group][key] = { name, first: t, last: t, count: 1 };
      added.push({ group, key, name });
    } else s[group][key] = { ...e, name: e.name || name, last: t, count: e.count + 1 };
  };
  for (const f of flights) {
    if (s.seen.keys[f.key]) continue;
    s.seen.keys[f.key] = true;
    if (f.code) put('types', f.code.toUpperCase(), f.model || f.code);
    const cs = (f.callsign || '').replace(/\s/g, '').toUpperCase();
    if (f.special && f.special.kind !== 'emergency') {
      // Rufzeichen-Familie: JOKER75 → JOKER, BPO160 → BPO
      const fam = cs.replace(/\d+[A-Z]?$/, '') || f.op;
      put('calls', fam, f.special.text);
    } else if (f.op && f.airline) put('ops', f.op.toUpperCase(), f.airline);
    // Besuch von einem der eingetragenen Flugplätze (Start oder Ziel dort)
    for (const fd of fields) {
      if (fd.icao && (f.from.icao === fd.icao || f.to.icao === fd.icao)) put('fields', fd.icao, fd.name);
    }
    fresh.push([Math.round(t / 1000), f.reg || f.label || '', f.code || '', f.special && f.special.kind !== 'emergency' ? cs.replace(/\d+[A-Z]?$/, '') : f.op || '']);
  }
  s.log = [...fresh.reverse(), ...s.log].slice(0, maxLog);
  return { state: s, added, closed };
}

/** Größeres von zwei Alben (Browser und Home Assistant) zusammenführen. */
function mergeAlbum(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  // Sichtungen beider Seiten vereinen (gleiche Zeit + Kennung nur einmal), neueste zuerst
  const seenLog = new Set();
  const log = [...(a.log || []), ...(b.log || [])]
    .filter((x) => {
      const k = `${x[0]}|${x[1]}`;
      if (seenLog.has(k)) return false;
      seenLog.add(k);
      return true;
    })
    .sort((x, y) => y[0] - x[0])
    .slice(0, Math.max((a.log || []).length, (b.log || []).length, 2000));
  const out = { seen: a.seen, month: a.month || b.month, log: a.month && b.month && a.month !== b.month ? a.log || [] : log };
  for (const g of ['types', 'ops', 'calls', 'fields']) {
    out[g] = { ...(b[g] || {}) };
    for (const [k, e] of Object.entries(a[g] || {})) {
      const o = out[g][k];
      out[g][k] = o ? { name: e.name || o.name, first: Math.min(e.first, o.first), last: Math.max(e.last, o.last), count: Math.max(e.count, o.count) } : e;
    }
  }
  return out;
}

/**
 * Logbuch eines beobachteten Flugplatzes fortschreiben.
 * state: { day, seen: {key: {ground, alt, t}}, events: [{t, kind, label, type}], starts, landings }
 * Ein Start ist ein Wechsel von Boden/sehr tief zu steigend in der Luft, eine Landung umgekehrt
 * oder ein Flug, der tief am Platz verschwindet.
 */
function fieldLog(state, flights, field, now) {
  const day = dayKey(now);
  const s = state && state.day === day ? { ...state, seen: { ...state.seen }, events: [...state.events] } : { day, seen: {}, events: [], starts: 0, landings: 0 };
  const t = now.getTime();
  const present = new Set();
  const add = (kind, f) => {
    s.events.unshift({ t, kind, label: f.reg || f.label, type: f.model || f.code || '' });
    s.events = s.events.slice(0, 12);
    if (kind === 'start') s.starts += 1;
    else s.landings += 1;
  };
  for (const f of flights) {
    if (!atField(f, field)) continue;
    present.add(f.key);
    const prev = s.seen[f.key];
    const low = f.ground || (f.altM !== null && f.altM < 150);
    if (prev) {
      if (prev.low && !low && (f.vs === null || f.vs >= 0)) add('start', f);
      else if (!prev.low && low && distKm(field, f) <= field.radius / 2) add('landing', f);
    } else if (!f.ground && f.altM !== null && f.altM < 250 && f.vs > 1 && distKm(field, f) <= field.radius / 2) {
      add('start', f);
    }
    s.seen[f.key] = { low, t, label: f.reg || f.label, type: f.model || f.code || '', near: distKm(field, f) <= field.radius / 2, alt: f.altM };
  }
  // Verschwunden: tief und nah am Platz → vermutlich gelandet (unter der Empfangsgrenze).
  for (const [k, v] of Object.entries(s.seen)) {
    if (present.has(k)) continue;
    if (t - v.t > 3 * 60000) {
      if (!v.low && v.near && v.alt !== null && v.alt < 400) add('landing', { reg: v.label, label: v.label, model: v.type });
      delete s.seen[k];
    }
  }
  return s;
}

/** Tageslogbuch der Umgebung: wie viele verschiedene Flugzeuge heute, der tiefste Überflug, neue Typen. */
function dayLog(state, flights, now, near = 3) {
  const day = dayKey(now);
  const s = state && state.day === day ? { ...state, keys: { ...state.keys }, types: { ...state.types } } : { day, keys: {}, types: {}, count: 0, lowest: null };
  for (const f of flights) {
    if (f.ground) continue;
    if (!s.keys[f.key]) {
      s.keys[f.key] = 1;
      s.count += 1;
    }
    if (f.code) s.types[f.code] = (s.types[f.code] || 0) + 1;
    if (f.km <= near && f.altM !== null && f.altM > 0 && (!s.lowest || f.altM < s.lowest.alt)) {
      s.lowest = { alt: f.altM, label: f.label, t: now.getTime() };
    }
  }
  return s;
}

/**
 * Stammgäste eines Flugplatzes: welche Maschinen an wie vielen verschiedenen Tagen dort gesehen wurden.
 * state: { reg: { days: ['2026-12-18', …], type, last } } – bleibt über Tage erhalten, höchstens 300 Einträge.
 */
function regulars(state, flights, field, now) {
  const s = { ...(state || {}) };
  const day = dayKey(now);
  for (const f of flights) {
    if (!atField(f, field)) continue;
    const k = f.reg || f.label;
    if (!k) continue;
    const r = s[k] ? { ...s[k], days: [...s[k].days] } : { days: [], type: f.model || f.code || '' };
    if (!r.days.includes(day)) r.days = [...r.days, day].slice(-30);
    r.last = now.getTime();
    if (!r.type) r.type = f.model || f.code || '';
    s[k] = r;
  }
  const keys = Object.keys(s);
  if (keys.length > 300) keys.sort((a, b) => s[a].last - s[b].last).slice(0, keys.length - 300).forEach((k) => delete s[k]);
  return s;
}

/** Stammgast: an mindestens `min` verschiedenen Tagen gesehen, oder in der eigenen Liste known_aircraft. */
function isRegular(reg, state, known = {}, min = 3) {
  if (!reg) return null;
  if (known[reg]) return known[reg];
  const r = state && state[reg];
  return r && r.days.length >= min ? 'Stammgast' : null;
}

/** Monat als „2026-12“. */
function monthKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function dayKey(d) {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

// ---------- Flughafen-Tafel ----------

/** Zeilen der Abflug- oder Ankunftstafel aus dem Attribut flights der FR24-Flughafensensoren. */
function boardRows(st, kind, now, max = 6) {
  const list = (st && st.attributes && st.attributes.flights) || [];
  const dep = kind === 'departures';
  return list
    .map((f) => {
      const plan = num(dep ? f.time_scheduled_departure : f.time_scheduled_arrival);
      const real = num(dep ? f.time_real_departure : f.time_real_arrival);
      const est = num(dep ? f.time_estimated_departure : f.time_estimated_arrival);
      const status = str(f.status).toLowerCase();
      const text = str(f.status_text).toLowerCase();
      let tone = 'good';
      let word = 'pünktlich';
      const late = (real || est) && plan ? Math.round(((real || est) - plan) / 60) : 0;
      if (/cancel/.test(status) || /cancel/.test(text)) {
        tone = 'bad';
        word = 'annulliert';
      } else if (/divert/.test(status + text)) {
        tone = 'bad';
        word = 'umgeleitet';
      } else if (real && dep) {
        tone = '';
        word = `gestartet ${clock(new Date(real * 1000))}`;
      } else if (real) {
        tone = '';
        word = `gelandet ${clock(new Date(real * 1000))}`;
      } else if (late >= 10 || /delay/.test(status)) {
        tone = 'warn';
        word = est ? clock(new Date(est * 1000)) : 'verspätet';
      }
      return {
        t: plan,
        time: plan ? clock(new Date(plan * 1000)) : '',
        flight: str(f.flight_number || f.callsign),
        place: str(f.airport_city || f.airport_name || f.airport_code_iata),
        code: str(f.airport_code_iata).toUpperCase(),
        gate: str(f.gate) || '–',
        tone,
        word,
        done: !!real,
      };
    })
    .filter((r) => r.t && r.t * 1000 >= now.getTime() - 20 * 60000)
    .sort((a, b) => a.t - b.t)
    .slice(0, max);
}

// ---------- Formate ----------

const de = (n, d = 0) => Number(n).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtAlt = (m) => (m === null || m === undefined ? '–' : `${de(Math.round(m / 50) * 50)} m`);
const fmtKm = (km) => (km === null || km === undefined ? '–' : `${de(km, km < 100 ? 1 : 0)} km`);
const fmtKmh = (v) => (v === null || v === undefined ? '–' : `${de(v)} km/h`);
const clock = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const fmtNum = de;


const VERSION = '0.3.3';
const DESIGN_W = 1280;
const DESIGN_H = 1024;
const LOG_KEY = 'ha-flights-card.log';
const FIELD_KEY = 'ha-flights-card.fields';
const REG_KEY = 'ha-flights-card.regulars';
const HIDE_KEY = 'ha-flights-card.hide';
const ROUTE_KEY = 'ha-flights-card.routes';
const OVER_KEY = 'ha-flights-card.over';
const ALBUM_KEY = 'ha-flights-card.album';
const SELECT_MS = 30000;
const TRAIL_POINTS = 30;
// Farbe je Art (siehe docs/design-system.md): Polizei blau, Rettung rot, ADAC gelb, Militär oliv, Notfall --bad
const KIND_PILL = { emergency: 'bad', police: 'pol', rescue: 'res', adac: 'adac', military: 'mil', other: 'warn' };

// ---------- Symbole ----------

const svg = (d, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const PLANE = 'M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z';
// Silhouetten von oben, Nase nach oben, Mitte (0,0), Größe etwa 28.
const SHAPES = {
  jet: 'M0-14c1.3 0 2 1.4 2 3v6l11 6.5v2.5l-11-3.2V7l3.2 2.5v2L0 10.3l-5.2 1.2v-2L-2 7v-6.2l-11 3.2v-2.5l11-6.5v-6c0-1.6.7-3 2-3z',
  prop: 'M0-12c1.2 0 1.8 1.2 1.8 2.6v3.6H13v3H1.8V6l4 1.6v2L0 8.6l-5.8 1v-2l4-1.6v-8.8H-13v-3h11.2v-3.6C-1.8-10.8-1.2-12 0-12zM-8-8.5h2.4v3h-2.4zM5.6-8.5H8v3H5.6z',
  light: 'M0-10c1 0 1.5.9 1.5 2v1.5H11v2.6H1.5v6.4l3.5 1v2L0 4.4l-5 1.1v-2l3.5-1V-3.9H-11v-2.6h9.5V-8c0-1.1.5-2 1.5-2zM-2.5-12h5v1.2h-5z',
  glider: 'M0-8c.8 0 1.2.8 1.2 1.6v1.6H15v1.6H1.2V8l3 .8v1.6L0 9.6l-4.2.8V8.8l3-.8V-3.2H-15v-1.6h13.8v-1.6C-1.2-7.2-.8-8 0-8z',
  heli: 'M0-6a3 3 0 0 1 3 3v4l-1.2 2V12h1.8v1.6h-7.2V12h1.8V3L-3 1v-4a3 3 0 0 1 3-3zM-11-11l22 22M11-11l-22 22',
};
// Schlichte Marker statt Silhouetten (markers: shapes): Dreieck = Flugzeug, Punkt = Kleinflieger/Segler, Rotorkreis mit Heck = Hubschrauber
const MARKER = {
  jet: '<path class="body" d="M0 -9L6.5 7L0 4L-6.5 7Z"/>',
  prop: '<path class="body" d="M0 -8L5.5 6L0 3.5L-5.5 6Z"/>',
  light: '<circle class="body" r="4.6"/><path class="body" d="M-1.6 -4.2L0 -9L1.6 -4.2Z"/>',
  glider: '<circle class="body" r="4.2"/><path class="body" d="M-1.6 -3.8L0 -8.5L1.6 -3.8Z"/>',
  drone: '<path class="body" d="M0 -7L7 0L0 7L-7 0Z"/><circle class="body" cx="0" cy="-9" r="2"/><circle class="body" cx="9" cy="0" r="2"/><circle class="body" cx="0" cy="9" r="2"/><circle class="body" cx="-9" cy="0" r="2"/>',
  // Rotorkreis mit Heckausleger nach hinten: zeigt wie die Pfeile die Flugrichtung
  heli: '<circle class="body" r="8" style="fill-opacity:.2;stroke:none"/><circle class="rotor" r="8" style="opacity:1;stroke-width:2"/><circle class="body" r="2.8" style="stroke:none"/><path class="rotor" d="M0 8V13.5M-3 13.5h6" style="opacity:1;stroke-width:2.2;stroke-linecap:round"/>',
};
// markers: triangles – schlichte Dreiecke ohne Kerbe
const MARKER_TRI = { ...MARKER, jet: '<path class="body" d="M0 -9L6 7H-6Z"/>', prop: '<path class="body" d="M0 -7.5L5 6H-5Z"/>' };
const SIZE = { jet: 1.05, prop: 1, light: 0.85, glider: 0.9, heli: 0.95 };
const shapeSvg = (shape, cls) =>
  shape === 'drone'
    ? `<g transform="scale(1.4)">${MARKER.drone.replace(/class="body"/g, `class="${cls}"`)}</g>`
    : shape === 'heli'
    ? `<path class="${cls}" d="${SHAPES.heli.split('M-11')[0]}"/><path class="rotor" d="M-11-11l22 22M11-11l-22 22"/>`
    : `<path class="${cls}" d="${SHAPES[shape] || SHAPES.jet}"/>`;

const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- Aussehen: dieselben Farben, Schrift und Abstände wie die anderen Wall-Panel-Karten ----------

const STYLE = `
:host{display:block;position:relative;overflow:hidden;box-sizing:border-box;font-family:Inter,Roboto,system-ui,sans-serif;background:var(--bg);
  --bg:#F2F4F6;--card:#FFFFFF;--inner:#EEF1F4;--line:#D9DFE5;--text:#16202A;--muted:#55626E;--border:#B5C0CA;
  --accent:#F2B544;--acc-t:#8A5A00;--good:#1E9E7A;--warn:#C98A00;--bad:#D64545;
  --police:#2F45B5;--rescue:#C4162F;--adac:#FFC400;--adac-t:#6B5200;--military:#5F7A1F;--cargo:#8A5A2B;--drone:#B0308F}
:host([data-theme="dark"]){--bg:#0F1418;--card:#182028;--inner:#1F2933;--line:#26313B;--text:#E8EEF2;--muted:#9AA8B4;--border:#33414D;
  --acc-t:#F2B544;--good:#5FD4B1;--warn:#F2B544;--bad:#FF6B6B;
  --police:#8796FF;--rescue:#FF5C72;--adac:#FFD43B;--adac-t:#FFD43B;--military:#A8C657;--cargo:#D29A62;--drone:#F07AD6}
*{box-sizing:border-box}
.stage{position:absolute;left:0;top:0;width:${DESIGN_W}px;height:${DESIGN_H}px;transform-origin:0 0;padding:16px;display:grid;gap:12px;
  grid-template-columns:384px 384px 456px;grid-template-rows:112px 530px minmax(0,1fr);
  background:var(--bg);color:var(--text);font-size:13px;line-height:1.3}
.card{background:var(--card);border-radius:12px;padding:14px;display:flex;flex-direction:column;gap:10px;min-width:0;min-height:0;overflow:hidden;position:relative}
h2{margin:0;font-size:11.5px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center;gap:8px}
.hd{display:flex;align-items:center;gap:10px;min-height:22px}
.hd .r{margin-left:auto;white-space:nowrap;font-size:12.5px;color:var(--muted)}
.hd .r b{color:var(--text)}
.ic{width:20px;height:20px;fill:currentColor;flex:none}
.num{font-variant-numeric:tabular-nums}
.mu{color:var(--muted)}
.pill{font-size:12px;font-weight:600;padding:3px 9px;border-radius:20px;background:var(--inner);color:var(--muted);display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.pill.good{background:color-mix(in srgb,var(--good) 16%,transparent);color:var(--good)}
.pill.warn{background:color-mix(in srgb,var(--warn) 18%,transparent);color:var(--warn)}
.pill.bad{background:color-mix(in srgb,var(--bad) 16%,transparent);color:var(--bad)}
.pill.acc{background:color-mix(in srgb,var(--accent) 22%,transparent);color:var(--acc-t)}
.pill.pol{background:color-mix(in srgb,var(--police) 16%,transparent);color:var(--police)}
.pill.res{background:color-mix(in srgb,var(--rescue) 15%,transparent);color:var(--rescue)}
.pill.adac{background:var(--adac);color:#1A1A1A}
.pill.mil{background:color-mix(in srgb,var(--military) 20%,transparent);color:var(--military)}
button{font:inherit;color:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent;background:none;border:0;padding:0}

/* Kopf */
.head{grid-column:1 / -1;flex-direction:row;align-items:center;gap:22px;padding:18px 14px 18px 24px}
.badge{width:64px;height:64px;border-radius:16px;display:grid;place-items:center;flex:none;background:color-mix(in srgb,var(--accent) 22%,transparent);color:var(--acc-t)}
.badge .ic{width:38px;height:38px}
.head[data-level="low"] .badge,.head[data-level="special"] .badge{background:color-mix(in srgb,var(--warn) 18%,transparent);color:var(--warn)}
.head[data-level="emergency"] .badge{background:color-mix(in srgb,var(--bad) 16%,transparent);color:var(--bad)}
.head[data-level="emergency"] .ttl{color:var(--bad)}
/* Über dem Dach oder im Anflug auf uns: der Kopf leuchtet auf, bis es vorbei ist */
.head[data-level="low"]{box-shadow:inset 0 0 0 3px var(--warn);animation:glow 1.6s ease-in-out infinite}
.head[data-level="emergency"]{box-shadow:inset 0 0 0 3px var(--bad);animation:glow 1.2s ease-in-out infinite}
@keyframes glow{50%{box-shadow:inset 0 0 0 3px transparent}}
.head[data-kind="police"] .badge{background:color-mix(in srgb,var(--police) 16%,transparent);color:var(--police)}
.head[data-kind="rescue"] .badge{background:color-mix(in srgb,var(--rescue) 15%,transparent);color:var(--rescue)}
.head[data-kind="adac"] .badge{background:var(--adac);color:#1A1A1A}
.head[data-kind="military"] .badge{background:color-mix(in srgb,var(--military) 20%,transparent);color:var(--military)}
.ttl{font-size:30px;font-weight:800;letter-spacing:-.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sub{font-size:14px;color:var(--muted);margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.htxt{min-width:0;flex:1}
.today{width:428px;flex:none;/* bündig mit dem Inhalt der rechten Spalte darunter */ background:var(--inner);border-radius:10px;padding:8px 14px}
.today .hd{min-height:20px}
.today h2{font-size:11px}
.stats{display:grid;grid-template-columns:.8fr 1.25fr .8fr 1.15fr;gap:10px;margin-top:6px}
.stats div{display:flex;flex-direction:column;min-width:0}
.stats small{overflow:hidden;text-overflow:ellipsis}
.stats b{font-size:20px;font-weight:800;white-space:nowrap}
.stats small{font-size:11.5px;color:var(--muted);white-space:nowrap}

/* Radar */
.radar{grid-column:1 / 3}
.radar svg{flex:1;min-height:0;width:100%}
.ring{fill:none;stroke:var(--line);stroke-width:1.5}
.rl{fill:var(--muted);font-size:11px}
.axis{stroke:var(--line);stroke-width:1;stroke-dasharray:3 5}
.cp{fill:var(--muted);font-size:11px;font-weight:700}
.home{fill:var(--muted)}
.af line{stroke:var(--border);stroke-width:5;stroke-linecap:round}
.af circle{fill:none;stroke:var(--border);stroke-width:2}
.af text{fill:var(--muted);font-size:11px;font-weight:600}
.af .hh{stroke:var(--muted);stroke-width:1.3;fill:none}.af{cursor:pointer}.af .hit{fill:transparent;stroke:none}
.af.on line{stroke:var(--accent)}.af.on circle:not(.hit){stroke:var(--accent)}.af.on text{fill:var(--text)}
.trail{fill:none;stroke:var(--muted);stroke-width:2;stroke-dasharray:2 4;opacity:.7;stroke-linecap:round}
.trail.sel{stroke:var(--text);opacity:1}
.trail.sp{stroke:var(--warn);opacity:1}
.trail.em{stroke:var(--bad);opacity:1}
.trail.pol{stroke:var(--police);opacity:1}
.trail.res{stroke:var(--rescue);opacity:1}
.trail.adac{stroke:var(--adac);opacity:1}
.trail.mil{stroke:var(--military);opacity:1}
.trail.cargo{stroke:var(--cargo);opacity:.9}
.trail.drone{stroke:var(--drone);opacity:1}
.ac{cursor:pointer}
.ac .body{fill:var(--text)}
.ac .rotor{stroke:var(--text);stroke-width:1.6;fill:none;opacity:.6}
.ac.gnd .body{fill:var(--muted)}
.ac .body{stroke:var(--card);stroke-width:1.2;paint-order:stroke}
.ac.sp .body{fill:var(--warn)}
.ac.em .body{fill:var(--bad)}
.ac.pol .body{fill:var(--police)}
.ac.res .body{fill:var(--rescue)}
.ac.adac .body{fill:var(--adac);stroke:#6B5200}
.ac.mil .body{fill:var(--military)}
.ac.cargo .body{fill:var(--cargo)}
.ac.drone .body{fill:var(--drone)}
.ac.sp .rotor{stroke:var(--warn);opacity:1}.ac.em .rotor{stroke:var(--bad);opacity:1}.ac.pol .rotor{stroke:var(--police);opacity:1}
.ac.res .rotor{stroke:var(--rescue);opacity:1}.ac.gnd .rotor{stroke:var(--muted)}.ac.cargo .rotor{stroke:var(--cargo);opacity:1}.ac.adac .rotor{stroke:#B38900;opacity:1}.ac.mil .rotor{stroke:var(--military);opacity:1}
.aim{stroke:var(--warn);stroke-width:2;stroke-dasharray:6 4}
.selring{fill:color-mix(in srgb,var(--accent) 20%,transparent);stroke:var(--accent);stroke-width:2.5}
.ac.em .selring,.ac.em .edge{animation:blink 1.2s infinite}
@keyframes blink{50%{opacity:.35}}
.ac .hit{fill:transparent}
.lab{fill:var(--text);font-size:12.5px;font-weight:700}
.lab2{fill:var(--muted);font-size:11.5px}
.empty{fill:var(--muted);font-size:14px}
.radar h2{flex:none}
.chips{display:flex;gap:6px;min-width:0;margin-left:auto}
.rc{display:flex;align-items:center;gap:6px;min-width:0}.rc .rt{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}.rc .pill{flex:none}
.hint{font-size:12.5px;padding:7px 10px;border-radius:8px;background:color-mix(in srgb,var(--warn) 14%,transparent);color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hint.mu{background:var(--inner);color:var(--muted)}
.ov{margin-left:8px;font-size:11px;font-weight:700;padding:2px 7px;border-radius:10px;background:color-mix(in srgb,var(--warn) 18%,transparent);color:var(--warn)}
.ov.near{background:var(--inner);color:var(--muted)}
.obox{display:flex;flex-direction:column;gap:2px;min-height:0;overflow:hidden}
.obox .hd{min-height:20px;margin-bottom:2px}
.ovr{display:flex;align-items:center;gap:10px;height:32px;border-top:1px solid var(--line)}
.ovr .t{width:44px;font-weight:700}
.ovr .d{flex:1;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ovr .a{width:64px;text-align:right;color:var(--muted);white-space:nowrap}.ovr .a.w{width:auto}
.sub2{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);margin:8px 0 2px}
.alst{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:4px}.alst div{background:var(--inner);border-radius:10px;padding:6px 10px}.alst b{font-size:18px;font-weight:800;display:block}.alst small{font-size:11.5px;color:var(--muted)}
.rinfo{fill:var(--muted);font-size:11.5px}
.chip{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;font-weight:600;padding:3px 9px;border-radius:20px;background:var(--inner);color:var(--text);white-space:nowrap}
.chip i{width:8px;height:8px;border-radius:50%;background:var(--text)}
.chip b{font-weight:700;color:var(--muted)}
.chip.private i{background:var(--muted)}
.chip.police i{background:var(--police)}
.chip.rescue i{background:var(--rescue)}
.chip.military i{background:var(--military)}
.chip.cargo i{background:var(--cargo)}
.chip.drone i{background:var(--drone)}
.chip.off{background:none;color:var(--muted);box-shadow:inset 0 0 0 1px var(--line);text-decoration:line-through}
.chip.off i{opacity:.35}

/* Nächstes Flugzeug */
.next{grid-column:3}
.top{display:flex;gap:12px;align-items:center;min-width:0}
.who{display:flex;flex-direction:column;gap:2px;min-width:0;align-items:flex-start}
.who b{font-size:26px;font-weight:800;letter-spacing:-.3px;white-space:nowrap}
.who .mu{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.who .pill{margin-top:4px}
.photo{height:96px;width:150px;flex:none;cursor:pointer;border-radius:10px;background:linear-gradient(180deg,#9EC3E6 0%,#D7E7F4 70%,#C9D3DB 100%);position:relative;overflow:hidden}
:host([data-theme="dark"]) .photo{background:linear-gradient(180deg,#2B4660 0%,#43627C 70%,#3A444D 100%)}
.photo img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.photo.big{position:absolute;left:14px;right:14px;top:48px;bottom:14px;height:auto;width:auto;z-index:5;box-shadow:0 8px 30px rgba(0,0,0,.35)}
.photo.big img{object-fit:contain;background:#000}
.photo .zm{position:absolute;right:8px;bottom:8px;width:24px;height:24px;border-radius:6px;background:rgba(0,0,0,.45);color:#fff;display:grid;place-items:center;font-size:14px}
.photo svg{position:absolute;left:50%;top:50%;width:76px;height:76px;transform:translate(-50%,-50%);fill:#F4F6F8;filter:drop-shadow(0 4px 6px rgba(0,0,0,.25))}
.photo .rotor{stroke:#F4F6F8;stroke-width:1.6;fill:none}
.photo .tag{position:absolute;left:10px;bottom:10px;font-size:11px;color:#fff;background:rgba(0,0,0,.45);padding:4px 8px;border-radius:6px}
.photo .sp{position:absolute;right:10px;top:10px}
.fl{display:flex;align-items:baseline;gap:10px;min-width:0}
.fl b{font-size:26px;font-weight:800;letter-spacing:-.3px;white-space:nowrap}
.fl span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.route{display:flex;align-items:center;gap:12px;background:var(--inner);border-radius:10px;padding:10px 14px}
.route .ap{min-width:0;max-width:40%}
.route .ap b{font-size:22px;font-weight:800;display:block}
.route .ap small{font-size:12px;color:var(--muted);display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.route .ln{flex:1;height:2px;background:var(--line);position:relative}
.route .ln i{position:absolute;top:-9px;width:20px;height:20px;margin-left:-10px;color:var(--acc-t)}
.route .ln i .ic{transform:rotate(90deg)}
.route .ap:last-child{text-align:right;margin-left:auto}
.route .ap.solo{text-align:left;margin-left:0;max-width:none}
.kv{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
.kv div{background:var(--inner);border-radius:10px;padding:7px 10px;min-width:0;white-space:nowrap}
.kv small{display:block;font-size:11.5px;color:var(--muted)}
.kv b{font-size:16px;font-weight:700}
.kv b em{font-style:normal;font-size:11.5px;font-weight:600;color:var(--muted);margin-left:3px}
.none{flex:1;display:grid;place-items:center;color:var(--muted);font-size:14px;text-align:center;background:var(--inner);border-radius:10px}
.ga{background:var(--inner);border-radius:10px;padding:8px 12px;display:flex;flex-direction:column;gap:6px;margin-top:auto}
.ga .hd{min-height:18px}
.ga h2{font-size:11px}
.ga .rw{display:flex;gap:8px;flex-wrap:nowrap;overflow:hidden;min-height:22px}
.ga .pill:not(.acc){background:var(--card)}

/* Liste */
.list{grid-column:1 / 3}
table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:13px;color:var(--text)}
td,th{text-align:left;padding:0 8px;height:38px;border-top:1px solid var(--line);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
th{height:24px;border:0;font-size:11px;font-weight:600;color:var(--muted)}
tr[data-key]{cursor:pointer}
tr.sel td{background:color-mix(in srgb,var(--accent) 12%,transparent)}
tr.sel td:first-child{box-shadow:inset 3px 0 0 var(--accent)}
td b{font-weight:700;font-size:14px}
td.r,th.r{text-align:right}
.tr{display:inline-block;width:16px;text-align:center;color:var(--muted)}
td .pill{margin-left:6px;padding:1px 7px;font-size:11px}
.nolist{color:var(--muted);font-size:14px;padding:20px 8px}

/* Tafel */
.board{grid-column:3}
.tabs{display:flex;gap:6px}
.tab{font-size:12.5px;font-weight:600;padding:5px 12px;border-radius:8px;background:var(--inner);color:var(--muted)}
.tab.on{background:var(--text);color:var(--card)}
.dep{display:flex;align-items:center;gap:10px;height:38px;border-top:1px solid var(--line)}
.dep:first-child{border-top:0}
.dep .t{width:46px;font-weight:700;font-size:14px;flex:none}
.dep .f{width:64px;color:var(--muted);font-weight:600;flex:none;white-space:nowrap;overflow:hidden}
.dep .d{flex:1;font-weight:600;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dep .g{width:34px;color:var(--muted);text-align:right;flex:none}
.dep.done{opacity:.55}
.log{display:flex;align-items:center;gap:10px;height:38px;border-top:1px solid var(--line)}
.log:first-child{border-top:0}
.log .t{width:46px;font-weight:700;font-size:14px}
.log .d{flex:1;font-weight:600;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
`;

class HaFlightsCard extends HTMLElement {
  setConfig(config) {
    if (!config) throw new Error('ha-flights-card: Konfiguration fehlt');
    const sources = config.sources || (config.source ? [config.source] : null);
    if (!sources || !Array.isArray(sources) || !sources.length) {
      throw new Error('ha-flights-card: "sources" braucht mindestens einen Sensor, z. B. sensor.flightradar24_current_in_area');
    }
    if (config.airfields !== undefined && !Array.isArray(config.airfields)) throw new Error('ha-flights-card: "airfields" muss eine Liste sein');
    this._config = { theme: 'light', radius_km: 15, ...config, sources: sources.map((s) => (typeof s === 'string' ? { entity: s } : s)) };
    this._fields = airfields(this._config.airfields);
    const ka = this._config.known_aircraft || [];
    this._known = Array.isArray(ka) ? Object.fromEntries(ka.map((k) => (typeof k === 'string' ? [k.toUpperCase(), 'bekannt'] : [String(k.reg || '').toUpperCase(), k.name || 'bekannt']))) : Object.fromEntries(Object.entries(ka).map(([k, v]) => [k.toUpperCase(), v || 'bekannt']));
    const sc = this._config.special_codes || {};
    this._codes = specialCodes({ ...sc, military: [...(sc.military || []), ...(this._config.military_callsigns || [])] });
    this._teardown();
    this._started = false;
    if (this._hass && this.isConnected) this._start();
  }

  set hass(hass) {
    const old = this._hass;
    this._hass = hass;
    if (!this._config) return;
    if (this.isConnected && !this._started) this._start();
    if (!old || this._watched().some((id) => old.states[id] !== hass.states[id])) this._queue(true);
  }

  getCardSize() {
    return 12;
  }

  connectedCallback() {
    if (this._hass && this._config && !this._started) this._start();
  }

  disconnectedCallback() {
    this._teardown();
    this._started = false;
  }

  _watched() {
    const c = this._config;
    const a = c.airport || {};
    return [...c.sources.map((s) => s.entity), a.departures, a.arrivals, a.on_time, a.delayed, a.canceled, a.delay_average, a.wind_direction].filter(Boolean);
  }

  _start() {
    this._started = true;
    const c = this._config;
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this.style.height = String(c.height || 'calc(100vh - var(--header-height, 56px))');
    const a = c.airport;
    const watch = this._fields.find((f) => f.watch);
    this.shadowRoot.innerHTML = `<style>${STYLE}</style><div class="stage">
      <div class="card head" id="head"><div class="badge">${svg(PLANE)}</div><div class="htxt"><div class="ttl" id="ttl"></div><div class="sub" id="sub"></div></div>
        <div class="today"><div class="hd"><h2 id="thd"></h2><span class="r num" id="tr"></span></div><div class="stats num" id="stats"></div></div></div>
      <div class="card radar"><div class="hd"><h2>Live-Radar</h2><span class="chips" id="chips"></span></div><svg id="rad" viewBox="0 0 740 470"></svg></div>
      <div class="card next" id="next"></div>
      <div class="card list"><div class="hd"><h2>Im Umkreis</h2><span class="r num" id="lr"></span></div><div id="rows"></div></div>
      <div class="card board">${a && (a.departures || a.arrivals)
        ? `<div class="hd"><h2>${esc(a.name ? `Flughafen ${a.name}` : 'Flughafen')}</h2><div class="tabs r">${a.departures ? '<button class="tab on" data-tab="departures">Abflüge</button>' : ''}${a.arrivals ? `<button class="tab${a.departures ? '' : ' on'}" data-tab="arrivals">Ankünfte</button>` : ''}<button class="tab" data-tab="album">Album</button></div></div><div id="board"></div>`
        : `<div class="hd"><h2>${esc(watch ? `Logbuch ${watch.name}` : 'Logbuch heute')}</h2><span class="r num" id="br"></span><div class="tabs"><button class="tab on" data-tab="log">Logbuch</button><button class="tab" data-tab="album">Album</button></div></div><div id="board"></div>`}</div>
    </div>`;
    const root = this.shadowRoot;
    const $ = (id) => root.getElementById(id);
    this._el = { stage: root.querySelector('.stage'), head: $('head'), ttl: $('ttl'), sub: $('sub'), thd: $('thd'), tr: $('tr'), stats: $('stats'), chips: $('chips'), rad: $('rad'), next: $('next'), lr: $('lr'), rows: $('rows'), board: $('board'), br: $('br') };
    this._tab = a && (a.departures || a.arrivals) ? (a.departures ? 'departures' : 'arrivals') : 'log';
    this._album = this._load(ALBUM_KEY);
    this._trails = new Map();
    this._log = this._load(LOG_KEY);
    this._flog = this._load(FIELD_KEY) || {};
    this._regs = this._load(REG_KEY) || {};
    this._routes = this._load(ROUTE_KEY);
    this._over = this._load(OVER_KEY);
    this._hide = new Set(this._load(HIDE_KEY) || this._config.hide || []);
    root.addEventListener('click', (ev) => this._onClick(ev));
    this._timers = [setInterval(() => this._queue(), 30000)];
    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(() => this._fit());
      this._ro.observe(this);
    }
    this._fit();
    this._queue(true);
  }

  /** Die Entwurfsfläche 1280 × 1024 als Ganzes auf die verfügbare Größe skalieren und mittig setzen. */
  _fit() {
    const stage = this._el && this._el.stage;
    if (!stage) return;
    const w = this.clientWidth;
    const h = this.clientHeight;
    if (!w || !h) return;
    const k = Math.min(w / DESIGN_W, h / DESIGN_H);
    stage.style.transform = `translate(${Math.max(0, (w - DESIGN_W * k) / 2)}px, ${Math.max(0, (h - DESIGN_H * k) / 2)}px) scale(${k})`;
  }

  _teardown() {
    (this._timers || []).forEach((t) => clearInterval(t));
    this._timers = [];
    if (this._ro) this._ro.disconnect();
    this._ro = null;
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
  }

  _load(key) {
    try {
      return JSON.parse(localStorage.getItem(key) || 'null');
    } catch (e) {
      return null;
    }
  }

  _save(key, v) {
    try {
      localStorage.setItem(key, JSON.stringify(v));
    } catch (e) {
      /* Speicher voll oder gesperrt: dann ohne Logbuch */
    }
  }

  _onClick(ev) {
    const t = ev.target.closest('[data-key],[data-tab],[data-grp],[data-zoom],[data-field]');
    if (!t) return;
    if (t.dataset.field) {
      this._selField = t.dataset.field === this._selField ? null : t.dataset.field;
      this._sel = null;
      this._selAt = Date.now();
      clearTimeout(this._selT);
      if (this._selField) this._selT = setTimeout(() => this._queue(), SELECT_MS + 200);
    } else if (t.dataset.zoom) {
      // Foto groß über der Karte „Am nächsten“; nach 20 s oder per Tipp wieder klein
      this._zoom = !this._zoom;
      clearTimeout(this._zoomT);
      if (this._zoom) this._zoomT = setTimeout(() => ((this._zoom = false), this._queue()), 20000);
    } else if (t.dataset.grp) {
      const g = t.dataset.grp;
      if (this._hide.has(g)) this._hide.delete(g);
      else this._hide.add(g);
      this._save(HIDE_KEY, [...this._hide]);
    } else if (t.dataset.tab) {
      this._tab = t.dataset.tab;
      this.shadowRoot.querySelectorAll('.tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === this._tab));
    } else {
      this._sel = t.dataset.key === this._sel ? null : t.dataset.key;
      this._selField = null;
      this._selAt = Date.now();
      clearTimeout(this._selT);
      if (this._sel) this._selT = setTimeout(() => this._queue(), SELECT_MS + 200);
    }
    this._queue();
  }

  // ---------- Zeichnen ----------

  _queue(fresh = false) {
    if (fresh) this._fresh = true;
    if (this._raf || !this._el) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = null;
      try {
        this._render();
      } catch (e) {
        console.error('ha-flights-card:', e);
      }
    });
  }

  _home() {
    const c = this._config;
    const h = this._hass;
    const lat = Number(c.latitude ?? (h.config && h.config.latitude));
    const lon = Number(c.longitude ?? (h.config && h.config.longitude));
    return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
  }

  _render() {
    const h = this._hass;
    const c = this._config;
    const e = this._el;
    if (!h || !e) return;
    const now = new Date();
    const dark = c.theme === 'dark' || (c.theme === 'auto' && h.themes && h.themes.darkMode);
    this.setAttribute('data-theme', dark ? 'dark' : 'light');
    const home = this._home();
    if (!home) {
      e.ttl.textContent = 'Standort fehlt';
      e.sub.textContent = 'latitude und longitude in der Karte eintragen oder in Home Assistant setzen.';
      return;
    }
    const radius = Number(c.radius_km) || 15;
    const raw = merge(c.sources.map((s) => flightsFromState(h.states[s.entity], s.name || s.entity)));
    const flights = enrich(raw, home, { radius, codes: this._codes, approach: c.approach, cargo: c.cargo_codes || [] });

    // Eigene Spuren und Logbücher nur bei neuen Daten fortschreiben.
    if (this._fresh) {
      this._fresh = false;
      const keep = new Set();
      for (const f of flights) {
        keep.add(f.key);
        const tr = this._trails.get(f.key) || [];
        const last = tr[tr.length - 1];
        if (!last || last[0] !== f.lat || last[1] !== f.lon) tr.push([f.lat, f.lon]);
        this._trails.set(f.key, tr.slice(-TRAIL_POINTS));
      }
      for (const k of this._trails.keys()) if (!keep.has(k)) this._trails.delete(k);
      this._log = dayLog(this._log, flights.filter((f) => f.km <= radius), now);
      this._save(LOG_KEY, this._log);
      for (const fd of this._fields.filter((x) => x.watch)) {
        this._flog[fd.name] = fieldLog(this._flog[fd.name], flights, fd, now);
        this._regs = regulars(this._regs, flights, fd, now);
      }
      this._save(FIELD_KEY, this._flog);
      this._save(REG_KEY, this._regs);
      this._over = overLog(this._over, flights, now, c.over_log);
      const al = album(this._album, flights.filter((f) => f.km <= radius), now, undefined, this._fields);
      this._album = al.state;
      if (al.closed) this._saveMonth(al.closed.month, al.closed.log);
      this._save(ALBUM_KEY, this._album);
      if (al.added.length) {
        this._albumNew = { t: Date.now(), items: [...al.added, ...((this._albumNew && Date.now() - this._albumNew.t < 600000 && this._albumNew.items) || [])].slice(0, 5) };
        this._albumDirty = true;
      }
      this._syncAlbum();
      this._save(OVER_KEY, this._over);
      if (c.airport && c.airport.code) {
        this._routes = routeMemory(this._routes, flights, c.airport.code);
        this._save(ROUTE_KEY, this._routes);
      }
    }
    // Kreist es? Aus der Spur der Quelle oder der eigenen.
    for (const f of flights) f.circling = circling(f.trail.length >= 5 ? f.trail : this._trails.get(f.key));

    const all = flights;
    const shown = flights.filter((f) => !hiddenBy(f, this._hide));
    const ov = overview(shown.filter((f) => f.km <= radius), { low: c.low, radius, approach: c.approach });
    if (this._sel && (Date.now() - this._selAt > SELECT_MS || !flights.some((f) => f.key === this._sel))) this._sel = null;
    const focus = (this._sel && shown.find((f) => f.key === this._sel)) || ov.focus;

    // Kopf
    e.head.dataset.level = ov.level;
    e.head.dataset.kind = ov.level === 'special' && ov.focus && ov.focus.special ? ov.focus.special.kind : '';
    e.ttl.textContent = ov.title;
    const fresh = this._albumNew && Date.now() - this._albumNew.t < 600000 ? this._albumNew.items : null;
    const nm = (x) => (x.group === 'calls' ? `${x.key} (${x.name})` : x.group === 'fields' ? `Besuch aus ${x.name}` : x.name || x.key);
    // Höchstens zwei Namen; beim ersten Füllen des Albums nur die Zahl
    const news = !fresh ? '' : fresh.length > 6 ? `${fresh.length} neue Einträge im Album` : `Neu im Album: ${fresh.slice(0, 2).map(nm).join(', ')}${fresh.length > 2 ? ` und ${fresh.length - 2} weitere` : ''}`;
    e.sub.textContent = ov.level === 'normal' && news ? `${news} · ${ov.sub}` : ov.sub;
    this._renderStats(flights, now);

    // Radar
    const count = {};
    for (const f of all) if (f.km <= radius && !f.ground) count[group(f)] = (count[group(f)] || 0) + 1;
    e.chips.innerHTML = GROUPS.map(([g, name]) => `<button class="chip ${g}${this._hide.has(g) ? ' off' : ''}" data-grp="${g}"><i></i>${name}<b>${count[g] || 0}</b></button>`).join('');
    e.rad.innerHTML = this._radar(shown, home, radius, focus) + `<text class="rinfo" x="8" y="464">Umkreis ${fmtNum(radius)} km · aktualisiert ${esc(this._updated(now))}</text>`;

    // Nächstes / ausgewähltes Flugzeug
    if (this._selField && Date.now() - this._selAt > SELECT_MS) this._selField = null;
    const selField = this._selField && this._fields.find((x) => x.name === this._selField);
    e.next.innerHTML = selField ? this._fieldCard(selField, flights, now) : this._nextCard(focus, now);

    // Liste
    // In der Luft zuerst, danach am Boden (sonst füllen geparkte Flieger am Flughafen die Liste)
    const inR = shown.filter((f) => f.km <= radius);
    const list = [...inR.filter((f) => !f.ground), ...inR.filter((f) => f.ground)];
    const lg = this._log;
    // Tiefster Überflug = derselbe Maßstab wie „Heute über uns“ (direkt über uns, unter 3.000 m)
    const low = this._lowOver(now);
    e.lr.innerHTML = `<b>${list.filter((f) => !f.ground).length}</b> in der Luft${lg ? ` · heute <b>${fmtNum(lg.count)}</b> gesehen` : ''}${low ? ` · am tiefsten über uns ${esc(fmtAlt(low.alt))} (${esc(low.label)})` : ''}`;
    e.rows.innerHTML = list.length
      ? `<table class="num"><colgroup><col style="width:105px"><col style="width:150px"><col><col style="width:112px"><col style="width:88px"><col style="width:92px"></colgroup>
        <tr><th>Flug</th><th>Airline · Typ</th><th>Route</th><th class="r">Höhe</th><th class="r">Tempo</th><th class="r">Entfernung</th></tr>
        ${list.slice(0, 5).map((f) => `<tr data-key="${esc(f.key)}" class="${focus && f.key === focus.key ? 'sel' : ''}"><td><b>${esc(f.label)}</b></td><td>${esc([f.airline || (f.reg && /^D-[EMK0-9]/.test(f.reg) ? 'Privat' : ''), f.code || f.model].filter(Boolean).join(' · '))}</td><td><div class="rc"><span class="rt">${esc(routeText(f, this._fieldIndex()) || (f.ground ? 'am Boden' : ''))}</span>${this._pill(f)}</div></td><td class="r">${f.ground ? 'Boden' : `${esc(fmtAlt(f.altM))} <span class="tr">${trend(f)}</span>`}</td><td class="r">${esc(fmtKmh(f.kmh))}</td><td class="r"><b>${esc(fmtKm(f.km))}</b></td></tr>`).join('')}</table>`
      : `<div class="nolist">Gerade ist im Umkreis von ${fmtNum(radius)} km nichts unterwegs.</div>`;

    // Tafel oder Logbuch
    this._renderBoard(now);
  }

  _updated(now) {
    const ts = this._config.sources.map((s) => this._hass.states[s.entity]).filter(Boolean).map((st) => new Date(st.last_updated).getTime()).filter(Number.isFinite);
    const t = ts.length ? new Date(Math.max(...ts)) : now;
    return `${clock(t)}:${String(t.getSeconds()).padStart(2, '0')}`;
  }

  _regular(f) {
    return isRegular(f.reg || f.label, this._regs, this._known);
  }

  _fieldIndex() {
    if (!this._fidx) this._fidx = { byIcao: Object.fromEntries(this._fields.filter((f) => f.icao).map((f) => [f.icao, f])) };
    return this._fidx;
  }

  _num(id) {
    const st = id && this._hass.states[id];
    const v = st ? Number(st.state) : NaN;
    return Number.isFinite(v) ? v : null;
  }

  _renderStats(flights, now) {
    const e = this._el;
    const a = this._config.airport;
    const field = a && this._fields.find((f) => (a.icao && f.icao === String(a.icao).toUpperCase()) || f.name === a.name);
    const wind = a && this._num(a.wind_direction);
    const rw = field ? runwayInUse(field, flights, wind) : null;
    this._rw = rw;
    this._airField = field;
    const rwStat = rw ? `<div><b>${esc(rw.name)}</b><small>Bahn · Anflug ${esc(compass(rw.heading + 180, true))}</small></div>` : '';
    if (a && (a.on_time || a.delayed || a.canceled)) {
      const on = this._num(a.on_time);
      const late = this._num(a.delayed);
      const canc = this._num(a.canceled);
      const avg = this._num(a.delay_average);
      const pct = on !== null && late !== null && on + late > 0 ? Math.round((on / (on + late)) * 100) : null;
      e.thd.textContent = `Flughafen ${a.name || ''} heute · ${a.stats_label || 'Abflüge'}`;
      e.tr.textContent = '';
      e.stats.innerHTML = [
        pct !== null ? `<div><b style="color:var(--good)">${pct} %</b><small>pünktlich</small></div>` : '',
        late !== null ? `<div><b style="color:var(--warn)">${fmtNum(late)}</b><small>verspätet${avg ? ` · Ø ${fmtNum(avg)} min` : ''}</small></div>` : '',
        canc !== null ? `<div><b style="color:var(--bad)">${fmtNum(canc)}</b><small>annulliert</small></div>` : '',
        rwStat,
      ].join('');
      return;
    }
    // Ohne Flughafen-Sensoren: Logbuch des Tages.
    const lg = this._log;
    e.thd.textContent = 'Heute über uns';
    e.tr.textContent = rw ? `Betriebsrichtung ${field.name}` : '';
    e.stats.innerHTML = [
      `<div><b>${fmtNum(lg ? lg.count : 0)}</b><small>Flugzeuge gesehen</small></div>`,
      this._lowOver(now) ? `<div><b>${esc(fmtAlt(this._lowOver(now).alt))}</b><small>tiefster · ${esc(this._lowOver(now).label)}</small></div>` : '',
      lg ? `<div><b>${fmtNum(Object.keys(lg.types || {}).length)}</b><small>Typen</small></div>` : '',
      rwStat,
    ].join('');
  }

  _radar(flights, home, radius, focus) {
    const W = 740;
    const H = 470;
    const cx = W / 2;
    const cy = H / 2;
    // Standard: Kreis über die ganze Breite ziehen (oben und unten angeschnitten), radar_fit: circle zeigt den ganzen Kreis.
    const fitCircle = this._config.radar_fit === 'circle';
    const R = fitCircle ? 219 : 345;
    const k = R / radius;
    const M = 8;
    const step = radius / 3;
    const ringKm = [1, 2, 3].map((i) => Math.round(step * i * 10) / 10);
    const pt = (p) => {
      const o = offsetKm(home, p);
      return [cx + o.x * k, cy + o.y * k];
    };
    const inView = (x, y) => x >= M && x <= W - M && y >= M && y <= H - M;
    const boxes = [];
    const hits = (b) => b.x < M || b.y < M || b.x + b.w > W - M || b.y + b.h > H - M || boxes.some((o) => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y);
    const take = (b) => (boxes.push(b), b);
    const textW = (s, px) => String(s).length * px;

    const isSel = (f) => !!(focus && f.key === focus.key);
    let out = `<defs><clipPath id="rclip"><rect x="0" y="0" width="${W}" height="${H}"/></clipPath></defs><g clip-path="url(#rclip)">`;
    out += `<line class="axis" x1="${cx}" y1="${M}" x2="${cx}" y2="${H - M}"/><line class="axis" x1="${cx - R}" y1="${cy}" x2="${cx + R}" y2="${cy}"/>`;
    out += ringKm.map((km, i) => `<circle class="ring" cx="${cx}" cy="${cy}" r="${(R * (i + 1)) / 3}"/>`).join('');
    out += '</g>';
    // Ring-Beschriftung auf der Ost-Achse, dort ist sie immer sichtbar
    out += ringKm.map((km, i) => {
      const x = cx + (R * (i + 1)) / 3 - 4;
      take({ x: x - 40, y: cy - 17, w: 40, h: 13 });
      return `<text class="rl" x="${x}" y="${cy - 6}" text-anchor="end">${fmtNum(km, km % 1 ? 1 : 0)} km</text>`;
    }).join('');
    out += `<text class="cp" x="${cx + 8}" y="${M + 12}">N</text><text class="cp" x="${cx + 8}" y="${H - M - 2}">S</text><text class="cp" x="${Math.min(cx + R + 6, W - M - 10)}" y="${cy + 16}">O</text><text class="cp" x="${Math.max(cx - R - 14, M + 2)}" y="${cy + 16}">W</text>`;
    take({ x: 0, y: H - 22, w: 250, h: 22 });
    // Himmelsrichtungen freihalten
    take({ x: cx + 4, y: M, w: 14, h: 16 });
    take({ x: cx + 4, y: H - M - 14, w: 14, h: 14 }); // Platz für „Umkreis … · aktualisiert …“ unten links
    // Zuhause und Flugzeug-Symbole zuerst als belegt merken, damit keine Schrift darüber liegt
    take({ x: cx - 4, y: cy - 4, w: 8, h: 8 });
    // Flugzeuge am Boden eines Platzes nicht einzeln zeichnen, sondern als Zahl am Platz (das ausgewählte bleibt sichtbar)
    const parked = new Map();
    const nearField = (f) => this._fields.find((fd) => distKm(fd, f) <= 3);
    const shown = flights.filter((f) => {
      if (f.km > radius * 1.02) return false;
      if (!f.ground || isSel(f)) return true;
      const fd = nearField(f);
      if (!fd) return true;
      parked.set(fd.name, (parked.get(fd.name) || 0) + 1);
      return false;
    }).slice(0, 25);
    const pos = new Map(shown.map((f) => [f.key, pt(f)]));
    const ms = this._config.markers === 'silhouettes' ? 9 : 7;
    for (const [x, y] of pos.values()) if (inView(x, y)) take({ x: x - ms, y: y - ms, w: 2 * ms, h: 2 * ms });
    // Flugplätze mit Bahnen; Name unten, oben, rechts oder links – wo Platz ist
    let afOut = '';
    for (const f of this._fields) {
      if (!f.radar) continue;
      const [x, y] = pt(f);
      if (!inView(x, y)) continue;
      const rws = [...new Set(f.runways.map((r) => r % 180))];
      const lines = rws.length
        ? rws.map((r, i) => {
            const len = 13;
            const dx = Math.sin((r * Math.PI) / 180) * len;
            const dy = -Math.cos((r * Math.PI) / 180) * len;
            const off = i * 6;
            return `<line x1="${(x - dx + off).toFixed(1)}" y1="${(y - dy).toFixed(1)}" x2="${(x + dx + off).toFixed(1)}" y2="${(y + dy).toFixed(1)}"/>`;
          }).join('')
        : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5"/><path class="hh" d="M${(x - 2).toFixed(1)} ${(y - 2.6).toFixed(1)}v5.2M${(x + 2).toFixed(1)} ${(y - 2.6).toFixed(1)}v5.2M${(x - 2).toFixed(1)} ${y.toFixed(1)}h4"/>`;
      const pad = !rws.length;
      take(pad ? { x: x - 7, y: y - 7, w: 14, h: 14 } : { x: x - 14, y: y - 14, w: 28 + (rws.length > 1 ? 6 : 0), h: 28 });
      const n = parked.get(f.name);
      // Landeplätze ohne Bahn (Heliports) nur mit Namen, wenn angetippt oder jemand dort steht
      if (pad && !n && this._selField !== f.name) {
        afOut += `<g class="af pad" data-field="${esc(f.name)}"><circle class="hit" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="14"/>${lines}</g>`;
        continue;
      }
      const name = n ? `${f.name} · ${n} am Boden` : f.name;
      const w = textW(name, 6.6);
      const spots = [
        [x - w / 2, y + 16, 'middle', x, y + 26],
        [x - w / 2, y - 29, 'middle', x, y - 19],
        [x + 18, y - 6, 'start', x + 18, y + 4],
        [x - 18 - w, y - 6, 'end', x - 18, y + 4],
      ];
      let lab = '';
      for (const [bx, by, a, tx, ty] of spots) {
        const b = { x: bx, y: by, w, h: 13 };
        if (!hits(b)) {
          take(b);
          lab = `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="${a}">${esc(name)}</text>`;
          break;
        }
      }
      afOut += `<g class="af${this._selField === f.name ? ' on' : ''}" data-field="${esc(f.name)}"><circle class="hit" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="20"/>${lines}${lab}</g>`;
    }
    out += afOut;
    out += `<circle class="home" cx="${cx}" cy="${cy}" r="2.5"/>`;

    const cat = (f) => {
      if (f.special) return { emergency: 'em', police: 'pol', rescue: 'res', adac: 'adac', military: 'mil' }[f.special.kind] || 'sp';
      return isLow(f, this._config.low) || f.approach ? 'sp' : f.shape === 'drone' ? 'drone' : f.cargo ? 'cargo' : '';
    };
    // Spuren
    const order = [...shown].sort((a, b) => isSel(a) - isSel(b));
    for (const f of order) {
      const tr = (f.trail.length >= 2 ? f.trail : this._trails.get(f.key) || []).slice(-TRAIL_POINTS);
      if (tr.length < 2) continue;
      const pts = tr.map((p) => pt({ lat: p[0], lon: p[1] }));
      const [fx, fy] = pos.get(f.key);
      out += `<polyline class="trail ${cat(f)}${isSel(f) ? ' sel' : ''}" clip-path="url(#rclip)" points="${[...pts, [fx, fy]].map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')}"/>`;
    }
    // Kommt auf uns zu: gestrichelte Linie bis zum nächsten Punkt am Zuhause
    for (const f of order) {
      if (!f.approach) continue;
      const [fx, fy] = pos.get(f.key);
      out += `<line class="aim" x1="${fx.toFixed(1)}" y1="${fy.toFixed(1)}" x2="${(cx + f.approach.x * k).toFixed(1)}" y2="${(cy + f.approach.y * k).toFixed(1)}"/>`;
    }
    // Beschriftungen: ausgewähltes, Notfall, Sonderflüge, dann die nächsten – jede nur dort, wo sie nichts verdeckt
    const prio = (f) => (isSel(f) ? 0 : cat(f) === 'em' ? 1 : f.special || f.approach ? 2 : 3);
    const want = [...shown].filter((f, i) => i < 10 || f.special || f.approach || isSel(f)).sort((a, b) => prio(a) - prio(b) || a.km - b.km);
    const labels = new Map();
    for (const f of want) {
      let [x, y] = pos.get(f.key);
      const edge = !inView(x, y);
      if (edge) [x, y] = [Math.min(Math.max(x, M + 10), W - M - 10), Math.min(Math.max(y, M + 10), H - M - 10)];
      const dest = f.to.iata || f.to.icao || '';
      const sub = `${edge ? `${fmtKm(f.km)} ${compass(bearing(home, f), true)} · ` : ''}${f.ground ? 'am Boden' : `${fmtAlt(f.altM)}${trend(f) !== '–' ? ` ${trend(f)}` : ''}${dest ? ` · ${dest}` : ''}`}`;
      const w = Math.max(textW(f.label, 7.8), textW(sub, 6.5));
      const h = 30;
      const g = isSel(f) ? 19 : this._config.markers === 'silhouettes' ? 13 : 10;
      const spots = [
        [x + g, y - 18, 'start'],
        [x - g - w, y - 18, 'end'],
        [x + g, y - 34, 'start'],
        [x + g, y - 2, 'start'],
        [x - g - w, y - 34, 'end'],
        [x - g - w, y - 2, 'end'],
        [x - w / 2, y + 12, 'middle'],
        [x - w / 2, y - 12 - h, 'middle'],
      ];
      let spot = spots.find(([bx, by]) => !hits({ x: bx, y: by, w, h }));
      if (!spot && prio(f) <= 1) {
        // Ausgewähltes/Notfall immer beschriften: im Bild bleiben und so wenig wie möglich verdecken
        const cost = ([bx, by]) => {
          const b = { x: bx, y: by, w, h };
          const out = b.x < M || b.y < M || b.x + b.w > W - M || b.y + b.h > H - M ? 100 : 0;
          return out + boxes.filter((o) => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y).length;
        };
        spot = [...spots].sort((a, b2) => cost(a) - cost(b2))[0];
      }
      if (!spot) continue;
      const [bx, by, a] = spot;
      take({ x: bx, y: by, w, h });
      const tx = a === 'start' ? bx : a === 'end' ? bx + w : bx + w / 2;
      labels.set(f.key, `<text class="lab" x="${tx.toFixed(1)}" y="${(by + 12).toFixed(1)}" text-anchor="${a}">${esc(f.label)}</text><text class="lab2" x="${tx.toFixed(1)}" y="${(by + 27).toFixed(1)}" text-anchor="${a}">${esc(sub)}</text>`);
    }
    // Flugzeuge (das ausgewählte zuletzt, damit es oben liegt); außerhalb der Fläche als Pfeil am Rand
    for (const f of order) {
      let [x, y] = pos.get(f.key);
      const c = cat(f);
      const sel = isSel(f);
      const cls = `ac ${c}${sel ? ' sel' : ''}${f.ground ? ' gnd' : ''}`;
      let body;
      if (inView(x, y)) {
        const simple = this._config.markers !== 'silhouettes';
        const set = this._config.markers === 'triangles' ? MARKER_TRI : MARKER;
        const s = simple ? (sel ? 1.25 : 1) : (SIZE[f.shape] || 1) * (sel ? 0.85 : 0.7) * (f.shape === 'heli' ? 1.3 : f.shape === 'light' || f.shape === 'glider' ? 1.15 : 1);
        const shape = simple ? set[f.shape] || set.jet : shapeSvg(f.shape, 'body');
        body = `${sel ? `<circle class="selring" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="15"/>` : ''}<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${Math.round(f.track || 0)}) scale(${s})">${shape}</g>`;
      } else {
        const ang = Math.atan2(y - cy, x - cx);
        [x, y] = [Math.min(Math.max(x, M + 10), W - M - 10), Math.min(Math.max(y, M + 10), H - M - 10)];
        body = `${sel ? `<circle class="selring" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="13"/>` : ''}<path class="body edge" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${((ang * 180) / Math.PI + 90).toFixed(0)})" d="M0 -8l7 11h-14z"/>`;
      }
      out += `<g class="${cls}" data-key="${esc(f.key)}"><circle class="hit" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="18"/>${body}${labels.get(f.key) || ''}</g>`;
    }
    if (!shown.length) out += `<text class="empty" x="${cx}" y="${cy + 40}" text-anchor="middle">Gerade ist der Himmel frei.</text>`;
    return out;
  }

  /** Ein Hinweis pro Zeile, der wichtigste: tief/anfliegend, Art, kreist, Stammgast. */
  _pill(f) {
    if (f.special && f.special.kind === 'emergency') return `<span class="pill bad">${esc(f.special.text)}</span>`;
    if (isLow(f, this._config.low)) return '<span class="pill warn">über uns</span>';
    if (f.approach) return '<span class="pill warn">auf uns zu</span>';
    if (f.special) return `<span class="pill ${KIND_PILL[f.special.kind] || 'warn'}">${esc(f.special.text)}${f.circling ? ' · kreist' : ''}</span>`;
    if (f.circling) return '<span class="pill warn">kreist</span>';
    const r = this._regular(f);
    return r ? `<span class="pill">${esc(r)}</span>` : '';
  }

  _nextCard(f, now) {
    const watch = this._fields.find((x) => x.watch);
    const field = watch ? this._fieldBox(watch, now) : '';
    if (!f) {
      return `<div class="hd"><h2>Am nächsten</h2></div><div class="none">Kein Flugzeug im Umkreis.<br>Sobald eins kommt, steht es hier.</div>${field}`;
    }
    const sel = this._sel && f.key === this._sel;
    const name = (a) => a.city || '';
    const code = (a) => a.iata || a.icao || '';
    const dep = f.dep ? new Date(f.dep * 1000) : null;
    const late = f.dep && f.depPlan ? Math.round((f.dep - f.depPlan) / 60) : 0;
    const arr = f.arr ? new Date(f.arr * 1000) : null;
    const hasRoute = code(f.from) || code(f.to);
    const span = f.dep && f.arr && f.arr > f.dep ? Math.min(1, Math.max(0, (now.getTime() / 1000 - f.dep) / (f.arr - f.dep))) : 0.15;
    const photo = f.photo && this._config.photos !== false
      ? `<img src="${esc(f.photo)}" alt="" referrerpolicy="no-referrer"><span class="tag">Foto: Flightradar24</span>`
      : `<svg viewBox="-16 -16 32 32">${shapeSvg(f.shape, 'body')}</svg>`;
    return `<div class="hd"><h2>${sel ? 'Ausgewählt' : f.ground ? 'Am Boden' : 'Am nächsten'}</h2><span class="r"><span class="pill acc num">${esc(fmtKm(f.km))}</span></span></div>
      <div class="top"><div class="photo${this._zoom ? ' big' : ''}" data-zoom="1">${photo}${f.photo && this._config.photos !== false ? `<span class="zm">${this._zoom ? '×' : '⤢'}</span>` : ''}</div>
        <div class="who"><b>${esc(f.label)}</b><span class="mu">${esc([f.airline || (/^D-[EMK0-9]/.test(f.reg) ? 'Privat' : ''), f.model || f.code].filter(Boolean).join(' · '))}</span><span class="mu">${esc(f.reg && f.reg !== f.label ? f.reg : '')}</span>${f.special ? `<span class="pill ${KIND_PILL[f.special.kind] || 'warn'}">${esc(f.special.text)}</span>` : ''}</div></div>
      ${hasRoute
        ? `<div class="route"><div class="ap"><b>${esc(code(f.from) || '–')}</b><small>${esc([name(f.from), dep ? clock(dep) : ''].filter(Boolean).join(' · '))}</small></div><div class="ln"><i style="left:${Math.round(span * 100)}%">${svg(PLANE)}</i></div><div class="ap"><b>${esc(code(f.to) || '–')}</b><small>${esc([name(f.to), arr ? `an ${clock(arr)}` : ''].filter(Boolean).join(' · '))}</small></div></div>`
        : `<div class="route"><div class="ap solo"><b>${esc(routeText(f, this._fieldIndex()) || 'Ohne Flugplan')}</b><small>${esc(f.ground ? 'am Boden' : 'Privat- oder Sonderflug')}</small></div></div>`}
      <div class="kv num">
        <div><small>Höhe</small><b>${f.ground ? 'Boden' : `${esc(fmtAlt(f.altM).replace(' m', ''))}<em>m ${trend(f)}</em>`}</b></div>
        <div><small>Tempo</small><b>${f.kmh === null ? '–' : `${fmtNum(f.kmh)}<em>km/h</em>`}</b></div>
        <div><small>${f.vs === null || Math.abs(f.vs) < 1 ? 'Steigrate' : f.vs < 0 ? 'Sinkt' : 'Steigt'}</small><b>${f.vs === null ? '–' : `${f.vs > 0 ? '+' : ''}${fmtNum(f.vs, Math.abs(f.vs) < 10 ? 1 : 0)}<em>m/s</em>`}</b></div>
        ${dep ? `<div><small>Abflug</small><b>${clock(dep)}${late >= 5 ? `<em>+${late} min</em>` : ''}</b></div>` : `<div><small>Kurs</small><b>${f.track === null ? '–' : `${Math.round(f.track)}°`}</b></div>`}
      </div>${this._overBox(now)}${field}`;
  }

  /** Tiefster Überflug heute (aus „Heute über uns“), sonst null. */
  _lowOver(now) {
    const ev = this._over && this._over.day === dayKey(now) ? this._over.events : [];
    return ev.reduce((m, x) => (x.alt !== null && (!m || x.alt < m.alt) ? x : m), null);
  }

  /** „Heute über uns“: die letzten Überflüge mit Uhrzeit, Höhe und Art. */
  _overBox(now) {
    const today = this._over && this._over.day === dayKey(now);
    const ov = today ? this._over.events : [];
    const pill = (x) => (x.kind && KIND_PILL[x.kind] ? `<span class="pill ${KIND_PILL[x.kind]}">${esc({ police: 'Polizei', rescue: 'Rettung', adac: 'ADAC', military: 'Militär', emergency: 'Notfall' }[x.kind] || 'Sonderflug')}</span>` : '');
    const rows = ov.slice(0, 4).map((x) => `<div class="ovr num"><span class="t">${clock(new Date(x.t))}</span><span class="d">${esc(x.label)} <span class="mu">${esc(x.type)}</span></span>${pill(x)}<span class="a">${esc(fmtAlt(x.alt))}</span></div>`).join('');
    // Freie Zeilen mit den knappsten Vorbeiflügen des Tages füllen
    const over = new Set(ov.map((x) => x.label));
    const close = (today ? this._over.close || [] : []).filter((x) => !over.has(x.label)).slice(0, Math.max(0, 5 - Math.min(ov.length, 4)));
    const near = close.length ? `<div class="sub2">Am nächsten dran</div>${close.map((x) => `<div class="ovr num"><span class="t">${clock(new Date(x.t))}</span><span class="d">${esc(x.label)} <span class="mu">${esc(x.type)}</span></span>${pill(x)}<span class="a w">${esc(fmtKm(x.km))} · ${esc(fmtAlt(x.alt))}</span></div>`).join('')}` : '';
    return `<div class="obox"><div class="hd"><h2>Heute über uns</h2><span class="r num"><b>${ov.length}</b> ${ov.length === 1 ? 'Überflug' : 'Überflüge'}</span></div>${rows || '<div class="mu">Heute ist noch nichts direkt über uns geflogen.</div>'}${near}</div>`;
  }

  /** Album in Home Assistant sichern (je Benutzer, übersteht Browser-Resets), höchstens jede Minute. */
  _syncAlbum() {
    const h = this._hass;
    if (!h || !h.callWS || this._config.album_storage === 'browser') return;
    const month = (this._album && this._album.month) || monthKey(new Date());
    if (!this._albumLoaded) {
      this._albumLoaded = true;
      Promise.all([
        h.callWS({ type: 'frontend/get_user_data', key: ALBUM_KEY }),
        h.callWS({ type: 'frontend/get_user_data', key: `${ALBUM_KEY}.${month}` }),
      ])
        .then(([sum, log]) => {
          const stored = sum && sum.value ? { ...sum.value, month, log: (log && log.value) || [] } : null;
          this._album = mergeAlbum(this._album, stored);
          this._albumDirty = true;
          this._queue();
        })
        .catch(() => {});
      return;
    }
    // Höchstens alle 5 Minuten schreiben: Übersicht und der Verlauf des laufenden Monats getrennt
    if (!this._albumDirty || Date.now() - (this._albumSaved || 0) < 300000) return;
    this._albumDirty = false;
    this._albumSaved = Date.now();
    const { seen, log, ...sum } = this._album || {};
    h.callWS({ type: 'frontend/set_user_data', key: ALBUM_KEY, value: sum }).catch(() => (this._albumDirty = true));
    this._saveMonth(month, log || []);
  }

  /** Verlauf eines Monats in Home Assistant ablegen (eigener Schlüssel je Monat, z. B. ha-flights-card.album.2026-12). */
  _saveMonth(month, log) {
    const h = this._hass;
    if (!h || !h.callWS || this._config.album_storage === 'browser') return;
    h.callWS({ type: 'frontend/set_user_data', key: `${ALBUM_KEY}.${month}`, value: log }).catch(() => (this._albumDirty = true));
  }

  /** Sammelalbum: Zahlen, neueste Funde, seltene Gäste. */
  _albumView(now) {
    const al = this._album || {};
    const groups = [['calls', 'Rufzeichen'], ['types', 'Typen'], ['ops', 'Airlines'], ['fields', 'Flugplätze']];
    const all = groups.flatMap(([g, gname]) => Object.entries(al[g] || {}).map(([k, x]) => ({ g, gname, k, ...x })));
    if (!all.length) return '<div class="nolist">Das Album ist noch leer. Jeder neue Typ, jede Airline und jedes besondere Rufzeichen im Umkreis kommt hier hinein.</div>';
    const today = dayKey(now);
    const stats = `<div class="alst num">${groups.map(([g, gname]) => `<div><b>${Object.keys(al[g] || {}).length}</b><small>${gname}</small></div>`).join('')}</div>`;
    const recent = [...all].sort((a, b) => b.first - a.first).slice(0, 5);
    const date = (t) => new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' });
    const rows = recent.map((x) => `<div class="log num"><span class="t">${date(x.first)}</span><span class="d">${esc(x.k)} <span class="mu">${esc(x.name || '')}</span></span>${dayKey(new Date(x.first)) === today ? '<span class="pill acc">neu</span>' : ''}<span class="mu">${x.count}×</span></div>`).join('');
    return `${stats}${rows}`;
  }

  /** Angetippter Flugplatz: Betriebsrichtung, am Boden, in der Platzrunde, heute. */
  _fieldCard(fd, flights, now) {
    const a = this._config.airport;
    const isAirport = a && ((a.icao && fd.icao === String(a.icao).toUpperCase()) || a.name === fd.name);
    const wind = isAirport ? this._num(a.wind_direction) : null;
    const rw = runwayInUse(fd, flights, wind);
    const gnd = flights.filter((f) => f.ground && distKm(fd, f) <= 3);
    const air = flights.filter((f) => !f.ground && distKm(fd, f) <= fd.radius && f.altM !== null && f.altM <= fd.ceiling + 300);
    const lg = this._flog[fd.name] && this._flog[fd.name].day === dayKey(now) ? this._flog[fd.name] : null;
    const home = this._home();
    const km = home ? distKm(home, fd) : null;
    const row = (f, st) => `<div class="ovr num" data-key="${esc(f.key)}"><span class="d">${esc(f.label)} <span class="mu">${esc([f.airline, f.model || f.code].filter(Boolean).join(' · '))}</span></span><span class="a w">${esc(st)}</span></div>`;
    const rows = [...air.map((f) => row(f, `${fmtAlt(f.altM)} ${trend(f)}`)), ...gnd.map((f) => row(f, 'am Boden'))].slice(0, 7).join('');
    return `<div class="hd"><h2>Flugplatz</h2><span class="r">${km !== null ? `<span class="pill acc num">${esc(fmtKm(km))}</span>` : ''}</span></div>
      <div class="who"><b>${esc(fd.name)}</b><span class="mu">${esc([fd.icao, fd.iata].filter(Boolean).join(' · '))}</span></div>
      <div class="route"><div class="ap solo"><b>${rw ? `Bahn ${esc(rw.name)}` : fd.runways.length ? 'Betriebsrichtung offen' : 'Keine Bahn hinterlegt'}</b><small>${esc(rw ? `Anflug aus ${compass(rw.heading + 180, true)} · Start nach ${compass(rw.heading, true)} · laut ${rw.how}` : 'Noch kein Verkehr am Platz')}</small></div></div>
      <div class="kv num">
        <div><small>Am Boden</small><b>${gnd.length}</b></div>
        <div><small>In der Luft</small><b>${air.length}</b></div>
        ${lg || !isAirport
          ? `<div><small>Starts heute</small><b>${lg ? lg.starts : '–'}</b></div><div><small>Landungen</small><b>${lg ? lg.landings : '–'}</b></div>`
          : `<div><small>Abflüge heute</small><b>${[this._num(a.on_time), this._num(a.delayed), this._num(a.canceled)].reduce((x, y) => x + (y || 0), 0) || '–'}</b></div><div><small>Verspätet</small><b>${this._num(a.delayed) ?? '–'}</b></div>`}
      </div>
      <div class="obox"><div class="hd"><h2>Am Platz</h2></div>${rows || '<div class="mu">Gerade ist hier niemand unterwegs.</div>'}</div>`;
  }

  _fieldBox(field, now) {
    const lg = this._flog[field.name];
    const flights = enrich(merge(this._config.sources.map((s) => flightsFromState(this._hass.states[s.entity], s.entity))), field, {});
    const here = flights.filter((f) => atField(f, field));
    const air = here.filter((f) => !f.ground).slice(0, 2);
    const inAir = new Set(air.map((f) => f.reg || f.label));
    const last = lg && lg.events ? lg.events.filter((x) => !inAir.has(x.label)).slice(0, Math.max(0, 2 - air.length)) : [];
    const lastStart = lg && lg.events ? lg.events.find((x) => x.kind === 'start') : null;
    const chips = [
      ...air.map((f) => `<span class="pill acc">${esc([f.reg || f.label, this._regular(f) || f.model || f.code, f.altM !== null && f.altM < 150 ? 'startet' : 'in der Luft'].filter(Boolean).join(' · '))}</span>`),
      ...last.map((x) => `<span class="pill">${esc([x.label, x.type, `${x.kind === 'start' ? 'gestartet' : 'gelandet'} ${clock(new Date(x.t))}`].filter(Boolean).join(' · '))}</span>`),
    ];
    return `<div class="ga"><div class="hd"><h2>Flugplatz ${esc(field.name)}</h2><span class="r num">${lastStart ? `letzter Start <b>${clock(new Date(lastStart.t))}</b> · ` : ''}heute <b>${lg ? lg.starts : 0}</b> Starts</span></div>
      <div class="rw num">${chips.length ? chips.join('') : '<span class="mu">Gerade ruhig am Platz.</span>'}</div></div>`;
  }

  _renderBoard(now) {
    const e = this._el;
    const a = this._config.airport;
    if (this._tab === 'album') {
      if (e.br) e.br.innerHTML = '';
      e.board.innerHTML = this._albumView(now);
      return;
    }
    if (a && (a.departures || a.arrivals) && this._tab !== 'log') {
      const st = this._hass.states[this._tab === 'departures' ? a.departures : a.arrivals];
      const dep = this._tab === 'departures';
      const home = this._home();
      const path = pathOver(this._airField, home, this._rw, this._tab, this._config.route_forecast);
      const rows = boardRows(st, this._tab, now, path ? 5 : 6);
      // Vorhersage je Flug: gelernt aus den Live-Flügen (Ziel/Herkunft führte meist über uns) oder aus der Betriebsrichtung
      const mark = (r) => {
        if (r.done || r.tone === 'bad') return '';
        const learned = learnedOver(this._routes, this._tab, r.code);
        if (learned) return '<span class="ov" title="flog meist über uns">über uns</span>';
        if (path && path.level === 'over') return '<span class="ov">über uns</span>';
        if (path) return '<span class="ov near">nah</span>';
        return '';
      };
      const learnedAny = rows.some((r) => !r.done && learnedOver(this._routes, this._tab, r.code));
      const hint = path && this._rw
        ? `<div class="hint"><b>Bahn ${esc(this._rw.name)}:</b> ${dep ? 'Starts' : 'Landungen'} fliegen ${path.level === 'over' ? 'direkt über uns' : `nah an uns vorbei (${fmtKm(path.lateral)} daneben)`}, etwa ${fmtKm(path.km)} ${dep ? 'nach dem Abheben' : 'vor dem Aufsetzen'}</div>`
        : this._rw ? `<div class="hint mu">Bahn ${esc(this._rw.name)}: ${dep ? 'Steigflug' : 'Endanflug'} geht nicht über uns${learnedAny ? ' · markierte kamen bisher meist über uns' : ''}</div>` : '';
      e.board.innerHTML = rows.length
        ? hint + rows.map((r) => `<div class="dep num${r.done ? ' done' : ''}"><span class="t">${esc(r.time)}</span><span class="f">${esc(r.flight)}</span><span class="d">${esc(r.place)}${mark(r)}</span><span class="pill ${r.tone}">${esc(r.word)}</span><span class="g">${esc(r.gate)}</span></div>`).join('')
        : '<div class="nolist">Keine Flüge in der Tafel. Ist in der Integration ein Flughafen eingetragen („Airport track“)?</div>';
      return;
    }
    const watch = this._fields.find((f) => f.watch);
    const lg = watch ? this._flog[watch.name] : null;
    if (e.br) e.br.innerHTML = lg ? `<b>${lg.starts}</b> Starts · <b>${lg.landings}</b> Landungen` : '';
    const ev = (lg && lg.events) || [];
    e.board.innerHTML = ev.length
      ? ev.slice(0, 6).map((x) => `<div class="log num"><span class="t">${clock(new Date(x.t))}</span><span class="d">${esc(x.label)} <span class="mu">${esc(x.type)}</span></span><span class="pill ${x.kind === 'start' ? 'acc' : ''}">${x.kind === 'start' ? 'Start' : 'Landung'}</span></div>`).join('')
      : `<div class="nolist">${watch ? 'Heute noch keine Starts oder Landungen gesehen.' : 'Mit einem Flugplatz und watch: true führt die Karte hier ein Logbuch.'}</div>`;
  }

  static getStubConfig(hass) {
    const s = Object.keys((hass && hass.states) || {}).find((id) => /flightradar24.*current_in_area/.test(id));
    return { sources: [s || 'sensor.flightradar24_current_in_area'], radius_km: 15 };
  }
}

if (!customElements.get('ha-flights-card')) {
  customElements.define('ha-flights-card', HaFlightsCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: 'ha-flights-card',
    name: 'ha-flights-card',
    description: 'Flugzeuge live im Umkreis als Radar mit Liste, das nächste Flugzeug im Detail, Flugplatz-Logbuch und Abflug/Ankunft-Tafel.',
  });
  console.info(`%c ha-flights-card ${VERSION} `, 'background:#F2B544;color:#0F1418;border-radius:3px');
}

})();
