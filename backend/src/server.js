import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import OpenAI from 'openai';
import pg from 'pg';
import { z } from 'zod';
import { requireAuth, requireRole } from './security.js';
import { buildScenarioPrompt, buildTurnPrompt, buildEvaluationPrompt } from './prompts.js';
import { validateGeneratedScenario, validateTurn } from './validation.js';

const app = express();
app.use(helmet());
app.use(express.json({ limit: '256kb' }));
const allowedOrigins = (process.env.CORS_ORIGINS || '').split(',').map(v => v.trim()).filter(Boolean);
app.use(cors({ origin(origin, callback) {
  if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
  return callback(new Error('Origin not allowed'));
}}));

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: true } : false
});
const ai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const model = () => {
  if (!process.env.OPENAI_MODEL) throw new Error('OPENAI_MODEL must be configured to a verified API model');
  return process.env.OPENAI_MODEL;
};
const Levels = z.enum(['Basic', 'Intermediate', 'Advanced']);
const StartSchema = z.object({
  incidentType: z.string().min(2).max(80),
  level: Levels,
  scenarioId: z.string().uuid().optional()
});
const TurnSchema = z.object({
  attemptId: z.string().uuid(),
  officerMessage: z.string().min(1).max(5000),
  selectedDecision: z.string().max(2000).optional()
});
const scenarioSchema = {
  type:'object', additionalProperties:false,
  required:['title','variationFingerprint','opening','scene','characters','state','assessmentPlan'],
  properties:{
    title:{type:'string'}, variationFingerprint:{type:'string'}, opening:{type:'string'}, scene:{type:'string'},
    characters:{type:'array',items:{type:'object',additionalProperties:false,required:['role','name','knowledge'],properties:{role:{type:'string'},name:{type:'string'},knowledge:{type:'array',items:{type:'string'}}}}},
    state:{type:'object',additionalProperties:true}, assessmentPlan:{type:'array',items:{type:'string'}}
  }
};
const evaluationSchema = {
  type:'object', additionalProperties:false,
  required:['systemScore','rubric','criticalFlags','summary','strengths','improvements'],
  properties:{
    systemScore:{type:'integer'}, summary:{type:'string'},
    strengths:{type:'array',items:{type:'string'}}, improvements:{type:'array',items:{type:'string'}},
    criticalFlags:{type:'array',items:{type:'object',additionalProperties:false,required:['severity','description'],properties:{severity:{type:'string',enum:['flag','cap_69']},description:{type:'string'}}}},
    rubric:{type:'object',additionalProperties:false,required:['operationalResponse','fiveWsOneH','communication','judgment','documentation','professionalism'],properties:{
      operationalResponse:{type:'integer'}, fiveWsOneH:{type:'integer'}, communication:{type:'integer'}, judgment:{type:'integer'}, documentation:{type:'integer'}, professionalism:{type:'integer'}
    }}
  }
};

app.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok:true, service:'CODE 4 AI backend', database:true, aiConfigured:Boolean(process.env.OPENAI_API_KEY && process.env.OPENAI_MODEL) });
  } catch {
    res.status(503).json({ ok:false, service:'CODE 4 AI backend', database:false });
  }
});

app.post('/api/scenarios/start', requireAuth, async (req, res, next) => {
  try {
    if (req.user.role !== 'officer') return res.status(403).json({error:'Officer role required'});
    const input = StartSchema.parse(req.body);
    const recent = await pool.query(
      'SELECT variation_fingerprint FROM scenario_attempts WHERE officer_id=$1 AND incident_type=$2 ORDER BY started_at DESC LIMIT 30',
      [req.user.id, input.incidentType]
    );
    const response = await ai.responses.create({
      model:model(),
      input:buildScenarioPrompt({...input,recentFingerprints:recent.rows.map(row=>row.variation_fingerprint).filter(Boolean)}),
      text:{format:{type:'json_schema',name:'code4_scenario',strict:true,schema:scenarioSchema}}
    });
    const scenario = JSON.parse(response.output_text);
    const issues = validateGeneratedScenario(scenario);
    if (issues.length) return res.status(422).json({error:'Generated scenario failed validation',issues});
    const saved = await pool.query(
      `INSERT INTO scenario_attempts(officer_id,scenario_id,incident_type,level,scenario_state,variation_fingerprint)
       VALUES($1,$2,$3,$4,$5,$6) RETURNING id,started_at`,
      [req.user.id,input.scenarioId || null,input.incidentType,input.level,JSON.stringify({scenario,history:[],status:'in_progress'}),scenario.variationFingerprint]
    );
    res.status(201).json({attemptId:saved.rows[0].id,startedAt:saved.rows[0].started_at,opening:scenario.opening,scene:scenario.scene});
  } catch (error) { next(error); }
});

app.post('/api/scenarios/turn', requireAuth, async (req, res, next) => {
  try {
    if (req.user.role !== 'officer') return res.status(403).json({error:'Officer role required'});
    const input = TurnSchema.parse(req.body);
    const found = await pool.query('SELECT officer_id,scenario_state FROM scenario_attempts WHERE id=$1',[input.attemptId]);
    if (!found.rowCount || found.rows[0].officer_id !== req.user.id) return res.status(404).json({error:'Attempt not found'});
    const state = found.rows[0].scenario_state;
    if (state.status !== 'in_progress') return res.status(409).json({error:'Attempt is not active'});
    const response = await ai.responses.create({model:model(),input:buildTurnPrompt({
      scenario:state.scenario,history:state.history || [],officerMessage:input.officerMessage,selectedDecision:input.selectedDecision
    })});
    const turn = JSON.parse(response.output_text);
    const issues = validateTurn(turn);
    if (issues.length) return res.status(422).json({error:'AI turn failed validation',issues});
    const history = [...(state.history || []),{officer:input.officerMessage,ai:turn}];
    await pool.query(
      "UPDATE scenario_attempts SET scenario_state=$2,updated_at=NOW() WHERE id=$1 AND scenario_state->>'status'='in_progress'",
      [input.attemptId,JSON.stringify({...state,history})]
    );
    res.json(turn);
  } catch (error) { next(error); }
});

app.post('/api/scenarios/complete', requireAuth, async (req, res, next) => {
  try {
    if (req.user.role !== 'officer') return res.status(403).json({error:'Officer role required'});
    const {attemptId} = z.object({attemptId:z.string().uuid()}).parse(req.body);
    const found = await pool.query('SELECT incident_type,level,scenario_state FROM scenario_attempts WHERE id=$1 AND officer_id=$2',[attemptId,req.user.id]);
    if (!found.rowCount) return res.status(404).json({error:'Attempt not found'});
    const attempt = found.rows[0];
    if (attempt.scenario_state.status !== 'in_progress') return res.status(409).json({error:'Attempt already completed'});
    const response = await ai.responses.create({
      model:model(),
      input:buildEvaluationPrompt({incidentType:attempt.incident_type,level:attempt.level,state:attempt.scenario_state}),
      text:{format:{type:'json_schema',name:'code4_assessment',strict:true,schema:evaluationSchema}}
    });
    const assessment = JSON.parse(response.output_text);
    if (!Number.isInteger(assessment.systemScore) || assessment.systemScore < 1 || assessment.systemScore > 100) {
      return res.status(422).json({error:'Assessment score outside allowed range'});
    }
    const updated = await pool.query(
      "UPDATE scenario_attempts SET scenario_state=$2,system_score=$3,completed_at=NOW(),updated_at=NOW() WHERE id=$1 AND scenario_state->>'status'='in_progress' RETURNING id",
      [attemptId,JSON.stringify({...attempt.scenario_state,status:'completed',assessment}),assessment.systemScore]
    );
    if (!updated.rowCount) return res.status(409).json({error:'Attempt was already completed'});
    res.json({attemptId,assessment});
  } catch (error) { next(error); }
});

app.post('/api/management/scenarios/generate', requireAuth, requireRole('manager','admin'), async (req,res,next) => {
  try {
    const brief = z.object({description:z.string().min(20).max(6000),incidentType:z.string().min(2).max(80),level:Levels}).parse(req.body);
    const response = await ai.responses.create({
      model:model(),
      input:buildScenarioPrompt({...brief,managementBrief:true,recentFingerprints:[]}),
      text:{format:{type:'json_schema',name:'code4_scenario',strict:true,schema:scenarioSchema}}
    });
    const scenario = JSON.parse(response.output_text);
    const issues = validateGeneratedScenario(scenario);
    if (issues.length) return res.status(422).json({error:'Draft failed validation',issues});
    const saved = await pool.query(
      "INSERT INTO managed_scenarios(title,incident_type,level,scenario_json,status,created_by) VALUES($1,$2,$3,$4,'draft',$5) RETURNING id",
      [scenario.title,brief.incidentType,brief.level,JSON.stringify(scenario),req.user.id]
    );
    res.status(201).json({id:saved.rows[0].id,status:'draft',scenario});
  } catch (error) { next(error); }
});

app.post('/api/management/scenarios/:id/publish', requireAuth, requireRole('manager','admin'), async (req,res,next) => {
  try {
    const result = await pool.query(
      "UPDATE managed_scenarios SET status='published',published_at=NOW(),version=version+1 WHERE id=$1 AND status='draft' RETURNING id,version",
      [req.params.id]
    );
    if (!result.rowCount) return res.status(404).json({error:'Draft not found'});
    res.json({status:'published',...result.rows[0]});
  } catch (error) { next(error); }
});

app.use((error,_req,res,_next) => {
  if (error instanceof z.ZodError) return res.status(400).json({error:'Invalid request',details:error.issues});
  console.error(error);
  res.status(500).json({error:'Internal server error'});
});

const port = Number(process.env.PORT || 8080);
app.listen(port,()=>console.log(`CODE 4 backend listening on ${port}`));
