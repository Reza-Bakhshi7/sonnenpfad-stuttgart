# Checking the shade on site

Does the calculated shade match what you see on the street?

## Collect

1. Open `https://sonnenpfad-stuttgart.de/?validierung=1` on a phone on a sunny day.
2. Stand on the path, wait until the position is steady, look at the ground and tap **Sonne**, **Halbschatten** or
   **Schatten**. Positions less accurate than 25 m are refused. The app does not show its own result, so that it does not
   influence you.
3. Save the points as CSV. They stay on the phone until then.

About 15 places give a first impression: narrow streets, squares, avenues, slopes, each in the morning and in the
afternoon. In winter you test buildings and evergreen trees, from April to October all trees.

## Evaluate

```sh
node pipeline/shade_validation.js schatten-beobachtungen.csv bericht.md
```

For each observation the script takes the spot and eight points around it, as far away as the position is accurate (3 to
15 m). If at least 80 % of them are in the shade of the model, it says "shade", up to 20 % "sun", in between "edge".

The report gives the agreement and Cohen's kappa for the clear cases. Half shade, edges and a sun below 2° are listed but
not counted.

Not in the model: hills, awnings, scaffolding, parked cars. Tree crowns come from the surface model of the state survey office on a grid of 2 m.
