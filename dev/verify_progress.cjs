"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const core = require("./quiz-core.js");
const progress = require("./progress-store.js");
const { questions } = require("./bank.json");
const initialKey = "university-military-quiz:v1";
const activeKey = initialKey + ":active-record";
const otherKey = "other-local-app";
const backupFile = path.join(__dirname, "fixtures", "progress.json");
const normalize = raw => core.create(questions, raw).state;
const backup = fs.readFileSync(backupFile, "utf8");
const original = progress.decodeBackup(backup, normalize);
assert.equal(original.seen.length, 6);
assert.equal(original.reviewSets[0].length, 2);

let nextId = 0;
const makeId = () => "test-record-" + ++nextId;
const now = () => "2026-11-26T16:00:00.000Z";
const originalRaw = JSON.stringify(original);
const values = new Map([[initialKey, originalRaw], [otherKey, "unchanged"]]);
const memory = {
  getItem: key => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, String(value)),
  removeItem: key => values.delete(key),
};
const store = progress.create(() => memory, now, makeId);

const previous = store.read();
assert.equal(previous.key, initialKey);
assert.deepEqual(normalize(previous.state), original);
assert.equal(memory.getItem(activeKey), null);
const start = store.save(original, previous);
assert.equal(start.outcome, "saved");
assert.notEqual(start.snapshot.key, initialKey);
assert.equal(memory.getItem(initialKey), originalRaw);
assert.equal(start.snapshot.savedAt, now());

const inactive = core.create(questions).state;
memory.setItem(initialKey, JSON.stringify(inactive));
assert.deepEqual(normalize(store.read().state), original);
assert.equal(store.save(inactive, previous).outcome, "changed");
const abortedReset = store.replace(inactive, previous);
assert.equal(abortedReset.outcome, "changed");
assert.equal(store.read().state.seen.length, original.seen.length);

const reset = store.replace(inactive, start.snapshot);
assert.equal(reset.outcome, "saved");
assert.notEqual(reset.snapshot.key, start.snapshot.key);
assert.equal(memory.getItem(start.snapshot.key), null);
assert.equal(memory.getItem(otherKey), "unchanged");
assert.equal(store.read().state.seen.length, 0);

// An obsolete page may still write its own key after the reset.
memory.setItem(start.snapshot.key, originalRaw);
memory.setItem(initialKey, originalRaw);
assert.equal(store.read().state.seen.length, 0);
const imported = store.replace(progress.decodeBackup(backup, normalize), store.read());
assert.equal(imported.outcome, "saved");
assert.deepEqual(normalize(store.read().state), original);
assert.equal(memory.getItem(otherKey), "unchanged");
assert.deepEqual(progress.decodeBackup(progress.encodeBackup(original), normalize), original);

const bad = JSON.parse(backup);
bad.state.seen.push(-1);
assert.throws(() => progress.decodeBackup(JSON.stringify(bad), normalize), /无法匹配/);

const missing = new Map([[initialKey, "broken json"]]);
const invalid = progress.create(() => ({ getItem: key => missing.get(key) ?? null }), now, makeId);
assert.equal(invalid.read().status, "invalid");
assert.equal(invalid.save(inactive, invalid.read()).outcome, "blocked");
assert.equal(missing.get(initialKey), "broken json");

const restricted = new Map([[initialKey, originalRaw]]);
const restrictedStorage = {
  getItem: key => restricted.get(key) ?? null,
  setItem(key, value) {
    if (key === activeKey) throw new Error("Write denied");
    restricted.set(key, value);
  },
  removeItem: key => restricted.delete(key),
};
const restrictedStore = progress.create(() => restrictedStorage, now, makeId);
assert.equal(restrictedStore.replace(inactive, restrictedStore.read()).outcome, "blocked");
assert.equal(restricted.get(initialKey), originalRaw);
assert.equal(restricted.size, 1);

console.log("PASS — synthetic backup, legacy migration, old-tab isolation, targeted reset, import validation, and failed-write rollback");
