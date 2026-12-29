# 3D city

Ground, buildings, trees and roofs of the 3D view, made from open data of the
[state survey office](https://opengeodata.lgl-bw.de) (LGL Baden-Württemberg, dl-de/by-2-0).

The raw data stay outside the repository. `CITY3D_WORK` names their folder (default
`work/city3d`):

|                        |                                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------ |
| `raw/lod2/`            | 3D building models LoD2, CityGML                                                                       |
| `raw/ndom1/`           | normalised surface model nDOM1, the zip files as downloaded                                            |
| `raw/dgm1.vrt`         | terrain model DGM1 as one virtual raster                                                               |
| `raw/dop20.tif`        | aerial photo DOP20 as one mosaic                                                                       |
| `cache/osm_polys.gpkg` | polygons from an OpenStreetMap extract: `ogr2ogr cache/osm_polys.gpkg stuttgart.osm.pbf multipolygons` |

```sh
python rasters.py     # everything onto one local grid of metres
python terrain.py     # ground
python buildings.py   # walls and roofs, and simple blocks for the distance
python trees.py       # single trees from the surface model
python roofs.py       # the aerial photo, cut out along the roofs
python outlines.py    # outlines and heights of buildings for the shade on paths (only needs raw/lod2)
python canopy.py      # height of the tree crowns for the shade, after build_city_data.py
```

`rasters.py` and `terrain.py` need GDAL on the PATH. The formats are described at the top of each script; the browser reads them in
`src/map/city3d/decode.js`.

Shadows on the map and routes use the simpler buildings in `data/city/shade` and the crowns in `public/city3d/canopy`,
on which the routing server is based as well.
