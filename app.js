// Fog of War app. Built around match days: Up next is the day to watch now; league and international tabs
// show the current day, a few next days, and fold the rest away. Reads data.json (written by the GitHub job)
// and your progress (progress.js). Every spoiler decision goes through spoiler.js.
(function () {
  "use strict";
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const TWITCH_LIVE = "https://www.twitch.tv/caedrel";
  const I = {
    play: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>',
    chev: '<svg class="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
    chevD: '<svg class="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    down: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#9AA4B2" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    check: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#7EE0B5" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Watched"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    lock: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#9AA4B2" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>',
    yt: '<svg width="18" height="13" viewBox="0 0 18 13" role="img" aria-label="On YouTube"><rect width="18" height="13" rx="3.2" fill="#FF5A5F" fill-opacity=".8"/><path d="M7.2 3.6v5.8l4.9-2.9z" fill="#fff"/></svg>',
    tabUp: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M10 8.5v7l5.5-3.5z" fill="currentColor"/></svg>',
    tabLeague: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
    tabIntl: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.3 3.8 5.2 3.8 8.5s-1.3 6.2-3.8 8.5c-2.5-2.3-3.8-5.2-3.8-8.5s1.3-6.2 3.8-8.5z"/></svg>',
  };
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const store = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
                  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };

  let data = { events: [], tournaments: [], series: [], status: {} }, loadFailed = false;
  let sp = Spoiler.make(data, Progress.get());
  const ui = { t: store.get("fow-split", {}), open: null, openDay: {}, allDays: {}, showWatched: {}, intro: store.get("fow-intro", 0) };
  let seen = new Set(); try { seen = new Set(JSON.parse(sessionStorage.getItem("fow-seen") || "[]")); } catch (e) {}

  // ---------- Helpers ----------
  const dObj = d => { const x = d ? new Date(d + "T12:00:00") : null; return x && !isNaN(x) ? x : null; };
  const fmtDay = d => { const x = dObj(d); return x ? DOW[x.getDay()] + " " + x.getDate() + " " + MON[x.getMonth()] : "Date to be announced"; };
  const todayKey = () => { const n = new Date(); return n.getFullYear() + "-" + String(n.getMonth() + 1).padStart(2, "0") + "-" + String(n.getDate()).padStart(2, "0"); };
  const relDay = d => { const tk = todayKey(); if (d === tk) return "Today"; const t = dObj(d), n = dObj(tk); if (!t || !n) return fmtDay(d); const k = Math.round((t - n) / 864e5); return k === 1 ? "Tomorrow" : k === -1 ? "Yesterday" : fmtDay(d); };
  const fmtTime = s => { const t = new Date(s.start); return isNaN(t) ? (s.at || s.time || "") : String(t.getHours()).padStart(2, "0") + ":" + String(t.getMinutes()).padStart(2, "0"); };
  const bStart = s => s && s.day && s.time ? new Date(s.day + "T" + s.time + ":00").getTime() : NaN;
  const isLive = s => { const t = bStart(s), n = Date.now(); return !isNaN(t) && !s.played && n >= t - 30 * 6e4 && n <= t + 8 * 36e5; };
  const twitchReady = s => { const t = bStart(s), n = Date.now(); return !isNaN(t) && n >= t && (s.played || n > t + 8 * 36e5); };
  const inDays = ms => { const d = Math.ceil((ms - Date.now()) / 864e5); return d <= 0 ? "today" : d === 1 ? "tomorrow" : "in " + d + " days"; };
  const andList = l => l.length < 2 ? l.join("") : l.slice(0, -1).join(", ") + " and " + l[l.length - 1];
  const ev = k => data.events.find(e => e.key === k) || { key: k, name: k, kind: "league" };
  const evName = k => ev(k).name;
  const isIntl = k => ev(k).kind === "international";
  const evCls = k => isIntl(k) ? "ev-intl" : "ev-" + String(k).replace(/[^a-z0-9]/gi, "");
  const T = tid => sp.ix.tById[tid] || {};
  const fullName = tid => { const t = T(tid); if (!t.id) return ""; const e = evName(t.event); return t.name === e ? e : e + " " + t.name; };
  const leagues = () => data.events.filter(e => e.kind === "league" && data.tournaments.some(t => t.event === e.key));
  const intlKeys = () => data.events.filter(e => e.kind === "international").map(e => e.key);
  const tabOf = k => isIntl(k) ? "intl" : k;
  const watchHref = s => {
    const parts = (s.dayVideos || []).filter(v => /^[A-Za-z0-9_-]{11}$/.test(v));
    const v = s.videoId || parts[0];
    return v ? "player.html?" + new URLSearchParams(Object.assign({ v, s: s.id }, s.videoId ? {} : { part: "1" })) : "";
  };
  const twitchHref = s => "player.html?" + new URLSearchParams({ tw: "1", day: s.day, time: s.time });
  const lastManual = tid => { const P = Progress.get(); const l = (sp.ix.byT[tid] || []).filter(s => P.watched.includes(s.id) || P.skipped.includes(s.id)); return l.length ? l[l.length - 1] : null; };
  const startDay = tid => { const l = sp.ix.byT[tid] || []; return l.length ? l[0].day : T(tid).start; };
  const plural = (n, one, many) => n + " " + (n === 1 ? one : many);

  // ---------- Pieces ----------
  function fogWhy(s) {
    if (!sp.started(s.tournament)) return "Starts " + fmtDay(startDay(s.tournament));
    const lk = sp.lockedBy(s.tournament);
    if (lk.length) return "Unlocks after " + andList(lk.map(fullName));
    if (!s.teamA || !s.teamB) return "Teams follow from earlier results";
    return "Hidden until you get here";
  }
  function matchup(s, small) {
    if (sp.teamsVisible(s)) {
      const res = sp.resultVisible(s), sc = res ? Spoiler.scoreAB(s) : null;
      const cls = t => res && s.winner && s.winner !== t ? " lose" : "";
      const fresh = !seen.has(s.id); if (fresh) seen.add(s.id);
      return '<div class="vs' + (small ? " sm" : "") + (fresh ? " reveal" : "") + '"><span class="tm' + cls(s.teamA) + '">' + esc(s.teamA) + '</span><span class="mid">'
        + (res ? esc(sc[0] + " – " + sc[1]) : "vs") + '</span><span class="tm b' + cls(s.teamB) + '">' + esc(s.teamB) + '</span></div>';
    }
    return '<div class="fogbox' + (small ? " sm" : "") + '">' + esc(fogWhy(s)) + '</div>';
  }
  const who = s => sp.teamsVisible(s) ? esc(s.teamA) + '<span class="v">vs</span>' + esc(s.teamB) : '<span class="bars" aria-label="Teams hidden"><i></i><em>vs</em><i></i></span>';
  function status(s) {
    if (sp.playable(s)) return s.videoId ? "Caedrel's upload" : "Caedrel's day VOD";
    if (isLive(s)) return "Live now";
    if (s.played) return Date.now() - Date.parse(s.start) > 48 * 36e5 ? "Upload unknown" : "Upload expected soon";
    return relDay(s.day) + " · " + fmtTime(s);
  }
  const segs = d => '<div class="segs" aria-hidden="true">' + d.list.map(s => '<i class="' + (sp.isWatched(s.id) ? "d" : sp.isSkipped(s.id) ? "s" : sp.isNext(s) ? "n" : "") + '"></i>').join("") + '</div>';

  // One match day: header, the next series big, the day's series, and day actions.
  function dayCard(d, hero) {
    const nx = d.list.find(s => !sp.isDone(s.id)), idx = nx ? d.list.indexOf(nx) + 1 : 0;
    const left = d.list.filter(s => s.played && !sp.isDone(s.id)).length;
    let h = '<section class="card' + (hero ? " hero" : "") + ' ' + evCls(d.event) + '" aria-label="' + esc(fullName(d.tid) + ", day " + d.n) + '">'
      + '<div class="ch"><span class="l"><span class="badge-ev">' + esc(evName(d.event)) + '</span><span class="t">' + esc((T(d.tid).name === evName(d.event) ? "" : T(d.tid).name + " · ") + "Day " + d.n) + '</span></span><span class="sub">' + relDay(d.day) + '</span></div>'
      + segs(d);
    if (nx) {
      h += matchup(nx, !hero) + '<div class="sub">Series ' + idx + " of " + d.list.length + " · " + esc(nx.format) + " · " + esc(status(nx)) + '</div>';
      if (sp.playable(nx)) h += '<a class="btn primary' + (hero ? " big" : "") + '" data-open="' + esc(nx.id) + '" href="' + watchHref(nx) + '">' + I.play + 'Watch</a>';
      else if (isLive(nx)) h += '<a class="btn light' + (hero ? " big" : "") + '" data-open="' + esc(nx.id) + '" href="' + TWITCH_LIVE + '" target="_blank" rel="noopener">' + I.play + 'Watch live with Caedrel</a>';
    }
    h += '<div class="rows">' + d.list.map(dayRow).join("") + '</div>';
    if (nx) h += '<div class="duo">' + (left ? '<button class="btn sm" type="button" data-act="day-done" data-day="' + esc(d.id) + '">Mark day watched</button>' : '<span></span>')
      + '<button class="btn quiet sm" type="button" data-act="day-skip" data-day="' + esc(d.id) + '">Skip day</button></div>';
    return h + '</section>';
  }

  function dayRow(s) {
    if (sp.isAutoSkipped(s)) return '<div class="sr auto"><div class="h"><span class="tm">' + fmtTime(s) + '</span><span class="who">Not uploaded · skipped for you</span><span></span></div></div>';
    const open = ui.open === s.id, next = sp.isNext(s), watched = sp.isWatched(s.id), skipped = sp.isSkipped(s.id);
    const cls = ["sr"]; if (next) cls.push("next"); if (watched || skipped) cls.push("done"); if (open) cls.push("open");
    const st = next ? "Next" : watched ? I.check : skipped ? "Skipped" : isLive(s) ? '<span class="pill live"><i></i>Live</span>' : sp.hasVideo(s) ? I.yt : "";
    const can = sp.canOpen(s) || sp.isRevealed(s.tournament);
    let h = '<div class="' + cls.join(" ") + '">' + (can ? '<button class="h" type="button" data-row="' + esc(s.id) + '" aria-expanded="' + open + '">' : '<div class="h">')
      + '<span class="tm">' + fmtTime(s) + '</span><span class="who">' + who(s) + '</span><span class="st">' + st + '</span>' + (can ? '</button>' : '</div>');
    if (open && can) h += '<div class="b">' + (sp.resultVisible(s) ? matchup(s, true) : "") + actions(s) + '</div>';
    return h + '</div>';
  }

  function actions(s) {
    const out = [];
    if (sp.hasVideo(s)) out.push('<a class="btn primary sm" data-open="' + esc(s.id) + '" href="' + watchHref(s) + '">' + I.play + (sp.isWatched(s.id) ? "Watch again" : "Watch") + '</a>');
    if (isLive(s)) out.push('<a class="btn light sm" href="' + TWITCH_LIVE + '" target="_blank" rel="noopener">Watch live</a>');
    else if (twitchReady(s)) out.push('<a class="btn sm" data-open="' + esc(s.id) + '" href="' + twitchHref(s) + '">' + (sp.hasVideo(s) ? "Twitch backup" : "Twitch VOD") + '</a>');
    if (sp.isNext(s)) {
      if (s.played) out.push('<button class="btn quiet sm" type="button" data-act="watch" data-id="' + esc(s.id) + '">Mark watched</button>');
      out.push('<button class="btn quiet sm" type="button" data-act="skip" data-id="' + esc(s.id) + '">Skip</button>');
    }
    const last = lastManual(s.tournament);
    if (last && last.id === s.id) out.push('<button class="btn quiet sm" type="button" data-act="undo" data-id="' + esc(s.id) + '">Undo</button>');
    return '<div class="acts">' + out.join("") + '</div>';
  }

  // A compact day line (later or watched days); tap to open its series.
  function dayItem(d) {
    const open = !!ui.openDay[d.id], done = sp.dayDone(d), tk = todayKey(), x = dObj(d.day);
    const end = done ? I.check : d.list.some(isLive) ? '<span class="pill live"><i></i>Live</span>' : sp.dayReady(d) ? '<span class="pill ready">Ready</span>'
      : d.day >= tk ? '<span class="num">' + fmtTime(d.list[0]) + '</span>' : "";
    const n = d.list.length, w = d.list.filter(s => sp.isWatched(s.id)).length;
    let h = '<div class="' + evCls(d.event) + '"><button class="item" type="button" data-day-toggle="' + esc(d.id) + '" aria-expanded="' + open + '"><span class="date">'
      + (x ? '<small>' + DOW[x.getDay()] + '</small><b>' + x.getDate() + '</b>' : "") + '</span><span class="tx"><span class="t1">Day ' + d.n + (d.day === tk ? " · today" : "") + '</span><span class="sub">'
      + (x ? MON[x.getMonth()] + " " + x.getDate() + " · " : "") + plural(n, "series", "series") + " from " + fmtTime(d.list[0]) + (w && !done ? " · " + w + " watched" : "") + '</span></span><span class="end">' + end + (open ? I.chevD : I.chev) + '</span></button>';
    if (open) h += '<div class="dayx"><div class="rows">' + d.list.map(dayRow).join("") + '</div></div>';
    return h + '</div>';
  }

  function startCard(t) {
    const day = startDay(t.id), x = dObj(day), first = (sp.ix.byT[t.id] || [])[0];
    const nd = sp.days(t.id).length, lk = (t.feeders || []).filter(f => !sp.tDone(f));
    let h = '<section class="card ' + evCls(t.event) + '"><div class="start"><div class="cal">' + (x ? '<small>' + MON[x.getMonth()] + '</small><b>' + x.getDate() + '</b>' : "<b>?</b>") + '</div>'
      + '<div class="tx"><div class="ttl">' + esc(fullName(t.id)) + '</div><div class="sub">Starts ' + esc(fmtDay(day)) + (first ? " · " + fmtTime(first) : "") + (x ? " · " + inDays(x.getTime()) : "")
      + (nd ? " · " + plural(nd, "match day", "match days") : "") + '</div></div></div>';
    if (lk.length && !Progress.get().unlocked.includes(t.id))
      h += '<div class="sub">Opens once ' + esc(andList(lk.map(fullName))) + (lk.length === 1 ? " is" : " are") + ' watched, since who qualified tells you how those went.</div><button class="link" type="button" data-act="unlock" data-tid="' + esc(t.id) + '">Unlock early</button>';
    return h + '</section>';
  }
  function lockCard(t) {
    return '<div class="lockc"><div class="ch"><span class="ttl" style="font-size:16px">' + esc(fullName(t.id)) + '</span>' + I.lock + '</div><div class="sub">In the fog until you finish '
      + esc(andList(sp.lockedBy(t.id).map(fullName))) + '. Who plays here tells you how those went.</div><button class="link" type="button" data-act="unlock" data-tid="' + esc(t.id) + '">Unlock anyway</button></div>';
  }

  // Current day, a few next days, folded later and watched days, the reveal link.
  function tournamentBody(tid, opts) {
    const o = Object.assign({ hero: false, later: 3, progress: true }, opts);
    const t = T(tid), ds = sp.days(tid);
    if (!ds.length) return '<div class="empty">No match days scheduled yet.</div>';
    if (!sp.started(tid)) return startCard(t);
    if (sp.isLocked(tid)) return lockCard(t);
    const cur = sp.currentDay(tid), ci = cur ? ds.indexOf(cur) : ds.length;
    const doneDays = ds.filter(sp.dayDone), later = ds.slice(ci + 1).filter(d => !sp.dayDone(d));
    let h = "";
    if (o.progress) h += '<div class="prog ' + evCls(t.event) + '"><div class="ch"><span>' + (cur ? "Day " + cur.n + " of " + ds.length : "All " + ds.length + " days done") + '</span><span>'
      + plural(doneDays.length, "day", "days") + ' watched</span></div><div class="segs" aria-hidden="true">' + ds.map(d => '<i class="' + (sp.dayDone(d) ? "d" : d === cur ? "n" : "") + '"></i>').join("") + '</div></div>';
    h += cur ? dayCard(cur, o.hero) : '<div class="card ' + evCls(t.event) + '"><div class="ttl">' + esc(fullName(tid)) + ' done</div><div class="sub">Every match day watched or skipped.</div></div>';
    if (later.length) {
      const all = ui.allDays[tid], show = all ? later : later.slice(0, o.later);
      h += '<div class="sec"><h2 class="cap">Next match days</h2><div class="list">' + show.map(dayItem).join("") + '</div>'
        + (later.length > show.length ? '<button class="link" type="button" data-act="alldays" data-tid="' + esc(tid) + '">Show all ' + later.length + ' later days</button>' : "") + '</div>';
    }
    if (doneDays.length) {
      const open = ui.showWatched[tid];
      h += '<div class="sec"><button class="item" type="button" data-act="watched" data-tid="' + esc(tid) + '" aria-expanded="' + !!open + '"><span class="ico ok">' + I.check + '</span><span class="tx"><span class="t1">'
        + plural(doneDays.length, "match day", "match days") + ' watched</span><span class="sub">' + (open ? "Hide" : "Show") + ' them</span></span>' + (open ? I.chevD : I.chev) + '</button>'
        + (open ? '<div class="list">' + doneDays.map(dayItem).join("") + '</div>' : "") + '</div>';
    }
    h += sp.isRevealed(tid) ? '<button class="link" type="button" data-act="hide" data-tid="' + esc(tid) + '">Hide results</button>'
      : '<button class="link" type="button" data-act="reveal" data-tid="' + esc(tid) + '">Reveal all results</button>';
    return h;
  }

  // ---------- Up next ----------
  function viewUp() {
    let h = '<div class="view">';
    if (!ui.intro) h += '<section class="intro" aria-label="Welcome"><h2>Watch the season without spoilers</h2><ul>'
      + '<li>Every <b>LCK and LEC</b> match day Caedrel puts on YouTube, plus <b>First Stand, MSI and Worlds</b>.</li>'
      + '<li>Teams stay <b>in the fog</b> until you reach their series; results show only after you watched.</li>'
      + '<li>Press <b>Watch</b>. When a video ends, it is ticked off and the next one is ready.</li></ul>'
      + '<button class="btn sm" type="button" data-act="intro">Got it</button></section>';
    if (!data.series.length) {
      return h + '<div class="empty">' + (loadFailed ? 'Couldn\'t load the schedule.<button class="btn sm" type="button" data-act="retry">Try again</button>' : "Loading the season…") + '</div></div>';
    }
    const cont = sp.continueOne(), queue = sp.queue();
    h += '<div class="sec"><h1>Up next</h1>';
    if (cont) h += dayCard(sp.dayOf(cont), true);
    else h += '<div class="empty">' + (queue.length ? "Nothing ready to watch right now. The next match day shows up here once Caedrel's uploads are in." : "All caught up. New match days appear here as they're played.") + '</div>';
    h += '</div>';
    // Other match days ready to watch (the other league), one line each.
    const ready = queue.filter(s => s !== cont && sp.playable(s));
    if (ready.length) h += '<div class="sec"><h2 class="cap">Also ready</h2><div class="list">' + ready.map(readyItem).join("") + '</div></div>';
    const coming = comingUp(queue, cont);
    if (coming.length) h += '<div class="sec"><h2 class="cap">Coming up</h2><div class="list">' + coming.slice(0, 4).map(c => c.html).join("") + '</div></div>';
    return h + '</div>';
  }
  function readyItem(s) {
    const d = sp.dayOf(s), w = d.list.filter(x => sp.isDone(x.id)).length;
    return '<a class="item ' + evCls(s.event) + '" href="#' + esc(tabOf(s.event)) + '"><span class="badge-ev">' + esc(evName(s.event)) + '</span><span class="tx"><span class="t1">'
      + esc((T(s.tournament).name === evName(s.event) ? "" : T(s.tournament).name + " · ") + "Day " + d.n) + '</span><span class="sub">' + esc(fmtDay(d.day)) + " · " + plural(d.list.length, "series", "series")
      + (w ? " · " + w + " watched" : "") + '</span></span>' + I.chev + '</a>';
  }
  // Live internationals, next match days that aren't ready yet, and tournaments about to start.
  function comingUp(queue, cont) {
    const out = [], ik = intlKeys(), now = Date.now();
    const liveS = data.series.find(s => ik.includes(s.event) && isLive(s));
    if (liveS) out.push({ t: 0, html: '<a class="item" href="#intl"><span class="ico live">LIVE</span><span class="tx"><span class="t1">' + esc(fullName(liveS.tournament)) + ' is live</span><span class="sub">Watch along with Caedrel</span></span>' + I.chev + '</a>' });
    queue.filter(s => s !== cont && !sp.playable(s) && !isLive(s)).forEach(s => {
      const d = sp.dayOf(s), x = dObj(d.day);
      out.push({ t: s.played ? now : Date.parse(s.start), html: '<a class="item ' + evCls(s.event) + '" href="#' + esc(tabOf(s.event)) + '"><span class="date">' + (x ? '<small>' + DOW[x.getDay()] + '</small><b>' + x.getDate() + '</b>' : "")
        + '</span><span class="tx"><span class="t1">' + esc(fullName(s.tournament)) + ' · Day ' + d.n + '</span><span class="sub">' + esc(status(s)) + '</span></span>' + I.chev + '</a>' });
    });
    data.tournaments.filter(t => !sp.started(t.id) && sp.ix.byT[t.id] && sp.ix.byT[t.id].length).forEach(t => {
      const ms = sp.firstStart(t.id); if (!(ms - now < 60 * 864e5)) return;
      if (out.some(o => o.tid === t.id)) return;
      const x = dObj(startDay(t.id)), lk = (t.feeders || []).filter(f => !sp.tDone(f));
      out.push({ t: ms, tid: t.id, html: '<a class="item dashed ' + evCls(t.event) + '" href="#' + esc(tabOf(t.event)) + '"><span class="date">' + (x ? '<small>' + MON[x.getMonth()] + '</small><b>' + x.getDate() + '</b>' : "")
        + '</span><span class="tx"><span class="t1">' + esc(fullName(t.id)) + ' starts</span><span class="sub">' + esc(fmtDay(startDay(t.id))) + (isIntl(t.event) ? " · watch live with Caedrel" : "")
        + (lk.length && isIntl(t.event) ? " · after " + esc(andList(lk.map(fullName))) : "") + '</span></span><span class="end">' + inDays(ms) + '</span></a>' });
    });
    return out.sort((a, b) => a.t - b.t);
  }

  // ---------- League tab ----------
  function pickTournament(key) {
    const ts = data.tournaments.filter(t => t.event === key);
    if (ts.some(t => t.id === ui.t[key])) return ui.t[key];
    const q = sp.queue().find(s => s.event === key);
    if (q) return q.tournament;
    const t = ts.find(t => !sp.tDone(t.id)) || ts[ts.length - 1];
    return t ? t.id : null;
  }
  function viewLeague(key) {
    const ts = data.tournaments.filter(t => t.event === key), tid = pickTournament(key);
    let h = '<div class="view"><div class="lhead"><h1>' + esc(evName(key)) + '</h1>';
    if (ts.length > 1) h += '<label class="select"><select data-pick="' + esc(key) + '" aria-label="Choose split">'
      + ts.map(t => '<option value="' + esc(t.id) + '"' + (t.id === tid ? " selected" : "") + '>' + esc(t.name) + (sp.tDone(t.id) ? " ✓" : "") + '</option>').join("") + '</select>' + I.down + '</label>';
    h += '</div>';
    if (!tid) return h + '<div class="empty">Nothing scheduled yet.</div></div>';
    return h + tournamentBody(tid) + '</div>';
  }

  // ---------- Internationals tab ----------
  function viewIntl() {
    const ik = intlKeys(), ts = data.tournaments.filter(t => ik.includes(t.event)).sort((a, b) => String(a.start).localeCompare(String(b.start)));
    let h = '<div class="view"><h1>Internationals</h1>';
    if (!ts.length) return h + '<div class="empty">No international events scheduled yet. First Stand, MSI and Worlds show up here once Riot publishes them.</div></div>';
    const active = ts.filter(t => sp.started(t.id) && !sp.tDone(t.id));
    const upcoming = ts.filter(t => !sp.started(t.id));
    const done = ts.filter(t => sp.started(t.id) && sp.tDone(t.id));
    active.forEach(t => {
      const live = (sp.ix.byT[t.id] || []).find(isLive);
      if (live && !sp.isLocked(t.id)) h += liveCard(t, live);
      h += '<div class="sec">' + (live ? "" : '<h2 class="cap">' + esc(fullName(t.id)) + '</h2>') + tournamentBody(t.id, { later: 2 }) + '</div>';
    });
    if (upcoming.length) h += '<div class="sec"><h2 class="cap">Coming up</h2>' + upcoming.map(startCard).join("") + '</div>';
    if (done.length) h += '<div class="sec"><h2 class="cap">Earlier this season</h2><div class="list">' + done.map(t => '<a class="item ' + evCls(t.event) + '" href="#intl" data-act="watched" data-tid="' + esc(t.id) + '"><span class="ico ok">' + I.check
      + '</span><span class="tx"><span class="t1">' + esc(fullName(t.id)) + '</span><span class="sub">' + plural(sp.days(t.id).length, "match day", "match days") + ' done</span></span>' + (ui.showWatched[t.id] ? I.chevD : I.chev) + '</a>'
      + (ui.showWatched[t.id] ? '<div class="list">' + sp.days(t.id).map(dayItem).join("") + '</div>' : "")).join("") + '</div></div>';
    return h + '</div>';
  }
  function liveCard(t, now) {
    const today = (sp.ix.byT[t.id] || []).filter(s => s.day === now.day);
    return '<section class="card live" aria-label="' + esc(fullName(t.id)) + ', live now"><div class="ch"><span class="ttl">' + esc(fullName(t.id)) + '</span><span class="pill live"><i></i>LIVE</span></div>'
      + '<div class="sub">Started ' + esc(now.time) + " · " + plural(today.length, "series", "series") + ' today</div>'
      + '<a class="btn light big" href="' + TWITCH_LIVE + '" target="_blank" rel="noopener">' + I.play + 'Watch live with Caedrel</a>'
      + '<div class="sub">Missed some? Caedrel\'s YouTube uploads show up below once they\'re in.</div></section>';
  }

  // ---------- Frame ----------
  const route = () => { const r = (location.hash || "#up").slice(1); return r === "intl" || r === "up" || leagues().some(e => e.key === r) ? r : "up"; };
  function renderTabs(r) {
    const ik = intlKeys(), liveIntl = data.series.some(s => ik.includes(s.event) && isLive(s));
    const tabs = [["up", "Up next", I.tabUp]].concat(leagues().map(e => [e.key, e.name, I.tabLeague]), [["intl", "Internationals", I.tabIntl]]);
    $("tabs").style.setProperty("grid-template-columns", "repeat(" + tabs.length + ",minmax(0,1fr))");
    $("tabs").innerHTML = tabs.map(([k, n, ic]) => '<a href="#' + k + '"' + (k === r ? ' aria-current="page"' : "") + '>' + ic + '<span>' + esc(n) + '</span>'
      + (k === "intl" && liveIntl ? '<span class="badge" aria-label="live now"></span>' : "") + '</a>').join("");
  }
  function renderStatus() {
    const st = data.status || {};
    $("dryrun").hidden = !data.dryRun;
    $("dryrun").textContent = "Test run · " + (data.season || "");
    $("dryrun").title = "A test run on the " + data.season + " season: everything here already happened. It switches to " + ((data.season || 0) + 1) + " once that season is on lolesports.";
    const probs = [];
    if (st.checked) {
      if (st.schedule && st.schedule.ok === false) probs.push("schedule unreachable");
      if (st.feed && st.feed.ok === false) probs.push("YouTube unreachable");
      if ((Date.now() - new Date(st.checked)) / 36e5 > 2.5) probs.push("updates delayed");
    }
    $("issue").hidden = !probs.length; $("issue").textContent = probs.length ? "Data delayed" : ""; $("issue").title = probs.join(", ");
    const t = st.checked ? new Date(st.checked) : null;
    $("status").textContent = t ? "Data checked " + DOW[t.getDay()] + " " + t.getDate() + " " + MON[t.getMonth()] + " " + String(t.getHours()).padStart(2, "0") + ":00" + (probs.length ? " · " + probs.join(", ") : "") : "";
    const ps = Progress.state();
    $("sdot").className = "sdot" + (ps === "synced" ? " ok" : ps === "error" ? " err" : "");
    $("syncbtn").setAttribute("aria-label", { local: "Sync progress between devices", loading: "Syncing", synced: "Progress synced", saving: "Saving progress", error: "Sync issue" }[ps]);
  }
  function render() {
    sp = Spoiler.make(data, Progress.get());
    const r = route();
    renderTabs(r); renderStatus();
    $("view").innerHTML = r === "up" ? viewUp() : r === "intl" ? viewIntl() : viewLeague(r);
    document.title = r === "up" ? "Fog of War" : (r === "intl" ? "Internationals" : evName(r)) + " · Fog of War";
    try { sessionStorage.setItem("fow-seen", JSON.stringify([...seen])); } catch (e) {}
  }

  // ---------- Interaction ----------
  let pending = null;
  function ask(title, text, yes, fn) { pending = fn; $("cfh").textContent = title; $("cfp").textContent = text; $("cfyes").textContent = yes; $("confirm").hidden = false; $("cfyes").focus(); }
  $("confirm").addEventListener("click", e => {
    const b = e.target.closest("[data-cf]"); if (!b && e.target !== $("confirm")) return;
    const fn = pending; pending = null; $("confirm").hidden = true;
    if (b && b.dataset.cf === "yes" && fn) fn();
  });
  const add = (k, id) => ({ t: "add", k, id }), rem = (k, id) => ({ t: "remove", k, id });
  const dayById = id => { const tid = id.split("|")[0]; return sp.days(tid).find(d => d.id === id); };

  document.addEventListener("click", e => {
    const open = e.target.closest("[data-open]");
    if (open && !Progress.get().opened.includes(open.dataset.open)) Progress.change([add("opened", open.dataset.open)]);
    const r = e.target.closest("[data-row]");
    if (r) { ui.open = ui.open === r.dataset.row ? null : r.dataset.row; render(); return; }
    const dt = e.target.closest("[data-day-toggle]");
    if (dt) { ui.openDay[dt.dataset.dayToggle] = !ui.openDay[dt.dataset.dayToggle]; render(); return; }
    const a = e.target.closest("[data-act]");
    if (!a) return;
    const id = a.dataset.id, tid = a.dataset.tid;
    switch (a.dataset.act) {
      case "watch":
        if (Progress.get().opened.includes(id)) Progress.change([add("watched", id)]);
        else ask("Mark as watched?", "You haven't opened a video for this series here. Its result will show.", "Mark watched", () => Progress.change([add("watched", id)]));
        break;
      case "skip": ask("Skip this series?", "The next series shows its teams. This result stays hidden.", "Skip", () => Progress.change([add("skipped", id)])); break;
      case "undo": Progress.change([rem("watched", id), rem("skipped", id)]); break;
      case "day-done": {
        const d = dayById(a.dataset.day), ops = d ? sp.finishDayOps(d) : [];
        if (ops.length) ask("Mark " + fmtDay(d.day) + " as watched?", plural(ops.length, "series", "series") + " will be ticked off and their results will show.", "Mark day watched", () => Progress.change(ops));
        break;
      }
      case "day-skip": {
        const d = dayById(a.dataset.day), ops = d ? sp.skipDayOps(d) : [];
        if (ops.length) ask("Skip this match day?", "The next day opens up. Results of this day stay hidden.", "Skip day", () => Progress.change(ops));
        break;
      }
      case "reveal": ask("Reveal all results?", "Shows every team and result of " + fullName(tid) + ".", "Reveal", () => Progress.change([add("revealed", tid)])); break;
      case "hide": Progress.change([rem("revealed", tid)]); break;
      case "unlock": ask("Unlock " + fullName(tid) + " early?", "Who plays here can tell you how the earlier splits went.", "Unlock", () => Progress.change([add("unlocked", tid)])); break;
      case "alldays": ui.allDays[tid] = true; render(); break;
      case "watched": e.preventDefault(); ui.showWatched[tid] = !ui.showWatched[tid]; render(); break;
      case "intro": ui.intro = 1; store.set("fow-intro", 1); render(); break;
      case "retry": load(); break;
    }
  });
  document.addEventListener("change", e => {
    const s = e.target.closest("[data-pick]");
    if (s) { ui.t[s.dataset.pick] = s.value; ui.open = null; store.set("fow-split", ui.t); render(); }
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape") { $("confirm").hidden = true; $("keydlg").hidden = true; pending = null; } });
  window.addEventListener("hashchange", () => { ui.open = null; render(); window.scrollTo(0, 0); });
  Progress.subscribe(render);

  // Sync key dialog
  $("syncbtn").addEventListener("click", () => { $("tokin").value = ""; $("tokmsg").textContent = Progress.hasToken() ? "A key is set on this device." : ""; $("tokrm").hidden = !Progress.hasToken(); $("keydlg").hidden = false; $("tokin").focus(); });
  $("tokcancel").addEventListener("click", () => { $("keydlg").hidden = true; });
  $("tokrm").addEventListener("click", () => { Progress.clearToken(); $("keydlg").hidden = true; });
  $("toksave").addEventListener("click", async () => {
    const v = $("tokin").value.trim(); if (!v) { $("tokmsg").textContent = "Paste the key first."; return; }
    $("tokmsg").textContent = "Checking…";
    try { if (!await Progress.setToken(v)) { $("tokmsg").textContent = "This key can't write to fog-of-war. Check the repository and Contents: Read and write."; return; } }
    catch (e) { $("tokmsg").textContent = "Could not reach GitHub. Try again."; return; }
    $("keydlg").hidden = true;
  });

  // ---------- Data ----------
  async function load() {
    try {
      const r = await fetch("data.json?t=" + Date.now(), { cache: "no-store" });
      if (!r.ok) throw new Error("data.json " + r.status);
      data = await r.json(); loadFailed = false;
    } catch (e) { loadFailed = true; }
    render();
  }
  render(); load(); Progress.refresh();
  setInterval(() => { load(); Progress.refresh(); }, 5 * 6e4);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { load(); Progress.refresh(); } });
})();
