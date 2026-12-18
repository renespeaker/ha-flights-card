// Reine Rechenlogik der Flug-Karte: ohne DOM, ohne Home Assistant, damit sie sich testen lässt.

export const FT = 0.3048; // Fuß → Meter
export const KN = 1.852; // Knoten → km/h
const FPM = 0.00508; // Fuß pro Minute → m/s
const R = 6371; // Erdradius in km

const num = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const str = (v) => (v === null || v === undefined ? '' : String(v).trim());
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

// ---------- Geometrie ----------

/** Entfernung zweier Punkte {lat, lon} in km (Großkreis). */
export function distKm(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Richtung von a nach b in Grad (0 = Nord, 90 = Ost). */
export function bearing(a, b) {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

/** Punkt relativ zur Mitte in km: x nach Osten, y nach Süden (wie im SVG). */
export function offsetKm(center, p) {
  const d = distKm(center, p);
  const b = rad(bearing(center, p));
  return { x: d * Math.sin(b), y: -d * Math.cos(b) };
}

const WINDS = ['Norden', 'Nordosten', 'Osten', 'Südosten', 'Süden', 'Südwesten', 'Westen', 'Nordwesten'];
const WIND_SHORT = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];
/** Himmelsrichtung als Wort („Südosten“) oder kurz („SO“). */
export function compass(d, short = false) {
  const i = Math.round((((d % 360) + 360) % 360) / 45) % 8;
  return (short ? WIND_SHORT : WINDS)[i];
}

/** Kleinster Winkel zwischen zwei Richtungen (0–180). */
export function angleDiff(a, b) {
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
export function normalize(raw, source = '') {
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
export function merge(lists) {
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
export function flightsFromState(st, source) {
  if (!st || !st.attributes) return [];
  const a = st.attributes;
  const list = a.flights || a.aircraft || (a.features && Array.isArray(a.features) ? a.features : null) || [];
  return Array.isArray(list) ? list.map((r) => normalize(r, source)).filter(Boolean) : [];
}

// ---------- Was für ein Flugzeug? ----------

const HELI = /^(EC\d{2,3}|H1[2-7]\d|B(K|O)1\d{2}|AS\d{2,3}|A1(09|19|39|69)|AW\d{3}|R(22|44|66)|S(70|76|92)|UH\d+|CH\d+|NH90|TIGR|EH10|B(06|07|412|429|505)|H60|MI\d+)$/;
const PROP = /^(C42[15]|C340|C310|PA31|PA34|PA44|DA42|DA62|BE58|BE55|P68|AT[4-7]\d|DH8[A-D]|F50|SF34|D328|JS\d\d|C130|C30J|A400|E120|L410|P180|PC12|BE20|BE9L|B350|DHC6|SW4)$/;
// Kleinflugzeuge und Ultraleichte (ICAO-Typenkürzel). Grundstock: Renés Liste aus dem Flugradar, ergänzt.
export const LIGHT_TYPES = [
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
export const DRONE_TYPES = ['Q1', 'Q4', 'Q9', 'Q25', 'MQ1', 'MQ9', 'RQ4', 'RQ7', 'HRON', 'HERN', 'PRDT', 'REAP', 'LUNA', 'EUHK', 'UAV', 'DRON', 'UAS'];

/** Drohne? ADS-B-Kategorie B6 (UAV), Drohnen-Typ oder „drone/UAV/unbemannt“ in Kategorie, Modell oder Betreiber. */
export function isDrone(f) {
  if (/^B6$/i.test(f.category || '')) return true;
  if (DRONE_TYPES.includes((f.code || '').toUpperCase())) return true;
  return /dro(ne|hne)|\bUAV\b|\bUAS\b|unmanned|unbemannt|reaper|heron|global hawk/i.test([f.category, f.model, f.airline].filter(Boolean).join(' '));
}

export function silhouette(f) {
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
export const SPECIAL_CODES = {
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
export const MILITARY_HEX = [
  [0xae0000, 0xafffff], // USA
  [0x3ea000, 0x3ebfff], // Deutschland
  [0x3f4000, 0x3fbfff], // Deutschland
  [0x43c000, 0x43cfff], // Großbritannien
  [0x3aa000, 0x3affff], // Frankreich
  [0x3b7000, 0x3bffff], // Frankreich
];
export function militaryHex(hex) {
  const n = parseInt(hex, 16);
  return Number.isFinite(n) && hex.length === 6 && MILITARY_HEX.some(([a, b]) => n >= a && n <= b);
}
const KIND_TEXT = { police: 'Polizei', rescue: 'Rettung', adac: 'ADAC', military: 'Militär', other: 'Sonderflug' };

/** Codes vereinigen: eingebaut plus eigene (special_codes: { military: [...], police: [...], rescue: [...], adac: [...], other: [...] }). */
export function specialCodes(extra = {}) {
  const out = {};
  for (const k of ['police', 'rescue', 'adac', 'military', 'other']) {
    out[k] = [...new Set([...(SPECIAL_CODES[k] || []), ...((extra && extra[k]) || [])].map((s) => String(s).toUpperCase().replace(/\s/g, '')).filter(Boolean))];
  }
  return out;
}
const DEFAULT_CODES = specialCodes();

/** Besonderer Flug? Gibt { kind, text } zurück: emergency, adac, rescue, police, military, other – oder null. */
export function special(f, codes = DEFAULT_CODES) {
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
export const CARGO_CODES = [
  'DHK', 'BCS', 'DHX', 'DAE', 'EAT', 'DHL', // DHL (European Air Transport Leipzig, DHL Air UK …)
  'UPS', 'FDX', 'TAY', 'ABR', 'SWN', 'BOX', 'GEC', 'CLX', 'ICV', 'MPH', 'CKS', 'GTI', 'PAC', 'NCA', 'ABW', 'CLU',
  'AHK', 'CAO', 'CKK', 'CSS', 'SQC', 'KZR', 'TPA', 'NPT', 'RCF', 'MNB', 'BSC', 'LCO', 'QAC', 'ETC', 'CHG', 'JOS',
  'SRR', 'SRN', 'SAR', 'CGF', // Star Air (UPS), SprintAir, Cargo Air – oft in Köln/Bonn
];

/** Frachtflug? Am Kürzel, am Airline-Namen oder an Frachter-Typen („767-300F“, „Freighter“). */
export function isCargo(f, extra = []) {
  const cs = (f.callsign || '').replace(/\s/g, '').toUpperCase();
  const op = (f.op || (/^[A-Z]{3}\d/.test(cs) ? cs.slice(0, 3) : '')).toUpperCase();
  if (op && (CARGO_CODES.includes(op) || extra.map((c) => String(c).toUpperCase()).includes(op))) return true;
  if (/cargo|fracht|freight|\bDHL\b|\bUPS\b|fedex|logistic|\bpost\b/i.test(f.airline || '')) return true;
  return /freighter|\d[0-9A-Z-]*F$/i.test((f.model || '').trim());
}

/** Gruppen für die Filter-Chips, in Anzeige-Reihenfolge. */
export const GROUPS = [
  ['line', 'Linie'],
  ['cargo', 'Cargo'],
  ['drone', 'Drohne'],
  ['private', 'Privat'],
  ['police', 'Polizei'],
  ['rescue', 'Rettung'],
  ['military', 'Militär'],
];

/** Gruppe eines (angereicherten) Flugs: Linie, Cargo, Drohne, Privat, Polizei, Rettung (mit ADAC) oder Militär. */
export function group(f) {
  if (f.cargo === undefined) f.cargo = isCargo(f);
  const k = f.special && f.special.kind;
  if (k === 'police' || k === 'military') return k;
  if (k === 'rescue' || k === 'adac') return 'rescue';
  if (f.shape === 'drone' || isDrone(f)) return 'drone';
  if (f.cargo) return 'cargo';
  return f.airline || f.number || /^[A-Z]{3}\d/.test(f.callsign || '') ? 'line' : 'private';
}

/** Ausgeblendet über die Chips? Notfälle (Squawk 7700/7600/7500) bleiben immer sichtbar. */
export function hiddenBy(f, hide) {
  return !!(hide && hide.size && !(f.special && f.special.kind === 'emergency') && hide.has(group(f)));
}

// ---------- Lage ----------

/** Flüge um einen Mittelpunkt anreichern: Entfernung, Lage, Silhouette, Sonderflug; nach Entfernung sortiert. */
export function enrich(flights, home, opt = {}) {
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
export function circling(trail, min = 300) {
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
export function isLow(f, low = {}) {
  const km = low.distance_km ?? 2;
  const m = low.altitude_m ?? 900;
  return !f.ground && f.altM !== null && f.altM <= m && f.km <= km;
}

/**
 * Kommt es auf uns zu? Aus Kurs und Tempo den nächsten Punkt der Flugbahn zum Zuhause schätzen.
 * Gibt { min, km, x, y } zurück (Minuten bis dahin, Abstand dort, Lage des Punkts in km wie offsetKm), sonst null.
 * Standard: innerhalb von 5 Minuten näher als 2 km und nicht höher als 3000 m.
 */
export function approach(f, opt = {}) {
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
export function trend(f) {
  if (f.vs === null || f.vs === undefined || Math.abs(f.vs) < 1) return '–';
  return f.vs > 0 ? '↑' : '↓';
}

/** Kopfzeile: Titel, Unterzeile und Stufe (normal, low, special, emergency). */
export function overview(flights, opt = {}) {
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
export function who(f) {
  if (f.airline && f.number) return `${f.airline} ${f.number}`;
  return [f.model || f.code, f.reg || f.label].filter(Boolean).join(' ');
}

/** Route als Text: „Köln/Bonn → Palma“, „nach Palma“, „aus Dublin“ oder leer. */
export function routeText(f, fields = {}) {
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
export function airfields(list) {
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
export function atField(f, field) {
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
export function runwayInUse(field, flights, windFrom) {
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
export function corridor(field, home, heading) {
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
export function pathOver(field, home, rw, kind, opt = {}) {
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
export function routeMemory(state, flights, airportCode, nearKm = 3) {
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
export function learnedOver(mem, kind, code) {
  const rec = mem && mem[kind === 'departures' ? 'dep' : 'arr'] && mem[kind === 'departures' ? 'dep' : 'arr'][String(code || '').toUpperCase()];
  if (!rec || rec.seen < 3) return null;
  const share = rec.near / rec.seen;
  return share >= 0.5 ? { share, seen: rec.seen } : null;
}

/**
 * Logbuch „Heute über uns“: jeder Flug, der näher als km am Zuhause und tiefer als maxM vorbeikam, einmal am Tag.
 * state: { day, keys: {key: true}, events: [{t, label, type, alt, km, kind}] } – neueste zuerst, höchstens 30.
 */
export function overLog(state, flights, now, opt = {}) {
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
export function album(state, flights, now, maxLog = 50000, fields = []) {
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
export function mergeAlbum(a, b) {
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
export function fieldLog(state, flights, field, now) {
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
export function dayLog(state, flights, now, near = 3) {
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
export function regulars(state, flights, field, now) {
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
export function isRegular(reg, state, known = {}, min = 3) {
  if (!reg) return null;
  if (known[reg]) return known[reg];
  const r = state && state[reg];
  return r && r.days.length >= min ? 'Stammgast' : null;
}

/** Monat als „2026-12“. */
export function monthKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function dayKey(d) {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

// ---------- Flughafen-Tafel ----------

/** Zeilen der Abflug- oder Ankunftstafel aus dem Attribut flights der FR24-Flughafensensoren. */
export function boardRows(st, kind, now, max = 6) {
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
export const fmtAlt = (m) => (m === null || m === undefined ? '–' : `${de(Math.round(m / 50) * 50)} m`);
export const fmtKm = (km) => (km === null || km === undefined ? '–' : `${de(km, km < 100 ? 1 : 0)} km`);
export const fmtKmh = (v) => (v === null || v === undefined ? '–' : `${de(v)} km/h`);
export const clock = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
export const fmtNum = de;
