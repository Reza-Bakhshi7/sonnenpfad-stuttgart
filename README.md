# Sonnenpfad Stuttgart — Prototype 0.25.4

A sun/shade-aware pedestrian routing prototype developed by Mohammadreza Bakhshi and built from the [Stuttgart Pedestrian Atlas](https://github.com/Reza-Bakhshi7/fussgaengeratlas-stuttgart). German and English, desktop and mobile. Every profile is routed on the Sonnenpfad server (Oracle VM, PostGIS graph, in-memory routing engine, same shadow model as the browser). No paid routing API key is required.

Autor und Inhaber von Sonnenpfad Stuttgart und Fußgängeratlas Stuttgart ist Mohammadreza Bakhshi. Die Entwicklung erfolgte mit punktueller Unterstützung aus dem MobiData-BW-Team während seiner Tätigkeit als Werkstudent.

Production: <https://sonnenpfad-stuttgart.de/> (Cloudflare alias: <https://sonnenpfad-stuttgart.mohammadreza-bakhshi.workers.dev/>)

Project rules are documented in [GOVERNANCE.md](GOVERNANCE.md), [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md) and the [release process](docs/release-process.md). Architecture, operation and the server routing are described in `docs/`; a slide overview of the system architecture (German, also as PowerPoint) is in [docs/architektur](docs/architektur/README.md); all sources and licences in [SOURCES_AND_LICENCES.md](SOURCES_AND_LICENCES.md).

## Run and deploy

Run `npm ci`, `npm run build`, and then serve `dist/` over HTTP (for example `python -m http.server 8080 --directory dist`). ES module workers do not run from `file://` URLs. Cloudflare Workers Static Assets uses `wrangler.jsonc`; `npm run deploy` performs a manual deployment. Cloudflare Builds should use `npm run build` as its build command and `npx wrangler deploy` as its deploy command.

Prepared application data is split into size-bounded static chunks so the browser can load it reliably and Cloudflare can cache it efficiently. Visual tiles and 3D shadow-obstacle tiles are separate, allowing 2D to avoid building and tree payloads. The shadow worker and the browser routing engine are embedded as a Blob. The browser engine is the emergency fallback and routes on an identical copy of the server graph (`dist/city/routing/`). The original GeoPackage is a local, read-only pipeline input and is not committed.

## What it does (0.23)

- **Routing** for walking, wheelchair, power wheelchair, cane/walker, blind or low vision and pushchair, with direct, shade or sun preference; blue route, orange sections that break the profile (tap for the reason), directions and live navigation on phones.
- **Explore and analysis** for planners: atlas themes and places, district selection, combinable filters on every network attribute, network share, CSV/GeoJSON export ([docs/analysis.md](docs/analysis.md)).
- **Map** of all Baden-Württemberg for context (Stuttgart in full colour), 2D/3D, optional shade layer.
- **Administration** with password + TOTP login, privacy-friendly usage statistics and server health ([docs/admin.md](docs/admin.md)).
- **Operations**: availability monitoring, daily encrypted backups, emergency browser routing ([docs/operations-runbook.md](docs/operations-runbook.md)).
- German and English throughout ([docs/i18n.md](docs/i18n.md)); fonts self-hosted, no external tracking; privacy policy and legal notice in `dist/`.

## Included (details)

- Full-municipality Stuttgart walking network, building footprints and heights, and trees.
- Direct, shade-preferring and sun-preferring Dijkstra routes with separate uphill/downhill treatment.
- Mobility presets for manual wheelchair, power wheelchair, cane/walker, blind or low-vision pedestrians and pushchairs. Known barriers are hard exclusions, unknown attributes remain routable but visible, and custom settings choose gradient direction and avoid stairs, escalators, poor surfaces or ways marked unsuitable for wheelchairs. The exact assumptions are documented in [Step 5 routing profiles](docs/step5-routing-profiles.md).
- Photon-backed Stuttgart place/address search with explicit map picking and confirmed mobile endpoints.
- Changing date/time updates solar geometry, the 3D shadow display and route weighting. The solar compass responds immediately while the time slider is dragged; automatic time animation is intentionally disabled.
- Hourly Open-Meteo weather for a fixed Stuttgart reference point: condition, temperature, cloud cover, direct radiation, 10 m wind, forecast-valid time and retrieval time. An explicit shade or sun choice follows the sun position in full (since 0.25.4 clouds no longer weaken it); weather details and limitations are documented in [Step 6 live weather](docs/step6-live-weather.md).
- A worker rasterizes shadow polygons for 3D rendering and, on request (◐), for the 2D map. A sun/shade route still computes exact shade values for a narrow route corridor, independently of the current 2D/3D view.
- An unrestricted, tree- and shadow-free 2D basemap and a locally generated 3D terrain surface with bounded visible-tile loading, hillshade, building extrusion and rounded height-aware tree crowns.
- Exactly one active atlas line theme for slope, surface, summer/winter shade, summer/winter UTCI, noise or relative wind exposure, each with a bilingual legend and explanation. Slope is the default; eligible segments receive at most one centred uphill arrow, while segments shorter than 24 m and colliding arrows are omitted.
- Ten switchable citywide accessibility and comfort POI categories: signal crossings, elevators, ramps, escalators, stairs, barriers/gates, lowered and raised kerbs, benches and shelters. Signal crossings keep one layer toggle but use the atlas's four accessibility colours and expose sound, vibration, tactile, wheelchair and kerb attributes in their detail popup.
- Display tiles are separated from heavier building/tree shadow tiles. 2D downloads only paths, themes and POIs; 3D loads the second payload lazily. Nearby buildings and rounded tree crowns receive progressively richer budgets, identical views are not rebuilt, and one exact shadow refresh runs only after the camera has settled.
- Elevation profile with absolute route heights, ascent and descent.
- DE/EN interface, explicit out-of-area feedback and a step-by-step “How it works” guide showing every control with its real symbol.

## Data pipeline

```bash
.venv-etl/bin/python scripts/run_etl.py /path/to/Fussgaengeratlas_Stuttgart.gpkg --scope city
npm run build
```

Requires Python with shapely, pyproj, NumPy, SciPy and Pillow. Input is read-only; it is not stored in the repository. The preparation step creates local `build_data/{meta,network,obstacles}.json`; `chunk_data.py` converts them into cacheable browser assets. `npm run build` embeds only the Web Worker and reconstructs the vendored MapLibre bundle. The data covers the whole municipality of Stuttgart; obstacle buffers extend beyond its boundary.

The script converts EPSG:25832 to WGS84, then to local equirectangular metres around Stuttgart for browser processing. Only geometric/data fields needed by the prototype are exported. It excludes explicit foot prohibitions and private/no access without explicit pedestrian permission, motorways, trunk roads, construction/proposed roads and indoor=yes.

`python scripts/generate_terrain.py` reconstructs static Mapbox Terrain-RGB tiles at zooms 12–14 from the DEM-derived elevation values at network endpoints. It uses 8-neighbour inverse-distance interpolation followed by light smoothing. Run it before `python scripts/bundle_app.py`; the generated tiles are written to `dist/dem/` and need no external terrain API.

For the browser fallback engine, every existing line vertex is a routing node. Exact coincident vertices connect; geometry-only intersections are not noded. No arbitrary network edges are inserted across gaps. Segment endpoint elevation and slope are inherited; elevation is interpolated along subedges. Source `atlas_id` is preserved per subedge.

## Scientific limitations

This is not a validated heat-risk, accessibility or navigation service.

- The displayed 3D surface is an interpolation of elevations sampled along the walking network, not the original continuous DEM and not a survey model. Visual terrain exaggeration is 1×. It should not be used to infer precise ground heights away from sampled streets.
- Geometric clear-sky shadows still assume flat ground, simplified vertical building prisms and spherical opaque tree crowns. Building heights include source estimates. Clouds do not alter geometry; hourly direct radiation only scales raster opacity and the optional routing preference. Terrain occlusion, reflected radiation and thermal inertia are not modelled.
- Tree heights fall back to 8 m when absent; radius falls back to 2 m (minimum 1 m). April–October is the simplified leaf-on season; winter shade includes only trees explicitly classified evergreen. This is not phenology.
- At solar elevations ≤2°, shade geometry is disabled; the UI suppresses percentage and uses direct weighting. Night is not represented as a sun/shade choice.
- The selected instant applies to the whole route. Time-dependent arrival along a route is not modelled. Finite obstacle buffers can underestimate long shadows near the pilot edge.
- Network centre lines can differ from actual sidewalks. Existing coincident vertices can still contain topology issues, especially at multi-level structures. Live access, closures and entrance availability are not verified.
- Start and destination snap to the nearest walkable edge within 50 m. If none fits (for example a search hit inside a construction site or railway area), the server widens the search step by step up to 5 km and says so. Dashed access lines show the snap and are excluded from route length.
- Walking time assumes 75 m/min plus 1 minute per 10 m of ascent. Elevation/slope inherit the atlas's uncertainties.
- Shade/sun preference uses `length * (1 + 1.6 * undesired_exposure * solar_weight)`, where `solar_weight = clamp(direct_radiation / 500 W/m², 0, 1)` when a matching forecast hour exists and 1 otherwise. Mobility and safety rules are not weakened. This is a prototype heuristic, not a heat-risk model.
- Live values are an hourly model forecast for one central-Stuttgart point, not station measurements or street-canyon conditions. No SOLWEIG or turn-by-turn guidance is included. The displayed UTCI line themes remain atlas snapshot indicators, not live measurements or individual heat-risk advice.

## Server routing

All profiles (Direct, Shade, Sun, custom and mobility presets) run on the Sonnenpfad server, an Oracle Always Free VM, behind Nginx at `/profile-v2/`. The engine (`services/profile-api-v1/engine.py`) holds the audited Atlas graph (`routing.walk_edges`) plus restored Atlas ways in memory and evaluates shade with the same shadow model as the browser. The database is only read.

If no route satisfies the selected profile, the server relaxes restrictions step by step and still returns the best possible route. Sections that break the profile (stairs, steep gradient, poor surface and so on) are drawn in orange and named in the result; the route is then not recommended. OSM ways with an explicit access prohibition are never used. Unknown attributes remain unknown, never accessible.

Requests: two routes compute at once, further ones queue up to 10 s; Nginx limits each IP to 5 requests/s (bursts of 20). If the server is unreachable when the app opens, production falls back to the browser engine. Operation and release steps are in [server routing](docs/server-routing-release.md).

## Verification

`npm test` runs all static and behavioural checks; `python -m unittest` in `services/profile-api-v1` tests the server engine, adapter and shadow parity. `node scripts/check_engine.mjs` checks solar direction/elevation, a known shadow geometry, route continuity, varied sun/shade route choices, edge snapping, automatic fallback from isolated fragments, the elevation profile and out-of-area rejection. Recorded results are in `scripts/verification.json`. Browser and server routes were compared for all seven profiles and for shade/sun routing (identical distances and shade shares). Rendering was checked in current desktop and mobile browsers; device-specific WebGL performance varies.

Pull requests and pushes to `main` run `npm test` in GitHub Actions. Operational smoke tests and rollback instructions are documented in [`docs/operations-runbook.md`](docs/operations-runbook.md).

## Privacy and attribution

Every route request transmits start, destination, profile and selected time to the Sonnenpfad server at https://138.2.184.1 over HTTPS. Coordinates may originate from clicked map points, selected addresses or a device location explicitly requested by the user. The server does not store routes: the API keeps no access log, Nginx logs only time, status, duration and path of API requests (no IP address), and failures are logged only by error type. The Nginx error log can contain IP addresses (for example when the rate limit applies). Location is requested only after a click. Shared URLs contain selected coordinates. External basemap providers receive tile requests (and associated IP/request metadata); Interface fonts are served from this site; no font request goes to Google. Open-Meteo receives a fixed Stuttgart coordinate, never route endpoints or device location. Anonymous, aggregated usage counts are kept in Cloudflare D1 (see [docs/admin.md](docs/admin.md)); there are no visitor accounts, external analytics or advertising.

Every data source, service, font and icon with its licence and required credit is listed in [SOURCES_AND_LICENCES.md](SOURCES_AND_LICENCES.md). In short: data © OpenStreetMap contributors (ODbL), LGL (dl-de/by-2-0), Landeshauptstadt Stuttgart noise mapping (CC BY 4.0), Klimaatlas BW der LUBW (dl-de/by-2-0), © BKG VG25 (CC BY 4.0) and MobiData BW / NVBW (dl-de/by-2-0), processed via the Fußgängeratlas Stuttgart; map OpenFreeMap / OpenMapTiles; weather Open-Meteo and MET Norway (CC BY 4.0). The MIT licence covers the code only; the shipped data are an ODbL derived database.

## Licence and citation

The application code is licensed under the MIT License ([LICENSE](LICENSE)). This licence covers original application code only. It does not override third-party software licences or license the atlas-derived datasets: the shipped data are an ODbL 1.0 derived database of OpenStreetMap, and all data, fonts, icons and services keep the terms listed in [SOURCES_AND_LICENCES.md](SOURCES_AND_LICENCES.md).

Citation metadata are in [CITATION.cff](CITATION.cff). Releases: https://github.com/Reza-Bakhshi7/sonnenpfad-stuttgart/releases (v0.25.4 is the version demonstrated to experts in December 2026). The underlying data set is the [Pedestrian Atlas Stuttgart](https://github.com/Reza-Bakhshi7/fussgaengeratlas-stuttgart).

## Next useful increments

1. Validate routes for wheelchair, walker, low-vision and pushchair users in the field, together with the people concerned.
2. Replace the interpolated display terrain with an authoritative raster DEM when redistribution terms are confirmed.
3. Validate weather-aware route choices against representative clear and overcast days.
4. Refresh the OSM reference and the atlas, then re-export the server graph and the browser copy.
