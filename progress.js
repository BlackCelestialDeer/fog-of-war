// Your progress, shared by the app and the player. Kept in this browser (localStorage), optionally synced
// through progress.json on the repo's progress branch with a fine-grained token (this repo, Contents
// read/write). Writes replay your changes on top of the latest remote file, so devices never undo each other.
(function (root) {
  "use strict";
  const REPO = "BlackCelestialDeer/fog-of-war", PBRANCH = "progress", PFILE = "progress.json";
  const KEY = "fow-progress", TOKEN = "fow-token";
  const KINDS = ["watched", "skipped", "opened", "revealed", "unlocked"];
  const empty = () => Object.fromEntries(KINDS.map(k => [k, []]));
  const read = () => { try { return Object.assign(empty(), JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { return empty(); } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) {} };

  let P = read(), token = "", psha = null, state = "local", busy = false, pq = [];
  try { token = localStorage.getItem(TOKEN) || ""; } catch (e) {}
  if (token) state = "loading";
  const subs = [];
  const emit = () => subs.forEach(fn => { try { fn(P, state); } catch (e) {} });

  function apply(target, op) {
    const set = new Set(target[op.k] || []);
    op.t === "add" ? set.add(op.id) : set.delete(op.id);
    target[op.k] = [...set];
  }
  // ops: [{t:"add"|"remove", k:<kind>, id}]
  function change(ops) {
    ops = ops.filter(op => KINDS.includes(op.k));
    if (!ops.length) return;
    ops.forEach(op => apply(P, op)); save(); emit();
    if (token) { pq.push(...ops); push(); }
  }

  const gh = (path, opt = {}, tok = token) => fetch("https://api.github.com/repos/" + REPO + path, Object.assign({}, opt, { cache: "no-store",
    headers: Object.assign({ "Accept": "application/vnd.github+json" }, tok ? { "Authorization": "Bearer " + tok } : {}, opt.headers || {}) }));
  const b64d = s => decodeURIComponent(escape(atob(s.replace(/\n/g, "")))), b64e = s => btoa(unescape(encodeURIComponent(s)));
  async function pull() {
    const r = await gh("/contents/" + PFILE + "?ref=" + PBRANCH);
    if (r.status === 404) { psha = null; return null; }
    if (!r.ok) throw new Error("read " + r.status);
    const j = await r.json(); psha = j.sha; return JSON.parse(b64d(j.content));
  }
  function adopt(d) { if (!d) return; KINDS.forEach(k => P[k] = Array.isArray(d[k]) ? d[k].slice() : []); save(); }
  async function refresh() {
    if (!token || busy || pq.length) return;
    try { adopt(await pull()); state = "synced"; } catch (e) { state = "error"; }
    emit();
  }
  async function push() {
    if (!token || busy || !pq.length) return;
    busy = true; state = "saving"; emit();
    for (let i = 0; i < 4 && pq.length; i++) {
      try {
        const remote = await pull() || {};
        const ops = pq.slice(), next = Object.fromEntries(KINDS.map(k => [k, Array.isArray(remote[k]) ? remote[k].slice() : []]));
        ops.forEach(op => apply(next, op));
        const body = Object.assign({}, next, { updated: new Date().toISOString() });
        const r = await gh("/contents/" + PFILE, { method: "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: "Update progress", branch: PBRANCH, content: b64e(JSON.stringify(body, null, 1)), ...(psha ? { sha: psha } : {}) }) });
        if (r.status === 409 || r.status === 422) continue;   // written elsewhere in between: retry on top of it
        if (!r.ok) throw new Error("write " + r.status);
        psha = (await r.json()).content.sha; pq = pq.slice(ops.length);
        P = next; save(); state = "synced";
      } catch (e) { state = "error"; break; }
    }
    if (pq.length && state !== "error") state = "error";
    busy = false; emit();
  }
  // Checks a key, then stores it. First device with a key and no file yet uploads this browser's progress;
  // otherwise the shared file wins.
  async function setToken(v) {
    const r = await fetch("https://api.github.com/repos/" + REPO, { headers: { "Accept": "application/vnd.github+json", "Authorization": "Bearer " + v }, cache: "no-store" });
    const j = r.ok ? await r.json() : null;
    if (!j || !j.permissions || !j.permissions.push) return false;
    token = v; try { localStorage.setItem(TOKEN, v); } catch (e) {}
    state = "loading"; emit();
    try {
      const d = await pull();
      if (d) { adopt(d); state = "synced"; emit(); }
      else { pq.push(...KINDS.flatMap(k => P[k].map(id => ({ t: "add", k, id })))); await push(); }
    } catch (e) { state = "error"; emit(); }
    return true;
  }
  function clearToken() { token = ""; try { localStorage.removeItem(TOKEN); } catch (e) {} state = "local"; pq = []; emit(); }

  // Another tab (the player) changed progress: pick it up.
  window.addEventListener("storage", e => { if (e.key === KEY) { P = read(); emit(); } });

  root.Progress = {
    get: () => P, state: () => state, hasToken: () => !!token,
    change, refresh, setToken, clearToken,
    subscribe: fn => { subs.push(fn); },
  };
})(window);
