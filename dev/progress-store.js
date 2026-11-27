"use strict";

const QuizProgress = (() => {
  const FIRST_RECORD = "university-military-quiz:v1";
  const ACTIVE_RECORD = FIRST_RECORD + ":active-record";
  const RECORD_PREFIX = FIRST_RECORD + ":record:";
  const FORMAT = "university-military-quiz";
  const recordId = /^[a-z0-9-]{10,64}$/;

  function validShape(state) {
    return state?.version === 1 && Array.isArray(state.seen) &&
      Array.isArray(state.reviewSets) && state.reviewSets.length === 5 &&
      state.reviewSets.every(Array.isArray) &&
      state.runs !== null && typeof state.runs === "object" && !Array.isArray(state.runs) &&
      ["active", "last"].every(key => state[key] === null || typeof state[key] === "string");
  }

  function sameSnapshot(left, right) {
    return left.status === right.status && left.key === right.key && left.raw === right.raw;
  }

  function create(getStorage, now = () => new Date().toISOString(),
    makeId = () => crypto.randomUUID()) {
    function read() {
      let key = FIRST_RECORD;
      let raw = null;
      try {
        const storage = getStorage();
        const pointer = storage.getItem(ACTIVE_RECORD);
        if (pointer !== null) {
          if (!recordId.test(pointer)) return { status: "invalid", key: null, raw: pointer };
          key = RECORD_PREFIX + pointer;
        }
        raw = storage.getItem(key);
        if (raw === null) return { status: pointer === null ? "empty" : "invalid", key, raw };
      } catch {
        return { status: "unavailable", key: null, raw: null };
      }
      try {
        const data = JSON.parse(raw);
        if (!validShape(data)) return { status: "invalid", key, raw };
        return { status: "ready", key, raw, state: data, savedAt: data.savedAt };
      } catch {
        return { status: "invalid", key, raw };
      }
    }

    function newRecord(storage, state, previous, preserveLegacy) {
      const id = makeId();
      if (!recordId.test(id)) throw new Error("Invalid progress identifier");
      const key = RECORD_PREFIX + id;
      const savedAt = now();
      const raw = JSON.stringify({ ...state, savedAt });
      storage.setItem(key, raw);
      try {
        storage.setItem(ACTIVE_RECORD, id);
      } catch (error) {
        storage.removeItem(key);
        throw error;
      }
      if (!preserveLegacy) {
        // The new record is active before cleanup. Old tabs can only write to their former key.
        for (const stale of new Set([FIRST_RECORD, previous.key])) {
          if (stale && stale !== key) {
            try {
              storage.removeItem(stale);
            } catch {
              // A stale record cannot be selected once its pointer has been replaced.
            }
          }
        }
      }
      return { status: "ready", key, raw, state, savedAt };
    }

    function save(state, expected) {
      const current = read();
      if (current.status === "unavailable" || current.status === "invalid") return { outcome: "blocked", snapshot: current };
      if (!sameSnapshot(current, expected)) return { outcome: "changed", snapshot: current };
      try {
        const storage = getStorage();
        // The first write isolates the migrated record from any tabs still using the old page.
        if (current.key === FIRST_RECORD) return { outcome: "saved", snapshot: newRecord(storage, state, current, true) };
        const savedAt = now();
        const raw = JSON.stringify({ ...state, savedAt });
        storage.setItem(current.key, raw);
        const latest = read();
        if (latest.key !== current.key || latest.raw !== raw) return { outcome: "changed", snapshot: latest };
        return { outcome: "saved", snapshot: { status: "ready", key: current.key, raw, state, savedAt } };
      } catch {
        return { outcome: "blocked", snapshot: current };
      }
    }

    function replace(state, expected) {
      const current = read();
      if (current.status === "unavailable") return { outcome: "blocked", snapshot: current };
      if (!sameSnapshot(current, expected)) return { outcome: "changed", snapshot: current };
      try {
        return { outcome: "saved", snapshot: newRecord(getStorage(), state, current, false) };
      } catch {
        return { outcome: "blocked", snapshot: current };
      }
    }

    return { read, save, replace };
  }

  function encodeBackup(state) {
    return JSON.stringify({ format: FORMAT, exportedAt: new Date().toISOString(), state }, null, 2);
  }

  function canonical(value) {
    if (Array.isArray(value)) return value.map(canonical);
    if (value === null || typeof value !== "object") return value;
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  }

  function decodeBackup(text, normalize) {
    const backup = JSON.parse(text);
    if (backup?.format !== FORMAT || !validShape(backup.state)) {
      throw new Error("请选择本题库导出的进度备份。");
    }
    const state = normalize(backup.state);
    if (JSON.stringify(canonical(backup.state)) !== JSON.stringify(canonical(state))) {
      throw new Error("备份内有无法匹配的题号或记录。");
    }
    return state;
  }

  function isProgressKey(key) {
    return key === null || key === FIRST_RECORD || key === ACTIVE_RECORD || key.startsWith(RECORD_PREFIX);
  }

  return { create, sameSnapshot, encodeBackup, decodeBackup, isProgressKey };
})();

if (typeof module !== "undefined" && module.exports) module.exports = QuizProgress;
