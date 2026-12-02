"use strict";

const QuizCore = (() => {
  const KINDS = ["single", "multiple", "judgment"];
  const MODES = ["ordered", "shuffled"];
  const MAX_REVIEW_LEVEL = 5;

  function runKey(level, kind, mode) {
    return [level, kind, mode].join(":");
  }

  function restore(questions, saved) {
    const state = {
      version: 1,
      seen: [],
      reviewSets: Array.from({ length: MAX_REVIEW_LEVEL }, () => []),
      runs: {},
      active: null,
      last: null,
    };
    if (saved?.version !== state.version) return state;

    function validIds(values) {
      return Array.isArray(values) ? [...new Set(values.filter(id => questions.has(id)))] : [];
    }

    state.seen = validIds(saved.seen);
    for (let index = 0; index < MAX_REVIEW_LEVEL; index++) {
      const earlier = index > 0 ? new Set(state.reviewSets[index - 1]) : null;
      state.reviewSets[index] = validIds(saved.reviewSets?.[index])
        .filter(id => !earlier || earlier.has(id));
    }
    for (const [key, run] of Object.entries(saved.runs ?? {})) {
      if (!run || !Number.isInteger(run.level) || run.level < 0 || run.level > MAX_REVIEW_LEVEL
        || !KINDS.includes(run.kind) || !MODES.includes(run.mode)
        || key !== runKey(run.level, run.kind, run.mode)) continue;
      const order = validIds(run.order).filter(id => questions.get(id).kind === run.kind);
      if (!order.length) continue;
      const picks = {};
      const results = {};
      const revealed = validIds(run.revealed);
      for (const id of order) {
        const question = questions.get(id);
        // A self-assessment pick belongs to the old no-option version of this question.
        if (question.options.length && revealed.includes(id)) continue;
        const letters = question.options.length ? question.options.map(option => option.key) : ["A", "B"];
        if (Array.isArray(run.picks?.[id])) {
          const selected = [...new Set(run.picks[id].filter(letter => letters.includes(letter)))].sort();
          picks[id] = question.kind === "multiple" && question.options.length ? selected : selected.slice(0, 1);
        }
        if (picks[id]?.length && typeof run.results?.[id] === "boolean") {
          results[id] = run.results[id];
        }
      }
      state.runs[key] = {
        level: run.level,
        kind: run.kind,
        mode: run.mode,
        order,
        position: Number.isInteger(run.position) ? Math.max(0, Math.min(order.length, run.position)) : 0,
        picks,
        results,
        revealed: revealed.filter(id => order.includes(id) && !questions.get(id).options.length),
      };
    }
    state.active = typeof saved.active === "string" && Object.hasOwn(state.runs, saved.active) ? saved.active : null;
    state.last = typeof saved.last === "string" && Object.hasOwn(state.runs, saved.last) ? saved.last : null;
    return state;
  }

  function create(questions, saved = null, random = Math.random) {
    const byId = new Map(questions.map(question => [question.id, question]));
    const state = restore(byId, saved);
    const bankIds = questions.map(question => question.id);

    function idsFor(level, kind) {
      const ids = level === 0 ? bankIds : state.reviewSets[level - 1] ?? [];
      return kind ? ids.filter(id => byId.get(id).kind === kind) : ids;
    }

    function open(key) {
      const run = Object.hasOwn(state.runs, key) ? state.runs[key] : null;
      if (run) {
        state.active = key;
        state.last = key;
      }
      return run;
    }

    function start(level, kind, mode, restart = false) {
      if (!KINDS.includes(kind) || !MODES.includes(mode)) return null;
      const key = runKey(level, kind, mode);
      if (!restart && Object.hasOwn(state.runs, key)) return open(key);
      const order = idsFor(level, kind).slice().sort((a, b) => a - b);
      if (!order.length) return null;
      if (mode === "shuffled") {
        for (let index = order.length - 1; index > 0; index--) {
          const next = Math.floor(random() * (index + 1));
          [order[index], order[next]] = [order[next], order[index]];
        }
      }
      state.runs[key] = { level, kind, mode, order, position: 0, picks: {}, results: {}, revealed: [] };
      return open(key);
    }

    function current(run) {
      return byId.get(run.order[run.position]);
    }

    function pick(run, letter) {
      const question = current(run);
      if (!question || Object.hasOwn(run.results, question.id)) return false;
      const isConcept = question.options.length === 0;
      const allowed = isConcept
        ? run.revealed.includes(question.id) && ["A", "B"].includes(letter)
        : question.options.some(option => option.key === letter);
      if (!allowed) return false;
      const old = run.picks[question.id] ?? [];
      if (question.kind === "multiple" && !isConcept) {
        run.picks[question.id] = old.includes(letter)
          ? old.filter(key => key !== letter)
          : [...old, letter].sort();
      } else {
        run.picks[question.id] = [letter];
      }
      return true;
    }

    function advance(run) {
      const question = current(run);
      if (!question) return "complete";
      if (Object.hasOwn(run.results, question.id)) {
        run.position++;
        return "advance";
      }
      const isConcept = question.options.length === 0;
      if (isConcept && !run.revealed.includes(question.id)) {
        run.revealed.push(question.id);
        return "reveal";
      }
      const picked = run.picks[question.id] ?? [];
      if (!picked.length) return "empty";
      const expected = isConcept ? ["A"] : question.correct;
      const correct = picked.length === expected.length && expected.every(letter => picked.includes(letter));
      run.results[question.id] = correct;
      if (!state.seen.includes(question.id)) state.seen.push(question.id);
      if (correct) {
        run.position++;
        return "advance";
      }
      if (run.level < MAX_REVIEW_LEVEL) {
        const wrongSet = state.reviewSets[run.level];
        if (!wrongSet.includes(question.id)) wrongSet.push(question.id);
      }
      return "wrong";
    }

    function previous(run) {
      if (run.position === 0) return false;
      run.position--;
      return true;
    }

    return { state, idsFor, current, start, open, pick, advance, previous };
  }

  function counts(run) {
    const outcomes = Object.values(run.results);
    const correct = outcomes.filter(Boolean).length;
    return { total: run.order.length, answered: outcomes.length, correct, wrong: outcomes.length - correct };
  }

  function compare(question, picked) {
    const missing = question.correct.filter(letter => !picked.includes(letter));
    const extra = picked.filter(letter => !question.correct.includes(letter));
    const reasons = missing.length ? missing : question.correct;
    return {
      missing,
      extra,
      correctReasons: question.options.filter(option => reasons.includes(option.key)),
      incorrectReasons: question.options.filter(option => extra.includes(option.key)),
    };
  }

  function keyboardIntent(event) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return null;
    if (event.key === "Enter") return { action: "advance" };
    const letter = event.key?.toUpperCase();
    return /^[A-D]$/.test(letter ?? "") ? { action: "pick", letter } : null;
  }

  return { KINDS, MODES, MAX_REVIEW_LEVEL, runKey, create, counts, compare, keyboardIntent };
})();

if (typeof module !== "undefined" && module.exports) module.exports = QuizCore;
