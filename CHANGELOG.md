# Changelog

## 0.32.1 — 31 December 2026

- Pedestrian atlas version 2026-12-31 with improved data quality of the analysis and the district report. The data are still those of 15 September 2026.

## 0.32.0 — 30 December 2026

- Pedestrian atlas version 2026-12-30 with improved data quality. The data are still those of 15 September 2026.
- Shade on routes and on the map is calculated from the crowns of all trees and from surveyed heights of buildings.
- Improved data quality of surfaces, shade, heat and cold on the map, on routes, in the analysis and in the district report.
- The gradient on a route says up or down in walking direction on looping paths, too. The ground of the 3D map comes from the terrain model.

## 0.31.0 — 29 December 2026

- Pedestrian atlas version 2026-12-29 with improved data quality. The data are still those of 15 September 2026.
- Improved data quality: buildings for the shade on paths and routes, gradients on routes, hills of the 3D map.
- Improved data quality of gradients, shade, heat, cold and wind on the map, in the analysis and in the district report.
- Notice for long detours: a route for a profile that is much longer than the usual walk says so.
- "Good to know" is a list.

## 0.30.0 — 27 December 2026

- Pedestrian atlas version 2026-12-27 with improved data quality. The data are still those of 15 September 2026, and the app names both dates.
- Signal crossings: map, download, district report, overall ranking and the routes for blind people use the 2,031 crossings with traffic signals. Crossings without signals are no longer shown and do not change a route.
- A click on the logo starts the app afresh, on a phone "Neu beginnen" in the menu.

## 0.29.0 — 26 December 2026

- 3D: the houses are there after sunset, too. Tiles that fail to load are asked for again.
- The map opens with the whole city.
- Analysis: a tick limits the download to the length and the attributes of the filters.
- Analysis: places such as benches or lifts in the chosen area can be added to the map and to the download, one file per kind. The analysis starts without the places switched on before.
- "Stadt erkunden": show or hide all places at once, and a map without any theme.
- Improved data quality of crossings, kerbs, shelters and barriers.
- Tidier: title of the map menu, names of the profiles, links at the bottom. The project has a DOI.

## 0.28.2 — 26 December 2026

- Details for citing the project: ORCID, university and a longer description. Release archives leave out the pages with the postal address.
- The README states that AI tools helped with the code and the icons.

## 0.28.1 — 26 December 2026

- The links in "Über Sonnenpfad" open again.
- The route view always shows the shade, also from further away. The button to switch it off is only in "Stadt erkunden".

## 0.28.0 — 26 December 2026

- New pages in German and English: shady walks, routes by wheelchair, routes without stairs. They show figures from the district report and open the app with the matching setting.
- The legend of the map stands in the bottom left corner, next to the bar with the time.

## 0.27.0 — 26 December 2026

A new look for the whole app, the 3D city, a report on the districts, and tidied code. Routes are calculated as before.

- New design for computer, phone and admin page: one set of icons, a font that is easy to read (Atkinson Hyperlegible Next), more space, shorter texts in guide, "Über" and notices.
- New on the computer: the tab "Bezirke" compares the 23 districts in 20 topics. Close up and in 3D the houses carry the colours, with the value within 250 m.
- Analysis: the map theme follows the first filter and can still be changed.
- New logo, and drawn pictures for the mobility profiles.
- Phone: a full-screen map with one sheet for search, options and result. Map themes, 3D and analysis are on the computer only.
- 3D: surveyed buildings with roofs from the aerial photo and façades drawn by building type, 720,000 trees where trees stand, sunlight and shadows of the chosen time.
- Admin page: clear overview with comparison to the period before, map of use, state of the routing server. Everybody has to log in again once.
- Fixed: if a request to the routing server failed, the next routes could stay in the browser although the server was back.
- Fixed: two empty tiles in the 3D terrain.
- Fixed: names from OpenStreetMap can no longer be read as formulas when an exported CSV is opened in Excel.
- The weather no longer has a switch and no longer recalculates a route when it changes.
- Security: at most 30 writing requests per minute and connection.
- Security: stricter Content-Security-Policy without inline code, login attempts limited per connection, session tokens stored as hashes only.
- Code: rewritten as small modules with Vite, ESLint and Prettier. `dist/` is no longer in the repository. The data scripts are in `pipeline/`, the old check scripts became tests.

## 0.26.1 — 20 December 2026

OpenStreetMap background and navigation on computers.

- The standard OpenStreetMap map is now the default background on phones and computers (OpenFreeMap, topographic and aerial stay selectable on computers).
- Navigation on larger screens works like on phones: places, tree crowns and real-time shade around the route, and no map tools, compass or time bar while navigating.

## 0.26.0 — 20 December 2026

Better routing and navigation on phones.

- Phone navigation: a symbol per mobility profile, seen from above like common navigation apps (arrow; wheelchair; power wheelchair; rollator; person with white cane; pushchair).
- Phones with a route: every place kind (benches, barriers, kerbs, crossings, lifts, ramps, stairs, shelters) and tree crowns appear around the route from zoom 15, and the real-time shade is shown while the sun is up; during navigation it follows the clock.
- Trees around a phone route are drawn as leafy crowns seen from above, each in its real crown size.
- Navigation simulation: with `?simulation=1` in the address, "Go" walks the route virtually (about three times walking speed) instead of using GPS, so navigation can be tested and shown anywhere.
- Phone navigation shows only the map, the route, the symbol and the instruction bar (no zoom, compass or bottom panel).
- Documentation only: LICENSE is the plain MIT text (GitHub detects MIT); its scope note moved to README and SOURCES_AND_LICENCES.md. Added CITATION.cff. README corrected for 0.25.4 (shade/sun choice, request limit 5/s). No change to app behaviour or data.

## 0.25.4 — 3 December 2026

Shade and sun routes work under clouds and in winter.

- Fixed: under clouds (and in winter, when direct sunlight is weak) "Shade" and "Sun" gave the same route as "Direct", because the weather scaled the preference down to almost nothing. An explicit choice now follows the sun position in full; the shade share stays visible whenever the sun is up.
- Routing server: the request limit was raised from 2 to 5 per second (bursts of 20), so switching quickly between Direct, Shade and Sun no longer falls back to the slower browser routing.

## 0.25.3 — 3 December 2026

Shade validation tool for field checks.

- Shade validation: `?validierung=1` opens a small survey panel (sun, half shade, shade); each tap stores time, position and GPS accuracy on the phone, without showing the model, and exports a CSV. `scripts/shade-validation.mjs` compares the observations with the app's shadow model at the same place and time and reports agreement and Cohen's kappa. Method in docs/shade-validation.md.

## 0.25.2 — 3 December 2026

Model values shown as they are: UTCI ranges, quiet noise sections, data coverage per filter.

- Fixed: the quick pick "Summer heat" (UTCI over 32 °C) matched the whole network, because every path lies between 36.3 and 38.9 °C in the model. It is now "Highest summer heat" (over 38.8 °C, about a third of the network).
- Noise: the city noise mapping starts at 55 dB, so a path without a value is quieter, not unknown. Filters treat it as quiet (in map, counts, chart and export selection) and say how many sections that are.
- Every filter card says for how many sections in the area the value is recorded (for example path width: a small share).
- UTCI map colours, legend and sliders now span the real model range (summer 36–39 °C, winter −14 to −5 °C) instead of 32–40 °C and −15–0 °C, so differences are visible; the help text gives the model range and says the values differ mainly by shade, sun and wind.

## 0.25.1 — 3 December 2026

Cleaner route card, better address search, statistics opt-out for own devices.

- Route card (computer): walking time and distance with their units ("25 min", "1.26 km"), no arrow line for climb and descent (the elevation profile shows it), no extra "metres in the sun" line, no "calculated on the server" note.
- Route card: units in smaller type and a wider time column, so long values such as "1 h 21 min" and "3.95 km" no longer run into each other.
- Search: one entry per place (no more six "Hauptbahnhof" entries for platforms and entrances), a house number only matches the typed street, Stuttgart before neighbouring towns; if OpenStreetMap lacks the house number, the street itself is offered. Still Photon (OpenStreetMap, free, no key). A plain address reads "Tübinger Straße 15".
- Fixed: after choosing a stop, the field showed "Haltestelle ·" in front of the address.
- Statistics: a device can opt out with sonnenpfad-stuttgart.de/?zaehlen=aus (undo: ?zaehlen=an), for example the operator's own phone and laptop. Privacy page explains it.

## 0.25.0 — 3 December 2026

Explore rebuilt for the computer; the phone guide matches the lean phone app.

- Explore (computer) moved from a floating window on the map into the left panel, with three tabs: Themes, Places, Analysis.
- Explore: every line theme has its own symbol (gradient, surface, shade summer/winter, heat summer/winter, noise, wind) instead of a single colour stripe.
- Analysis: number filters have a slider and a small bar chart of the values in the chosen area (blue = matched); dragging updates map and figures at once.
- Analysis: non-matching paths stay visible in grey instead of disappearing.
- Analysis: "Most notable sections" lists up to ten matching paths (steepest first for "greater than"); a click zooms to the path and highlights it.
- Analysis: "Copy link to this analysis" button; the quick pick "Steep (over 6 %)" leaves out stairs, as the earlier gradient analysis did.
- "How it works" describes the new Explore tabs.
- Phones: "How it works" describes the phone app only (destination, profile, route, go) and says that Explore, filters, district analysis, places, 3D, time choice and the elevation profile are on the computer.

## 0.24.0 — 1 December 2026

A lean phone version: routing only, for now, with little text. The computer keeps every function.

- Phones (up to 800 px): no Explore mode, 3D, time and date choice, weather bar, basemap switch, shade overlay, elevation profile or 3D preview. A link with `mode=explore` opens routing and says the analysis is on the computer.
- Phones: the header became a small menu (language, how it works, about, privacy, imprint); the map fills about two thirds of the screen; the menu button steps aside while navigating, so it never covers the navigation banner.
- Phones: enter only the destination; the start is the own location (asked when the destination is chosen) unless a start is typed. The route is calculated at once with the remembered profile and for the current time.
- Phones: the route card shows time, distance, at most one shade line ("78 % in shade · direct route 52 %", only while the sun matters) and short notices; the way of walking can be switched in the card. The custom profile is left out on phones.
- Fixed: every recalculation zoomed the map back to the whole route; now only a new start or destination does. The zoom never uses more padding than the map has.
- Fixed: navigation without location access now says it needs the location; the start message asks to enter a start instead of "choose a point on the map".
- Fixed: pinching outside the map zoomed the whole page on iPhones (not yet confirmed on a device).
- Fixed: tapping a path in Explore showed no detail card on phones.
- Search: duplicates are dropped and the kind is named (stop, square, street, park).
- Route card everywhere: no "=" before the walking time; a shade or sun route names the direct route for comparison.
- Explore (computer): filter quick picks (steep over 6 %, summer heat, little summer shade, unlit, poor surface) and a grouped "Add filter" menu.
- The last chosen mobility profile is remembered on the device (not "custom"); a shared link still uses its own profile. Privacy page updated.

## 0.23.10 — 30 November 2026

- The browser tab shows the Sonnenpfad "S" brandmark, and "Add to Home Screen" (iPhone, Android) gets a matching app icon and the name "Sonnenpfad" (web app manifest). Legal pages and the admin area use the same icon.

## 0.23.9 — 24 November 2026

- Fixed: server routes ignored the season and counted deciduous trees as shade all year. From November to March only evergreen trees cast shade now, as in the shade map (example Stuttgart-Mitte, 24 November: shade share of the direct route 59 % instead of 94 %).
- Route card: metres in the sun next to the shade share, and a note when the shade or sun route equals the direct route ("no shadier route is worth it").

## 0.23.8 — 23 November 2026

- Accessibility: on phones the route sheet (search fields, legal links) is a named region for screen readers.
- Phones: map buttons that the open route sheet would cover (my location, show route, zoom) are hidden until the sheet is closed, instead of lying half under it.

## 0.23.7 — 23 November 2026

- Faster start on slow connections: the map library modules are preloaded in parallel instead of one after another (measured chain on a 1.6 Mbit/s connection: 4.5 s).
- Faster start: the city manifest and the Stuttgart and Baden-Württemberg boundaries are requested together with the configuration instead of after it.

## 0.23.6 — 23 November 2026

- Accessibility (WCAG 2.2 AA audit): grey hint and label text darkened to a contrast of at least 4.5:1 in the app, legal pages and admin area.
- Accessibility: footer and legal links have touch targets at least 24 px high.
- Accessibility: the address search is announced as a combobox with open/closed state; arrow keys move through the suggestions, Escape closes them.
- Accessibility: landmarks are named (route planning, legend, time and weather); the map credits are no longer marked as the page footer.

## 0.23.5 — 22 November 2026

- Routing: when the server fails during a session the app calculates the route in the browser and returns to the server once it answers again.
- Routing: a direct route calculated in the browser shows no shade share instead of a false 0 %.
- Admin: the server reports its health itself every 5 minutes (a Cloudflare Worker cannot fetch a bare IP address).
- Corrections: availability checks really run every 4-9 hours, not every 15 minutes; privacy policy names the web server error log; README, security policy, admin note and architecture slides corrected.

## 0.23.4 — 21 November 2026

- Desktop sidebar footer in two tidy columns: guide and about on the left, privacy and legal notice on the right, all the same size.

## 0.23.3 — 21 November 2026

- Desktop sidebar footer: help links in one row, privacy and legal notice centred below (no more cramped, wrapped links).

## 0.23.2 — 20 November 2026

- Legal notice: project described as created as part of a master's thesis, without naming the university.

## 0.23.1 — 20 November 2026

- Privacy: interface fonts are served from this site instead of Google Fonts (no visitor IP address goes to Google); Content-Security-Policy no longer allows Google font hosts.
- New pages Datenschutz (privacy policy) and Impressum (legal notice), German and English, linked in the footer and on mobile.

## 0.23.0 — 20 November 2026

- Admin area at `/admin/` (link "Verwaltung" in About): visitors per day/week/month/year, sessions, usage time, hours and weekdays, devices, browsers, systems, languages; feature usage (modes, routes by profile, failed routes, filters, layers, 3D, shade, exports, navigation) and rarely used features; districts in analyses and of route starts/destinations; explored 1 km map cells; server health (CPU, memory, disk, network, uptime, database, routing-API load, latency and errors, services, backup) with 7-day history; maintenance mode, emergency browser routing and statistics retention; security events.
- Own login for the owner only: password (PBKDF2 hash) plus TOTP code from an authenticator app; one-time codes, lock after 5 failures, signed HttpOnly session ending after 30 minutes without activity; closed until set up with `npm run admin-setup`.
- Privacy-friendly usage counts without cookies or device storage, no IP addresses or locations; daily visitor estimate with a salt deleted every night; nothing counted with Do Not Track / Global Privacy Control. Privacy text in About extended.
- Server: IP-free timing log for the routing API and a token-protected health endpoint.

## 0.22.1 — 18 November 2026

- Fixed: browsers that had opened the district analysis before 0.22.0 kept the old district data for up to a day and showed “District data could not be loaded”. The data index is now always revalidated and every district file carries its content revision.

## 0.22.0 — 18 November 2026

- Explore mode becomes an analysis tool: area (all of Stuttgart or any districts) plus combinable filters on every network attribute — numbers (greater, less, equal, between) and categories (only these / all except these) — with sections without a value handled separately. The result shows sections, length and share of the network; each filter can be removed on its own, everything can be reset, and the link reproduces the analysis.
- Export of the filtered sections as CSV (WKT geometry, EPSG:4326, UTF-8) or GeoJSON for QGIS.
- Detail popup of a section lists all recorded attributes (width, surface, smoothness, lighting, handrail, tactile paving, ramp, access, …).
- Fixed: the access attribute was missing in the analysis data.

## 0.21.0 — 18 November 2026

- Languages: all interface texts moved to one central German/English dictionary (`scripts/i18n.mjs`); no interface code chooses a language inline any more. Fixed German texts in the English version (address search placeholder, tooltips, weather labels, map picking, MapLibre zoom and popup labels) and English labels in the German version. OSM values in English popups are shown as readable words.
- New automatic check `check_i18n.mjs` keeps both languages complete.

## 0.20.1 — 18 November 2026

- Desktop: the mobile step buttons ("Next", "Use my location", step bar) no longer appear in the sidebar once a route result is shown.

## 0.20.0 — 18 November 2026

- Map: the same zoom range on desktop and mobile; zoomed out, all of Baden-Württemberg fits on the screen. Stuttgart stays in full colour, the rest of the state is shown at about 30 %, everything beyond is faded further; the state border (BKG VG25) is drawn dashed. Routing and analysis stay limited to Stuttgart.
- Places (POIs) appear from zoom 10 on every device, without overlap while zoomed out; details still open only when zoomed in.
- Without a ready routing server, routes now run in the browser instead of the retired API 0.2; the server is rechecked at most once a minute. Route errors in the browser are logged with their cause.
- Operations: availability check every 15 minutes (GitHub issue on outage), daily GPG-encrypted backups to a private repository, restore guide.

## 0.19.0 — 17 November 2026

- Explore mode: boundaries of the 23 Stuttgart districts, multi-selection of districts and a gradient filter on the thesis working network (ways cut at district borders, gradient regardless of direction, stairs and missing values shown on request). Active selection shown on the map and resettable with one tap. Test case: Wangen and Hedelfingen above 5 % = 710 sections (16 without a value).
- Unrealistic gradients above 30 % (terrain-model errors) are removed from the explore display and the district data.
- Route drawn thicker and in blue; tapping an orange section explains why it is not recommended for the chosen group (e.g. stairs, gradient 6.5 % with a 6 % limit).
- Mobile: journey in three steps (where, how, route), directions list and live navigation that follows the walker's position with turn hints, off-route detection and recalculation.
- Shade layer can be shown on the flat 2D map (button ◐); it switches on automatically for shade and sun routes.
- Map zooms to street level (zoom 20).

## 0.18.0 — 17 November 2026

- Desktop: zoom out to the whole city with a margin; in Explore, paths, themes and places stay visible down to zoom 10 with smaller symbols and lines.
- Feature details open only from zoom 14.5, as before; phones keep the previous zoom limits and loading.

## Maintenance — 8 November 2026

- Data pipeline: Pillow 10.4.0 → 13.0.0 (fixes all 52 Dependabot alerts; used only to write terrain PNG tiles, not shipped in the app or on the server).
- SECURITY.md points to GitHub private vulnerability reporting.

## 0.17.1 — 8 November 2026

- Public repository review: outdated internal notes removed (old roadmap, R2 plan, preview and migration logs, dated audit, one-off CORS repair script); operations runbook and server README rewritten for the current setup; ADR 0001 marked superseded.
- Security: HSTS header, wrangler 4.157.0 (no known vulnerabilities in `npm audit`), weather provider user agent updated.
- README corrected (custom settings, verification, next steps); sources list names the browser copy of the server graph.

## 0.17.0 — 8 November 2026

- Emergency routing: the browser now routes on an exact copy of the server graph (221,995 server edges) with the server's search radii (50 m to 5 km) and orange profile markings; all seven profiles match the server.
- Emergency switch `"serverRouting": false` in `city-config.json` (served without cache) sends every route to the browser.

## 0.16.2 — 8 November 2026

- New "So funktioniert’s" guide (footer and mobile menu): every routing step, every profile, Explore themes and places, map tools, time and weather, each shown with the symbol the app uses.
- The author name moved from the footer into the About dialog.
- Sources list: interface icons made with ChatGPT; MapLibre 6.12.0 and three.js 0.169.0 versions corrected.

## 0.16.1 — 8 November 2026

- New SOURCES_AND_LICENCES.md lists every data source, service, font and icon with licence and required credit; the shipped data are stated as an ODbL derived database.
- The About dialog names all data sources with their licences (OSM, LGL, Stuttgart noise mapping, LUBW Klimaatlas BW, BKG VG25, MobiData BW / NVBW).
- POI symbols replaced by the atlas's newly drawn CC0 symbols; the earlier working icons (partly Icons8) are no longer shipped.
- Apache 2.0 licence text added for the Material Symbols shade icon; data catalogue provenance and licences completed.

## 0.16.0 — 3 November 2026

- Always a route: if a start or destination lies more than 50 m from the network (e.g. Hauptbahnhof search hits inside the construction site), the server widens the search up to 5 km and the app names the distance. Explicit access prohibitions are still never used.
- If no route meets the profile, the best possible route is still shown with "Keine Route erfüllt dein Profil vollständig"; sections that break the profile (stairs, steep gradient, surface, wheelchair=no, escalators) are drawn in orange and named. Server API 0.3.1 reports `profile_violations` per segment and `snap_widened`.
- New single black-and-white walking-aid icon (own drawing) replaces the combined Material icon.
- README, architecture, security and release docs describe server routing, logging and fallback correctly; outdated "private repository" and NVBW contact notes removed.

## 0.15.0 — 3 November 2026

- All routing runs on the Sonnenpfad server (Oracle VM): Standard Direct no longer uses API 0.2, other profiles and sun/shade no longer run in the browser.

- Stage 2 routes every profile and option on the Oracle server (in-memory engine, equal to the reviewed pgRouting engine, 0.3–0.7 s per route) and includes 2,118 atlas ways (217 km) that were missing from the server graph, e.g. Augustenstraße.
- Sun/shade routing and route shade shares on the server with the browser's shadow model (identical values on a real tile).
- Preview hosts route only on the server, without browser fallback; production switches only after Stage 2 declares production readiness (docs/server-routing-release.md).
- Stage 2 queues up to two concurrent routes, Nginx allows the production origins on /profile-v2/.

## 0.14.3 — 3 November 2026

- The About dialog shows the release version without the "VORSCHAU" label that shipped with 0.14.2.

- Browser routing no longer uses ways that the audited server graph blocks in both directions (21,670 of 248,725 edges: e.g. access=private, foot=no, foot=use_sidepath, motorroads, gates). The block list is exported read-only from `routing.walk_edges` (`scripts/export_access_blocks.py`, `scripts/access_blocks.mjs`) and applies to every profile without relaxation; 193 ambiguous edges stay open.
- Known remaining difference: atlas ways without a confident OSM match (about 217 km) are missing from the server graph, so server routes can be longer than browser routes.

## 0.14.2 — 3 November 2026

- Use Bordstein/Bordsteine throughout the German interface.
- Keep route results concise; remove snap diagnostics, profile exaggeration text and weather-weight labels.
- Route notices for mobility profiles name every unknown suitability share (surface, gradient, wheelchair suitability) in percent; unknown sections are never shown as suitable.
- Fix: a bench or shelter at 0 m no longer receives the maximum walking-aid/pushchair penalty.
- The vision profile states that crossings without equipment data are not penalised; the walking-aid description names the escalators it avoids.
- Restrict Explore selection to Atlas paths and POIs; buildings and trees are display-only.
- Show = before walking time and simplify bilingual About text.
- Identify Mohammadreza Bakhshi as author and owner; keep the MobiData BW acknowledgement in the repository.
- Preview only: preview hosts with `?profileApi=v2` send balanced Standard, Wheelchair and Power wheelchair routes to the Stage-2 profile API, with a labelled browser fallback. Production hosts never call it; Standard Direct routes keep the API 0.2 path.


## 0.14.1 — mobile review corrections (preview)

- Replace implicit endpoint changes with a one-shot centre-and-confirm mobile picker and locked markers.
- Combine weather, route sheet and replay/profile into a single mobile dock, with explicit route editing.
- Fix metric collisions and replay wrapping; use compact h:mm values and SVG controls.
- Restore a padded readable linear relief profile with axes; isolate one selected building footprint.
- Use the complete existing local terrain pyramid in 3D, with native grounding and subtle hillshade.

## 0.14.0 — App 09 preview, 2026-10-27

- Decode signed slope directions correctly: descending bytes are -1, not 255.
- Retain compressed LGL aerial tiles with bounded memory/disk caches and preserve loading parents during zoom.
- Remove implicit touch long-press endpoint placement; keep explicit pickers and desktop double-click.
- Enlarge mobile controls and scrollable sheets while preserving the labelled layer selection.
- Add replay pause/stop and ×1/×2/×4, a heading arrow and synchronized profile cursor/readout.
- Use linear metric profile scales with explicit vertical exaggeration and preserve missing-height gaps.
- Format long walking times in hours and minutes, translate documented POI enums, and highlight selected features.
- Link the public Atlas repository in About and documentation.
- Preview only: main, Oracle services and routing contracts are unchanged.

## 0.13.1 — custom-domain deployment repair, 2026-10-27

- Document sonnenpfad-stuttgart.de as the production domain.
- Supply a guarded Oracle Nginx CORS repair for the exact custom-domain origin, with backup, configuration validation and rollback.
- Keep the existing direct HTTPS API contract and staged profile API separate; no insecure TLS or wildcard CORS workaround.
- Make the historical weather-cache regression fixture use its fixed test clock consistently.

## 0.13.0 — terrain, direct shadow frames and metric audit, 2026-10-15

- Restore static coarse terrain in 3D; place tree trunks at immutable sampled ground heights.
- Use one compact right-hand icon dock and remove the duplicate Explore sidebar.
- Transfer shadow bitmaps directly with latest-frame backpressure, retaining visible contrast under clouds.
- Fix same-edge weighted-route shortcuts and zero-length one-way endpoint connections.
- Do not invent missing elevations or report complete travel times from partial heights; label time as estimated.
- Add restrictive public-asset headers, credential-signature checks and reproducible independent metric audit.


## 0.12.0 — preview, 2026-10-14

- Separate lean Routing from click-only Explore, with on-demand theme, POI and detail data.
- Render Direct server responses immediately; skip shadow loading for Balanced routing.
- Replace display DEM and custom building geometry with flat native vector buildings; retain Atlas calculation inputs.
- Use warm beige buildings, lighter optional shadows and opaque coloured sphere crowns with corrected scene handedness.
- Generate minimal tree files and revisioned detail shards at build time; retain nearby trees during progressive loads.
- Make repeated view switches and trip replay independent of optional data/elevation requests.
- Add a centrally cached weather endpoint with Open-Meteo/MET Norway fallback and retained client cache.
- Add style validation and regression coverage for modes, stale responses, physical tree bounds, replay, cache and weather.


All notable product changes are documented here. The project follows semantic versioning while it remains an experimental prototype.

## [Unreleased]

- Correct instanced trunk lengths to use crown height relative to the ground, preventing hundreds-of-metres vertical spikes. Test the transformed cylinder bounds.

- Fix the ESM startup guard: an imported MapLibre namespace no longer requires a window global. Only actual GPUInitializationError failures show the WebGL notice; module/configuration errors no longer misidentify the device.

- Move city buildings, spherical tree crowns/trunks and the 3D route into one cached Three.js scene using local metre coordinates. Crowns remain 30% smaller and slightly translucent, with a shared smooth sphere mesh and depth writes.
- Read object and route heights directly from immutable Terrain-RGB assets. Failed tile loads retain existing geometry and retry; the renderer's temporary elevation value 0 is never used for object placement.
- Upgrade self-hosted MapLibre to 6.12.0 with matching ESM modules, worker and stylesheet. Pin Three.js 0.169.0; lazy-load it on first 3D entry. Vendor chunks are checked against SHA-256 at build time.
- Keep terrain alive across 2D/3D switches, freeze automatic grounding during transitions, preserve the map centre and remove redundant camera writers. Replay uses an animated introduction and explicit sampled elevations at 12 m intervals.
- Build building geometry in short batches and reuse spatial GPU batches and cached tree instances. Preserve building courtyards and extend walls correctly on sloping terrain.
- Place the time/weather toolbar closer to the lower edge with a measured 10 px gap above collapsible map credits.
- Exploration mode separates map gestures from route endpoint picking; explicit endpoint tools retain routing. Elevation-chart hover/keyboard markers follow the corresponding route position.
- Current Stuttgart time on entry; translated, consistently sourced basemap names; compact custom settings and weather details; small single-column map controls; destination confirmation toast removed.
- Stair tread styling only on the slope theme. Camera-clipped city boundary uses stable asset-derived heights, not transient rendered DEM queries.
- Browser graph loading deferred until needed. Pending tile fetches deduplicated and concurrency bounded.
- Shared directed profile costs and API 0.3 request/capability contract prepared; API 0.2 remains standard Direct only. Server installation and real-browser WebGL acceptance remain outstanding.


## [0.10.0] - 2026-10-13

- Standard Direct walking routes use the Oracle-hosted PostGIS/pgRouting API 0.2 over HTTPS, with audited OSM node topology and pedestrian access rules.
- Directed route-piece metadata preserves partial-segment heights and original Atlas attributes. Missing heights suppress the elevation profile instead of inventing values.
- The geometric shadow model evaluates the returned route for the selected time. Shade, Sun, custom and mobility routes still use the browser engine.
- Superseded server requests are cancelled and stale responses cannot replace a newer route. Service failures are shown without silently falling back to the old graph.
- Privacy text explains that standard Direct route endpoint coordinates are transmitted to the Sonnenpfad server. Added adapter, worker and UI cancellation checks.
- Rollback baseline: commit 3bb1004761d2c6fad82a40c794d2f21d351e4e3b; revert PR #10 to restore browser-only routing through Cloudflare Builds.


- 2D tree polygons removed completely; tree crowns are now a 3D-only layer, eliminating a major GeoJSON/rendering cost during ordinary map use.
- Slope arrows limited to one centred marker per eligible atlas segment, omitted below 24 m, collision-aware, thinner and longer.
- Selected routes changed to a high-contrast red line at twice the previous width with a wider white halo.
- Faster interaction pipeline with 384 px simplified shadow previews and a delayed exact 1,024 px refresh after movement stops.
- Atlas-faithful four-class signal-crossing display: good, partial, no documented support and unknown/incomplete, using the original green/yellow/red/grey colours.
- Signal-crossing detail popups for audible and vibration signals, tactile paving, wheelchair suitability, kerb form and button operation; the layer selector remains a single crossing toggle.
- City data contract version 5 with compact crossing-accessibility attributes and verified class totals (702 / 1,216 / 251 / 2,092).
- Step 5 profile engine with hard exclusions for known stairs, escalators, poor surfaces, explicit wheelchair prohibitions, narrow ways and profile-specific gradient limits.
- Dedicated blocked-profile feedback instead of misclassifying restricted routes as outside the network.
- Profile-aware travel-time assumptions and route diagnostics for maximum gradient, attribute coverage, known minimum width, surface quality, stairs and escalators.
- Advisory 12 m route-corridor reporting for barriers and raised/lowered kerbs; unlinked point POIs are not misused as hard graph restrictions.
- Custom hard restrictions for poor surfaces, `wheelchair=no`, minimum width and maximum known gradient, including share-link persistence.
- Step 5 synthetic regression suite and real 248,725-edge city audit.
- Step 4 preview: mutually exclusive line themes for slope, surface, summer/winter shade, summer/winter UTCI, noise and relative wind exposure.
- Ten independently switchable accessibility and comfort POI categories with 13,179 citywide features.
- Dynamic bilingual legends and shareable theme/POI state.
- Mandatory slope-by-default thematic display with thicker lines, signed uphill arrows and hover explanations.
- Compact time animation with 1×, 4× and 12× playback.
- Continuous `requestAnimationFrame` time playback with immediate solar-compass updates while dragging or playing.
- Fast 384 px simplified shadow previews during interaction; pausing performs the exact 1,024 px route-aware calculation.
- Silent background shade refreshes: moving the map no longer changes the route button or route status.
- Font-independent, embedded grey uphill-arrow icons for reliable slope-direction rendering.
- Balanced 3D level of detail with reduced tile, building and rounded-tree budgets, duplicate-view suppression and no duplicate delayed reload after mode switching.
- Bounded 1,024 px final shadow rasters for faster interactive updates.
- Full-Stuttgart data pipeline and coverage with visual-data contract version 5.
- Live weather and public-transport adapters.
- Extended accessibility and restriction profiles.

## [0.7.0] - 2026-09-18

### Added

- Cloudflare Workers Static Assets deployment from the private GitHub repository.
- Chunked, cacheable atlas data and locally hosted terrain tiles.
- Direct, shade and sun routing with slope and stair preferences.
- Automatic network snapping and visible access lines.
- Elevation profile with ascent and descent.
- 3D terrain, buildings and height-aware tree crowns.
- German and English interface.
- Automated engine verification in GitHub Actions.

### Changed

- Clear device-specific message when WebGL is unavailable instead of reporting a data-loading failure.

### Known limitations

- Coverage is limited to the Stuttgart-Mitte pilot.
- Weather, cloud attenuation, UTCI and public-transport positions are not live in 0.7.0.
- The display terrain is interpolated from network elevation samples.

