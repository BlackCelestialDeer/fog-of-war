# Fog of War

A spoiler-free watcher for the League of Legends esports season: every LCK and LEC series Caedrel uploads
to YouTube, plus First Stand, MSI and Worlds. Static site on GitHub Pages; a GitHub Action writes the data.

## The one rule that overrides everything

Never reveal team names, matchups, scores, results or video titles to the owner unless he mentions them
himself. That covers chat replies, commit messages, PR text, logs, test output and status texts.
- When inspecting `data.json`, `feed.json` or `rosters.json`, print counts and shapes only, never values.
- Commit data changes as "Update data". Code commits describe code, never what the data contains.
- Tests use made-up teams (AAA, BBB, ...) and made-up titles.

## Layout

- `events.json`: what to follow (season, leagues by lolesports slug, `fedBy` for international events).
- `aliases.json`: extra team names that appear in upload titles.
- `scripts/feed.py`: Caedrel's uploads into `feed.json` (RSS, page fallback).
- `scripts/build.py`: lolesports schedule + uploads into `data.json`. Pure functions `build()` and
  `match_videos()` are tested in `tests/test_build.py`.
- `spoiler.js`: the spoiler rule, shared by the app, the player and `tests/spoiler.test.js`. Change it only with tests.
- `progress.js`: progress store and repo sync, shared by the app and the player.
- `index.html`, `app.css`, `app.js`: the app (tabs: Up next, one per league, Internationals; hash routes).
- `player.html`: the spoiler-free YouTube/Twitch player; opened with `s=<series id>` it marks the series
  watched when the video ends and offers the next one.
- `.github/workflows/data.yml`: the data job (10-minute watcher loop; one check on pipeline pushes).

## Checks

    python3 -m unittest discover -s tests
    node tests/spoiler.test.js

The lolesports API is not reachable from Claude's sandbox; real data is only fetched by the GitHub job.
