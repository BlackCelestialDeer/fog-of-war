// The spoiler rule, in one place. Pure functions over data.json and your progress, used by the app, the
// player and the tests (node tests/spoiler.test.js).
//
// progress: {watched:[series ids], skipped:[series ids], opened:[series ids], revealed:[tournament ids],
//            unlocked:[tournament ids]}
// opts:     {now: ms timestamp, autoSkip: true, coveredSince: ISO time the upload history starts}
//
// 1. Within a tournament you go in play order. A series shows its teams once every earlier series of that
//    tournament is watched or skipped. That works for round robins, Swiss and brackets alike.
// 2. A result shows once you watched that series. Skipping reveals nothing.
// 3. A series Caedrel didn't upload (played over two days ago, no video, within the known upload history)
//    counts as skipped by itself, so it never blocks your list. Its result stays hidden.
// 4. An international event is fed by league results (who qualified tells you who did well), so its
//    tournament stays locked until every feeder tournament is done, unless you unlock it.
// 5. "Reveal results" on a tournament shows everything in it, by your explicit choice.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Spoiler = factory();
})(this, function () {
  const UPLOAD_GRACE = 48 * 36e5;

  function index(data) {
    const byT = {}, byId = {}, tById = {};
    (data.tournaments || []).forEach(t => { tById[t.id] = t; byT[t.id] = []; });
    (data.series || []).forEach(s => { byId[s.id] = s; (byT[s.tournament] = byT[s.tournament] || []).push(s); });
    Object.values(byT).forEach(l => l.sort((a, b) => a.order - b.order));
    return { byT, byId, tById };
  }

  const hasVideo = s => !!(s && (s.videoId || (s.dayVideos || []).length));

  function make(data, progress, opts) {
    const o = Object.assign({ now: Date.now(), autoSkip: true }, opts || {});
    const ix = index(data);
    const p = Object.assign({ watched: [], skipped: [], opened: [], revealed: [], unlocked: [] }, progress || {});
    const W = new Set(p.watched), S = new Set(p.skipped), R = new Set(p.revealed), U = new Set(p.unlocked);
    const startMs = s => { const t = Date.parse(s.start); return isNaN(t) ? Infinity : t; };
    // Only judge "not uploaded" where the upload history reaches back that far (status.feedSince).
    const since = Date.parse(o.coveredSince || ((data.status || {}).feedSince) || "");
    const notCovered = s => !!s && s.played && !hasVideo(s) && o.now - startMs(s) > UPLOAD_GRACE && !(startMs(s) < since);
    const isAutoSkipped = s => o.autoSkip && notCovered(s) && !W.has(s.id) && !S.has(s.id);
    const isWatched = id => W.has(id);
    const isSkipped = id => S.has(id) || (ix.byId[id] ? isAutoSkipped(ix.byId[id]) : false);
    const isDone = id => W.has(id) || isSkipped(id);
    const tDone = tid => (ix.byT[tid] || []).every(s => isDone(s.id));
    const lockedBy = tid => {
      const t = ix.tById[tid];
      if (!t || U.has(tid) || R.has(tid)) return [];
      return (t.feeders || []).filter(f => !tDone(f));
    };
    const isLocked = tid => lockedBy(tid).length > 0;
    const isRevealed = tid => R.has(tid);
    const nextOf = tid => (ix.byT[tid] || []).find(s => !isDone(s.id)) || null;
    const teamsVisible = s => {
      if (!s || !s.teamA || !s.teamB) return false;
      if (R.has(s.tournament) || W.has(s.id)) return true;
      if (isLocked(s.tournament)) return false;
      return (ix.byT[s.tournament] || []).every(x => x.order >= s.order || isDone(x.id));
    };
    const resultVisible = s => !!s && s.played && (R.has(s.tournament) || W.has(s.id));
    const isNext = s => !!s && !isLocked(s.tournament) && nextOf(s.tournament) === s;
    const canOpen = s => isNext(s) || W.has(s.id) || R.has(s.tournament);
    // Playable now: played and Caedrel's upload is there.
    const playable = s => !!s && s.played && hasVideo(s);
    // The next series of every unlocked tournament that still has one, oldest first (you catch up in the
    // order things happened, across leagues).
    // Per event only its earliest unfinished tournament: Split 2 waits until Split 1 is done.
    const queue = () => {
      const seen = new Set(), out = [];
      (data.tournaments || []).slice().sort((a, b) => String(a.start).localeCompare(String(b.start))).forEach(t => {
        if (seen.has(t.event) || tDone(t.id)) return;
        seen.add(t.event);
        const nx = !isLocked(t.id) && nextOf(t.id);
        if (nx) out.push(nx);
      });
      return out.sort((a, b) => startMs(a) - startMs(b));
    };
    // Continue: the oldest next series you can play right now.
    const continueOne = () => queue().find(playable) || null;
    const locked = () => (data.tournaments || []).filter(t => isLocked(t.id) && nextOf(t.id));
    // Series played but not watched or skipped, per tournament (what is waiting for you there).
    const waitingIn = tid => (ix.byT[tid] || []).filter(s => s.played && !isDone(s.id)).length;

    // ---- Match days: the series of one tournament on one broadcast day, in play order. ----
    const dayCache = {};
    const days = tid => dayCache[tid] || (dayCache[tid] = (ix.byT[tid] || []).reduce((out, s) => {
      let d = out[out.length - 1];
      if (!d || d.day !== s.day) out.push(d = { id: tid + "|" + s.day, tid, event: s.event, day: s.day, n: out.length + 1, list: [] });
      d.list.push(s);
      return out;
    }, []));
    const dayOf = s => s ? days(s.tournament).find(d => d.day === s.day) || null : null;
    const dayDone = d => d.list.every(s => isDone(s.id));
    const dayPlayed = d => d.list.every(s => s.played);
    const dayReady = d => d.list.some(s => !isDone(s.id) && playable(s));
    // The day you are on in a tournament (holds its next series), or null when it is done or locked.
    const currentDay = tid => isLocked(tid) ? null : dayOf(nextOf(tid));
    // Ops that finish a day: watched for played series you haven't done, skipped for the rest of the day's
    // played series is never needed (they are all played) and unplayed ones are left alone.
    const finishDayOps = d => d.list.filter(s => s.played && !isDone(s.id)).map(s => ({ t: "add", k: "watched", id: s.id }));
    const skipDayOps = d => d.list.filter(s => !isDone(s.id)).map(s => ({ t: "add", k: "skipped", id: s.id }));
    // A tournament has started once a series is played or its first series' start time has passed.
    const firstStart = tid => { const l = ix.byT[tid] || []; return l.length ? startMs(l[0]) : Date.parse((ix.tById[tid] || {}).start || ""); };
    const started = tid => (ix.byT[tid] || []).some(s => s.played) || firstStart(tid) <= o.now;

    return { ix, isWatched, isSkipped, isAutoSkipped, isDone, tDone, isLocked, lockedBy, isRevealed, nextOf,
             teamsVisible, resultVisible, isNext, canOpen, playable, queue, continueOne, locked, waitingIn,
             notCovered, hasVideo, days, dayOf, dayDone, dayPlayed, dayReady, currentDay, finishDayOps, skipDayOps,
             firstStart, started };
  }

  // Score in the order of teamA and teamB (lolesports gives game wins per team in that order).
  function scoreAB(s) {
    const m = String(s.score || "").match(/(\d+)\D+(\d+)/);
    return m ? [m[1], m[2]] : ["", ""];
  }

  return { make, index, scoreAB, hasVideo };
});
