# Architecture

```
Browser ──── static files ────────► Cloudflare (dist/)
   │  ├────── /api/weather ───────► Worker ──► Open-Meteo, MET Norway
   │  ├────── /api/event ─────────► Worker ──► D1 (daily totals)
   │  └────── route request ──────► Routing server (Oracle Cloud, Frankfurt)
   └───────── map tiles, places ──► OpenFreeMap, OpenStreetMap, LGL, Photon
```

## App (`src/`)

Plain JavaScript modules, built with Vite. No framework: the map does most of the work, and the panel beside it is
static HTML in `index.html` that the modules fill.

- `state.js` holds the state of the app. Modules tell each other about changes with events (`lib/events.js`).
- `route/` is the planner: fields, options, result, directions, navigation, sharing.
- `explore/` is the map and analysis for planners. It exists on large screens only.
- `map/` contains everything drawn on the map. `map/city3d/` is loaded with the first switch to 3D.
- `engine/` calculates sun, shadows and routes without touching the page. It runs in `workers/`, so that the map stays
  smooth, and in the tests.
- `ui/` and `styles/` are the dialogs, the bottom sheet of the phone version and the styles. The phone version
  (`(max-width: 800px)`, or touch screens lower than 500px) is a map with one sheet and has fewer functions on purpose.
- `admin/` is the page behind `/admin`, see [admin.md](admin.md).

The address contains the state (`route/share.js`, `explore/filters.js`). People share these links, so parameter names
must not change.

## Data

`npm run tiles` cuts `data/city` into small files under `public/city`: the browser loads only the 1 km tiles in view and
only the values of the chosen theme. The revision in `manifest.json` is part of every request, so files can be cached
for a day. Buildings, trees and roof photos of the 3D city are in `public/city3d`; the format is described in
[pipeline/README.md](../pipeline/README.md).

Far away the 3D city is one file with simple blocks. Near the camera it is replaced tile by tile by the surveyed
buildings. Their façades are drawn in the shader according to building type, height and roof; they are not photos.

## Routes

The app sends start, destination, requirements and time to the [routing server](routing-server.md) and checks the answer
completely before drawing it. If the server cannot be reached, the same graph (`data/city/routing`) is routed in the
browser. [routing.md](routing.md) describes the rules, which are identical on both sides.

## Weather

`/api/weather` returns the forecast for one fixed point in the city centre, so no position of a visitor leaves the
Worker. It asks Open-Meteo and, if that fails or takes longer than 1.8 seconds, MET Norway and the German model of
Open-Meteo. Answers are cached for ten minutes and used for up to two days when both services fail. Weather is shown and
changes how strong shade looks on the map. It does not change routes.

## Worker (`worker/`)

`index.js` contains the routes. Static files are served by Cloudflare without running it, except for the start page and
the admin page (maintenance mode, login). Statistics are described in [admin.md](admin.md).
