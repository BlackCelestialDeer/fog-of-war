// Spoiler rule tests with made-up teams. Run: node tests/spoiler.test.js
const assert = require("assert");
const Spoiler = require("../spoiler.js");

const S = (id, t, order, a = "AAA", b = "BBB", played = true, videoId = "vid") => ({ id, tournament: t, order, teamA: a, teamB: b, played, winner: played ? a : "", score: played ? "2-0" : "", start: "2026-01-1" + order + "T18:00:00Z", videoId, dayVideos: [] });
const data = {
  tournaments: [{ id: "w", event: "lec", feeders: [] }, { id: "m", event: "msi", feeders: ["w"] }],
  series: [S("w1", "w", 0), S("w2", "w", 1), S("w3", "w", 2, "AAA", "", false), S("m1", "m", 0)],
};
let n = 0; const t = (name, fn) => { fn(); n++; console.log("ok  " + name); };

t("first series shows teams, later ones stay in the fog", () => {
  const sp = Spoiler.make(data, {});
  assert(sp.teamsVisible(data.series[0]));
  assert(!sp.teamsVisible(data.series[1]));
  assert.strictEqual(sp.nextOf("w").id, "w1");
});
t("watching reveals the result and the next matchup", () => {
  const sp = Spoiler.make(data, { watched: ["w1"] });
  assert(sp.resultVisible(data.series[0]));
  assert(sp.teamsVisible(data.series[1]));
});
t("skipping unlocks the next matchup but never shows a result", () => {
  const sp = Spoiler.make(data, { skipped: ["w1"] });
  assert(!sp.resultVisible(data.series[0]));
  assert(sp.teamsVisible(data.series[1]));
});
t("undecided teams stay hidden", () => {
  const sp = Spoiler.make(data, { watched: ["w1", "w2"] });
  assert(!sp.teamsVisible(data.series[2]));
});
t("international event is locked until its feeders are done", () => {
  let sp = Spoiler.make(data, { watched: ["w1", "w2"] });
  assert(sp.isLocked("m"));
  assert(!sp.teamsVisible(data.series[3]));
  assert.deepStrictEqual(sp.queue().map(s => s.id), ["w3"]);
  sp = Spoiler.make(data, { watched: ["w1", "w2"], skipped: ["w3"] });
  assert(!sp.isLocked("m"));
  assert(sp.teamsVisible(data.series[3]));
});
t("unlock anyway and reveal override the lock", () => {
  assert(!Spoiler.make(data, { unlocked: ["m"] }).isLocked("m"));
  const sp = Spoiler.make(data, { revealed: ["w"] });
  assert(sp.teamsVisible(data.series[1]) && sp.resultVisible(data.series[1]));
});
t("only the next series and watched ones can be opened", () => {
  const sp = Spoiler.make(data, { watched: ["w1"] });
  assert(sp.canOpen(data.series[0]) && sp.canOpen(data.series[1]) && !sp.canOpen(data.series[2]));
});
t("a series without upload skips itself after two days, result hidden", () => {
  const d = { tournaments: [{ id: "w", event: "lec", feeders: [] }], series: [S("a", "w", 0, "AAA", "BBB", true, ""), S("b", "w", 1)] };
  const now = Date.parse("2026-01-20T00:00:00Z");
  let sp = Spoiler.make(d, {}, { now });
  assert(sp.isAutoSkipped(d.series[0]) && sp.isDone("a") && !sp.resultVisible(d.series[0]));
  assert(sp.teamsVisible(d.series[1]));
  sp = Spoiler.make(d, {}, { now: Date.parse("2026-01-10T20:00:00Z") });   // within two days: still waiting
  assert(!sp.isAutoSkipped(d.series[0]));
  sp = Spoiler.make(d, {}, { now, coveredSince: "2026-01-15T00:00:00Z" });   // before the known upload history
  assert(!sp.isAutoSkipped(d.series[0]));
  sp = Spoiler.make(d, {}, { now, autoSkip: false });
  assert(!sp.isDone("a"));
});
t("continue picks the oldest playable next series across tournaments", () => {
  const d = { tournaments: [{ id: "x", event: "lec", feeders: [] }, { id: "y", event: "lck", feeders: [] }],
    series: [S("x1", "x", 3), S("y1", "y", 1), S("y2", "y", 2, "AAA", "BBB", false, "")] };
  const sp = Spoiler.make(d, { watched: [] });
  assert.strictEqual(sp.continueOne().id, "y1");
  assert.strictEqual(Spoiler.make(d, { watched: ["y1"] }).continueOne().id, "x1");
});
t("a later split waits until the earlier split of that league is done", () => {
  const d = { tournaments: [{ id: "s1", event: "lec", start: "2026-01-01", feeders: [] }, { id: "s2", event: "lec", start: "2026-03-01", feeders: [] }],
    series: [S("a", "s1", 0), S("b", "s2", 1)] };
  assert.deepStrictEqual(Spoiler.make(d, {}).queue().map(s => s.id), ["a"]);
  assert.deepStrictEqual(Spoiler.make(d, { watched: ["a"] }).queue().map(s => s.id), ["b"]);
});
t("series group into match days; finishing a day marks its played series watched", () => {
  const D = (s, day) => Object.assign(s, { day });
  const d = { tournaments: [{ id: "w", event: "lec", feeders: [] }],
    series: [D(S("a", "w", 0), "2026-01-10"), D(S("b", "w", 1), "2026-01-10"), D(S("c", "w", 2), "2026-01-12"), D(S("e", "w", 3, "AAA", "BBB", false, ""), "2026-01-12")] };
  let sp = Spoiler.make(d, {});
  assert.deepStrictEqual(sp.days("w").map(x => x.list.length), [2, 2]);
  assert.strictEqual(sp.currentDay("w").day, "2026-01-10");
  assert.deepStrictEqual(sp.finishDayOps(sp.days("w")[0]).map(o => o.id), ["a", "b"]);
  sp = Spoiler.make(d, { watched: ["a", "b"] });
  assert(sp.dayDone(sp.days("w")[0]) && sp.currentDay("w").day === "2026-01-12");
  assert.deepStrictEqual(sp.finishDayOps(sp.days("w")[1]).map(o => o.id), ["c"]);   // the unplayed series stays open
});
t("a tournament that hasn't started is not started", () => {
  const d = { tournaments: [{ id: "f", event: "msi", start: "2026-06-01", feeders: [] }], series: [S("z", "f", 0, "", "", false, "")] };
  d.series[0].start = "2026-06-01T10:00:00Z";
  assert(!Spoiler.make(d, {}, { now: Date.parse("2026-05-01T00:00:00Z") }).started("f"));
  assert(Spoiler.make(d, {}, { now: Date.parse("2026-06-02T00:00:00Z") }).started("f"));
});
console.log(n + " passed");
