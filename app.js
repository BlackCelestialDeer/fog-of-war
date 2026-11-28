// Fog of War app. Reads data.json (written by the GitHub job) and your progress (this browser, optionally
// synced through the repo's progress branch). Every spoiler decision goes through spoiler.js.
(function () {
  "use strict";
  const REPO = "BlackCelestialDeer/fog-of-war", PBRANCH = "progress", PFILE = "progress.json";
  const LS = { progress: "fow-progress", token: "fow-token", ui: "fow-ui" };
  const KINDS = ["watched", "skipped", "opened", "revealed", "unlocked"];
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const TWITCH_LIVE = "https://www.twitch.tv/caedrel";
  const YT = '<svg width="18" height="13" viewBox="0 0 18 13" aria-hidden="true"><rect width="18" height="13" rx="3.2" fill="var(--yt)"/><path d="M7.2 3.6v5.8l4.9-2.9z" fill="#fff"/></svg>';
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const read = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

  let data = { events: [], tournaments: [], series: [], status: {} };
  let P = Object.assign(Object.fromEntries(KINDS.map(k => [k, []])), read(LS.progress, {}));
  let ui = Object.assign({ ev: null, tid: null }, read(LS.ui, {}));
  let openId = null, sp = Spoiler.make(data, P);

  // ---------- Time helpers ----------
  const dObj = d => { const x = d ? new Date(d + "T12:00:00") : null; return x && !isNaN(x) ? x : null; };
  const fmtDay = d => { const x = dObj(d); return x ? DOW[x.getDay()] + " " + x.getDate() + " " + MON[x.getMonth()] : "Date TBA"; };
  const todayKey = () => { const n = new Date(); return n.getFullYear() + "-" + String(n.getMonth() + 1).padStart(2, "0") + "-" + String(n.getDate()).padStart(2, "0"); };
  const bStart = s => s && s.day && s.time ? new Date(s.day + "T" + s.time + ":00").getTime() : NaN;
  const isLive = s => { const t = bStart(s), n = Date.now(); return !isNaN(t) && !s.played && n >= t - 30 * 6e4 && n <= t + 8 * 36e5; };
  const twitchReady = s => { const t = bStart(s), n = Date.now(); return !isNaN(t) && n >= t && (s.played || n > t + 8 * 36e5); };
  // Played, more than two days ago, and still no upload: Caedrel didn't cover it.
  const notCovered = s => s.played && !s.videoId && !(s.dayVideos || []).length && Date.now() - new Date(s.start).getTime() > 48 * 36e5;
  const evName = k => (data.events.find(e => e.key === k) || {}).name || k;
  const tName = tid => { const t = sp.ix.tById[tid]; return t ? t.name : ""; };
  // "LEC Winter", but "First Stand" rather than "First Stand First Stand".
  const fullName = tid => { const t = sp.ix.tById[tid]; if (!t) return ""; const e = evName(t.event); return t.name === e ? e : e + " " + t.name; };

  // ---------- Progress ----------
  function apply(op) {
    const set = new Set(P[op.k] || []);
    op.t === "add" ? set.add(op.id) : set.delete(op.id);
    P[op.k] = [...set];
  }
  function change(ops) {
    ops.forEach(apply); write(LS.progress, P); queue(ops); render();
  }
  const lastDone = tid => { const l = (sp.ix.byT[tid] || []).filter(s => sp.isDone(s.id)); return l.length ? l[l.length - 1] : null; };

  // ---------- Rendering pieces ----------
  function matchup(s) {
    if (sp.teamsVisible(s)) {
      const res = sp.resultVisible(s), sc = res ? Spoiler.scoreAB(s) : null;
      const cls = t => res && s.winner ? (s.winner === t ? "" : " lose") : "";
      return '<div class="vsrow"><span class="tm' + cls(s.teamA) + '">' + esc(s.teamA) + '</span><span class="mid">'
        + (res ? esc(sc[0] + " – " + sc[1]) : esc(s.format)) + '</span><span class="tm b' + cls(s.teamB) + '">' + esc(s.teamB) + '</span></div>';
    }
    let why = "Watch the earlier series first";
    if (!s.teamA || !s.teamB) why = "Teams not decided yet";
    const lk = sp.lockedBy(s.tournament);
    if (lk.length) why = "Unlocks after " + lk.map(t => fullName(t)).join(", ");
    return '<div class="fog"><span>' + esc(why) + '</span></div>';
  }

  function actions(s) {
    const out = [];
    if (!sp.canOpen(s)) return "";
    const parts = (s.dayVideos || []).filter(v => /^[A-Za-z0-9_-]{11}$/.test(v));
    if (s.videoId) out.push('<a class="btn primary" data-open="' + esc(s.id) + '" href="player.html?v=' + encodeURIComponent(s.videoId) + '" target="_blank" rel="noopener">' + YT + 'Watch</a>');
    else parts.forEach((v, i) => out.push('<a class="btn primary" data-open="' + esc(s.id) + '" href="player.html?v=' + encodeURIComponent(v) + '" target="_blank" rel="noopener">' + YT + 'Day VOD ' + (i + 1) + '</a>'));
    if (isLive(s)) out.push('<a class="btn" data-open="' + esc(s.id) + '" href="' + TWITCH_LIVE + '" target="_blank" rel="noopener">Live</a>');
    else if (twitchReady(s)) out.push('<a class="btn quiet" data-open="' + esc(s.id) + '" href="player.html?' + new URLSearchParams({ tw: "1", day: s.day, time: s.time }) + '" target="_blank" rel="noopener">' + (s.videoId || parts.length ? "Twitch backup" : "Twitch VOD") + '</a>');
    if (sp.isNext(s)) {
      if (s.played) out.push('<button class="btn" type="button" data-act="watch" data-id="' + esc(s.id) + '">Mark watched</button>');
      out.push('<button class="btn quiet" type="button" data-act="skip" data-id="' + esc(s.id) + '">Skip</button>');
    }
    const last = lastDone(s.tournament);
    if (last && last.id === s.id) out.push('<button class="btn quiet" type="button" data-act="undo" data-id="' + esc(s.id) + '">Undo</button>');
    return '<div class="acts">' + out.join("") + '</div>';
  }

  function renderUpNext() {
    const list = sp.upNext(), locked = sp.locked();
    $("upcount").textContent = list.length ? list.length + (list.length === 1 ? " tournament" : " tournaments") : "";
    if (!data.series.length) { $("upnext").innerHTML = '<div class="empty">No schedule yet. The data job fills this in once the season is on lolesports.</div>'; return; }
    let h = list.map(s => '<article class="card"><div class="ev"><span>' + esc(fullName(s.tournament)) + '</span></div>'
      + '<div class="when">' + fmtDay(s.day) + " · " + esc(s.at || s.time) + (s.format ? " · " + esc(s.format) : "") + (isLive(s) ? " · live" : "") + '</div>'
      + matchup(s) + actions(s) + '</article>').join("");
    h += locked.map(t => '<article class="card"><div class="ev"><span>' + esc(fullName(t.id)) + '</span></div>'
      + '<div class="fog"><span>In the fog until you finish ' + esc(sp.lockedBy(t.id).map(x => fullName(x)).join(", ")) + '</span></div>'
      + '<div class="acts"><button class="btn quiet" type="button" data-act="unlock" data-tid="' + esc(t.id) + '">Unlock anyway</button></div></article>').join("");
    $("upnext").innerHTML = h || '<div class="empty">All caught up.</div>';
  }

  function renderTabs() {
    const evs = data.events.filter(e => data.tournaments.some(t => t.event === e.key));
    if (!evs.length) { $("evtabs").innerHTML = ""; $("ttabs").innerHTML = ""; return; }
    if (!evs.some(e => e.key === ui.ev)) ui.ev = (sp.upNext()[0] || {}).event || evs[0].key;
    $("evtabs").innerHTML = data.events.map(e => {
      const has = evs.some(x => x.key === e.key);
      return '<button role="tab" type="button" data-ev="' + esc(e.key) + '" aria-selected="' + (e.key === ui.ev) + '"' + (has ? "" : ' disabled title="Not scheduled yet"') + '>' + esc(e.name) + '</button>';
    }).join("");
    const ts = data.tournaments.filter(t => t.event === ui.ev);
    if (!ts.some(t => t.id === ui.tid)) ui.tid = (ts.find(t => sp.nextOf(t.id) && !sp.isLocked(t.id)) || ts[ts.length - 1]).id;
    $("ttabs").innerHTML = ts.length > 1 ? ts.map(t => '<button type="button" data-tid="' + esc(t.id) + '" aria-pressed="' + (t.id === ui.tid) + '">' + esc(t.name)
      + (sp.isLocked(t.id) ? '<span class="lk" aria-label="locked">·  fog</span>' : "") + '</button>').join("") : "";
    write(LS.ui, ui);
  }

  function renderTournament() {
    const t = sp.ix.tById[ui.tid];
    if (!t) { $("tview").innerHTML = ""; return; }
    const list = sp.ix.byT[t.id] || [];
    const done = list.filter(s => sp.isDone(s.id)).length;
    let h = '<div class="tbar"><span class="tt">' + esc(fullName(t.id)) + '<small>' + done + " of " + list.length + ' done</small></span>'
      + (sp.isRevealed(t.id) ? '<button class="btn quiet" type="button" data-act="hide" data-tid="' + esc(t.id) + '">Hide results</button>'
        : '<button class="btn quiet" type="button" data-act="reveal" data-tid="' + esc(t.id) + '">Reveal results</button>') + '</div>';
    if (sp.isLocked(t.id)) h += '<div class="banner fog"><span>This tournament is in the fog until you finish '
      + esc(sp.lockedBy(t.id).map(x => fullName(x)).join(", ")) + '.</span></div>';
    const days = [];
    list.forEach(s => { const k = s.day + " " + s.time; let d = days.find(x => x.k === k); if (!d) days.push(d = { k, day: s.day, time: s.time, items: [] }); d.items.push(s); });
    const tk = todayKey();
    h += days.map(d => '<div class="day"><div class="rail' + (d.day === tk ? " today" : "") + '"><span class="dow">' + (dObj(d.day) ? DOW[dObj(d.day).getDay()] : "") + '</span><span class="date">'
      + (dObj(d.day) ? dObj(d.day).getDate() + " " + MON[dObj(d.day).getMonth()] : "TBA") + '</span><span class="time">' + esc(d.time) + '</span></div><ol class="rows">'
      + d.items.map(row).join("") + '</ol></div>').join("");
    $("tview").innerHTML = h;
  }

  function row(s) {
    const cls = ["row"];
    if (sp.isWatched(s.id)) cls.push("done");
    if (sp.isSkipped(s.id)) cls.push("done", "skip");
    if (sp.isNext(s)) cls.push("next");
    if (notCovered(s)) cls.push("nocov");
    if (openId === s.id) cls.push("open");
    const teams = sp.teamsVisible(s) ? esc(s.teamA) + ' <span class="muted">vs</span> ' + esc(s.teamB) : '<span class="muted">In the fog</span>';
    const tags = [];
    if (sp.isNext(s)) tags.push('<span class="tag next">Next</span>');
    if (sp.isSkipped(s.id)) tags.push('<span class="tag">Skipped</span>');
    if (s.videoId || (s.dayVideos || []).length) tags.push('<span class="tag yt">YouTube</span>');
    else if (notCovered(s)) tags.push('<span class="tag">Not covered</span>');
    return '<li class="' + cls.join(" ") + '"><div class="head" role="button" tabindex="0" data-row="' + esc(s.id) + '" aria-expanded="' + (openId === s.id) + '"><span class="gem"></span>'
      + '<span><span class="t1">' + teams + '</span><br><span class="t2">' + esc(s.at || s.time) + " · " + esc(s.format) + (s.block ? " · " + esc(s.block) : "") + '</span></span>'
      + '<span class="tags">' + tags.join("") + '</span></div>' + (openId === s.id ? (sp.resultVisible(s) || !sp.teamsVisible(s) ? matchup(s) : "") + actions(s) : "") + '</li>';
  }

  function renderStatus() {
    const st = data.status || {};
    $("season").textContent = data.season ? data.season + " season" + (data.dryRun ? " · test run" : "") : "Loading season";
    $("dryrun").hidden = !data.dryRun;
    $("dryrun").innerHTML = '<b>Test run on the ' + esc(data.season) + ' season.</b> Everything here already happened; it is here to check the app against a full season. It switches to ' + esc((data.season || 0) + 1) + ' once that season is on lolesports.';
    const pill = $("datapill");
    if (!st.checked) { pill.className = "pill"; $("datatxt").textContent = "Loading data"; return; }
    const t = new Date(st.checked), age = (Date.now() - t) / 36e5, probs = [];
    if (st.schedule && st.schedule.ok === false) probs.push("schedule unreachable");
    if (st.feed && st.feed.ok === false) probs.push("YouTube unreachable");
    if (age > 2.5) probs.push("updates delayed");
    pill.className = "pill " + (probs.length ? "stale" : "ok");
    pill.title = probs.length ? probs.join(", ") : "Checked every 10 minutes";
    $("datatxt").textContent = "Data " + DOW[t.getDay()] + " " + String(t.getHours()).padStart(2, "0") + ":" + String(t.getMinutes()).padStart(2, "0") + (probs.length ? " · issue" : "");
  }

  function render() {
    sp = Spoiler.make(data, P);
    renderStatus(); renderUpNext(); renderTabs(); renderTournament(); progButton();
  }

  // ---------- Interaction ----------
  let pending = null;
  function ask(title, text, yes, fn) { pending = fn; $("cfh").textContent = title; $("cfp").textContent = text; $("cfyes").textContent = yes; $("confirm").hidden = false; $("cfyes").focus(); }
  $("confirm").addEventListener("click", e => {
    const b = e.target.closest("[data-cf]"); if (!b && e.target !== $("confirm")) return;
    const fn = pending; pending = null; $("confirm").hidden = true;
    if (b && b.dataset.cf === "yes" && fn) fn();
  });

  document.addEventListener("click", e => {
    const open = e.target.closest("[data-open]");
    if (open && !P.opened.includes(open.dataset.open)) change([{ t: "add", k: "opened", id: open.dataset.open }]);
    const ev = e.target.closest("[data-ev]");
    if (ev && !ev.disabled) { ui.ev = ev.dataset.ev; ui.tid = null; openId = null; render(); return; }
    const tb = e.target.closest("#ttabs [data-tid]");
    if (tb) { ui.tid = tb.dataset.tid; openId = null; render(); return; }
    const r = e.target.closest("[data-row]");
    if (r) { openId = openId === r.dataset.row ? null : r.dataset.row; renderTournament(); return; }
    const a = e.target.closest("[data-act]");
    if (!a) return;
    const id = a.dataset.id, tid = a.dataset.tid;
    switch (a.dataset.act) {
      case "watch":
        if (P.opened.includes(id)) change([{ t: "add", k: "watched", id }]);
        else ask("Mark as watched?", "You haven't opened a video for this series here.", "Mark watched", () => change([{ t: "add", k: "watched", id }]));
        break;
      case "skip":
        ask("Skip this series?", "It counts as done, so the next series shows its teams. Its result stays hidden.", "Skip", () => change([{ t: "add", k: "skipped", id }]));
        break;
      case "undo":
        change([{ t: "remove", k: "watched", id }, { t: "remove", k: "skipped", id }]);
        break;
      case "reveal":
        ask("Reveal all results?", "Shows every team and result of " + fullName(tid) + ".", "Reveal", () => change([{ t: "add", k: "revealed", id: tid }]));
        break;
      case "hide":
        change([{ t: "remove", k: "revealed", id: tid }]);
        break;
      case "unlock":
        ask("Unlock anyway?", "Who plays here can tell you how earlier tournaments went.", "Unlock", () => change([{ t: "add", k: "unlocked", id: tid }]));
        break;
    }
  });
  document.addEventListener("keydown", e => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-row]")) { e.preventDefault(); e.target.click(); }
    if (e.key === "Escape") { $("confirm").hidden = true; $("keydlg").hidden = true; pending = null; }
  });

  // ---------- Progress sync (progress branch, progress.json) ----------
  // Without a key progress stays in this browser. With a key (fine-grained, this repo, Contents read/write)
  // the app reads progress.json on load and every 5 minutes and replays your changes on top of it when writing.
  let token = read(LS.token, "") || "", psha = null, pstate = token ? "loading" : "local", pbusy = false, pq = [];
  const gh = (path, opt = {}) => fetch("https://api.github.com/repos/" + REPO + path, Object.assign({}, opt, { cache: "no-store",
    headers: Object.assign({ "Accept": "application/vnd.github+json" }, token ? { "Authorization": "Bearer " + token } : {}, opt.headers || {}) }));
  const b64d = s => decodeURIComponent(escape(atob(s.replace(/\n/g, "")))), b64e = s => btoa(unescape(encodeURIComponent(s)));
  function progButton() {
    const b = $("progbtn");
    b.textContent = { local: "Sync progress", loading: "Syncing…", synced: "Progress synced", saving: "Saving…", error: "Sync issue" }[pstate];
    b.classList.toggle("warn", pstate === "error");
  }
  async function pull() {
    const r = await gh("/contents/" + PFILE + "?ref=" + PBRANCH);
    if (r.status === 404) { psha = null; return null; }
    if (!r.ok) throw new Error("read " + r.status);
    const j = await r.json(); psha = j.sha; return JSON.parse(b64d(j.content));
  }
  function adopt(d) { if (!d) return; KINDS.forEach(k => P[k] = Array.isArray(d[k]) ? d[k].slice() : []); write(LS.progress, P); render(); }
  async function refresh() { if (!token || pbusy || pq.length) return; try { adopt(await pull()); pstate = "synced"; } catch (e) { pstate = "error"; } progButton(); }
  async function push() {
    if (!token || pbusy || !pq.length) return;
    pbusy = true; pstate = "saving"; progButton();
    for (let i = 0; i < 4 && pq.length; i++) {
      try {
        const remote = await pull() || {};
        const ops = pq.slice(), saveP = P;
        P = Object.fromEntries(KINDS.map(k => [k, Array.isArray(remote[k]) ? remote[k].slice() : []]));
        ops.forEach(apply);
        const body = Object.assign({}, P, { updated: new Date().toISOString() });
        const r = await gh("/contents/" + PFILE, { method: "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: "Update progress", branch: PBRANCH, content: b64e(JSON.stringify(body, null, 1)), ...(psha ? { sha: psha } : {}) }) });
        if (r.status === 409 || r.status === 422) { P = saveP; continue; }
        if (!r.ok) { P = saveP; throw new Error("write " + r.status); }
        psha = (await r.json()).content.sha; pq = pq.slice(ops.length); write(LS.progress, P); pstate = "synced";
      } catch (e) { pstate = "error"; break; }
    }
    if (pq.length && pstate !== "error") pstate = "error";
    pbusy = false; render();
  }
  function queue(ops) { if (!token) return; pq.push(...ops); push(); }

  $("progbtn").addEventListener("click", () => { $("tokin").value = ""; $("tokmsg").textContent = token ? "A key is set on this device." : ""; $("tokrm").hidden = !token; $("keydlg").hidden = false; $("tokin").focus(); });
  $("tokcancel").addEventListener("click", () => { $("keydlg").hidden = true; });
  $("tokrm").addEventListener("click", () => { token = ""; try { localStorage.removeItem(LS.token); } catch (e) {} pstate = "local"; pq = []; $("keydlg").hidden = true; progButton(); });
  $("toksave").addEventListener("click", async () => {
    const v = $("tokin").value.trim(); if (!v) { $("tokmsg").textContent = "Paste the key first."; return; }
    $("tokmsg").textContent = "Checking…";
    try {
      const r = await fetch("https://api.github.com/repos/" + REPO, { headers: { "Accept": "application/vnd.github+json", "Authorization": "Bearer " + v }, cache: "no-store" });
      const j = r.ok ? await r.json() : null;
      if (!j || !j.permissions || !j.permissions.push) { $("tokmsg").textContent = "This key can't write to fog-of-war. Check the repository and Contents: Read and write."; return; }
    } catch (e) { $("tokmsg").textContent = "Could not reach GitHub. Try again."; return; }
    token = v; write(LS.token, v); $("keydlg").hidden = true; pstate = "loading"; progButton();
    // First device with a key and no file yet: upload this browser's progress. Otherwise the shared file wins.
    try { const d = await pull(); if (d) { adopt(d); pstate = "synced"; progButton(); } else { pq.push(...KINDS.flatMap(k => P[k].map(id => ({ t: "add", k, id })))); await push(); } }
    catch (e) { pstate = "error"; progButton(); }
  });

  // ---------- Data ----------
  async function load() {
    try {
      const r = await fetch("data.json?t=" + Date.now(), { cache: "no-store" });
      if (!r.ok) throw new Error("data.json " + r.status);
      data = await r.json(); $("err").textContent = "";
    } catch (e) { $("err").textContent = "Could not load the schedule (" + e.message + ")."; }
    render();
  }
  render(); load(); refresh();
  setInterval(() => { load(); refresh(); }, 5 * 6e4);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { load(); refresh(); } });
})();
