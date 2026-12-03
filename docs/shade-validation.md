# Shade validation on site

Checks whether the app's shadow model (buildings and trees of the pedestrian atlas, sun position, leaves April–October) matches what a person sees on a footway.

## Recording

1. Open `https://sonnenpfad-stuttgart.de/?validierung=1` on a phone, ideally on a sunny day.
2. Stand on the footway, wait until the GPS is steady, look at the ground where you stand and tap **Sonne**, **Halbschatten** or **Schatten**. Points with a GPS accuracy worse than 25 m are refused.
3. The model is not shown while recording, so the observation stays blind.
4. Points stay on the phone. **CSV exportieren** shares or downloads them.

Suggested sample: about 15 places in different districts (narrow streets, open squares, tree-lined paths, slopes), each at two times of day (late morning and afternoon), so that each place is seen once in sun and once in shade where possible. Winter tests buildings and evergreen trees; a second round between April and October tests deciduous trees.

## Evaluation

```
node scripts/shade-validation.mjs schatten-beobachtungen.csv bericht.md
```

For each point the script computes the model shade at that time: the spot and eight points on a circle of the GPS accuracy (3–15 m). Model shade from 80 %, sun up to 20 %, otherwise "edge". The report gives agreement and Cohen's kappa on the clear cases (seen sun or shade, model sun or shade), counts half shade and edges apart, skips points with the sun below 2°, and lists every point.

Limits: GPS accuracy near shadow edges, terrain shading (hills) is not part of the model, tree heights and crowns are estimates, and scaffolding, awnings or parked vehicles are not in the data.
