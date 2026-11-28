// The spoiler rule, in one place. Pure functions over data.json and your progress, used by the app and by
// the tests (node test/spoiler.test.js).
//
// progress: {watched:[series ids], skipped:[series ids], opened:[series ids], revealed:[tournament ids],
//            unlocked:[tournament ids]}
//
// 1. Within a tournament you go in play order. A series shows its teams once every earlier series of that
//    tournament is watched or skipped. That works for round robins, Swiss and brackets alike.
// 2. A result shows once you watched that series. Skipping reveals nothing.
// 3. An international event is fed by league results (who qualified tells you who did well), so its
//    tournament stays locked until every feeder tournament is watched or skipped, unless you unlock it.
// 4. "Reveal results" on a tournament shows everything in it, by your explicit choice.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Spoiler = factory();
})(this, function () {
  function index(data) {
    const byT = {}, byId = {}, tById = {};
    (data.tournaments || []).forEach(t => { tById[t.id] = t; byT[t.id] = []; });
    (data.series || []).forEach(s => { byId[s.id] = s; (byT[s.tournament] = byT[s.tournament] || []).push(s); });
    Object.values(byT).forEach(l => l.sort((a, b) => a.order - b.order));
    return { byT, byId, tById };
  }

  function make(data, progress) {
    const ix = index(data);
    const p = Object.assign({ watched: [], skipped: [], opened: [], revealed: [], unlocked: [] }, progress || {});
    const W = new Set(p.watched), S = new Set(p.skipped), R = new Set(p.revealed), U = new Set(p.unlocked);
    const isWatched = id => W.has(id);
    const isSkipped = id => S.has(id);
    const isDone = id => W.has(id) || S.has(id);
    const tDone = tid => (ix.byT[tid] || []).every(s => isDone(s.id));
    const lockedBy = tid => {
      const t = ix.tById[tid];
      if (!t || U.has(tid) || R.has(tid)) return [];
      return (t.feeders || []).filter(f => !tDone(f));
    };
    const isLocked = tid => lockedBy(tid).length > 0;
    const isRevealed = tid => R.has(tid);
    // Position of the first series not watched or skipped, per tournament.
    const nextOf = tid => (ix.byT[tid] || []).find(s => !isDone(s.id)) || null;
    const teamsVisible = s => {
      if (!s || !s.teamA || !s.teamB) return false;
      if (R.has(s.tournament) || W.has(s.id)) return true;
      if (isLocked(s.tournament)) return false;
      return (ix.byT[s.tournament] || []).every(x => x.order >= s.order || isDone(x.id));
    };
    const resultVisible = s => !!s && s.played && (R.has(s.tournament) || W.has(s.id));
    // What you can act on: the next series of an unlocked tournament, and anything you already watched.
    const isNext = s => !!s && !isLocked(s.tournament) && nextOf(s.tournament) === s;
    const canOpen = s => isNext(s) || W.has(s.id) || R.has(s.tournament);
    // The next series of every unlocked tournament that is still going, soonest first.
    const upNext = () => (data.tournaments || [])
      .filter(t => !isLocked(t.id))
      .map(t => nextOf(t.id)).filter(Boolean)
      .sort((a, b) => String(a.start).localeCompare(String(b.start)));
    const locked = () => (data.tournaments || []).filter(t => isLocked(t.id) && nextOf(t.id));
    return { ix, isWatched, isSkipped, isDone, tDone, isLocked, lockedBy, isRevealed, nextOf, teamsVisible,
             resultVisible, isNext, canOpen, upNext, locked };
  }

  // Score as teamA-teamB with the winner's number first in their own slot.
  function scoreAB(s) {
    const m = String(s.score || "").match(/(\d+)\D+(\d+)/);
    if (!m) return ["", ""];
    return [m[1], m[2]];
  }

  return { make, index, scoreAB };
});
