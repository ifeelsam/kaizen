<p align="center">
  <img src="docs/images/kaizen-hero.png" alt="Kaizen: small steps, every week. The Today and Progress screens on a phone." width="100%">
</p>

# Kaizen

**Small steps, every week.**

Kaizen is a fitness and nutrition tracker built around one idea: the people who get fitter are the ones who keep showing up, so the app should make showing up easy. *Kaizen* is the Japanese word for steady, continuous improvement.

It is one calm app for training and food. You plan your week, log a workout or a meal in seconds, and watch your trend move over time. Nothing nags, nothing shames a missed day, and one salty dinner does not wreck your graph.

## What we believe

- **Your data is yours.** Everything lives on your phone first and works with no signal. If you want sync between phones, a backup, or a web dashboard, you can run your own small server. There is no account with us, and no one else holds your history.
- **Calm over clever.** A rest day or a swapped day never breaks your streak. Weight is shown as a smoothed trend, not a daily verdict. Late in the evening the app does not point out the meal you skipped.
- **Fast beats thorough.** Logging should take seconds, not minutes. A set is a couple of taps. A meal should be even quicker.
- **Honest numbers.** Calories, trends and records are worked out from what you actually logged. The app tells you what it knows and how sure it is.
- **Made to be shared.** Kaizen is built so a friend can install it and make it theirs.

## What it does today

- **Train.** Pick a program (or let Kaizen suggest one for your week), start a workout, log sets with a rest timer, swipe the workout down to keep using the app while it runs, and see your records and history. Exercise photos and a guide for every move.
- **Eat.** Search a food list with Indian home food built in (roti, dal, katori and bowl portions), keep favourites, make your own foods, and scan a barcode on packaged food.
- **Measure.** Waist, hips, chest, arm and thigh by date with the change since you started, and progress photos that stay on your phone.
- **See.** Rings for calories, protein and steps. Your weight trend and pace toward a goal. Weekly workout streaks. What you really burn, worked out from your food and your weight.
- **Sync with Health Connect** on Android, if you want it.
- **Your data, in and out.** Export everything as JSON or CSV, and bring a Kaizen export or a CSV of weigh-ins back in. Reminders for your workout days, and an alert when a rest ends.
- **Your own server, optional.** One small container gives you sync between phones, nightly backups, a web dashboard, and invite links for family and friends. A wiped phone comes back by signing in.

## Install

**The app (Android).** Download the APK from the [Releases page](../../releases) and open it on your phone. Android will ask you to allow installs from your browser or files app once. It works on its own, with no account.

**The server (optional).** To sync between phones, keep nightly backups and get a web dashboard, run the server on a computer, NAS or Raspberry Pi 4 or later with Docker. Save this as `docker-compose.yml`:

```yaml
services:
  kaizen:
    image: ifeelsam/kaizen:latest
    ports:
      - "8420:8420"
    volumes:
      - fitness-data:/data
    environment:
      PUBLIC_URL: http://YOUR-SERVER-ADDRESS:8420
    restart: unless-stopped
volumes:
  fitness-data:
```

Run `docker compose up -d`, open `http://YOUR-SERVER-ADDRESS:8420` and create the admin account straight away (the first visitor gets to). Then, in the app, **Settings, Connect a server**, and use the same address. Make an invite link in the dashboard for each person who joins. Plain `http://` is fine on your home network or over Tailscale; put a reverse proxy with https in front to reach it from the internet. If port 8420 is taken, change the left number and `PUBLIC_URL`. To update: `docker compose pull && docker compose up -d`, and update the server before the app. Every setting is listed on the [Docker Hub page](https://hub.docker.com/r/ifeelsam/kaizen).

## Where we are

Kaizen is on **Android** and in active development. The iPhone app does not exist yet, and some parts are still being tested on real phones, so expect rough edges.

Releases (with the Android app to download) are on the [Releases page](../../releases), and every change is written up in the [changelog](CHANGELOG.md).

## Roadmap

We want the roadmap to be public and shaped by the people who use the app. This is where it stands; items link to an issue when there is one.

**Done**
- A complete app on one phone: onboarding and goals, program picker, live workouts, food log, stats, Health Connect.
- Your own server: accounts, sync, backups, dashboard, restore a wiped phone.
- A live workout that follows you around the app, with a notification while you are away.
- What you really burn, and a target that can adjust to it.
- Body measurements and progress photos, reminders, export and import.
- A public server image and an install guide.

**Now: fast logging** (the goal is a meal logged in under ten seconds)
- Barcode scanning for packaged food. Built, being tested.
- The full Indian food catalog, searched through your server. [#1](../../issues/1)
- Type a meal in plain words ("2 rotis, dal makhani") and have it filled in for you, with you confirming each item.

**Next: share it**
- An iPhone app with Apple Health.
- Bringing in more from other apps (a Kaizen export and weigh-in CSVs already work; food and workouts do not yet).

**Later, and ideas we like**
- Swap an exercise mid-workout when a machine is taken.
- Warm-up sets and a plate calculator.
- Notes on a set or a whole session.
- Recipes, built from your own foods.

Have an idea, or something that annoyed you in a workout? That is exactly the feedback this roadmap is for.
