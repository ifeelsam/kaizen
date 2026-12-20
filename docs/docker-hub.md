<!-- Text for https://hub.docker.com/r/ifeelsam/kaizen. Paste the short description and everything below the line. -->
Short description (100 characters at most):

    Self-hosted sync, backups and web dashboard for the Kaizen fitness and nutrition tracker.

---

# Kaizen server

**Small steps, every week.**

Kaizen is a fitness and nutrition tracker for your phone: workouts, food, weight, measurements and streaks. It works fully offline. This image is the optional server you run yourself. It adds:

- sync between your phones
- nightly backups
- a web dashboard
- invite links for family and friends
- getting your history back on a new or wiped phone, by signing in

Get the Android app (APK) from [Releases](https://github.com/ifeelsam/kizen/releases); the code is on [GitHub](https://github.com/ifeelsam/kizen).

One container, one volume, one port. Built for `linux/amd64` and `linux/arm64`, so it runs on a PC, a NAS or a Raspberry Pi 4 or later (64-bit).

## Start it

Save this as `docker-compose.yml`:

```yaml
services:
  fitness:
    image: ifeelsam/kaizen:latest
    ports:
      - "8420:8080"
    volumes:
      - fitness-data:/data
    environment:
      PUBLIC_URL: http://YOUR-SERVER-ADDRESS:8420
    restart: unless-stopped

volumes:
  fitness-data:
```

Then:

```sh
docker compose up -d
```

1. Open `http://YOUR-SERVER-ADDRESS:8420` in a browser and create the admin account. Do this straight away: the first visitor gets to create it.
2. In the Kaizen Android app: **Settings → Connect a server**, and enter the same address.
3. To add someone else, create an invite link in the dashboard.

## Settings

| Variable | Default | What it does |
| --- | --- | --- |
| `PUBLIC_URL` | (none) | The address phones use. Invite links are made from it. |
| `BACKUP_HOUR` | `3` | Hour of the nightly backup, 0 to 23 in server time, or `off`. |
| `BACKUP_KEEP` | `14` | How many backups to keep. |
| `BACKUP_DIR` | `/data/backups` | Where backups go. Point it at another disk if you can. |

If port 8420 is taken, change the left number in `ports` and in `PUBLIC_URL`.

## Keep it safe

- Use plain `http://` only on your home network or over Tailscale. To reach it from the internet, put it behind a reverse proxy with https.
- A backup on the same disk does not survive the disk. Mount another one and set `BACKUP_DIR`.

## Update

```sh
docker compose pull && docker compose up -d
```

Your data stays in the volume. Update the server before the app: a newer app stops syncing with an older server (nothing is lost, changes wait on the phone).

## Food data

The built-in Indian food list draws on the Indian Food Composition Tables 2017 (ICMR-National Institute of Nutrition) and the Indian Nutrient Databank (INDB).
