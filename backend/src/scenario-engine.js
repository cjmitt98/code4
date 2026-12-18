const LEVELS = new Set(['Basic', 'Intermediate', 'Advanced']);
const RUBRIC_WEIGHTS = Object.freeze({
  operationalResponse: 25,
  fiveWsOneH: 20,
  communication: 15,
  judgment: 15,
  documentation: 20,
  professionalism: 5
});
const RUBRIC_KEYS = Object.keys(RUBRIC_WEIGHTS);

export class ScenarioValidationError extends Error {
  constructor(message) { super(message); this.name = 'ScenarioValidationError'; }
}
export class ScenarioStateError extends Error {
  constructor(message) { super(message); this.name = 'ScenarioStateError'; }
}
function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function assertText(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) throw new ScenarioValidationError(`${label} must be a non-empty string`);
}
function validateRubricPoints(points, label) {
  if (!isRecord(points)) throw new ScenarioValidationError(`${label} must be an object`);
  for (const key of Object.keys(points)) {
    if (!RUBRIC_KEYS.includes(key)) throw new ScenarioValidationError(`${label} contains unknown rubric key: ${key}`);
    const value = points[key];
    if (!Number.isFinite(value) || value < 0 || value > RUBRIC_WEIGHTS[key]) throw new ScenarioValidationError(`${label}.${key} must be between 0 and ${RUBRIC_WEIGHTS[key]}`);
  }
}

/** Validate the entire scenario graph, including reachable endings and valid branch targets. */
export function validateScenario(scenario) {
  if (!isRecord(scenario)) throw new ScenarioValidationError('Scenario must be an object');
  assertText(scenario.id, 'id'); assertText(scenario.title, 'title'); assertText(scenario.incidentType, 'incidentType');
  if (!LEVELS.has(scenario.level)) throw new ScenarioValidationError('level must be Basic, Intermediate, or Advanced');
  if (!Number.isInteger(scenario.version) || scenario.version < 1) throw new ScenarioValidationError('version must be a positive integer');
  assertText(scenario.startSceneId, 'startSceneId');
  if (!Array.isArray(scenario.scenes) || scenario.scenes.length < 1) throw new ScenarioValidationError('scenes must be a non-empty array');
  const scenes = new Map();
  for (const scene of scenario.scenes) {
    if (!isRecord(scene)) throw new ScenarioValidationError('Each scene must be an object');
    assertText(scene.id, 'scene.id'); assertText(scene.speaker, `scene ${scene.id} speaker`); assertText(scene.dialogue, `scene ${scene.id} dialogue`);
    if (scenes.has(scene.id)) throw new ScenarioValidationError(`Duplicate scene id: ${scene.id}`);
    if (typeof scene.terminal !== 'boolean') throw new ScenarioValidationError(`scene ${scene.id} terminal must be boolean`);
    if (!Array.isArray(scene.choices)) throw new ScenarioValidationError(`scene ${scene.id} choices must be an array`);
    if (scene.terminal && scene.choices.length !== 0) throw new ScenarioValidationError(`terminal scene ${scene.id} cannot have choices`);
    if (!scene.terminal && scene.choices.length === 0) throw new ScenarioValidationError(`non-terminal scene ${scene.id} needs choices`);
    const choiceIds = new Set();
    for (const choice of scene.choices) {
      if (!isRecord(choice)) throw new ScenarioValidationError(`scene ${scene.id} contains an invalid choice`);
      assertText(choice.id, `scene ${scene.id} choice id`); assertText(choice.label, `scene ${scene.id} choice label`);
      if (choiceIds.has(choice.id)) throw new ScenarioValidationError(`Duplicate choice id ${choice.id} in scene ${scene.id}`);
      choiceIds.add(choice.id);
      if (choice.nextSceneId !== null) assertText(choice.nextSceneId, `choice ${choice.id} nextSceneId`);
      validateRubricPoints(choice.rubricPoints || {}, `choice ${choice.id} rubricPoints`);
      validateRubricPoints(choice.rubricMax || {}, `choice ${choice.id} rubricMax`);
      for (const key of Object.keys(choice.rubricPoints || {})) {
        if ((choice.rubricPoints[key] || 0) > (choice.rubricMax?.[key] || 0)) throw new ScenarioValidationError(`choice ${choice.id} awards more ${key} points than its maximum`);
      }
    }
    scenes.set(scene.id, scene);
  }
  if (!scenes.has(scenario.startSceneId)) throw new ScenarioValidationError('startSceneId does not exist');
  for (const scene of scenes.values()) for (const choice of scene.choices) {
    if (choice.nextSceneId !== null && !scenes.has(choice.nextSceneId)) throw new ScenarioValidationError(`choice ${choice.id} points to missing scene ${choice.nextSceneId}`);
  }
  // A valid training scenario must have no unreachable content, dead ends, or loops.
  const visited = new Set();
  const visiting = new Set();
  const completed = new Set();
  function visit(id) {
    if (visiting.has(id)) throw new ScenarioValidationError(`Scenario contains a cycle involving scene ${id}`);
    if (completed.has(id)) return;
    const scene = scenes.get(id);
    if (!scene) throw new ScenarioValidationError(`Scenario references missing scene ${id}`);
    visiting.add(id);
    visited.add(id);
    if (!scene.terminal) {
      for (const choice of scene.choices) {
        if (choice.nextSceneId !== null) visit(choice.nextSceneId);
      }
    }
    visiting.delete(id);
    completed.add(id);
  }
  visit(scenario.startSceneId);
  if (visited.size !== scenes.size) {
    const unreachable = [...scenes.keys()].filter(id => !visited.has(id));
    throw new ScenarioValidationError(`Scenario contains unreachable scenes: ${unreachable.join(', ')}`);
  }
  return { sceneCount: scenes.size, reachableSceneCount: visited.size };
}
function publicScene(scene) {
  return { sceneId: scene.id, speaker: scene.speaker, dialogue: scene.dialogue, terminal: scene.terminal, choices: scene.choices.map(({ id, label }) => ({ id, label })) };
}

/** Create a fresh attempt state. Persist it server-side and bind it to the authenticated officer. */
export function startScenario(scenario, { attemptId, officerId, startedAt = new Date().toISOString() } = {}) {
  validateScenario(scenario); assertText(attemptId, 'attemptId'); assertText(officerId, 'officerId');
  const scene = scenario.scenes.find(item => item.id === scenario.startSceneId);
  return {
    attemptId, officerId, scenarioId: scenario.id, scenarioVersion: scenario.version, level: scenario.level,
    status: 'in_progress', currentSceneId: scene.id, history: [], startedAt, completedAt: null,
    rubricAwarded: Object.fromEntries(RUBRIC_KEYS.map(key => [key, 0])),
    rubricAvailable: Object.fromEntries(RUBRIC_KEYS.map(key => [key, 0]))
  };
}

/** Apply one explicit officer choice. The next scene is selected only by authored branch data. */
export function submitChoice(scenario, state, choiceId, { selectedAt = new Date().toISOString() } = {}) {
  validateScenario(scenario);
  if (!isRecord(state) || state.status !== 'in_progress') throw new ScenarioStateError('Attempt is not in progress');
  if (state.scenarioId !== scenario.id || state.scenarioVersion !== scenario.version) throw new ScenarioStateError('Attempt is pinned to a different scenario version');
  const current = scenario.scenes.find(scene => scene.id === state.currentSceneId);
  if (!current || current.terminal) throw new ScenarioStateError('There is no active decision to submit');
  const choice = current.choices.find(item => item.id === choiceId);
  if (!choice) throw new ScenarioStateError('Choice is not available in the current scene');
  const awarded = { ...state.rubricAwarded }; const available = { ...state.rubricAvailable };
  for (const key of RUBRIC_KEYS) {
    awarded[key] = (awarded[key] || 0) + (choice.rubricPoints?.[key] || 0);
    available[key] = (available[key] || 0) + (choice.rubricMax?.[key] || 0);
  }
  const history = [...state.history, { sceneId: current.id, choiceId: choice.id, choiceLabel: choice.label, selectedAt, nextSceneId: choice.nextSceneId }];
  const finish = (finalScene = undefined) => ({
    ...state, status: 'completed', currentSceneId: null, ...(finalScene ? { finalScene: publicScene(finalScene) } : {}),
    history, rubricAwarded: awarded, rubricAvailable: available, completedAt: selectedAt, result: calculateScore(awarded, available)
  });
  if (choice.nextSceneId === null) return finish();
  const next = scenario.scenes.find(scene => scene.id === choice.nextSceneId);
  if (next.terminal) return finish(next);
  return { ...state, currentSceneId: next.id, history, rubricAwarded: awarded, rubricAvailable: available };
}
export function getCurrentScene(scenario, state) {
  if (!isRecord(state) || state.status !== 'in_progress') return null;
  if (state.scenarioId !== scenario.id || state.scenarioVersion !== scenario.version) throw new ScenarioStateError('Attempt is pinned to a different scenario version');
  const scene = scenario.scenes.find(item => item.id === state.currentSceneId);
  return scene ? publicScene(scene) : null;
}
export function calculateScore(awarded, available) {
  const rubric = {}; let weightedTotal = 0; let assessedWeight = 0;
  for (const key of RUBRIC_KEYS) {
    const max = available[key] || 0; const points = awarded[key] || 0; const normalized = max > 0 ? Math.min(1, points / max) : null;
    rubric[key] = { points, available: max, percentage: normalized === null ? null : Math.round(normalized * 100) };
    if (normalized !== null) { weightedTotal += normalized * RUBRIC_WEIGHTS[key]; assessedWeight += RUBRIC_WEIGHTS[key]; }
  }
  const score = assessedWeight > 0 ? Math.max(1, Math.min(100, Math.round(weightedTotal / assessedWeight * 100))) : 1;
  return { systemScore: score, rubric, rubricWeights: RUBRIC_WEIGHTS };
}
