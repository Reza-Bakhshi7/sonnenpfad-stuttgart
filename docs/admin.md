# Admin page

`https://sonnenpfad-stuttgart.de/admin`. The site does not link to it.

## Login

Password and a one-time code from an authenticator app. There is one account and no registration.

- The Worker stores a PBKDF2 hash of the password, the key of the authenticator app and a session key as secrets
  (`ADMIN_PASSWORD_HASH`, `ADMIN_TOTP_SECRET`, `ADMIN_SESSION_KEY`). If one is missing, the page stays closed.
- Every code works once. After five failed attempts from one connection the login is locked for 15 minutes; the same
  happens after 100 failed attempts from everybody together.
- The session is a random token in a `__Host-` cookie (HttpOnly, Secure, SameSite=Strict); the database holds only its
  hash. It ends with the logout, after 30 minutes without activity, or after 8 hours.
- Requests that change something need the same origin. One connection may send 30 of them per minute (`ratelimits` in
  `wrangler.jsonc`), so that nobody uses up the daily limit of the database.

Set password and authenticator, now or later, in a terminal in this folder:

```sh
npx wrangler login
npm run admin-setup
```

For a new Cloudflare account, create the database first with `npx wrangler d1 create sonnenpfad-platform` and enter its
id in `wrangler.jsonc`.

## Statistics

The app reports what is used, for example "route, wheelchair, shade", and where only
roughly: the district of start and destination and the square kilometre shown on the map. It reports from the published site
only, and not if the browser sends Do Not Track or Global Privacy Control, or after `?zaehlen=aus`.

| Table in D1      | Content                                                                                         |
| ---------------- | ----------------------------------------------------------------------------------------------- |
| `counts`         | totals per day: features, districts, map cells of 1 km, browser family, language, hour          |
| `visitors`       | today only: a hash of address and browser with a random salt, to count visitors                 |
| `settings`       | maintenance, browser routing, how long totals are kept (30 to 760 days), the last server report |
| `security`       | logins, failed logins and changed settings                                                      |
| `admin_sessions` | open sessions                                                                                   |

At night the Worker turns `visitors` into numbers and deletes the hashes together with the salt. Whether somebody comes
back on another day can therefore not be seen. Addresses and coordinates are never stored.

## Server

The routing server sends a report every five minutes ([ops/metrics](../ops/metrics)) with the token `OPS_TOKEN`. After 15
minutes without a report the page shows a warning.

## Switches

- **Maintenance:** visitors see a notice instead of the app.
- **Browser routing:** routes are calculated in the browser instead of on the server, within about a minute.

## Working on it

`npm run demo-data` fills a local database with invented numbers and prints a login for localhost; then
`npm run preview`.
