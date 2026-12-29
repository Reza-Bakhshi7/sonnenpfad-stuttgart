# Routing server

A FastAPI service ([services/profile-api-v1](../services/profile-api-v1)) on an Oracle machine, behind Nginx at
`https://138.2.184.1/profile-v2/`. Nginx passes on `health`, `capabilities` and `v1/route` only.

At the start it reads the graph from PostGIS (`routing.walk_edges` and the paths in `gap_supplement.json`) and keeps it
in memory. The database is only read. [routing.md](routing.md) describes the rules.

- Two routes at a time; others wait up to 10 seconds. Nginx allows 5 requests per second and address, 20 in a burst.
- Requests are limited to 16 KB and checked field by field. Browsers may only call it from the addresses of the site.
- The log contains time, status, duration and path, no addresses and no coordinates. The error log of Nginx can contain
  addresses, for example when the limit is exceeded.

## Update

An update reaches visitors at once.

1. Change the code, raise `VERSION` in `app.py`, run the tests:
   `cd services/profile-api-v1 && python -m unittest`
2. `python ops/routing-server/build_update.py` packs everything into `build/update_routing_server.py`.
3. Copy the file to the server and run it with `sudo python3 update_routing_server.py`.

The updater tests the new version in a separate folder, swaps it in, restarts the service and calculates routes for all
groups (`smoke_v2.py`). If anything fails, the previous version comes back.

## New data

After a change of `routing.walk_edges`, run on the server, in the folder of the service and as `sonnenpfad_api`:

- `export_gap_supplement.py`: paths of the atlas that the graph lacks. The service refuses to start with a supplement
  that belongs to another graph (`gap_supplement_stale`).
- `export_server_network.py`: the copy of the graph for the browser (`data/city/routing`).

After new buildings, tree crowns or places, run on your computer `export_shade_tiles.py`, `export_poi_points.js` and
`make_shade_fixture.js`. All five are in [pipeline/server](../pipeline/server).

## Shade

`shadows.py` is a port of `src/engine/shadows.js`. `test_shadows.py` compares it with values calculated in JavaScript for
four moments. Shade is only calculated up to 2 km beside the straight line between start and destination.
