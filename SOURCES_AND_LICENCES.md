# Sources and licences

The [MIT licence](LICENSE) covers the code of this repository. It does not cover the data, the fonts and icons of others
and the services below. Last change: 30 December 2026.

## Data

Paths, places, buildings and trees come from the
[Fußgängeratlas Stuttgart](https://github.com/Reza-Bakhshi7/fussgaengeratlas-stuttgart) (Mohammadreza Bakhshi,
version 2026-12-31, data of 15 September 2026), whose
[SOURCES_AND_RIGHTS.md](https://github.com/Reza-Bakhshi7/fussgaengeratlas-stuttgart/blob/main/SOURCES_AND_RIGHTS.md)
documents the origin in detail. Everything in `data/`, `public/dem/`, `public/city3d/` and the data files in
`services/profile-api-v1/` was made from these sources:

| Source                                                                                                                                 | Used for                                                                                                                         | Licence                                                    | Credit                                                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| OpenStreetMap, extract by [Geofabrik](https://download.geofabrik.de/europe/germany/baden-wuerttemberg.html)                            | paths, places and building outlines; forests and water for the 3D trees                                                          | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) | © OpenStreetMap contributors, [openstreetmap.org/copyright](https://www.openstreetmap.org/copyright)                                                |
| LGL Baden-Württemberg, [open data](https://opengeodata.lgl-bw.de): DGM1, nDOM1, LoD2, DOP20                                            | heights and gradients of paths, buildings and trees of the shade model, terrain, buildings, trees and roof photos of the 3D view | [dl-de/by-2-0](https://www.govdata.de/dl-de/by-2-0)        | Datenquelle: LGL, www.lgl-bw.de, dl-de/by-2-0                                                                                                       |
| Landeshauptstadt Stuttgart, Amt für Umweltschutz, [Lärmkartierung](https://opendata.stuttgart.de/de/dataset/laermkartierung)           | noise                                                                                                                            | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)  | Datenquelle: Landeshauptstadt Stuttgart, Amt für Umweltschutz – Lärmkartierung Stuttgart; not legally binding                                       |
| Landeshauptstadt Stuttgart, Stadtmessungsamt, [Kleinräumige Gliederung](https://opendata.stuttgart.de/dataset/kleinraumige-gliederung) | city districts                                                                                                                   | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)  | Landeshauptstadt Stuttgart, Stadtmessungsamt, CC BY 4.0                                                                                             |
| LUBW, [Klimaatlas BW](https://www.klimaatlas-bw.de/download), wind field 1,000 m                                                       | wind                                                                                                                             | [dl-de/by-2-0](https://www.govdata.de/dl-de/by-2-0)        | Datengrundlage: Klimaatlas BW der LUBW (www.klimaatlas-bw.de), Datenlizenz Deutschland – Namensnennung – Version 2.0, 2026                          |
| BKG, [VG25](https://gdz.bkg.bund.de/index.php/default/verwaltungsgebiete-1-25-000-stand-31-12-vg25.html)                               | outlines of city and state                                                                                                       | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)  | © [BKG](https://www.bkg.bund.de) (2026) CC BY 4.0, [Datenquellen](https://sgx.geodatenzentrum.de/web_public/gdz/datenquellen/datenquellen_vg25.pdf) |
| MobiData BW / NVBW, [Barrierefreiheit an Haltestellen](https://mobidata-bw.de/dataset/daten-barrierefreiheit)                          | details of lifts, ramps, escalators and stairs at stations                                                                       | [dl-de/by-2-0](https://www.govdata.de/dl-de/by-2-0)        | Datenquelle: MobiData BW / NVBW – Barrierefreiheit an Bahnhöfen (SPNV) und Bushaltestellen (ÖPNV), dl-de/by-2-0                                     |

**Changes:** the data were cut to Stuttgart, cleaned, simplified, joined and turned into new values (gradient, shade, felt
temperature, relative wind exposure, accessibility classes). Shade, heat and wind are model results of this project, not
official data. The 3D trees were derived from the surface model, the colours of buildings and trees from the aerial
photos. The façades in 3D are drawn by rules and do not show the real ones.

**Licence of the result:** the path and place data are a derived database of OpenStreetMap and are available under the
[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The credits of the other sources apply as well.

## Services

| Service                                                                     | Used for                     | Terms                                                                                                                          |
| --------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| [OpenFreeMap](https://openfreemap.org/)                                     | vector map and its fonts     | © [OpenMapTiles](https://www.openmaptiles.org/), data © OpenStreetMap contributors                                             |
| [OpenStreetMap tiles](https://operations.osmfoundation.org/policies/tiles/) | standard background map      | © OpenStreetMap contributors, tile usage policy of the OSMF                                                                    |
| [OpenTopoMap](https://opentopomap.org/about)                                | topographic map              | style © OpenTopoMap ([CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)), data © OpenStreetMap contributors, SRTM |
| LGL Baden-Württemberg, DOP20                                                | aerial photos                | LGL-BW (2026), dl-de/by-2-0, www.lgl-bw.de                                                                                     |
| [Photon](https://photon.komoot.io/) by komoot                               | place search                 | data © OpenStreetMap contributors                                                                                              |
| [Open-Meteo](https://open-meteo.com/)                                       | weather                      | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)                                                                      |
| [MET Norway](https://api.met.no/)                                           | weather, if Open-Meteo fails | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)                                                                      |

## Software, font and icons

The licence texts are published with the app: <https://sonnenpfad-stuttgart.de/licences.txt>

|                                                                          |                             |
| ------------------------------------------------------------------------ | --------------------------- |
| [MapLibre GL JS](https://maplibre.org/)                                  | BSD 3-Clause                |
| [three.js](https://threejs.org/)                                         | MIT                         |
| [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/) | SIL Open Font License 1.1   |
| [Tabler Icons](https://tabler.io/icons) (`public/icons.svg`)             | MIT                         |
| Symbols of the places (`src/assets/places`), from the atlas              | CC0 1.0                     |
| Logo and navigation symbols                                              | drawn for this project, MIT |
