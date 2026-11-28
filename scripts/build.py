# Builds data.json for the app: every tournament and series of the events in events.json, with broadcast
# days, teams, results and Caedrel's YouTube upload per series. All logic is code; nothing is guessed.
#
# Inputs:  lolesports API (live), events.json (what to follow), aliases.json (team names in titles),
#          feed.json (Caedrel's uploads), rosters.json (player -> team, refreshed daily).
# Output:  data.json. If the schedule can't be read, the previous data is kept and the failure is
#          recorded in its status so the app can show it.
#
# Spoiler safety: this script never prints team names, scores or video titles; logs hold counts only.
import json, re, sys, time, urllib.request
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

API = "https://esports-api.lolesports.com/persisted/gw/"
KEY = {"x-api-key": "0TvQnueqKa5mxJntVWt0w4LpLfEkrV1Ta8rQBb9Z"}   # the public key lolesports.com itself uses
BLOCK_GAP = timedelta(hours=8)        # series of one league closer together than this share a broadcast day
UPLOAD_WINDOW = timedelta(hours=40)   # an upload belongs to a broadcast day that started up to 40h earlier
MAX_PAGES = 60

# Words in titles that are also player names or too common to anchor on.
STOP = set("THE A AN AND OR TO OF ON IN AT FOR VS TAKE TAKES DO DIE GOES HOME LINE SPOT TOP FIRST TEAM MAKE CAN "
           "WINNER LOSER FINAL FINALS BEST ONES TOURNAMENT MEET AGAIN SURVIVE ANOTHER PROMOTION EUROPE NA KOREA "
           "LCK LPL LEC LCS LTA LCP CBLOL MSI WORLDS STAND DOWN KING GOD BACK LAST GAME GAMES DAY WEEK PART SWISS "
           "STAGE ROUND WHO WILL IS IT WINTER SPRING SUMMER SPLIT PLAYOFFS PLAYOFF CUP ROAD BRACKET UPPER LOWER".split())
SKIP_TITLE = re.compile(r"\b(DRAW|PREDICTION|PREDICTIONS|PICK'?EMS?|TIER ?LIST|RECAP|PODCAST|POWER RANK)", re.I)
TAGS = [("first_stand", r"FIRST\s*STAND"), ("worlds", r"WORLDS"), ("msi", r"\bMSI\b"), ("lec", r"\bLEC\b"), ("lck", r"\bLCK\b")]


def get(path, tries=3):
    for i in range(tries):
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(API + path, headers=KEY), timeout=60))
        except Exception as e:
            print(f"  {path[:40]}: try {i+1} failed: {e}")
            time.sleep(10)
    return None


def load(path, default):
    try:
        return json.load(open(path))
    except Exception:
        return default


def iso(t):
    return datetime.fromisoformat(t.replace("Z", "+00:00"))


# ---------- Reading lolesports ----------

def find_leagues(cfg):
    """event key -> lolesports league id, by slug first and name second."""
    d = get("getLeagues?hl=en-GB")
    if not d:
        return None
    leagues = d["data"]["leagues"]
    out = {}
    for ev in cfg["events"]:
        hit = next((l for l in leagues if l.get("slug") in ev.get("slugs", [])), None)
        if not hit:
            hit = next((l for l in leagues if (l.get("name") or "").lower() == ev["name"].lower()), None)
        if hit:
            out[ev["key"]] = hit["id"]
    return out


def tournaments_for(league_id, since, until):
    d = get(f"getTournamentsForLeague?hl=en-GB&leagueId={league_id}")
    if not d:
        return None
    ts = [t for l in d["data"]["leagues"] for t in l.get("tournaments", [])]
    return [t for t in ts if t.get("startDate", "") < until and t.get("endDate", "") >= since]


def schedule_for(league_id, since):
    first = get(f"getSchedule?hl=en-GB&leagueId={league_id}")
    if not first:
        return None
    pages = [first["data"]["schedule"]]
    for d in ("older", "newer"):
        tok = pages[0]["pages"].get(d)
        while tok and len(pages) < MAX_PAGES:
            s = get(f"getSchedule?hl=en-GB&leagueId={league_id}&pageToken={tok}")
            if not s:
                return None
            s = s["data"]["schedule"]; pages.append(s); tok = s["pages"].get(d)
            if d == "older" and s["events"] and min(e.get("startTime", "") for e in s["events"]) < since:
                break
    evs = {e["match"]["id"]: e for p in pages for e in p["events"]
           if e.get("type") == "match" and e.get("startTime", "") >= since}
    return sorted(evs.values(), key=lambda e: (e["startTime"], e["match"]["id"]))


def refresh_rosters(codes):
    """{"players": name -> code, "names": code -> full name}, from lolesports teams. At most once a day."""
    cur = load("rosters.json", {})
    if cur.get("fetched", "") > (datetime.now(timezone.utc) - timedelta(hours=20)).isoformat() and cur.get("players"):
        return cur
    d = get("getTeams?hl=en-GB")
    if not d:
        return cur
    fix = load("aliases.json", {}).get("codeFix", {})
    players, names = {}, {}
    for t in d["data"]["teams"]:
        code = fix.get(t.get("code"), t.get("code"))
        if code not in codes or t.get("status", "active") != "active":
            continue
        if t.get("name"):
            names[code] = t["name"].upper()
        for p in t.get("players") or []:
            name = (p.get("summonerName") or "").upper().strip()
            if len(name) >= 3 and name not in STOP:
                players[name] = code
    if players:
        cur = {"fetched": datetime.now(timezone.utc).isoformat(), "players": players, "names": names}
        json.dump(cur, open("rosters.json", "w"), indent=1, sort_keys=True, ensure_ascii=False)
    return cur


# ---------- Shaping ----------

def tournament_name(slug, event_name, season):
    """lec_split_1_2026 -> Split 1; lec_winter_2026 -> Winter; worlds_2026 -> Worlds."""
    words = [w for w in slug.split("_") if w and w != str(season) and not re.fullmatch(r"(19|20)\d\d", w)]
    drop = {w.lower() for w in event_name.split()} | {"fst"}
    rest = [w for w in words if w.lower() not in drop]
    return " ".join(w.capitalize() for w in rest) or event_name


def build(cfg, fetched, now=None):
    """fetched: {event key: {"tournaments": [...], "events": [...]}} straight from the API."""
    tz = ZoneInfo(cfg.get("timezone", "Europe/Amsterdam"))
    fix = load("aliases.json", {}).get("codeFix", {})
    code = lambda x: "" if x.get("code") in (None, "", "TBD") else fix.get(x["code"], x["code"])
    evcfg = {e["key"]: e for e in cfg["events"]}
    tournaments, series = [], []
    for key, f in fetched.items():
        ev = evcfg[key]
        ts = sorted(f["tournaments"], key=lambda t: t["startDate"])
        for t in ts:
            tournaments.append({"id": t["id"], "event": key, "slug": t["slug"],
                                "name": cfg.get("names", {}).get(t["slug"]) or tournament_name(t["slug"], ev["name"], cfg["season"]),
                                "start": t["startDate"], "end": t["endDate"], "feeders": []})
        # Broadcast days per league: series closer together than BLOCK_GAP share one.
        block = None
        for e in f["events"]:
            t0 = iso(e["startTime"])
            if not block or t0 - block["last"] >= BLOCK_GAP:
                block = {"start": t0, "last": t0}
            block["last"] = t0
            day = t0.astimezone(tz).strftime("%Y-%m-%d")
            tour = next((t for t in reversed(ts) if t["startDate"] <= day <= t["endDate"]), None) or \
                   next((t for t in reversed(ts) if t["startDate"] <= day), None)
            if not tour:
                continue
            teams = e["match"]["teams"]
            a, b = code(teams[0]), code(teams[1])
            done = e.get("state") == "completed"
            res = [x.get("result") or {} for x in teams]
            winner = a if res[0].get("outcome") == "win" else b if res[1].get("outcome") == "win" else ""
            bs = block["start"].astimezone(tz)
            series.append({
                "id": e["match"]["id"], "event": key, "tournament": tour["id"], "block": e.get("blockName") or "",
                "format": f"Bo{(e['match'].get('strategy') or {}).get('count', '')}",
                "day": bs.strftime("%Y-%m-%d"), "time": bs.strftime("%H:%M"),
                "at": t0.astimezone(tz).strftime("%H:%M"), "start": e["startTime"],
                "teamA": a, "teamB": b, "played": done, "winner": winner if done else "",
                "score": f"{res[0].get('gameWins', 0)}-{res[1].get('gameWins', 0)}" if done else "",
                "videoId": "", "dayVideos": [], "_block": block["start"]})
    # order within a tournament = play order
    by_t = {}
    for s in sorted(series, key=lambda s: (s["start"], s["id"])):
        by_t.setdefault(s["tournament"], []).append(s)
    for lst in by_t.values():
        for i, s in enumerate(lst):
            s["order"] = i
    # international events are fed by the earlier tournaments of their fedBy leagues
    for t in tournaments:
        fed = evcfg[t["event"]].get("fedBy", [])
        t["feeders"] = [x["id"] for x in tournaments if x["event"] in fed and x["start"] < t["start"] and x["id"] in by_t]
    tournaments.sort(key=lambda t: (t["start"], t["event"]))
    return tournaments, series


# ---------- Matching Caedrel's uploads ----------

def anchors(title, aliases, players):
    """Team codes a title refers to, by code, name, alias or player name."""
    up = " " + re.sub(r"[^A-Z0-9.' ]", " ", title.upper()) + " "
    words = set(up.split())
    found = set()
    for c, names in aliases.items():
        for n in names:
            if (" " in n and f" {n} " in up) or n in words:
                found.add(c)
    for name, c in players.items():
        if name in words:
            found.add(c)
    return found


def tag_of(title):
    for key, rx in TAGS:
        if re.search(rx, title, re.I):
            return key
    return None


def match_videos(series, feed, rosters):
    manual = load("aliases.json", {}).get("aliases", {})
    codes = {c for s in series for c in (s["teamA"], s["teamB"]) if c}
    names = rosters.get("names", {})
    aliases = {c: [c] + manual.get(c, []) + ([names[c]] if names.get(c) else []) for c in codes}
    players = rosters.get("players", {})
    blocks = {}                                        # (event, block start) -> series in play order
    for s in sorted(series, key=lambda s: s["start"]):
        blocks.setdefault((s["event"], s["_block"]), []).append(s)
    tdays = {}                                         # tournament -> ordered broadcast day starts
    for (ev, b), lst in sorted(blocks.items(), key=lambda kv: kv[0][1]):
        for t in dict.fromkeys(s["tournament"] for s in lst):
            tdays.setdefault(t, []).append((ev, b))
    for s in series:
        s["videoId"], s["dayVideos"] = "", []
    covers, day_parts = {}, {}
    for v in sorted(feed, key=lambda v: v.get("published", "")):
        try:
            pub = iso(v["published"])
        except Exception:
            continue
        title = v.get("title", "")
        if SKIP_TITLE.search(title):
            continue
        tag = tag_of(title)
        cand = [k for k in blocks if k[1] <= pub < k[1] + UPLOAD_WINDOW and (not tag or k[0] == tag)]
        if not cand:
            continue
        found = anchors(title, aliases, players)
        day = re.search(r"\bDAY\s*(\d+)\b", title, re.I)
        week = re.search(r"\bWEEK\s*(\d+)\b", title, re.I)
        part = re.search(r"\bPART\s*(\d+)\b", title, re.I)
        if day and (part or not found):
            # Whole-day upload: "DAY n" (optionally "WEEK w DAY n") of the tournament of the newest candidate day.
            key = max(cand, key=lambda k: k[1])
            tour = blocks[key][0]["tournament"]
            days = tdays.get(tour, [])
            n = int(day.group(1))
            if week:
                wk = {}
                for k in days:
                    wk.setdefault(k[1].isocalendar()[:2], []).append(k)
                weeks = list(wk.values())
                w = int(week.group(1))
                days = weeks[w - 1] if 1 <= w <= len(weeks) else []
            if 1 <= n <= len(days):
                day_parts.setdefault(days[n - 1], []).append((int(part.group(1)) if part else 1, v["id"]))
            continue
        if not found:
            continue
        # Series upload: the newest candidate day where the named teams play exactly one series each.
        for key in sorted(cand, key=lambda k: k[1], reverse=True):
            todays = blocks[key]
            hit = []
            for s in todays:
                named = found & {s["teamA"], s["teamB"]}
                if named and all(sum(1 for x in todays if c in (x["teamA"], x["teamB"])) == 1 for c in named):
                    hit.append(s["id"])
            if 0 < len(hit) <= 4:
                covers[v["id"]] = {"pub": v["published"], "ids": hit, "block": key}
                break
    # fill gaps: a series between two series of the same upload (in play order) belongs to it
    for key, todays in blocks.items():
        ordered = [s["id"] for s in todays]
        owner = {}
        for vid, c in covers.items():
            if c["block"] == key:
                for i in c["ids"]:
                    owner.setdefault(i, []).append(vid)
        for k, sid in enumerate(ordered):
            if sid in owner:
                continue
            before = next((owner[x] for x in reversed(ordered[:k]) if x in owner), [])
            after = next((owner[x] for x in ordered[k + 1:] if x in owner), [])
            common = [v for v in before if v in after]
            if len(common) == 1:
                covers[common[0]]["ids"].append(sid)
    # link: per series the upload covering the fewest series, then the earliest
    best = {}
    for vid, c in covers.items():
        for sid in c["ids"]:
            k = (len(c["ids"]), c["pub"])
            if sid not in best or k < best[sid][0]:
                best[sid] = (k, vid)
    for s in series:
        if s["id"] in best:
            s["videoId"] = best[s["id"]][1]
        s["dayVideos"] = [vid for _, vid in sorted(set(day_parts.get((s["event"], s["_block"]), [])))]


# ---------- Main ----------

def fetch_all(cfg):
    leagues = find_leagues(cfg)
    if leagues is None:
        return None, []
    since = cfg["since"]
    until = f"{int(cfg['season']) + 1}-01-01"
    fetched, missing = {}, [e["key"] for e in cfg["events"] if e["key"] not in leagues]
    for key, lid in leagues.items():
        ts = tournaments_for(lid, since, until)
        evs = schedule_for(lid, since) if ts else []
        if ts is None or evs is None:
            return None, missing
        fetched[key] = {"tournaments": ts, "events": [e for e in evs if e["startTime"] < until]}
    return fetched, missing


def main():
    cfg = load("events.json", {})
    old = load("data.json", {})
    status = old.get("status", {})
    now = datetime.now(timezone.utc).isoformat()[:13] + ":00:00+00:00"   # hour precision: no commit every pass
    fetched, missing = fetch_all(cfg)
    if fetched is None:
        status["schedule"] = {"ok": False, "at": now}
        if old.get("series"):
            old["status"] = status
            json.dump(old, open("data.json", "w"), indent=1, ensure_ascii=False)
        print("schedule unavailable; previous data kept")
        sys.exit(1)
    tournaments, series = build(cfg, fetched)
    codes = {c for s in series for c in (s["teamA"], s["teamB"]) if c}
    rosters = refresh_rosters(codes)
    feed = load("feed.json", {}).get("videos", [])
    match_videos(series, feed, rosters)
    for s in series:
        s.pop("_block", None)
    status["schedule"] = {"ok": True, "at": now}
    fs = load("feed_status.json", {})
    if fs:
        status["feed"] = fs
    status["checked"] = now
    status["missing"] = missing
    # Where the upload history starts: before this, a missing video means "unknown", not "not uploaded".
    status["feedSince"] = min((v["published"] for v in feed if v.get("published")), default="")
    events = [{"key": e["key"], "name": e["name"], "kind": e["kind"]} for e in cfg["events"]]
    out = {"season": cfg["season"], "dryRun": bool(cfg.get("dryRun")), "events": events, "tournaments": tournaments,
           "series": sorted(series, key=lambda s: (s["start"], s["id"])), "status": status}
    json.dump(out, open("data.json", "w"), indent=1, ensure_ascii=False)
    per = {}
    for s in series:
        p = per.setdefault(s["event"], [0, 0, 0])
        p[0] += 1; p[1] += s["played"]; p[2] += bool(s["videoId"] or s["dayVideos"])
    summary = ", ".join(f"{k} {n} series / {pl} played / {v} with video" for k, (n, pl, v) in per.items())
    print(f"::notice title=data::{len(tournaments)} tournaments; {summary}; not found: {missing or 'none'}")


if __name__ == "__main__":
    main()
