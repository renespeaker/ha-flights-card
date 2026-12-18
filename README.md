# Flug-Karte fürs Wall Panel

Eine Seite für Home Assistant, die zeigt, was gerade über dem Haus fliegt, gebaut für ein Wall Panel (1280 × 1024, quer). Eine einzige Karte füllt die ganze Ansicht.

![Vorschau mit Beispieldaten, hell](docs/vorschau.png)

![Vorschau mit Beispieldaten, dunkel](docs/vorschau-dunkel.png)

*Vorschau mit ausgedachten Beispieldaten: Standort, Flughafen „Musterstadt“ und Flugplatz „Musterfeld“ sind erfunden.*

Die Karte hat dasselbe Aussehen wie die anderen Wall-Panel-Karten (`ha-cam-card`, `ha-weather-card`, `ha-traffic-card` …): gleiche Kopfzeile, Farben, Schrift und Kartenecken, hell und dunkel, siehe [docs/design-system.md](docs/design-system.md).

## Was die Karte zeigt

- **Kopfzeile:** „5 Flugzeuge in der Nähe“ mit dem nächsten Flugzeug darunter. Kommt eins tief und nah vorbei, steht dort „Tief über uns: …“. Sonderflüge (Rettung, Polizei, Militär, erkannt an der ICAO-Kennung des Betreibers wie GAF, BPO oder CHX) und Notfall-Squawks (7500, 7600, 7700) gehen vor. Rechts die Tageswerte des Flughafens und die **Betriebsrichtung**: aus dem Verkehr nahe der Bahn erkannt, sonst aus dem Wind abgeleitet („Landungen aus Südosten“).
- **Live-Radar** mit einstellbarem Radius, Ringen, Flugplätzen samt Bahnen und Flugspuren. Jedes Flugzeug erscheint als Silhouette seiner Art (Jet, Turboprop, Kleinflugzeug, Segelflugzeug, Hubschrauber) und zeigt in Flugrichtung.
- **Am nächsten:** Foto, Airline, Typ, Kennzeichen, Route mit Fortschritt, Höhe, Tempo, Steigrate. Ein Flugzeug im Radar oder in der Liste antippen, um es hier zu zeigen.
- **Flugplatz beobachten:** Für einen Flugplatz mit `watch: true` (z. B. einen Sportflugplatz in der Nähe) zeigt die Karte, wer gerade in der Platzrunde ist, und führt ein Logbuch mit Starts und Landungen des Tages.
- **Im Umkreis:** alle Flugzeuge nach Entfernung, dazu wie viele heute insgesamt vorbeikamen und der tiefste Überflug.
- **Abflug- und Ankunftstafel** des Flughafens mit Verspätungen und Gate. Ohne Flughafen steht dort das Logbuch des Flugplatzes.

Das Logbuch merkt sich das Panel selbst (im Browser-Speicher), es beginnt jeden Tag neu. Außerdem lernt die Karte die **Stammgäste** eines beobachteten Flugplatzes: Eine Maschine, die an mindestens drei verschiedenen Tagen dort unterwegs war, ist als „Stammgast“ markiert.

Kleinflugzeuge und Ultraleichte erkennt die Karte am ICAO-Typenkürzel (FK9, C42, WT9, Savage, Bristell …, Liste in `src/logic.js`) oder am Kennzeichen (D-E…, D-M…).

## Datenquellen

- **[Flightradar24-Integration](https://github.com/AlexandrErohin/home-assistant-flightradar24)** (HACS): liefert die Flugzeuge im Umkreis (`sensor.flightradar24_current_in_area`), ohne eigene Antenne. Für die Tafel in der Integration unter „Airport track“ einen Flughafen eintragen. Damit auch tiefe Platzrunden ankommen, die Mindesthöhe in der Integration auf dem Standard lassen.
- **Eigener ADS-B-Empfänger (später):** Die Karte versteht auch Sensoren, deren Attribut `aircraft` Flugzeuge im readsb/tar1090-Format enthält (`hex`, `flight`, `r`, `t`, `alt_baro`, `gs`, `track` …), oder GeoJSON-`features`. Mehrere Quellen werden zusammengeführt; dieselbe Maschine erscheint nur einmal.

Flightradar24 sieht nur Flugzeuge, die ADS-B senden oder per Mehrfach-Empfang geortet werden. Segelflugzeuge und Ultraleichte, die nur FLARM haben, fehlen dort oft.

## Einbau über HACS

1. HACS → Menü oben rechts → **Benutzerdefinierte Repositories**.
2. `https://github.com/renespeaker/ha-flights-card` eintragen, Typ **Dashboard**.
3. „ha-flights-card“ herunterladen und den Browser neu laden.

Ohne HACS: `dist/ha-flights-card.js` nach `/config/www/` kopieren und unter Einstellungen → Dashboards → Ressourcen als `/local/ha-flights-card.js` (JavaScript-Modul) eintragen.

## Ansicht anlegen

Die Karte braucht eine Ansicht vom Typ **Panel (eine Karte)**, ein vollständiges Beispiel steht in [examples/wandpanel.yaml](examples/wandpanel.yaml):

```yaml
type: panel
title: Flüge
path: fluege
icon: mdi:airplane
cards:
  - type: custom:ha-flights-card
    theme: light                 # light | dark | auto
    sources:
      - sensor.flightradar24_current_in_area
    radius_km: 15                # Radius des Radars
    # latitude/longitude: Standard ist der Standort aus Home Assistant
    airfields:
      - name: Musterstadt
        icao: EDXM
        latitude: 51.08
        longitude: 10.11
        runways: [140, 320]      # Kurse der Bahnen in Grad
      - name: Musterfeld
        icao: EDXX
        latitude: 50.98
        longitude: 10.08
        runways: [110, 290]
        watch: true              # Platzrunde und Logbuch zeigen
    airport:
      name: Musterstadt
      code: MUS
      icao: EDXM                 # verbindet die Tafel mit dem Flugplatz oben (Betriebsrichtung)
      departures: sensor.flightradar24_airport_departures
      arrivals: sensor.flightradar24_airport_arrivals
      on_time: sensor.flightradar24_departures_on_time
      delayed: sensor.flightradar24_departures_delayed
      canceled: sensor.flightradar24_departures_canceled
      delay_average: sensor.flightradar24_departures_delay_average
      wind_direction: sensor.flightradar24_airport_wind_direction
```

## Alle Einstellungen

| Schlüssel | Bedeutung | Standard |
|---|---|---|
| `sources` | Liste von Sensoren mit Flugzeugen (FR24, ADS-B) | – (Pflicht) |
| `radius_km` | Radius des Radars und der Liste | `15` |
| `radar_fit` | `width`: Radar über die ganze Breite (oben/unten angeschnitten, Flugzeuge dahinter als Pfeil am Rand); `circle`: ganzer Kreis | `width` |
| `markers` | `arrows`: schlichte Marker (Pfeilspitze = Jet, Dreieck = Propeller, Punkt = Kleinflieger/Segler, Rotorkreis mit Heck = Hubschrauber, Spitze zeigt den Kurs); `triangles`: wie `arrows`, Jets als einfache Dreiecke; `silhouettes`: Flugzeug-Umrisse | `arrows` |
| `hide` | Gruppen, die beim ersten Start ausgeblendet sind: `line`, `cargo`, `drone`, `private`, `police`, `rescue`, `military` (danach merkt sich die Karte die Chips) | – |
| `approach` | „Kommt auf uns zu“: `minutes` (5), `distance_km` (2), `altitude_m` (3000) | – |
| `latitude`, `longitude` | Mitte des Radars | Standort aus Home Assistant |
| `airfields` | Flugplätze: `name`, `icao`, `iata`, `latitude`, `longitude`, `runways`, `watch`, `radius_km` (Platzrunde, Standard 4), `ceiling_m` (Höhe der Platzrunde, Standard 900), `radar: false` (nur im Hintergrund mitzählen) | – |
| `airport` | Flughafen für Tafel und Tageswerte, siehe Beispiel | – |
| `known_aircraft` | Eigene Liste bekannter Maschinen, z. B. `[{ reg: D-MABC, name: Vereinsflieger }]`. Sie bekommen in Liste und Flugplatzfeld ihren Namen | – |
| `low` | Wann „Tief über uns“ gilt: `distance_km` (2), `altitude_m` (900) | – |
| `special_codes` | Eigene Kennungen besonderer Betreiber, z. B. `{ military: [ABC], police: [XYZ], rescue: [], other: [] }`. Drei Buchstaben = ICAO-Code vorne im Rufzeichen, längere Einträge = Rufzeichen-Wort | eingebaute Liste in `src/logic.js` |
| `photos` | Flugzeugfotos von Flightradar24 zeigen | `true` |
| `theme` | `light`, `dark` oder `auto` | `light` |
| `height` | Höhe der Karte | ganze Ansicht |

## Entwickeln

```sh
npm test                 # Rechenlogik prüfen
npm run build            # dist/ha-flights-card.js erzeugen
NODE_PATH=$(npm root -g) node test/preview.mjs   # Vorschaubilder mit Beispieldaten
```

## Farben und Chips

Über dem Radar sitzen Chips für **Linie, Cargo, Drohne, Privat, Polizei, Rettung und Militär** mit der Anzahl im Umkreis; ein Tipp blendet die Gruppe in Radar und Liste aus und wieder ein. Notfälle (Squawk 7700/7600/7500) bleiben immer sichtbar.

Farben je Art: Polizei blau, Rettung rot, ADAC gelb, Militär oliv, Cargo braun, Drohne magenta (nur große Drohnen mit Transponder, Hobby-Drohnen senden nichts), Notfall rot blinkend. Cargo erkennt die Karte an den Kürzeln von DHL, UPS, FedEx & Co., am Airline-Namen oder an Frachter-Typen; eigene Kürzel über `cargo_codes`. Das ausgewählte bzw. nächste Flugzeug bekommt einen gelben Ring statt einer gelben Füllung.

## Über dem Dach

Fliegt etwas tief über das Zuhause (`low`) oder zeigt sein Kurs innerhalb der nächsten Minuten direkt auf uns zu (`approach`), leuchtet der Kopf der Karte auf und nennt es: „Kommt auf uns zu: D-EMFT · in etwa 2 Minuten direkt über uns“. Im Radar zeigt eine gestrichelte Linie, wo es vorbeikommt.

## Flugplätze antippen

Ein Tipp auf einen Flugplatz im Radar zeigt rechts dessen Lage: Betriebsrichtung, Flugzeuge am Boden und in der Platzrunde, Starts und Landungen heute (beim Flughafen Abflüge und Verspätungen). Nach 30 Sekunden springt die Karte zurück.

## Heute über uns

Unter „Am nächsten“ führt die Karte ein Tageslogbuch aller Flüge, die direkt über das Zuhause kamen (Standard: näher als 1,5 km und unter 3000 m; einstellbar mit `over_log: { distance_km, altitude_m }`), mit Uhrzeit, Typ, Höhe und Art. Das Foto ist klein und wird per Tipp groß.

## Kommt der Flug über uns? (Abflug-/Ankunftstafel)

Die Tafel sagt für die Flüge deines Flughafens voraus, ob sie über euch fliegen:

- **Aus der Betriebsrichtung:** Liegt das Zuhause in der Verlängerung der Bahn, die gerade benutzt wird (Starts geradeaus voraus, Landungen auf dem Endanflug von hinten), steht oben z. B. „Bahn 14: Starts fliegen direkt über uns, etwa 6 km nach dem Abheben“ und jeder Flug bekommt „über uns“ oder „nah“.
- **Gelernt:** Die Karte merkt sich, welche Ziele und Herkünfte in den Live-Daten nah an euch vorbeigekommen sind (näher als 3 km). Ab drei Beobachtungen und wenn mindestens die Hälfte nah war, bekommt der Flug „über uns“, auch wenn er erst nach dem Steigflug zu euch abdreht. Dafür muss bei `airport` der `code` (IATA) eingetragen sein.

Einstellbar über `route_forecast: { max_km: 25, over_km: 1.5, near_km: 3 }`.

## Sammelalbum

Im Tab „Album“ sammelt die Karte alles, was sie je im Umkreis gesehen hat: Flugzeugtypen, Airlines, besondere Rufzeichen (JOKER, PIROL, CHRISTOPH …) und Besuche von deinen eingetragenen Flugplätzen (Start oder Ziel dort), jeweils mit Datum des ersten Funds und Anzahl.

Flugplätze, die nur im Hintergrund mitzählen sollen, bekommen `radar: false`: Sie erscheinen nicht im Radar, Flüge von dort heißen aber in Liste und Route beim Namen und landen im Album („Neu im Album: Besuch aus Musterfeld“). Neue Funde stehen ein paar Minuten lang im Kopf („Neu im Album: A400M“).

Gespeichert wird das Album in Home Assistant bei deinem Benutzer (`frontend/set_user_data`, Datei `.storage/frontend.user_data_…`). Es übersteht damit Browser-Resets, ist auf allen Geräten mit demselben Benutzer gleich und steckt in jedem normalen Home-Assistant-Backup. Mit `album_storage: browser` bleibt es nur im Browser.

Zusätzlich speichert das Album jede einzelne Sichtung mit Datum und Uhrzeit (Kennung, Typ, Airline bzw. Rufzeichen-Familie) – angezeigt wird diese Liste nicht. Der Verlauf liegt monatsweise unter eigenen Schlüsseln (`ha-flights-card.album.2026-12` …), bei rund 100 Flügen am Tag etwa 100 KB pro Monat; 10 MB reichen damit für mehrere Jahre. Die Karte schreibt höchstens alle fünf Minuten.
