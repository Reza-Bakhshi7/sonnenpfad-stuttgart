# Analysis of the walking network

On a computer: **Stadt erkunden**, tab **Analyse**.

**Network:** 63,012 sections with 4,305 km, cut at the borders of the 23 districts. This is the working network of the
master's thesis behind the atlas.

**Filters:** districts, and any number of attributes. All conditions have to be met at the same time. Numbers can be
greater, less, equal or between; categories "only these" or "all but these".

**Missing values** mean _not recorded_, not _no_. Every filter has a switch for them. Two special cases:

- The noise map of the city starts at 55 dB, so a section without a value is quiet.
- Gradients over 30 % on paths without stairs are errors of the terrain model and are treated as missing (328 sections).

**Link:** the address contains districts and filters, so a link opens the same result.

**Export:** the matching sections as CSV (UTF-8, geometry as WKT) or GeoJSON, in WGS 84, simplified to 0.5 m. The files
fall under the ODbL 1.0, © OpenStreetMap contributors. With a tick the file holds only the length and the attributes of the
filters. The places in the chosen area can be added by kind: they appear on the map and come as one file per kind.

Some columns of the places in the atlas hold the value of a neighbouring OpenStreetMap tag. `scripts/correct-places.js`
puts them right for map, popup, export and routing, `pipeline/export_district_report.py` for the district report.

## Report on the districts

Tab **Bezirke**: 20 topics and the overall ranking for the 23 districts, with the figures of the
[network analysis](https://github.com/Reza-Bakhshi7/fussgaengeratlas-stuttgart). Kerbs are left out, because they are not
recorded everywhere. Crossings with sound and vibration, and with them the overall ranking, differ from the published
slides, which still use the shifted columns (see above).

- **Districts:** share of the walking network or objects per km², in five groups of about the same size.
- **Houses:** close up and in 3D every house has the colour for the same figure within 250 m around it. The limits between
  the colours lie halfway between two groups of districts. Where hardly any path is (less than 150 m), houses stay
  neutral. For the ranking and for plain numbers they have the colour of their district.
- **Link:** `bericht=slope` opens a topic, `bericht=slope-10` a district.
