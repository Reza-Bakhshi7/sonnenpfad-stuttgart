# Sonnenpfad Stuttgart

[Deutsche Fassung](README.md)

A route planner for walking in Stuttgart. It finds shady, sunny or direct ways, and ways without stairs or steep
gradients for wheelchairs, walkers and pushchairs. Planners can use the same data to analyse the walking network of the
23 city districts.

**<https://sonnenpfad-stuttgart.de>** · German and English · free, without an account

![Sonnenpfad Stuttgart](public/preview.jpg)

Autor und Inhaber von Sonnenpfad Stuttgart und Fußgängeratlas Stuttgart ist Mohammadreza Bakhshi. Die Entwicklung
erfolgte mit punktueller Unterstützung aus dem MobiData-BW-Team während seiner Tätigkeit als Werkstudent.

## What it does

- **Routes** for walking, wheelchair, power wheelchair, walker, blind or low vision and pushchair, or with your own
  rules. Shade is calculated for the chosen day and time from buildings and trees. If no route meets all requirements,
  the app shows the best one and marks the pieces that do not fit.
- **Navigation** on the phone, with shade in real time.
- **Map and analysis** on the computer: gradient, surface, shade, heat, noise and wind of 4,300 km of paths, ten kinds of
  places, filters, CSV and GeoJSON export of paths and places.
- **3D city** with 159,000 surveyed buildings and 720,000 trees.

## Run it

Node.js 22.13 or newer.

```sh
npm ci
npm run dev       # app with live reload, http://localhost:5173
npm run preview   # app, API and admin page as on Cloudflare, http://localhost:8787
npm test
npm run lint
```

On localhost, routes are calculated in the browser, because the routing server only accepts requests from the
published site.

## How it is built

| Folder                                   | Content                                                                  |
| ---------------------------------------- | ------------------------------------------------------------------------ |
| `src/`                                   | the app: plain JavaScript modules, MapLibre GL, three.js for the 3D city |
| `worker/`, `migrations/`                 | Cloudflare Worker: weather, anonymous statistics, admin page             |
| `services/profile-api-v1/`               | the routing server: Python, PostGIS, graph in memory                     |
| `pipeline/`                              | scripts that turn the atlas and the raw data into the files below        |
| `data/`, `public/city3d/`, `public/dem/` | prepared data: paths, places, buildings, trees, terrain                  |
| `ops/`                                   | backups, monitoring and updates of the server                            |

[docs/architecture.md](docs/architecture.md) explains how the parts work together, [docs/routing.md](docs/routing.md) how
a route is chosen. Operation: [runbook](docs/operations-runbook.md), [routing server](docs/routing-server.md),
[admin page](docs/admin.md), [backups](docs/backup-and-restore.md). Data: [pipeline](pipeline/README.md),
[analysis](docs/analysis.md), [checking the shade on site](docs/shade-validation.md).

## Limits

Sonnenpfad came out of a master's thesis. It is not a validated navigation, accessibility or heat risk service.

- The accessibility data come mostly from OpenStreetMap. Many paths have no value for surface, width or wheelchair
  suitability. Unknown stays usable and is reported, it is never treated as accessible.
- Shade is geometry: flat ground, vertical walls, round tree crowns, leaves from April to October. Hills, awnings and
  clouds cast no shadow. Below 2° of solar altitude no shade is calculated.
- One route uses the sun of one moment, not of the time at which you reach each street.
- Heights along the paths come from the 1 m terrain model. The hills of the 3D map are drawn from these path heights.
- Three 1 km terrain tiles at the edge of the city are missing in the atlas. The gradients of 67 path sections there are
  wrong or shown as flat ([details](https://github.com/Reza-Bakhshi7/fussgaengeratlas-stuttgart)).
- Summer and winter values for shade, heat and wind are model results for typical days, not measurements.
- Façades in 3D are drawn by rules and do not show the real windows.

## Privacy

Route requests go to the project's own server in Frankfurt, which does not store them. The app sets no cookies and uses
no external analytics. Details: [privacy policy](https://sonnenpfad-stuttgart.de/datenschutz).

## Licence and citation

The code is under the [MIT licence](LICENSE). The data are not: they are derived from OpenStreetMap and fall under the
[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/); all sources and required credits are in
[SOURCES_AND_LICENCES.md](SOURCES_AND_LICENCES.md).

To cite the project use the DOI [10.5281/zenodo.25661639](https://doi.org/10.5281/zenodo.25661639) (all versions) and
[CITATION.cff](CITATION.cff). The archives of the releases do not contain the imprint and the
privacy policy, because they show a postal address; to build the app, clone the repository. Version
[0.25.4](https://github.com/Reza-Bakhshi7/sonnenpfad-stuttgart/releases) is the one shown to experts in December 2026.
The data set behind it is the [Fußgängeratlas Stuttgart](https://github.com/Reza-Bakhshi7/fussgaengeratlas-stuttgart).

Generative AI tools helped with the code and the icons. The author tested and adapted the results and is responsible for
them; the master's thesis documents this use.
