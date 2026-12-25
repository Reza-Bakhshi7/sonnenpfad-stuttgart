# Backup and restore

## What is backed up

A systemd timer on the Oracle VM (`sonnenpfad-backup.timer`, daily 03:30 UTC) runs
`/usr/local/sbin/sonnenpfad-backup` ([ops/backup/sonnenpfad-backup.sh](../ops/backup/sonnenpfad-backup.sh)):

- PostgreSQL database `sonnenpfad` (custom-format `pg_dump`)
- Nginx configuration, systemd units of the Sonnenpfad services, firewall rules, certificates
  and the service code under `/opt/sonnenpfad-*` (without virtual environments)

Everything is encrypted with GPG to the backup **public** key before it leaves the server and
pushed to the private repository `Reza-Bakhshi7/sonnenpfad-backups` with a write-only deploy
key that is valid for that repository alone. Only the two newest snapshots are kept; the
history is replaced on each run, so the repository does not grow.

The **private** key exists only offline with the owner, never in a repository or on the server.
Keep a second offline copy: without the key the backups cannot be read.

`ops/backup/update-backups.ps1` copies the snapshots to the owner's computer and keeps the
eight newest.

## Check

```sh
ssh sonnenpfad-vm 'systemctl list-timers sonnenpfad-backup.timer; journalctl -u sonnenpfad-backup -n 3 -o cat'
```

Every snapshot has `SHA256SUMS` (checksums of the encrypted files) and `INFO` (time, PostgreSQL version).

## Restore

Decrypt the newest snapshot on the computer with the private key:

```sh
export GNUPGHOME=<folder of the private key>
cd sonnenpfad-backups && git pull
cd "$(ls -d 20* | tail -1)" && sha256sum -c SHA256SUMS
cat database.dump.gpg.part* | gpg --decrypt > sonnenpfad.dump
gpg --decrypt server-config.tar.gz.gpg > server-config.tar.gz
```

On a new Ubuntu 24.04 server with PostgreSQL 16, PostGIS and pgRouting:

```sh
sudo -u postgres createdb sonnenpfad
sudo -u postgres pg_restore -d sonnenpfad --no-owner sonnenpfad.dump
sudo tar -C / -xzf server-config.tar.gz   # Nginx, systemd units, /opt/sonnenpfad-*, certificates
sudo systemctl daemon-reload && sudo systemctl enable --now sonnenpfad-profile-v2 nginx
curl -s https://<server>/profile-v2/health
```

Then create the Python environment of the routing service again. If the address of the server
changed, enter the new one in `src/config.js`, `public/_headers` and
`.github/workflows/uptime.yml`. Until the server is back, switch the app to
[browser routing](operations-runbook.md#browser-routing).
