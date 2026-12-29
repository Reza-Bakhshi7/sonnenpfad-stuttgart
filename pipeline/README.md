# Data pipeline

Turns the [Fußgängeratlas Stuttgart](https://github.com/Reza-Bakhshi7/fussgaengeratlas-stuttgart) (a GeoPackage) and open
data of the state survey office into the files of the app. The scripts run by hand on a computer when the data change;
their results are in this repository, the sources are not.

```sh
python -m venv .venv
.venv/bin/pip install -r pipeline/requirements.txt

python pipeline/validate_source.py  Fussgaengeratlas_Stuttgart.gpkg --strict-baseline
python pipeline/city3d/outlines.py
python pipeline/build_city_data.py  Fussgaengeratlas_Stuttgart.gpkg --source-version 2026-12-31 --source-date 2026-09-15
python pipeline/city3d/canopy.py
python pipeline/export_planner_data.py --network Netz_Arbeitsbestand_Stadtbezirke.gpkg --districts OpenData_KLGL_GENERALISIERT.gpkg
python pipeline/export_boundaries.py --atlas Fussgaengeratlas_Stuttgart.gpkg --vg25 DE_VG25.gpkg
python pipeline/export_district_report.py --results Analyse --atlas Fussgaengeratlas_Stuttgart.gpkg
npm test
```

1. **validate_source** checks layers, fields, geometry types and ids against `data_catalog.json`. `--strict-baseline`
   also demands exactly the released file; leave it out for a new edition of the atlas.
2. **build_city_data** writes `data/city`: paths with their themes, places, buildings and trees in 1 km tiles. Official
   buildings that are not in the atlas are added for the shade; `city3d/outlines.py` gets them from the 3D models
   ([data needed](city3d/README.md)).
3. **export_planner_data** writes the network of the analysis.
4. **export_boundaries** writes the outlines of city and state.
5. **export_district_report** writes the figures of the districts and the values around the houses. `Analyse` is the
   folder with the layers of the network analysis.

`city3d/` makes the ground, buildings, trees and roof photos of the 3D view ([README](city3d/README.md)), `server/` the files
that app and routing server have in common ([docs/routing-server.md](../docs/routing-server.md)).

## Rules

- All sources are opened read-only.
- Coordinates in `data/city` are metres, x east and y north of 9.18° E, 48.777° N.
- Paths closed to pedestrians, motorways, construction sites and indoor paths are left out.
- Buildings have the height of the official 3D models. One that is missing there keeps the height of the atlas, or 9 m.
- The shade of trees comes from their crowns in the surface model (`city3d/canopy.py`). The trees of the atlas are only
  shown and counted.
- Missing heights of a path come from its neighbours. If there are none, the path has no uphill direction. The gradient
  of such a path is unknown, never 0.

## Files in `data/city`

|                                                                 |                                                                                         |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `display/`                                                      | per tile: straight path pieces, their number, the values of the eight themes, places    |
| `shade/`                                                        | per tile: outlines and heights of buildings, position, height and crown radius of trees |
| `poi-details.json`                                              | attributes of the places for the popups                                                 |
| `slope-directions.bin`, `step-flags.bin`, `structure-flags.bin` | one byte per path piece: uphill direction (−1, 0, 1), stairs, bridge (1) and tunnel (2) |
| `planner/`                                                      | per district: sections with all attributes                                              |
| `planner/report.json`, `planner/around/`                        | figures of the 23 districts; the same within 250 m, one byte per cell of 50 m           |
| `routing/`                                                      | the graph of the routing server for routes in the browser                               |

`npm run tiles` cuts these into the smaller files the browser loads.

## Graph in `routing/`

Little-endian. `nodes-*.tile`: x and y as float32. `edges-*.tile`: 48 bytes per piece.

| Byte   | Type    |                                                               |
| ------ | ------- | ------------------------------------------------------------- |
| 0, 4   | uint32  | first and last node                                           |
| 8      | float32 | length in metres                                              |
| 12, 16 | float32 | gradient in %, without and with direction; NaN if unknown     |
| 20, 24 | float32 | height at both ends                                           |
| 28     | int8    | one way: 1 forward, −1 backward, 0 both                       |
| 29     | uint8   | 1 stairs, 2 covered                                           |
| 32     | uint16  | 1 tactile paving, 2 handrail, 8 escalator                     |
| 34, 35 | uint8   | surface and kind of path: 1 good, 2 medium, 3 poor, 0 unknown |
| 38, 40 | uint16  | metres to the next bench and shelter                          |
| 42     | uint8   | equipment of the signal crossing: 0 unknown to 3 good         |
| 43     | uint8   | wheelchair: 1 yes, 2 limited, 3 no, 0 unknown                 |

`snap-index-*.json` lists the edges in each cell of 500 m.
