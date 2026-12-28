# Sonnenpfad Stuttgart

**Routenplaner für das Gehen in Stuttgart: schattig, sonnig oder direkt, auf Wunsch ohne Treppen und starke Steigungen.**

[**App öffnen: sonnenpfad-stuttgart.de**](https://sonnenpfad-stuttgart.de) · Deutsch und Englisch · kostenlos, ohne Konto · [English version](README.en.md)

![Sonnenpfad Stuttgart](public/preview.jpg)

## Worum es geht

Gewöhnliche Routenplaner suchen den kürzesten Weg. Für viele Menschen zählt etwas anderes: Schatten an heißen Tagen, ein
Weg ohne Stufen, eine geringe Steigung. Sonnenpfad macht die Daten des
[Fußgängeratlas Stuttgart](https://github.com/Reza-Bakhshi7/fussgaengeratlas-stuttgart) dafür nutzbar. Fachleute können
mit denselben Daten das Fußwegenetz der 23 Stadtbezirke auswerten. Atlas und App sind Teil meiner Masterarbeit im
Studiengang Sustainable Mobilities (M.Sc.) an der HfWU Nürtingen-Geislingen.

## Funktionen

- **Routen** zu Fuß, mit Rollstuhl, Elektrorollstuhl, Rollator oder Kinderwagen, für blinde und sehbehinderte Menschen
  oder nach eigenen Regeln. Der Schatten wird für Tag und Uhrzeit aus Gebäuden und Bäumen berechnet. Erfüllt kein Weg
  alle Anforderungen, zeigt die App den besten und markiert die unpassenden Stücke.
- **Navigation** auf dem Smartphone mit Schatten in Echtzeit.
- **Karte und Analyse** am Computer: Steigung, Oberfläche, Schatten, Hitze, Lärm und Wind für 4.300 km Wege, mit Filtern
  und Export als CSV und GeoJSON.
- **3D-Stadt** mit 159.000 vermessenen Gebäuden und 720.000 Bäumen.

## Vom Datensatz zur Anwendung

| Schritt              | Inhalt                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------- |
| 1. Atlas in QGIS     | Wege, Barrieren und Umweltdaten zusammenführen und bewerten                                 |
| 2. Datenaufbereitung | Prüfen und Umwandeln des GeoPackages in Kartenkacheln ([pipeline/](pipeline/README.md))     |
| 3. Routing           | Kostenmodell aus Länge, Schatten und Anforderungen ([docs/routing.md](docs/routing.md))     |
| 4. App               | Karte und Bedienung mit MapLibre GL ([docs/architecture.md](docs/architecture.md))          |
| 5. Prüfung vor Ort   | Anleitung zum Abgleich des Schattens ([docs/shade-validation.md](docs/shade-validation.md)) |

## Grenzen

Sonnenpfad ist ein Prototyp und kein geprüfter Dienst für Navigation, Barrierefreiheit oder Hitzeschutz.

- Angaben zur Barrierefreiheit stammen meist aus OpenStreetMap und sind lückenhaft. Unbekannte Werte werden als unbekannt
  gemeldet und nie als barrierefrei gewertet.
- Schatten ist ein geometrisches Modell mit ebenem Boden, senkrechten Wänden und runden Baumkronen. Hügel, Markisen und
  Wolken werfen darin keinen Schatten.
- Eine Route rechnet mit dem Sonnenstand eines Zeitpunkts, nicht mit dem beim Erreichen jeder Straße.
- Im Atlas fehlen drei Höhenkacheln am Stadtrand. Die Steigung von 67 Wegabschnitten ist dort falsch oder erscheint als
  eben ([Einzelheiten](https://github.com/Reza-Bakhshi7/fussgaengeratlas-stuttgart)).

## Lokal starten

Voraussetzung ist Node.js ab Version 22.13.

```sh
npm ci
npm run dev    # http://localhost:5173
npm test
npm run lint
```

Aufbau, Betrieb und Datenformate beschreibt die [englische Fassung](README.en.md) mit Verweisen auf die Dokumentation in
`docs/`.

## Autor, KI-Einsatz und Lizenz

Autor und Inhaber von Sonnenpfad Stuttgart und Fußgängeratlas Stuttgart ist **Mohammadreza Bakhshi**. Die Entwicklung
erfolgte mit punktueller Unterstützung aus dem MobiData-BW-Team während der Tätigkeit als Werkstudent.

Der Programmcode und die Icons entstanden mit Hilfe generativer KI. Der Autor hat die Ergebnisse getestet, angepasst und
verantwortet sie. Die Masterarbeit dokumentiert diesen Einsatz.

Der Code steht unter der [MIT-Lizenz](LICENSE), die Daten stehen als Ableitung aus OpenStreetMap unter der
[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Alle Quellen und Pflichtangaben:
[SOURCES_AND_LICENCES.md](SOURCES_AND_LICENCES.md). Zitierweise: DOI
[10.5281/zenodo.25661639](https://doi.org/10.5281/zenodo.25661639) und [CITATION.cff](CITATION.cff). Routenanfragen werden
nicht gespeichert, siehe [Datenschutzerklärung](https://sonnenpfad-stuttgart.de/datenschutz).
