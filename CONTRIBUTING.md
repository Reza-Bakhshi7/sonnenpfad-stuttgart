# Contributing

Sonnenpfad Stuttgart belongs to and is maintained by Mohammadreza Bakhshi. Bug reports and corrections are welcome as
[issues](https://github.com/Reza-Bakhshi7/sonnenpfad-stuttgart/issues); wrong path data are best corrected directly in
[OpenStreetMap](https://www.openstreetmap.org/).

## Changes

1. Branch from `main`. `main` is what runs on the site: every push to it is published.
2. Run `npm test`, `npm run lint` and, for Python, `ruff check` and `ruff format --check`.
3. Open a pull request. It is merged when CI passes.

Changes to route costs, accessibility rules, privacy or credits need a sentence about the reason in the pull request.

**Texts** of the interface are in [src/i18n](src/i18n), one file per language with the same keys; a test compares them.
In HTML, `data-t` names the key. Keep sentences short and address people with "du".

**Data:** never commit the GeoPackage of the atlas, raw data of the survey office, credentials or personal data. New
sources go into [SOURCES_AND_LICENCES.md](SOURCES_AND_LICENCES.md) and into the list under "Über" in the app.

**Requirements of the mobility groups** exist twice, in [src/engine/profiles.js](src/engine/profiles.js) and
[services/profile-api-v1/sonnenpfad_profile_rules.py](services/profile-api-v1/sonnenpfad_profile_rules.py). Change both;
a test compares them.

## Releases

1. Set the version in `package.json` and `CITATION.cff` and describe the change in `CHANGELOG.md`.
2. Merge. Cloudflare builds and publishes `main`.
3. Check the [list in the runbook](docs/operations-runbook.md#after-a-release), then create tag and release on GitHub.

If something is wrong, revert the merge; Cloudflare publishes the state before.
