# Security

Please report a vulnerability privately: **Security** tab, then
[Report a vulnerability](https://github.com/Reza-Bakhshi7/sonnenpfad-stuttgart/security/advisories/new). Only the owner
sees the report. The same way exists for the
[Fußgängeratlas](https://github.com/Reza-Bakhshi7/fussgaengeratlas-stuttgart/security/advisories/new). Only the
published version is supported.

## Rules in this repository

- Secrets live in Cloudflare, GitHub or on the server, never in files, issues or chats. `.dev.vars` is for localhost and
  ignored by Git.
- The routing server accepts browser requests from the addresses of the site only. Do not replace this list by a wildcard.
- The Content-Security-Policy in [public/_headers](public/_headers) lists every service the app may talk to; scripts and
  styles come from the site itself.
- Shared links contain start and destination. Treat them like location data.

## After an incident

Stop or roll back the deployment, replace exposed credentials, keep the logs that explain what happened, write an issue
without secrets or personal data, and publish the fix.
