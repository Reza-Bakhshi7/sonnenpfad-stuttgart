# Routing server

`uvicorn app:app` on port 8002 of the server, published by Nginx under `/profile-v2/`. Operation and updates:
[docs/routing-server.md](../../docs/routing-server.md). Rules: [docs/routing.md](../../docs/routing.md).

| File                                |                                                                             |
| ----------------------------------- | --------------------------------------------------------------------------- |
| `app.py`                            | HTTP interface: checks requests, lets others wait                           |
| `engine.py`                         | graph in memory, search, answer                                             |
| `sonnenpfad_profile_rules.py`       | requirements and costs, the same as `src/engine/profiles.js` and `costs.js` |
| `shadows.py`, `shade_tiles.zip`     | shadow model, the same as `src/engine/shadows.js`                           |
| `profile_api.py`, `routing_core.py` | read-only database session, and the same search in SQL to compare with      |
| `gap_supplement.json`               | paths of the atlas that the graph in the database lacks                     |
| `poi_points.json`                   | benches, shelters and signal crossings                                      |
| `smoke_v2.py`                       | calculates routes on the running service, after each update                 |

Tests: `python -m unittest` in this folder. They need fastapi, numpy and shapely, but no database.
