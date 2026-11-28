# Fog of War

A spoiler-free watcher for the League of Legends esports season: every LCK and LEC series Caedrel uploads
to YouTube, plus First Stand, MSI and Worlds. Matches stay in the fog until you've earned them by watching.

- **App:** GitHub Pages (`index.html`, `app.js`, `app.css`, `spoiler.js`, `progress.js`, `player.html`). No build step.
- **Data:** `.github/workflows/data.yml` runs `scripts/feed.py` and `scripts/build.py` every 10 minutes
  and commits `data.json` as "Update data".
- **What it follows:** `events.json`. Switch `season` and `since` when a new season starts; tournaments,
  stages and matches come from lolesports.
- **Progress:** in the browser, optionally synced through `progress.json` on the `progress` branch with a
  fine-grained token (this repo, Contents read and write).

## Spoiler rule

1. Within a tournament, a series shows its teams once every earlier series is watched or skipped.
2. A result shows once you watched that series; skipping reveals nothing.
3. A series Caedrel didn't upload within two days skips itself (only within the known upload history).
4. International events stay locked until the league tournaments before them are watched or skipped.
5. "Reveal results" shows a whole tournament, on request.

## Checks

    python3 -m unittest discover -s tests
    node tests/spoiler.test.js
