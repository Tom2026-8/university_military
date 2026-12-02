"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const core = require("./quiz-core.js");
const deliverable = path.join(__dirname, "..", "university_military.html");
const html = fs.readFileSync(deliverable, "utf8");
const bank = JSON.parse(html.match(/<script id="bank-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
const { questions } = bank;

assert.equal(questions.length, 1000);
assert.equal(questions.reduce((sum, question) => sum + question.options.length, 0), 3582);
assert.equal(questions.filter(question => question.review).length, 36);
assert.ok(questions.every(question => question.correct.length &&
  question.correct.every(letter => question.options.some(option => option.key === letter))));
assert.equal(new Set(questions.map(question => question.id)).size, 1000);
const resources = [...html.matchAll(/<(?:script|link|img)\b[^>]*\s(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)]
  .map(match => match[1] ?? match[2] ?? match[3]);
assert.equal(resources.length, 1);
assert.ok(resources[0].startsWith("data:image/png;base64,"), "The offline logo needs to be embedded in the HTML");

function answer(quiz, run, correct) {
  const question = quiz.current(run);
  if (!question.options.length) {
    assert.equal(quiz.advance(run), "reveal");
    quiz.pick(run, correct ? "A" : "B");
  } else {
    const keys = correct ? question.correct : question.options.filter(option => !question.correct.includes(option.key)).map(option => option.key).slice(0, 1);
    for (const key of keys.length ? keys : question.correct.slice(0, 1)) quiz.pick(run, key);
  }
  return quiz.advance(run);
}

let quiz = core.create(questions);
assert.deepEqual(core.KINDS.map(kind => quiz.idsFor(0, kind).length), [582, 209, 209]);
let single = quiz.start(0, "single", "ordered");
assert.equal(quiz.current(single).id, 1);
assert.equal(quiz.advance(single), "empty");
assert.equal(single.position, 0);
assert.equal(quiz.pick(single, "B"), true);
assert.equal(quiz.advance(single), "wrong");
assert.equal(single.position, 0);
assert.deepEqual(quiz.state.reviewSets[0], [1]);
assert.deepEqual(core.compare(quiz.current(single), ["B"]).incorrectReasons.map(reason => reason.key), ["B"]);

quiz = core.create(questions, JSON.parse(JSON.stringify(quiz.state)));
single = quiz.state.runs[quiz.state.active];
assert.equal(single.results[1], false);
assert.deepEqual(single.picks[1], ["B"]);
assert.equal(quiz.pick(single, "C"), false);
assert.equal(quiz.advance(single), "advance");
assert.equal(quiz.current(single).id, 2);
assert.equal(answer(quiz, single, false), "wrong");
assert.equal(quiz.advance(single), "advance");
assert.equal(quiz.current(single).id, 3);
assert.equal(answer(quiz, single, true), "advance");
assert.equal(quiz.current(single).id, 4);
assert.equal(quiz.previous(single), true);
assert.equal(quiz.current(single).id, 3);
assert.equal(single.results[3], true);
assert.deepEqual(core.counts(single), { total: 582, answered: 3, correct: 1, wrong: 2 });

const v1 = quiz.start(1, "single", "ordered");
assert.deepEqual(v1.order, [1, 2]);
assert.equal(answer(quiz, v1, false), "wrong");
assert.equal(quiz.advance(v1), "advance");
assert.equal(answer(quiz, v1, true), "advance");
assert.equal(quiz.current(v1), undefined);
assert.deepEqual(quiz.state.reviewSets[1], [1]);
for (let level = 2; level <= core.MAX_REVIEW_LEVEL; level++) {
  const run = quiz.start(level, "single", "ordered");
  assert.deepEqual(run.order, [1]);
  assert.equal(answer(quiz, run, false), "wrong");
  assert.equal(quiz.advance(run), "advance");
  assert.equal(quiz.advance(run), "complete");
}
assert.deepEqual(quiz.state.reviewSets, [[1, 2], [1], [1], [1], [1]]);
assert.equal(answer(quiz, quiz.start(0, "single", "ordered", true), false), "wrong");
assert.deepEqual(quiz.state.reviewSets[0], [1, 2]);

const shuffled = core.create(questions, null, () => 0).start(0, "multiple", "shuffled");
assert.equal(shuffled.order.length, 209);
assert.equal(new Set(shuffled.order).size, 209);
assert.notEqual(shuffled.order[0], Math.min(...shuffled.order));
const multiple = quiz.start(0, "multiple", "ordered");
while (quiz.current(multiple).id < 117) assert.equal(answer(quiz, multiple, true), "advance");
const target = quiz.current(multiple);
assert.equal(target.id, 117);
assert.equal(quiz.pick(multiple, "A"), true);
assert.equal(quiz.pick(multiple, "A"), true);
assert.deepEqual(multiple.picks[117], []);
for (const letter of ["A", "B", "C"]) assert.equal(quiz.pick(multiple, letter), true);
assert.equal(quiz.advance(multiple), "wrong");
const result = core.compare(target, multiple.picks[117]);
assert.deepEqual(result.correctReasons.map(reason => reason.key), ["D"]);
assert.deepEqual(result.incorrectReasons.map(reason => reason.key), ["A"]);
assert.deepEqual(core.compare(target, ["B"]).missing, ["C", "D"]);
assert.deepEqual(core.compare(target, ["A", "B", "C", "D"]).extra, ["A"]);

const judgment = quiz.start(0, "judgment", "ordered");
assert.equal(quiz.pick(judgment, "D"), false);
assert.equal(quiz.pick(judgment, "A"), true);
assert.equal(quiz.pick(judgment, "B"), true);
assert.deepEqual(judgment.picks[judgment.order[0]], ["B"]);

const restoredId = 525;
const nextQuestion = questions.find(question => question.id === 526);
const legacyKey = core.runKey(0, "multiple", "ordered");
const legacyRun = {
  level: 0,
  kind: "multiple",
  mode: "ordered",
  order: [restoredId, nextQuestion.id],
  position: 0,
  picks: { [restoredId]: ["B"], [nextQuestion.id]: nextQuestion.correct },
  results: { [restoredId]: false, [nextQuestion.id]: true },
  revealed: [restoredId],
};
const legacyState = {
  version: 1,
  seen: [restoredId, nextQuestion.id],
  reviewSets: Array.from({ length: core.MAX_REVIEW_LEVEL }, () => [restoredId]),
  runs: { [legacyKey]: legacyRun },
  last: legacyKey,
  active: legacyKey,
};
const upgraded = core.create(questions, legacyState);
const restored = upgraded.state.runs[upgraded.state.active];
assert.equal(upgraded.current(restored).id, restoredId);
assert.equal(restored.position, legacyRun.position);
assert.deepEqual(upgraded.state.seen, legacyState.seen);
assert.deepEqual(upgraded.state.reviewSets, legacyState.reviewSets);
assert.deepEqual(restored.picks, { [nextQuestion.id]: nextQuestion.correct });
assert.deepEqual(restored.results, { [nextQuestion.id]: true });
assert.deepEqual(restored.revealed, []);
assert.equal(upgraded.advance(restored), "empty");
for (const letter of ["A", "B", "C", "D"]) assert.equal(upgraded.pick(restored, letter), true);
assert.equal(upgraded.advance(restored), "advance");
assert.equal(restored.results[restoredId], true);
const reopened = core.create(questions, upgraded.state).state.runs[legacyKey];
assert.deepEqual(reopened.picks[restoredId], ["A", "B", "C", "D"]);
assert.equal(reopened.results[restoredId], true);

assert.deepEqual(core.keyboardIntent({ key: "d" }), { action: "pick", letter: "D" });
assert.deepEqual(core.keyboardIntent({ key: "Enter" }), { action: "advance" });
assert.equal(core.keyboardIntent({ key: "Enter", isComposing: true }), null);
assert.equal(core.keyboardIntent({ key: "a", ctrlKey: true }), null);
assert.equal(core.keyboardIntent({ key: "Escape" }), null);
assert.equal(core.create(questions, { version: 99 }).state.seen.length, 0);
console.log("PASS — import, three question types, selection toggle, Enter flow, mistake details, five review levels, deduplication, resume, shuffle, restored-question progress");
