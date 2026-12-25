# Runbook

|            |                                                                                                      |
| ---------- | ---------------------------------------------------------------------------------------------------- |
| Site       | `https://sonnenpfad-stuttgart.de`, Cloudflare Worker `sonnenpfad-stuttgart`                          |
| Publishing | every push to `main`: `npm run build`, `npx wrangler deploy` in Cloudflare                           |
| Routes     | `https://138.2.184.1/profile-v2/`, virtual machine at Oracle, [routing-server.md](routing-server.md) |
| Numbers    | [admin page](admin.md)                                                                               |
| Backups    | daily, [backup-and-restore.md](backup-and-restore.md)                                                |

## Something is wrong

| What you see                       | Look at                                               | Do                                                                         |
| ---------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------- |
| Routes fail or take long           | `/profile-v2/health`                                  | switch to browser routing (below), then restart the service or the machine |
| The machine is stopped             | Oracle console                                        | start it; meanwhile the app routes in the browser                          |
| The site is broken after a release | Cloudflare, Deployments                               | roll back there, then revert the merge                                     |
| The map stays empty                | `https://tiles.openfreemap.org`, WebGL in the browser | wait; other background maps still work                                     |
| No weather                         | `/api/weather`                                        | nothing, the app works without it                                          |

### Browser routing

The browser has a copy of the graph and gives the same routes, only slower.

- On the admin page: **Browser routing**.
- Without the admin page: set `"serverRouting": false` in `public/city-config.json` and push to `main`.

The app also does this by itself when the server does not answer, and tries the server again after a minute.

## After a release

1. The version under "Über" is the new one.
2. A route each with "direct", "shade", "sun" and with a wheelchair.
3. Phone and computer, German and English, 2D and 3D.
4. The admin page shows new numbers and the server report.

## Monitoring

`.github/workflows/uptime.yml` checks site and routing server and opens an issue labelled `outage`, which GitHub sends by
e-mail. GitHub starts the check only every four to nine hours and stops it after 60 days without a commit; it can be
switched on again under Actions.

Oracle may take back a free machine that is idle for a week. `sonnenpfad-ballast` ([ops/ballast](../ops/ballast)) keeps
2.4 GB of memory in use to prevent that, and gives it up first when memory gets short. To install it, copy the script to
`/usr/local/sbin/sonnenpfad-ballast` and the unit to `/etc/systemd/system/`, then
`systemctl enable --now sonnenpfad-ballast`.
