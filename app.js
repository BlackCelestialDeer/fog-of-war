// Fog of War app: four tabs (Up next, one per league, Internationals). Reads data.json (written by the
// GitHub job) and your progress (progress.js). Every spoiler decision goes through spoiler.js.
(function () {
  "use strict";
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const TWITCH_LIVE = "https://www.twitch.tv/caedrel";
  const UI_KEY = "fow-ui";
  const I = {
    play: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>',
    chev: '<svg class="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
    down: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#98A2B0" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    check: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#7EE0B5" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-label="Watched" role="img"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    lock: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#98A2B0" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>',
    cal: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
    yt: '<svg width="18" height="13" viewBox="0 0 18 13" role="img" aria-label="On YouTube"><rect width="18" height="13" rx="3.2" fill="#FF5A5F" fill-opacity=".75"/><path d="M7.2 3.6v5.8l4.9-2.9z" fill="#fff"/></svg>',
    tabUp: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M10 8.5v7l5.5-3.5z" fill="currentColor"/></svg>',
    tabLeague: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8 9h8M8 13h8M8 17h5"/></svg>',
    tabIntl: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.3 3.8 5.2 3.8 8.5s-1.3 6.2-3.8 8.5c-2.5-2.3-3.8-5.2-3.8-8.5s1.3-6.2 3.8-8.5z"/></svg>',
  };
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const readUI = () => { try { return JSON.parse(localStorage.getItem(UI_KEY) || "{}"); } catch (e) { return {}; } };
  const saveUI = () => { try { localStorage.setItem(UI_KEY, JSON.stringify({ t: ui.t })); } catch (e) {} };

  let data = { events: [], tournaments: [], series: [], status: {} };
  let sp = Spoiler.make(data, Progress.get());
  const ui = Object.assign({ t: {} }, readUI(), { open: null, showDone: {}, all: {}, sched: {} });

  // ---------- Helpers ----------
  const dObj = d => { const x = d ? new Date(d + "T12:00:00") : null; return x && !isNaN(x) ? x : null; };
  const fmtDay = d => { const x = dObj(d); return x ? DOW[x.getDay()] + " " + x.getDate() + " " + MON[x.getMonth()] : "Date TBA"; };
  const todayKey = () => { const n = new Date(); return n.getFullYear() + "-" + String(n.getMonth() + 1).padStart(2, "0") + "-" + String(n.getDate()).padStart(2, "0"); };
  const bStart = s => s && s.day && s.time ? new Date(s.day + "T" + s.time + ":00").getTime() : NaN;
  const isLive = s => { const t = bStart(s), n = Date.now(); return !isNaN(t) && !s.played && n >= t - 30 * 6e4 && n <= t + 8 * 36e5; };
  const twitchReady = s => { const t = bStart(s), n = Date.now(); return !isNaN(t) && n >= t && (s.played || n > t + 8 * 36e5); };
  const inDays = ms => { const d = Math.ceil((ms - Date.now()) / 864e5); return d <= 0 ? "today" : d === 1 ? "tomorrow" : "in " + d + " d"; };
  const ev = k => data.events.find(e => e.key === k) || { key: k, name: k, kind: "league" };
  const evName = k => ev(k).name;
  const tName = tid => (sp.ix.tById[tid] || {}).name || "";
  const andList = l => l.length < 2 ? l.join("") : l.slice(0, -1).join(", ") + " and " + l[l.length - 1];
  const fullName = tid => { const t = sp.ix.tById[tid]; if (!t) return ""; const e = evName(t.event); return t.name === e ? e : e + " " + t.name; };
  const leagues = () => data.events.filter(e => e.kind === "league" && data.tournaments.some(t => t.event === e.key));
  const intlKeys = () => data.events.filter(e => e.kind === "international").map(e => e.key);
  const tabOf = s => ev(s.event).kind === "international" ? "intl" : s.event;
  const watchHref = s => {
    const parts = (s.dayVideos || []).filter(v => /^[A-Za-z0-9_-]{11}$/.test(v));
    const v = s.videoId || parts[0];
    return v ? "player.html?" + new URLSearchParams(Object.assign({ v, s: s.id }, s.videoId ? {} : { part: "1" })) : "";
  };
  const twitchHref = s => "player.html?" + new URLSearchParams({ tw: "1", day: s.day, time: s.time });
  const lastManual = tid => { const P = Progress.get(); const l = (sp.ix.byT[tid] || []).filter(s => P.watched.includes(s.id) || P.skipped.includes(s.id)); return l.length ? l[l.length - 1] : null; };

  // ---------- Pieces ----------
  function matchup(s, small) {
    if (sp.teamsVisible(s)) {
      const res = sp.resultVisible(s), sc = res ? Spoiler.scoreAB(s) : null;
      const cls = t => res && s.winner && s.winner !== t ? " lose" : "";
      return '<div class="vs' + (small ? " sm" : "") + '"><span class="tm' + cls(s.teamA) + '">' + esc(s.teamA) + '</span><span class="mid">'
        + (res ? esc(sc[0] + " – " + sc[1]) : "vs") + '</span><span class="tm b' + cls(s.teamB) + '">' + esc(s.teamB) + '</span></div>';
    }
    return '<div class="fogvs">' + esc(fogWhy(s)) + '</div>';
  }
  function fogWhy(s) {
    const lk = sp.lockedBy(s.tournament);
    if (lk.length) return "In the fog until you finish " + andList(lk.map(fullName));
    if (!s.teamA || !s.teamB) return "Teams not decided yet";
    return "In the fog until you reach this series";
  }
  const who = s => sp.teamsVisible(s) ? esc(s.teamA) + ' <span class="vsw">vs</span> ' + esc(s.teamB) : '<span class="bars" aria-label="Teams hidden"><i></i><em>vs</em><i></i></span>';
  const whoText = s => sp.teamsVisible(s) ? esc(s.teamA + " vs " + s.teamB) : "In the fog";
  function nextLine(s) {
    if (sp.playable(s)) return fmtDay(s.day) + " · " + (s.videoId ? "Caedrel's upload" : "Caedrel's day VOD");
    if (isLive(s)) return "Live now";
    if (s.played) return "Played " + fmtDay(s.day) + (Date.now() - Date.parse(s.start) > 48 * 36e5 ? " · upload unknown" : " · upload expected");
    return "Starts " + fmtDay(s.day) + " · " + esc(s.at || s.time);
  }

  // ---------- Up next ----------
  function viewUp() {
    const cont = sp.continueOne(), queue = sp.queue();
    let h = '<div class="view"><h1>Up next</h1>';
    if (cont) {
      h += '<section class="card" aria-label="Continue"><div class="rowh"><span class="eyebrow">' + esc(fullName(cont.tournament)) + (cont.block ? " · " + esc(cont.block) : "")
        + '</span><span class="sub">' + esc(cont.format) + '</span></div>' + matchup(cont) + '<div class="sub">' + nextLine(cont) + '</div>'
        + '<a class="btn primary big" data-open="' + esc(cont.id) + '" href="' + watchHref(cont) + '">' + I.play + 'Watch</a>'
        + '<div class="center"><button class="btn quiet" type="button" data-act="skip" data-id="' + esc(cont.id) + '">Skip series</button></div></section>';
    } else if (!data.series.length) {
      h += '<div class="empty">No schedule yet. The data job fills this in once the season is on lolesports.</div>';
    } else {
      h += '<div class="empty">' + (queue.length ? "Nothing to watch right now. New series appear here once Caedrel's uploads are in." : "All caught up.") + '</div>';
    }
    // Everything else that is waiting, one line per league tournament.
    const rest = queue.filter(s => s !== cont && ev(s.event).kind === "league");
    const intl = intlRow();
    if (rest.length || intl) {
      h += '<section aria-label="Also waiting"><h2 class="cap">Also waiting</h2><div class="list">';
      h += rest.map(s => {
        const n = sp.waitingIn(s.tournament);
        return '<a class="item" href="#' + esc(tabOf(s)) + '"><span class="ic">' + esc(evName(s.event)) + '</span><span class="tx"><span class="t1">' + whoText(s) + '</span><span class="sub">'
          + esc(tName(s.tournament)) + " · " + (n ? n + " series waiting" : nextLine(s)) + '</span></span>' + I.chev + '</a>';
      }).join("");
      h += intl + '</div></section>';
    }
    return h + '</div>';
  }
  // Internationals on Up next: live now, or the next live broadcast within a month.
  function intlRow() {
    const ik = intlKeys();
    const live = data.series.find(s => ik.includes(s.event) && isLive(s) && !sp.isLocked(s.tournament));
    if (live) return '<a class="item" href="#intl"><span class="ic live">LIVE</span><span class="tx"><span class="t1">' + esc(fullName(live.tournament)) + ' is live</span><span class="sub">Watch with Caedrel</span></span>' + I.chev + '</a>';
    const up = data.series.filter(s => ik.includes(s.event) && !s.played && bStart(s) > Date.now()).sort((a, b) => bStart(a) - bStart(b))[0];
    if (up && bStart(up) - Date.now() < 30 * 864e5)
      return '<a class="item dashed" href="#intl"><span class="ic grey">' + I.cal + '</span><span class="tx"><span class="t1">' + esc(fullName(up.tournament)) + ' goes live</span><span class="sub">'
        + fmtDay(up.day) + " · " + esc(up.time) + ' · watch with Caedrel</span></span><span class="end">' + inDays(bStart(up)) + '</span></a>';
    return "";
  }

  // ---------- League tab ----------
  function pickTournament(key) {
    const ts = data.tournaments.filter(t => t.event === key);
    if (ts.some(t => t.id === ui.t[key])) return ui.t[key];
    const t = ts.find(t => !sp.tDone(t.id) && (sp.ix.byT[t.id] || []).some(s => s.played)) || ts.find(t => !sp.tDone(t.id)) || ts[ts.length - 1];
    return t ? t.id : null;
  }
  function viewLeague(key) {
    const ts = data.tournaments.filter(t => t.event === key);
    const tid = pickTournament(key);
    let h = '<div class="view"><div class="lhead"><h1>' + esc(evName(key)) + '</h1>';
    if (ts.length > 1) h += '<label class="select"><select data-pick="' + esc(key) + '" aria-label="Choose split">'
      + ts.map(t => '<option value="' + esc(t.id) + '"' + (t.id === tid ? " selected" : "") + '>' + esc(t.name) + '</option>').join("") + '</select>' + I.down + '</label>';
    h += '</div>';
    if (!tid) return h + '<div class="empty">Nothing scheduled yet.</div></div>';
    return h + tournamentBody(tid) + '</div>';
  }

  // Progress, next card, schedule and the reveal link of one tournament.
  function tournamentBody(tid) {
    const list = sp.ix.byT[tid] || [];
    const done = list.filter(s => sp.isDone(s.id)).length;
    let h = '<div class="prog"><div class="rowh"><span>' + done + " of " + list.length + ' series done</span></div><div class="bar"><i style="width:'
      + (list.length ? Math.round(done / list.length * 100) : 0) + '%"></i></div></div>';
    const nx = sp.nextOf(tid), lk = sp.lockedBy(tid);
    if (lk.length) {
      h += '<div class="lockc"><div class="rowh"><span class="sub">In the fog until you finish ' + esc(andList(lk.map(fullName))) + '. Who plays here tells you how those went.</span>' + I.lock + '</div>'
        + '<button class="link" type="button" data-act="unlock" data-tid="' + esc(tid) + '">Unlock anyway</button></div>';
    } else if (nx) {
      h += '<section class="nextc" aria-label="Next"><span class="tx"><span class="k">Next</span><span class="t1">' + whoText(nx) + '</span><span class="sub">' + nextLine(nx) + " · " + esc(nx.format) + '</span></span>'
        + (sp.playable(nx) ? '<a class="btn primary" data-open="' + esc(nx.id) + '" href="' + watchHref(nx) + '">' + I.play + 'Watch</a>' : "") + '</section>';
    } else if (list.length) {
      h += '<div class="nextc plain"><span class="tx"><span class="t1">' + esc(fullName(tid)) + ' done</span><span class="sub">Every series watched or skipped.</span></span></div>';
    }
    h += schedule(tid);
    h += '<div class="lfoot">' + (sp.isRevealed(tid) ? '<button class="link" type="button" data-act="hide" data-tid="' + esc(tid) + '">Hide results</button>'
      : '<button class="link" type="button" data-act="reveal" data-tid="' + esc(tid) + '">Reveal all results</button>') + '</div>';
    return h;
  }

  function schedule(tid) {
    const list = sp.ix.byT[tid] || [];
    if (!list.length) return '<div class="empty">No series scheduled yet.</div>';
    const days = [];
    list.forEach(s => { let d = days[days.length - 1]; if (!d || d.day !== s.day) days.push(d = { day: s.day, items: [] }); d.items.push(s); });
    let lead = 0;
    while (lead < days.length && days[lead].items.every(s => sp.isDone(s.id))) lead++;
    const showDone = ui.showDone[tid], all = ui.all[tid] || sp.isRevealed(tid);
    let h = '<div class="sched">';
    if (lead) {
      const n = days.slice(0, lead).reduce((a, d) => a + d.items.length, 0);
      h += '<button class="fold" type="button" data-act="fold" data-tid="' + esc(tid) + '" aria-expanded="' + !!showDone + '"><span class="l">' + I.check + lead + (lead === 1 ? " day" : " days") + " · " + n + ' series done</span><span>' + (showDone ? "Hide" : "Show") + '</span></button>';
    }
    const from = showDone ? 0 : lead, upto = all ? days.length : Math.min(days.length, lead + 3);
    const tk = todayKey();
    days.slice(from, upto).forEach(d => {
      h += '<div class="dayg"><h3>' + (d.day === tk ? '<span class="today">Today · </span>' : "") + fmtDay(d.day) + '</h3>' + d.items.map(row).join("") + '</div>';
    });
    const hidden = days.slice(upto).reduce((a, d) => a + d.items.length, 0);
    if (hidden) h += '<button class="more" type="button" data-act="all" data-tid="' + esc(tid) + '">' + hidden + ' more series in the fog · show all</button>';
    return h + '</div>';
  }

  function row(s) {
    if (sp.isAutoSkipped(s)) return '<div class="srow auto"><div class="head"><span class="tm">' + esc(s.at || s.time) + '</span><span class="who">Not uploaded · skipped for you</span><span></span></div></div>';
    const cls = ["srow"], open = ui.open === s.id;
    const watched = sp.isWatched(s.id), skipped = sp.isSkipped(s.id), next = sp.isNext(s);
    if (next) cls.push("next"); if (watched || skipped) cls.push("done"); if (open) cls.push("open");
    let tag = "";
    if (next) tag = "Next";
    else if (watched) tag = I.check;
    else if (skipped) tag = "Skipped";
    else if (isLive(s)) tag = "Live";
    else if (sp.hasVideo(s)) tag = I.yt;
    let h = '<div class="' + cls.join(" ") + '"><button class="head" type="button" data-row="' + esc(s.id) + '" aria-expanded="' + open + '"><span class="tm">' + esc(s.at || s.time) + '</span><span class="who">'
      + who(s) + '</span><span class="tag">' + tag + '</span></button>';
    if (open) h += '<div class="body">' + (sp.resultVisible(s) || !sp.teamsVisible(s) ? matchup(s, true) : "") + actions(s) + '</div>';
    return h + '</div>';
  }

  function actions(s) {
    const out = [];
    if (sp.canOpen(s)) {
      if (sp.hasVideo(s)) out.push('<a class="btn primary" data-open="' + esc(s.id) + '" href="' + watchHref(s) + '">' + I.play + 'Watch</a>');
      if (isLive(s)) out.push('<a class="btn light" data-open="' + esc(s.id) + '" href="' + TWITCH_LIVE + '" target="_blank" rel="noopener">Watch live</a>');
      else if (twitchReady(s)) out.push('<a class="btn" data-open="' + esc(s.id) + '" href="' + twitchHref(s) + '">' + (sp.hasVideo(s) ? "Twitch backup" : "Twitch VOD") + '</a>');
    }
    if (sp.isNext(s)) {
      if (s.played) out.push('<button class="btn quiet" type="button" data-act="watch" data-id="' + esc(s.id) + '">Mark watched</button>');
      out.push('<button class="btn quiet" type="button" data-act="skip" data-id="' + esc(s.id) + '">Skip</button>');
    }
    const last = lastManual(s.tournament);
    if (last && last.id === s.id) out.push('<button class="btn quiet" type="button" data-act="undo" data-id="' + esc(s.id) + '">Undo</button>');
    if (!out.length) return '<div class="sub">' + (sp.isLocked(s.tournament) ? fogWhy(s) : "Opens when you reach this series.") + '</div>';
    return '<div class="acts">' + out.join("") + '</div>';
  }

  // ---------- Internationals tab ----------
  function viewIntl() {
    const ik = intlKeys();
    const ts = data.tournaments.filter(t => ik.includes(t.event));
    let h = '<div class="view"><h1>Internationals</h1>';
    if (!ts.length) return h + '<div class="empty">No international events scheduled yet.</div></div>';
    const liveT = ts.filter(t => (sp.ix.byT[t.id] || []).some(isLive) && !sp.isLocked(t.id));
    const others = ts.filter(t => !liveT.includes(t));
    liveT.forEach(t => {
      const list = sp.ix.byT[t.id], now = list.find(isLive), today = list.filter(s => s.day === now.day);
      h += '<section class="card live" aria-label="' + esc(fullName(t.id)) + ', live now"><div class="rowh"><span class="ttl">' + esc(fullName(t.id)) + '</span><span class="live-pill"><i></i>LIVE</span></div>'
        + '<div class="sub">' + esc(now.block || "") + (now.block ? " · " : "") + "started " + esc(now.time) + '</div>'
        + '<a class="btn light big" href="' + TWITCH_LIVE + '" target="_blank" rel="noopener" data-open="' + esc(now.id) + '">' + I.play + 'Watch live with Caedrel</a>'
        + '<div class="mini">' + today.map(s => '<div class="r' + (s === now ? " now" : "") + '"><span class="tm">' + esc(s.at || s.time) + '</span><span class="who">' + who(s) + '</span><span class="tag">'
          + (s === now ? "Now" : s.played ? (sp.isDone(s.id) ? "Done" : "Played") : "") + '</span></div>').join("") + '</div>'
        + '<div class="sub">Missed one? Caedrel\'s YouTube uploads appear here afterwards.</div></section>';
    });
    if (others.length) {
      h += '<section aria-label="This season"><h2 class="cap">This season</h2><div class="list">';
      others.forEach(t => {
        const list = sp.ix.byT[t.id] || [], done = list.filter(s => sp.isDone(s.id)).length;
        if (sp.isLocked(t.id)) {
          h += '<div class="lockc"><div class="rowh"><span class="tx"><span class="ttl" style="font-size:15px">' + esc(fullName(t.id)) + '</span><br><span class="sub">In the fog until you finish '
            + esc(andList(sp.lockedBy(t.id).map(fullName))) + '</span></span>' + I.lock + '</div><button class="link" type="button" data-act="unlock" data-tid="' + esc(t.id) + '">Unlock anyway</button></div>';
        } else if (list.length && done === list.length) {
          h += '<button class="item" type="button" data-act="sched" data-tid="' + esc(t.id) + '" aria-expanded="' + !!ui.sched[t.id] + '" style="text-align:left;cursor:pointer"><span class="ic ok">' + I.check + '</span><span class="tx"><span class="t1">' + esc(fullName(t.id))
            + '</span><span class="sub">' + done + " of " + list.length + ' done</span></span>' + I.chev + '</button>';
          if (ui.sched[t.id]) h += schedule(t.id);
        } else {
          const nx = sp.nextOf(t.id);
          h += '<section class="card" aria-label="' + esc(fullName(t.id)) + '"><div class="rowh"><span class="ttl">' + esc(fullName(t.id)) + '</span><span class="sub">' + done + " of " + list.length + ' done</span></div>';
          if (nx) h += matchup(nx, true) + '<div class="sub">' + nextLine(nx) + " · " + esc(nx.format) + '</div>' + actions(nx);
          h += '<button class="fold" type="button" data-act="sched" data-tid="' + esc(t.id) + '" aria-expanded="' + !!ui.sched[t.id] + '"><span class="l">Schedule</span><span>' + (ui.sched[t.id] ? "Hide" : "Show") + '</span></button>';
          if (ui.sched[t.id]) h += schedule(t.id);
          h += '</section>';
        }
      });
      h += '</div></section>';
    }
    return h + '</div>';
  }

  // ---------- Frame ----------
  const route = () => { const r = (location.hash || "#up").slice(1); return r === "intl" || r === "up" || leagues().some(e => e.key === r) ? r : "up"; };
  function renderTabs(r) {
    const ik = intlKeys();
    const liveIntl = data.series.some(s => ik.includes(s.event) && isLive(s) && !sp.isLocked(s.tournament));
    const tabs = [["up", "Up next", I.tabUp]].concat(leagues().map(e => [e.key, e.name, I.tabLeague]));
    if (data.tournaments.some(t => ik.includes(t.event)) || !data.series.length) tabs.push(["intl", "Internationals", I.tabIntl]);
    $("tabs").style.gridTemplateColumns = "repeat(" + tabs.length + ",minmax(0,1fr))";
    $("tabs").innerHTML = tabs.map(([k, n, ic]) => '<a href="#' + k + '"' + (k === r ? ' aria-current="page"' : "") + '>' + ic + '<span>' + esc(n) + '</span>'
      + (k === "intl" && liveIntl ? '<span class="badge" aria-label="live"></span>' : "") + '</a>').join("");
  }
  function renderStatus() {
    const st = data.status || {};
    $("dryrun").hidden = !data.dryRun;
    $("dryrun").innerHTML = '<b>Test run on the ' + esc(data.season) + ' season.</b> Everything here already happened; it switches to ' + esc((data.season || 0) + 1) + ' once that season is on lolesports.';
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
    $("syncbtn").setAttribute("aria-label", { local: "Sync progress (this browser only)", loading: "Syncing", synced: "Progress synced", saving: "Saving progress", error: "Sync issue" }[ps]);
  }
  function render() {
    sp = Spoiler.make(data, Progress.get());
    const r = route();
    renderTabs(r); renderStatus();
    $("view").innerHTML = r === "up" ? viewUp() : r === "intl" ? viewIntl() : viewLeague(r);
    document.title = r === "up" ? "Fog of War" : (r === "intl" ? "Internationals" : evName(r)) + " · Fog of War";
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

  document.addEventListener("click", e => {
    const open = e.target.closest("[data-open]");
    if (open && !Progress.get().opened.includes(open.dataset.open)) Progress.change([add("opened", open.dataset.open)]);
    const r = e.target.closest("[data-row]");
    if (r) { ui.open = ui.open === r.dataset.row ? null : r.dataset.row; render(); return; }
    const a = e.target.closest("[data-act]");
    if (!a) return;
    const id = a.dataset.id, tid = a.dataset.tid;
    switch (a.dataset.act) {
      case "watch":
        if (Progress.get().opened.includes(id)) Progress.change([add("watched", id)]);
        else ask("Mark as watched?", "You haven't opened a video for this series here.", "Mark watched", () => Progress.change([add("watched", id)]));
        break;
      case "skip":
        ask("Skip this series?", "The next series shows its teams. This result stays hidden.", "Skip", () => Progress.change([add("skipped", id)]));
        break;
      case "undo": Progress.change([rem("watched", id), rem("skipped", id)]); break;
      case "reveal": ask("Reveal all results?", "Shows every team and result of " + fullName(tid) + ".", "Reveal", () => Progress.change([add("revealed", tid)])); break;
      case "hide": Progress.change([rem("revealed", tid)]); break;
      case "unlock": ask("Unlock anyway?", "Who plays here can tell you how the earlier splits went.", "Unlock", () => Progress.change([add("unlocked", tid)])); break;
      case "fold": ui.showDone[tid] = !ui.showDone[tid]; render(); break;
      case "all": ui.all[tid] = true; render(); break;
      case "sched": ui.sched[tid] = !ui.sched[tid]; render(); break;
    }
  });
  document.addEventListener("change", e => {
    const s = e.target.closest("[data-pick]");
    if (s) { ui.t[s.dataset.pick] = s.value; ui.open = null; saveUI(); render(); }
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
      data = await r.json();
    } catch (e) { /* keep what we have; the footer shows the last check */ }
    render();
  }
  render(); load(); Progress.refresh();
  setInterval(() => { load(); Progress.refresh(); }, 5 * 6e4);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { load(); Progress.refresh(); } });
})();
