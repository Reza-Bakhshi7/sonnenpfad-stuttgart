# How a route is chosen

Every path piece has a cost: its length times a factor. The route with the lowest sum wins.

## Shade and sun

`factor = 1 + 1.6 × share of the piece in the wrong light`

With "shade", a piece in full sun counts 2.6 times its length, so a detour through the shade is worth it up to that
point. The share is calculated for the chosen moment with a test point every 4 m along the piece, from the heights of
buildings and tree crowns. Trees without leaves (November to March) give no shade. Below 2° of solar altitude there is no
shade calculation and the route is the direct one.

## Requirements

A value in the data can mean three things:

- **It breaks a requirement:** the piece is not used.
- **It is usable but worse:** the piece costs more.
- **It is unknown:** the piece stays usable, costs a little more, and the result says how much of the route has no data.
  Excluding unknown pieces would cut off large parts of the city; calling them accessible would be wrong.

|                     | not used                                                             | speed                              |
| ------------------- | -------------------------------------------------------------------- | ---------------------------------- |
| Walking             |                                                                      | 75 m/min, 1 min per 10 m of ascent |
| Wheelchair          | stairs, escalators, poor surface, `wheelchair=no`, gradient over 6 % | 60 m/min, 1.4 min                  |
| Power wheelchair    | the same, gradient over 10 %                                         | 75 m/min, 0.5 min                  |
| Walker or cane      | stairs, escalators, poor surface, gradient over 10 %                 | 50 m/min, 1.6 min                  |
| Blind or low vision |                                                                      | 65 m/min, 1.1 min                  |
| Pushchair           | stairs, escalators, poor surface, gradient over 12 %                 | 65 m/min, 1.2 min                  |

The weights are in [src/engine/profiles.js](../src/engine/profiles.js). They also make walkers prefer paths with benches,
and blind people crossings with sound, vibration or tactile paving and stairs with handrails.

6 % follows the
[checklist of the Bundesfachstelle Barrierefreiheit](https://www.bundesfachstelle-barrierefreiheit.de/SharedDocs/Downloads/DE/Veroeffentlichungen/checkliste-paragraf-8-bgg.pdf?__blob=publicationFile&v=5).
The other limits and all speeds are assumptions that have not been tested with the people concerned.

Paths that are closed to pedestrians are never used.

## If nothing fits

Requirements are dropped one after the other: gradient, surface, wheelchair suitability, escalators, stairs. The first
step that gives a route is used, and every piece that breaks an original requirement is drawn in orange with the reason.
If there is no path within 50 m of a point, the search widens to 300 m, 1.5 km and 5 km; the result says how far away the
route starts.

## Signal crossings

The colours follow the pedestrian atlas and count how many of three aids are recorded: sound, vibration, tactile paving.
Only the 2,031 crossings with traffic signals are shown and count for the routes of blind people.

|               | rule                          | crossings |
| ------------- | ----------------------------- | --------- |
| well equipped | two or three aids             | 593       |
| partly        | one                           | 553       |
| none          | all three recorded as missing | 480       |
| unknown       | everything else               | 405       |

Crossings, kerbs and barriers are points beside the network and not tied to a path piece, so they are shown but do not
exclude a path.
