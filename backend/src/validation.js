const forbidden = [
  /West Valet.{0,80}West Hallway/i,
  /officer.{0,50}(access|review).{0,40}Lock Interrogator/i
];

export function validateGeneratedScenario(scenario) {
  const issues = [];
  if (!scenario || typeof scenario.opening !== 'string' || typeof scenario.scene !== 'string') {
    issues.push('Missing opening or scene');
  }
  const serialized = JSON.stringify(scenario || {});
  for (const rule of forbidden) {
    if (rule.test(serialized)) issues.push('Potentially unsupported or restricted assertion');
  }
  if (!Array.isArray(scenario?.characters) || scenario.characters.length < 1) {
    issues.push('At least one character is required');
  }
  if (!Array.isArray(scenario?.assessmentPlan)) issues.push('Assessment plan is required');
  return issues;
}

export function validateTurn(turn) {
  const issues = [];
  if (!turn || typeof turn.dialogue !== 'string' || typeof turn.speaker !== 'string') {
    issues.push('Turn must include speaker and dialogue');
  }
  if (!Array.isArray(turn?.availableDecisions) || !Array.isArray(turn?.factsRevealed)) {
    issues.push('Turn arrays are required');
  }
  if (!['in_progress', 'ready_to_complete'].includes(turn?.status)) {
    issues.push('Invalid turn status');
  }
  return issues;
}
