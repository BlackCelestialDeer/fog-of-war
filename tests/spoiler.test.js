// Spoiler rule tests with made-up teams. Run: node tests/spoiler.test.js
const assert = require("assert");
const Spoiler = require("../spoiler.js");

const S = (id, t, order, a = "AAA", b = "BBB", played = true) => ({ id, tournament: t, order, teamA: a, teamB: b, played, winner: played ? a : "", score: played ? "2-0" : "", start: "2026-01-1" + order });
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
  assert.deepStrictEqual(sp.upNext().map(s => s.id), ["w3"]);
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
console.log(n + " passed");
