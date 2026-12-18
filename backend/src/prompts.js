import fs from 'node:fs';

const knowledge = JSON.parse(
  fs.readFileSync(new URL('../knowledge/property-and-procedure-reference.json', import.meta.url), 'utf8')
);
const rubric = {
  operationalResponse: 25,
  fiveWsOneH: 20,
  communication: 15,
  judgment: 15,
  documentation: 20,
  professionalism: 5
};

export function buildScenarioPrompt(input) {
  return `You operate CODE 4, a security department training simulator. Generate one realistic, playable scenario.
TRAINING LEVEL: ${input.level}. INCIDENT: ${input.incidentType}.
${input.managementBrief ? `MANAGEMENT BRIEF: ${input.description}` : ''}
APPROVED KNOWLEDGE BASE: ${JSON.stringify(knowledge)}
RULES:
- Use only facts supported by the knowledge base. Unknown property geography, procedures, access, or authority must remain unknown; never invent.
- Distinguish firsthand observation, reported statement, verified information, and assumption.
- No coaching or hints during play.
- Dispatch knows only information it has received or independently obtained.
- Vary details and avoid recent fingerprints: ${JSON.stringify(input.recentFingerprints || [])}.
- Preserve department-specific procedures. Never create new powers or exceptions.
- Characters have limited, role-appropriate knowledge.
- This is a training scenario, not legal advice or real-world incident response.
- Rubric weights: ${JSON.stringify(rubric)}. Serious violations must be grounded in explicit approved rules.
Return the required structured scenario JSON only.`;
}

export function buildTurnPrompt({ scenario, history, officerMessage, selectedDecision }) {
  return `Continue this CODE 4 live roleplay.
SCENARIO: ${JSON.stringify(scenario)}
HISTORY: ${JSON.stringify(history)}
OFFICER MESSAGE: ${officerMessage}
SELECTED DECISION: ${selectedDecision || 'none'}
Respond in character as the appropriate Dispatch/guest/employee/officer. Reveal only what that character knows. Never coach. Do not invent property facts or department rules. If information is unknown, say so or obtain it through a plausible authorized channel. Preserve continuity and consequences. Return JSON with fields: speaker, dialogue, sceneUpdate, availableDecisions (array), status (in_progress or ready_to_complete), factsRevealed (array).`;
}

export function buildEvaluationPrompt({ incidentType, level, state }) {
  return `Evaluate this completed CODE 4 training attempt. Incident: ${incidentType}. Level: ${level}.
FULL SCENARIO AND TRANSCRIPT: ${JSON.stringify(state)}
Rubric: Operational response 25, 5Ws/1H 20, Communication/coordination 15, Judgment 15, Documentation/evidence 20, Professionalism 5.
Score 1-100. Explain strengths and improvements. Distinguish allegations from verified facts. Do not penalize officers for restricted information they were not authorized to access or required to know. Serious score caps must be applied only by deterministic policy checks, not model discretion. Return structured JSON only.`;
}
