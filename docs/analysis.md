# Analysis of the walking network

On a computer: **Karte und Analyse**, tab **Analyse**.

**Network:** 63,012 sections with 4,305 km, cut at the borders of the 23 districts. This is the working network of the
master's thesis behind the atlas.

**Filters:** districts, and any number of attributes. All conditions have to be met at the same time. Numbers can be
greater, less, equal or between; categories "only these" or "all but these".

**Missing values** mean _not recorded_, not _no_. Every filter has a switch for them. Two special cases:

- The noise map of the city starts at 55 dB, so a section without a value is quiet.
- Gradients over 30 % on paths without stairs are errors of the terrain model and are treated as missing (328 sections).

**Link:** the address contains districts and filters, so a link opens the same result.

**Export:** the matching sections as CSV (UTF-8, geometry as WKT) or GeoJSON, in WGS 84, simplified to 0.5 m. The files
fall under the ODbL 1.0, © OpenStreetMap contributors.
