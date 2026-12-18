import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  validateScenario, startScenario, getCurrentScene, submitChoice,
  ScenarioValidationError, ScenarioStateError
} from '../src/scenario-engine.js';

const scenario = JSON.parse(await readFile(new URL('../scenarios/basic/missing-property.json', import.meta.url), 'utf8'));

test('sample Basic scenario has a valid reachable branch graph', () => {
  assert.deepEqual(validateScenario(scenario), { sceneCount: 5, reachableSceneCount: 5 });
});
test('officer choices drive the authored branch and produce a score', () => {
  let state = startScenario(scenario, { attemptId: 'attempt-1', officerId: 'officer-1' });
  assert.equal(getCurrentScene(scenario, state).sceneId, 'dispatch');
  state = submitChoice(scenario, state, 'acknowledge-and-respond');
  assert.equal(getCurrentScene(scenario, state).sceneId, 'guest-contact');
  state = submitChoice(scenario, state, 'verify-and-interview');
  assert.equal(getCurrentScene(scenario, state).sceneId, 'engineering-and-report');
  state = submitChoice(scenario, state, 'engineering-and-documentation');
  assert.equal(state.status, 'completed');
  assert.equal(state.currentSceneId, null);
  assert.equal(state.result.systemScore, 100);
  assert.equal(state.history.length, 3);
  assert.equal(state.finalScene.sceneId, 'ending-complete');
});
test('poor choices reach a different ending and lower the score', () => {
  let state = startScenario(scenario, { attemptId: 'attempt-2', officerId: 'officer-2' });
  state = submitChoice(scenario, state, 'ignore-dispatch');
  state = submitChoice(scenario, state, 'skip-verification');
  state = submitChoice(scenario, state, 'leave-without-engineering');
  assert.equal(state.status, 'completed');
  assert.equal(state.finalScene.sceneId, 'ending-incomplete');
  assert.ok(state.result.systemScore < 70);
});
test('unavailable choices and completed attempts are rejected', () => {
  let state = startScenario(scenario, { attemptId: 'attempt-3', officerId: 'officer-3' });
  assert.throws(() => submitChoice(scenario, state, 'not-a-choice'), ScenarioStateError);
  state = submitChoice(scenario, state, 'acknowledge-and-respond');
  state = submitChoice(scenario, state, 'verify-and-interview');
  state = submitChoice(scenario, state, 'engineering-and-documentation');
  assert.throws(() => submitChoice(scenario, state, 'anything'), ScenarioStateError);
});
test('scenario version pinning prevents attempts switching to edited content', () => {
  const state = startScenario(scenario, { attemptId: 'attempt-4', officerId: 'officer-4' });
  const revised = { ...scenario, version: 2 };
  assert.throws(() => getCurrentScene(revised, state), ScenarioStateError);
});
test('invalid branch targets are rejected', () => {
  const invalid = structuredClone(scenario);
  invalid.scenes[0].choices[0].nextSceneId = 'missing-scene';
  assert.throws(() => validateScenario(invalid), ScenarioValidationError);
});

test('scenario cycles are rejected even when an ending is also reachable', () => {
  const invalid = structuredClone(scenario);
  invalid.scenes.find(scene => scene.id === 'guest-contact').choices[0].nextSceneId = 'dispatch';
  assert.throws(() => validateScenario(invalid), /cycle/i);
});
test('unreachable scenes are rejected', () => {
  const invalid = structuredClone(scenario);
  invalid.scenes.push({
    id: 'orphan', speaker: 'Dispatch', dialogue: 'Unreachable scene.',
    terminal: true, choices: []
  });
  assert.throws(() => validateScenario(invalid), /unreachable/i);
});
