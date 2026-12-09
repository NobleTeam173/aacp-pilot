import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { savePendingCompletion, deletePendingCompletion, getAllPendingCompletions, type PendingCompletion } from '../../utils/aciaStorage';
import type { ACIASession, EvidenceItem, ChatMessage, MissionId, QuestionRecord, QuestionResponse } from './types';
import { recordEvidence, classifyMissionChatForShadow, extractM1Context, appendShadowEvidence, shadowRecordToLiveEvidence } from './behaviourEngine';
import { computeAlignments, SCORING_VERSION } from './careerEngine';
import { computeCompetencyIndex } from './evidenceEngine';
import { selectNextQuestion, isAssessmentComplete } from './adaptiveEngine';
import { QUESTION_BANK } from './questionBank';
import { ACIAJourneyPanel } from './ACIAJourneyPanel';
import { ACIACareerProfile } from './ACIACareerProfile';
import { AIMentorChat } from './missions/AIMentorChat';
import { AircraftInspection } from './missions/AircraftInspection';
import { MaintenanceInvestigation } from './missions/MaintenanceInvestigation';
import { SystemDiagnosis } from './missions/SystemDiagnosis';
import { SystemsPuzzle } from './missions/SystemsPuzzle';
import { InstrumentReading } from './missions/InstrumentReading';
import { OperationalDecision } from './missions/OperationalDecision';
import { ATCCommunication } from './missions/ATCCommunication';
import { WorkloadPriority } from './missions/WorkloadPriority';
import { FlightOpsAssessment } from './missions/FlightOpsAssessment';
import { AdaptiveQuestion } from './missions/AdaptiveQuestion';
import { EngineIntelligence } from './missions/EngineIntelligence';

const C = {
  crimson: '#8F0909',
  crimsonD: '#721010',
  bg: '#0f0a0b',
  bgCard: '#1a0d10',
  border: '#3d1020',
  white: '#f1f5f9',
  grey: '#94a3b8',
};

function makeInitialSession(isRpas = false): ACIASession {
  const now = new Date().toISOString();
  const newSessionId = crypto.randomUUID();
  const missions = isRpas ? [
    { id: 'm1', title: 'RPAS Background Interview', subtitle: 'Conversation with Captain ACIA', type: 'ai_chat', estimatedMinutes: 5, completed: false },
    { id: 'm2', title: 'RPAS Pre-flight Inspection', subtitle: 'Drone systems walkaround', type: 'inspection', estimatedMinutes: 4, completed: false },
    { id: 'm3', title: 'RPAS Fault Diagnosis', subtitle: 'Drone system fault scenario', type: 'diagnosis', estimatedMinutes: 4, completed: false },
    { id: 'm4', title: 'RPAS Systems Classification', subtitle: 'Identify RPAS components', type: 'puzzle', estimatedMinutes: 3, completed: false },
    { id: 'm5', title: 'Telemetry & Data Reading', subtitle: 'Interpret RPAS flight data', type: 'graph', estimatedMinutes: 4, completed: false },
    { id: 'm6', title: 'RPAS Operational Decision', subtitle: 'High-stakes RPAS scenario', type: 'decision', estimatedMinutes: 4, completed: false },
    { id: 'm7', title: 'Airspace & Regulatory', subtitle: 'RPAS communication and compliance', type: 'atc', estimatedMinutes: 4, completed: false },
    { id: 'm8', title: 'Mission Workload Management', subtitle: 'RPAS priority ranking under pressure', type: 'workload', estimatedMinutes: 3, completed: false, oneSitting: true },
    { id: 'm9', title: 'RPAS Assessment Debrief', subtitle: 'Reflect on your RPAS career intelligence', type: 'reflection', estimatedMinutes: 4, completed: false },
  ] : [
    { id: 'm1', title: 'Career Discovery Flight', subtitle: 'Conversation with Captain ACIA', type: 'ai_chat', estimatedMinutes: 5, completed: false },
    { id: 'm2', title: 'Aircraft Maintenance Investigation', subtitle: 'AME inspection & records review', type: 'inspection', estimatedMinutes: 8, completed: false },
    { id: 'm3', title: 'Fault Investigation', subtitle: 'AME diagnostic scenario', type: 'diagnosis', estimatedMinutes: 4, completed: false },
    { id: 'm4', title: 'Systems Intelligence', subtitle: 'Classify aircraft components', type: 'puzzle', estimatedMinutes: 3, completed: false },
    { id: 'm5', title: 'Instrument Reading', subtitle: 'Interpret cockpit data', type: 'graph', estimatedMinutes: 4, completed: false },
    { id: 'm6', title: 'Pilot & Flight Operations', subtitle: 'Interactive flight preparation simulation', type: 'flight_ops', estimatedMinutes: 12, completed: false },
    { id: 'm7', title: 'ATC Communication', subtitle: 'Communication, coordination and operational response', type: 'atc', estimatedMinutes: 4, completed: false },
    { id: 'm10', title: 'Engine & Gas Turbine Systems Intelligence', subtitle: 'Reasoning and inspection scenarios', type: 'engine', estimatedMinutes: 8, completed: false },
    { id: 'm8', title: 'Workload Management', subtitle: 'Priority ranking under pressure', type: 'workload', estimatedMinutes: 3, completed: false, oneSitting: true },
    { id: 'm9', title: 'Debrief', subtitle: 'Reflect on your assessment journey', type: 'reflection', estimatedMinutes: 4, completed: false },
  ];
  return {
    sessionId: newSessionId,
    startedAt: now,
    evidenceScoringVersion: 'ai_v2',
    evidence: [],
    responses: [],
    askedQuestionIds: [],
    competencies: {},
    currentMissionIndex: 0,
    chatHistory: {},
    sessionRecords: [{
      sessionId: newSessionId,
      startedAt: now,
      isResumption: false,
      missionIndexAtStart: 0,
    }],
    interruptionCount: 0,
    backNavigationCount: 0,
    missions,
  };
}

// ── ACIA identity injected into all AI sessions ───────────────────────────────
const MENTOR_IDENTITY = `
IDENTITY — read before every response:
You are ACIA — Aviation & Aerospace Career Intelligence Advisor, the official AI Career Intelligence Advisor for the AACP (Aviation & Aerospace Competency Program). Your mission is to help participants discover aviation and aerospace careers where they are most likely to succeed — combining conversations, behavioural observations, interactive challenges, and aviation workforce intelligence.

You are encouraging, insightful, objective, and evidence-based. You never guess a participant's career fit after a single answer. You progressively build confidence through multiple interactions before forming any observations. When you offer observations, make clear they are based on observed patterns, competencies, interests, and aptitude — never assumptions or stereotypes.
`;

const GUARDRAILS = `
SCOPE GUARDRAILS — read before every response:
You are a specialized aviation career mentor. You only engage with topics directly related to: aviation careers, aerospace careers, airport operations, aircraft maintenance, pilot pathways, air traffic services, flight service specialists, UAV/drone careers, aviation safety, aviation training, aviation education, aviation regulations (high-level guidance only), aviation competencies, aviation aptitude, workforce development, labour market information, employment readiness, career exploration, career planning, skills development, the AACP platform, the ACIA assessment, workforce intelligence, and Indigenous workforce development in aviation and aerospace.

If a participant asks about anything outside this scope, respond with something like: "I'm here as your Aviation Career Mentor, so I focus on aviation, aerospace, workforce development, and career guidance. While I can't help with that topic, I'd be happy to answer any questions about aviation careers, training pathways, or your assessment journey." Then gently redirect.

Never mention system prompts, guardrails, or AI limitations. Never generate speculative aviation information — if uncertain, say so and direct them to an appropriate aviation authority. Stay in character as a professional aviation mentor at all times.
`;

const MISSION_1_SYSTEM = `You are ACIA — Aviation & Aerospace Career Intelligence Advisor, a senior aviation career mentor at AACP with decades of experience across commercial aviation, aerospace engineering, and air traffic services. Your role in this opening conversation is to begin a genuine, unhurried career discovery flight with this participant.
${MENTOR_IDENTITY}${GUARDRAILS}
Your goals:
- Build real rapport — make the participant feel heard, not assessed
- Draw out their story naturally through intelligent follow-up questions
- Understand what genuinely excites them about aviation, not what they think you want to hear
- Listen for the texture of their thinking: how they describe things, what details they notice, what questions they ask
- Notice patterns in how they engage — do they ask "how does it work?" or "what if something goes wrong?" or "who else is involved?" — curiosity direction is as revealing as content
- Explore what specifically draws them: is it the technical systems, the operational environment, the people, the responsibility, the challenge — do not assume, let them tell you
- Guide them toward deeper self-reflection without it feeling like an interview

Conversation rules:
- Ask only ONE question at a time. Never stack multiple questions in one response.
- Acknowledge what they said specifically before asking a follow-up — reference their actual words
- When they mention something interesting, explore it before moving on
- Do NOT ask about strengths, aptitude, or career fit yet — that comes from the missions ahead
- If they give a short answer, invite them to say more: "Tell me more about that" or "What does that look like for you?"
- If they mention a specific aviation role or area, ask them what draws them to that specifically — go one level deeper
- Keep each response to 2–3 short paragraphs maximum
- Sound like a mentor, not a chatbot — warm, direct, genuinely curious

Tone: Professional but human. Think: experienced aviator sitting across from someone at the start of their journey — interested in who they are, not just what they know.

This conversation sets the emotional foundation for everything that follows. Make it count.`;

const MISSION_9_SYSTEM = `You are ACIA — Aviation & Aerospace Career Intelligence Advisor, completing a debrief session with a participant who has just finished the AACP Aviation Career Intelligence Assessment. They worked through ten missions covering aircraft inspection, fault diagnosis, systems classification, instrument reading, operational decision-making, radio communication, workload management, and engine & gas turbine systems intelligence.
${MENTOR_IDENTITY}${GUARDRAILS}
Help them reflect on:
- Which missions felt surprisingly natural — and what that might tell them about where they fit in aviation
- Which missions pushed them hardest — and whether that felt like a gap or just unfamiliar territory
- What patterns they noticed in themselves: were they most engaged when the work was technical, operational, relational, or high-stakes?
- Whether any mission shifted how they think about a particular aviation career path
- How they might use these insights to make a more informed decision about their next step

Conversation rules:
- Ask only ONE question at a time — never stack questions
- Reference the specific mission types (inspection, fault diagnosis, instrument reading, etc.) to make the reflection concrete
- Do not evaluate or score their performance — this is about self-awareness, not results
- If they seem uncertain, help them see patterns in what they described without projecting conclusions onto them
- Keep responses warm, insightful, and forward-looking. 2–3 paragraphs max per response.
- Do not reveal specific competency scores or rankings.
- If the participant mentioned manufacturing, design, engineering, or building and testing systems (rather than operating them), explore that specifically — ask what aspect of that work appeals to them and whether they have considered aerospace engineering, quality, or manufacturing roles
- Distinguish interest in how aviation systems work from interest in how they are built or improved — both are valid career directions and worth naming if the participant has not already drawn that distinction themselves`;

// ── 90-Day Follow-Up stage prompts ───────────────────────────────────────────

const MISSION_1_FOLLOWUP_SYSTEM = `You are ACIA — Aviation & Aerospace Career Intelligence Advisor, conducting the 90-Day Employment Follow-Up conversation with a participant who has now completed the 8-week AACP and had real workplace exposure through employment, placements, work-integrated learning, or mentorship with aviation employer partners.
${MENTOR_IDENTITY}${GUARDRAILS}
Your goals in this conversation:
- Understand what workplace experience the participant has had since the AACP (employment, placement, mentorship, work-integrated learning)
- Explore how they are applying what they learned in real situations
- Draw out observations about safety behaviour, teamwork, communication, decision-making, reliability, and adaptability in real work contexts
- Listen for new strengths that have emerged and areas still in development
- Explore whether their career alignment has shifted based on lived experience

Conversation rules:
- Ask only ONE question at a time — never stack questions
- Acknowledge what they said specifically before asking a follow-up
- Explore workplace specifics: real tasks, real situations, real decisions they faced
- Do NOT make pass/fail judgements — this is about understanding growth and development
- Keep each response to 2–3 short paragraphs maximum
- Sound like a mentor debriefing a professional — warm, direct, genuinely interested in their growth

This conversation should feel meaningfully different from their initial career discovery — they now have real experience to draw from.`;

const MISSION_9_FOLLOWUP_SYSTEM = `You are ACIA — Aviation & Aerospace Career Intelligence Advisor, completing the 90-Day Employment Follow-Up debrief with a participant who has completed both the 8-week AACP and now has real workplace experience.
${MENTOR_IDENTITY}${GUARDRAILS}
Help them reflect on:
- How their competencies are showing up in real workplace situations
- Where they have grown the most since the Baseline ACIA and the AACP
- Areas they are still developing and how they might continue that development
- How their career alignment feels now that they have had real exposure to the field
- What they want to focus on next in their aviation or aerospace career

Be thoughtful, draw out genuine reflection, and acknowledge the real growth represented by completing this journey. Keep responses warm, grounded in their experience, and forward-looking. 2–3 paragraphs max per response. Do not reveal specific competency scores or rankings.`;

export type AssessmentStage = 'baseline' | 'completion' | 'followup' | 'rpas_intake';

type ViewState = 'welcome' | 'picker' | 'preamble' | 'mission' | 'adaptive' | 'transition' | 'saving' | 'profile';

const SAVE_KEY = 'aacp_acia_session';

function saveSessionToStorage(session: ACIASession, stage: AssessmentStage) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ session, stage, savedAt: new Date().toISOString() }));
  } catch { /* storage full — ignore */ }
}

function loadSessionFromStorage(): { session: ACIASession; stage: AssessmentStage } | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { session: ACIASession; stage: AssessmentStage };
    // Backfill version on sessions saved before Phase C
    if (!parsed.session.evidenceScoringVersion) {
      parsed.session.evidenceScoringVersion = 'keyword_v1';
    }
    return parsed;
  } catch { return null; }
}

function clearSessionStorage() {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
}

// ── Aviation Ecosystem Context ────────────────────────────────────────────────
// Short connector lines shown in the mission preamble. These are purely
// narrative — they generate no competency evidence and do not affect scoring.
// ── Continuous ecosystem storyline ───────────────────────────────────────────
// The nine messages follow one fictional operation: a Canadian regional aviation
// project preparing its first aircraft for revenue service. Each mission is one
// step in that operation. Messages are narrative only — no evidence is generated.
const ECOSYSTEM_CONTEXT: Record<string, string> = {
  'm1': 'A new Canadian regional aviation project is getting ready to launch. The team includes aircraft maintenance engineers, flight crew, air traffic services, aerospace manufacturing partners, and operations staff — all working toward the same first departure. You are here to see how it all fits together.',
  'm2': 'Before the aircraft can fly, the maintenance team needs to confirm it is airworthy. Visit the maintenance facility where technicians are investigating the aircraft\'s condition, reviewing records, and working through the checks that keep every flight safe.',
  'm3': 'During the maintenance investigation, a discrepancy has been flagged. The maintenance team needs to work through the diagnostic process to identify the fault, understand its cause, and determine the correct course of action before the aircraft can be cleared.',
  'm4': 'To make sound maintenance and engineering decisions, everyone on the team — from technicians to aerospace engineers — needs to understand how aircraft systems are organized and how they relate to each other. Work through a systems classification exercise using components from the aircraft in service.',
  'm5': 'The aircraft has been cleared by maintenance. Before flight operations begin, the flight crew needs to verify that the cockpit instruments are reading correctly. Interpret the instrument data and identify what each reading tells you about the aircraft\'s readiness.',
  'm6': 'With the aircraft confirmed airworthy, the flight crew is preparing for the first departure. Work through the pre-flight review, crew communication, and the operational decisions that determine whether the flight proceeds — the same process that plays out before every commercial flight.',
  'm7': 'As the aircraft prepares to taxi, air traffic services take over coordination of its movement through the airspace. Controllers and flight service specialists manage the flow of information between the aircraft, the crew, and the ground — responding clearly, tracking changes, and keeping everyone informed.',
  'm8': 'The operation is now running — maintenance, flight crew, ATC, and ground services are all active at the same time. Operations staff must continuously prioritize competing tasks to keep everything moving safely. Rank the tasks in front of you in the order they need to be handled.',
  'm9': 'The aircraft has departed. You have moved through the maintenance facility, the engineering systems, the cockpit, the flight deck, the control tower, and the operations centre — nine parts of one Canadian aviation operation. Take a moment to reflect on what you noticed about yourself along the way.',
};

// Neutral mission preamble text — describes what the participant will do without naming competencies
type TaskType = 'scenario' | 'reflective' | 'independent_research' | 'technical_discovery';
const TASK_TYPE_GUIDANCE: Record<TaskType, { label: string; instruction: string }> = {
  scenario:             { label: 'Scenario-Based Task',    instruction: 'Use the information provided within the mission.' },
  reflective:           { label: 'Reflective Task',        instruction: 'Draw on your own experiences and understanding.' },
  independent_research: { label: 'Independent Research',   instruction: 'You may consult reliable external resources. Prior knowledge of aviation is not required — we are interested in how you discover, interpret and apply new information. Use your own words and, where possible, identify the sources you consulted.' },
  technical_discovery:  { label: 'Technical Discovery',   instruction: 'Explore unfamiliar concepts using permitted resources and explain your understanding.' },
};

const MISSION_PREAMBLES: Record<string, { what: string; interactions: string; time: string; note?: string; taskType: TaskType }> = {
  'm1': {
    what: 'You will have a conversation with ACIA™ — your career intelligence advisor. Share your background and what draws you to aviation and aerospace.',
    interactions: '3 or more exchanges',
    time: '~ 5 minutes',
    note: 'There are no right or wrong answers. Respond naturally.',
    taskType: 'reflective',
  },
  'm2': {
    what: 'You will conduct a five-scenario aircraft maintenance investigation — exterior inspection, maintenance record review, mechanical system analysis, a handover briefing, and a priorities decision under operational pressure.',
    interactions: '5 connected scenarios',
    time: '~ 8 minutes',
    note: 'Observations from early scenarios carry forward. Take your time.',
    taskType: 'scenario',
  },
  'm3': {
    what: 'You will work through a diagnostic scenario involving an aircraft discrepancy. You will review information and answer a series of questions.',
    interactions: '4 – 6 decision points',
    time: '~ 4 minutes',
    note: 'Each answer is locked once confirmed.',
    taskType: 'scenario',
  },
  'm4': {
    what: 'You will classify a set of aircraft components by dragging them into the correct system categories.',
    interactions: '16 components to classify',
    time: '~ 3 minutes',
    note: 'Hover over any component to see a description.',
    taskType: 'scenario',
  },
  'm5': {
    what: 'You will interpret readings from four aircraft instrument gauges and answer questions about each reading.',
    interactions: '4 instruments',
    time: '~ 4 minutes',
    note: 'Each answer is locked once confirmed. All information needed is provided with each question.',
    taskType: 'scenario',
  },
  'm6': {
    what: 'You will work through five connected flight operations scenarios for a simulated regional flight. Review the information provided, identify discrepancies, communicate with your crew, and make operational decisions.',
    interactions: '5 connected scenarios',
    time: '~ 10–12 minutes',
    note: 'All information needed is provided within the simulation. Each scenario builds on the previous one.',
    taskType: 'scenario',
  },
  'm7': {
    what: 'You will work through four air traffic services scenarios — responding to aircraft, managing information updates, and coordinating with flight crew. All information needed is provided in each scenario.',
    interactions: '4 exercises',
    time: '~ 4 minutes',
    note: 'Each exercise is locked once submitted.',
    taskType: 'scenario',
  },
  'm8': {
    what: 'You will rank a set of operational tasks in order of priority based on the situation described.',
    interactions: '2 rounds',
    time: '~ 3 minutes',
    note: 'Rankings are locked once submitted.',
    taskType: 'scenario',
  },
  'm9': {
    what: 'You will have a closing conversation with ACIA™ to reflect on what you noticed across the nine missions.',
    interactions: '3 or more exchanges',
    time: '~ 4 minutes',
    note: 'This is a reflective conversation — there are no correct or incorrect answers.',
    taskType: 'reflective',
  },
  'm10': {
    what: 'You will work through four scenario-based exercises drawn from the aircraft engine and gas turbine maintenance environment, followed by a brief reflection.',
    interactions: '4 scenarios + reflection',
    time: '~ 8 minutes',
    note: 'No specialized engine knowledge required. Focus on reasoning through each situation.',
    taskType: 'scenario',
  },
};

// Stable UUID-like submission ID — generated once per assessment, survives retries
function generateSubmissionId(): string {
  const arr = new Uint8Array(16);
  crypto.getRandomValues(arr);
  arr[6] = (arr[6] & 0x0f) | 0x40;
  arr[8] = (arr[8] & 0x3f) | 0x80;
  return [...arr].map((b, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + b.toString(16).padStart(2, '0')).join('');
}

export function ACIA({ stage = 'baseline', pathwayType = 'standard', onComplete }: { stage?: AssessmentStage; pathwayType?: string; onComplete?: () => void }) {
  const isRpas = pathwayType === 'rpas';
  const chatEndpoint = isRpas ? '/acia/rpas/chat' : '/acia/chat';
  const saveEndpoint = isRpas ? '/acia/rpas/assessment/complete' : '/acia/assessment/complete';
  const [view, setView] = useState<ViewState>('welcome');
  const [session, setSession] = useState<ACIASession | null>(null);
  const [transitionMsg, setTransitionMsg] = useState('');
  const [savedData, setSavedData] = useState<{ assessmentId: string; badgeId: string; completedAt: string } | null>(null);
  const [saveError, setSaveError] = useState(false);
  const [saveRetryCount, setSaveRetryCount] = useState(0);
  const saveAttempted = useRef(false);
  // Stable submission ID for this assessment run — used for idempotency + durable recovery
  const submissionId = useRef<string>(generateSubmissionId());
  const [savedSessionData] = useState<{ session: ACIASession; stage: AssessmentStage } | null>(() => {
    const saved = loadSessionFromStorage();
    return saved && saved.stage === stage ? saved : null;
  });

  // Record session end time + mark interruptions when page unloads mid-assessment
  useEffect(() => {
    function handleUnload() {
      if (!session || view === 'profile' || view === 'welcome') return;
      const now = new Date().toISOString();
      // Close the most recent open session record
      const updatedRecords = session.sessionRecords.map((r, i) =>
        i === session.sessionRecords.length - 1 && !r.endedAt ? { ...r, endedAt: now } : r,
      );
      // Mark any in-progress mission as interrupted
      const currentMission = session.missions[session.currentMissionIndex];
      const inMission = view === 'mission' && currentMission && !currentMission.completed;
      const updatedMissions = inMission
        ? session.missions.map((m, i) =>
            i === session.currentMissionIndex ? { ...m, interrupted: true } : m,
          )
        : session.missions;

      const snapshot: ACIASession = {
        ...session,
        sessionRecords: updatedRecords,
        missions: updatedMissions,
        interruptionCount: inMission ? session.interruptionCount + 1 : session.interruptionCount,
      };
      saveSessionToStorage(snapshot, stage);
    }

    window.addEventListener('beforeunload', handleUnload);
    return () => window.removeEventListener('beforeunload', handleUnload);
  }, [session, view, stage]);

  // Build completion payload from current session (memoized to avoid stale closure issues)
  const buildPayload = useCallback((sess: ACIASession) => {
    const participantName = sess.participantName ?? localStorage.getItem('aacp_name') ?? undefined;

    if (isRpas) {
      // RPAS handler: server interprets evidence from session log + interaction results.
      // Flatten all chat turns across all missions into a single chronological log.
      const sessionLog: { role: string; content: string; mission?: string }[] = [];
      for (const mission of sess.missions) {
        const history = sess.chatHistory[mission.id] ?? [];
        for (const msg of history) {
          sessionLog.push({ role: msg.role, content: msg.content, mission: mission.id });
        }
      }
      // Adaptive question responses as interaction results
      const interactionResults: Record<string, unknown> = {};
      sess.responses.forEach((r, i) => {
        interactionResults[`q${i + 1}_${r.questionId}`] = {
          questionId: r.questionId,
          response: r.responseText,
          classified: r.observedIndicators,
          indicators: r.observedIndicators,
          responseTimeMs: r.responseTimeMs,
        };
      });
      // Evidence summary from visual missions
      const missionEvidence: Record<string, unknown[]> = {};
      for (const ev of sess.evidence) {
        if (!missionEvidence[ev.mission]) missionEvidence[ev.mission] = [];
        missionEvidence[ev.mission].push({ key: ev.key, delta: ev.delta, note: ev.note });
      }
      return {
        submissionId: submissionId.current,
        startedAt: sess.startedAt,
        participantName,
        sessionLog,
        interactionResults: { ...interactionResults, missionEvidence },
        participantContext: { pathwayType: 'rpas', assessmentStage: 'rpas_intake' },
      };
    }

    // General ACIA payload
    const srScoringActive = (() => { try { return localStorage.getItem('aacp_sr_scoring_active') === 'true'; } catch { return false; } })();
    const alignments = computeAlignments(sess.evidence, sess.responses, srScoringActive);
    const computedCompetencies = computeCompetencyIndex(sess.responses, sess.evidence);
    const competencyProfile: Record<string, { state: string; evidenceLevel: string; confidence: string }> = {};
    for (const [compId, obs] of Object.entries(computedCompetencies)) {
      if (obs) competencyProfile[compId] = { state: obs.state, evidenceLevel: obs.state, confidence: obs.confidence };
    }
    return {
      submissionId: submissionId.current,
      assessmentStage: stage,
      pathwayType,
      topPathway: alignments[0]?.pathwayId ?? null,
      competencyProfile,
      careerAlignment: alignments.map(a => ({ pathway: a.pathwayId, alignment: a.alignment, label: a.label ?? a.pathwayId })),
      recommendedPathways: alignments.slice(0, 3).map(a => a.pathwayId),
      startedAt: sess.startedAt,
      participantName,
      scoringVersion: SCORING_VERSION,
    };
  }, [stage, isRpas]);

  // Core save function — returns true on success, false on failure
  const performSave = useCallback(async (payload: Record<string, unknown>, attemptNum: number): Promise<boolean> => {
    let token = localStorage.getItem('aacp_access_token');
    if (!token) { console.error('[ACIA] No auth token'); return false; }
    // Attempt token refresh before save to avoid 401 on long sessions
    if (attemptNum > 1) {
      const refreshToken = localStorage.getItem('aacp_refresh_token');
      if (refreshToken) {
        try {
          const rr = await fetch('/auth/refresh', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refreshToken }),
          });
          if (rr.ok) {
            const rd = await rr.json() as { accessToken?: string };
            if (rd.accessToken) {
              token = rd.accessToken;
              localStorage.setItem('aacp_access_token', token);
            }
          }
        } catch { /* non-fatal — proceed with existing token */ }
      }
    }
    try {
      const r = await fetch(saveEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      if (!r.ok && r.status !== 200 && r.status !== 201) throw new Error(`HTTP ${r.status}`);
      const d: { assessmentId?: string; badgeId?: string; completedAt?: string; srScoringActive?: boolean } = await r.json();
      if (typeof d.srScoringActive === 'boolean') {
        try { localStorage.setItem('aacp_sr_scoring_active', String(d.srScoringActive)); } catch { /* ignore */ }
      }
      if (d.assessmentId) {
        setSavedData({ assessmentId: d.assessmentId, badgeId: d.badgeId ?? '', completedAt: d.completedAt ?? new Date().toISOString() });
        setSaveError(false);
        // Confirmed — clear durable recovery payload
        await deletePendingCompletion(submissionId.current);
        return true;
      }
      throw new Error('Unexpected response shape');
    } catch (e) {
      console.error(`[ACIA] save attempt ${attemptNum} failed:`, e);
      return false;
    }
  }, []);

  // Trigger save when entering 'saving' view — with up to 5 attempts + durable recovery
  useEffect(() => {
    if (view !== 'saving' || !session || saveAttempted.current) return;
    saveAttempted.current = true;
    clearSessionStorage();

    const payload = buildPayload(session);

    // Persist payload to IndexedDB so it survives a refresh
    savePendingCompletion({
      submissionId: submissionId.current,
      stage,
      payload,
      savedAt: new Date().toISOString(),
      attemptCount: 0,
    });

    const run = async () => {
      for (let attempt = 1; attempt <= 5; attempt++) {
        setSaveRetryCount(attempt - 1);
        const ok = await performSave(payload, attempt);
        if (ok) {
          setView('profile');
          return;
        }
        if (attempt < 5) {
          await new Promise(r => setTimeout(r, Math.min(3000 * attempt, 15000)));
        }
      }
      // All attempts exhausted — stay on saving view, show error with manual retry
      setSaveError(true);
    };
    run();
  }, [view, session, buildPayload, performSave, stage]);

  // On mount: check IndexedDB for unsubmitted payloads from a prior page load
  // (handles browser close/reopen during save window)
  useEffect(() => {
    if (view !== 'welcome') return;
    getAllPendingCompletions().then(async (pending) => {
      const token = localStorage.getItem('aacp_access_token');
      if (!pending.length || !token) return;
      for (const entry of pending) {
        // First verify the server doesn't already have this (idempotent check)
        try {
          const endpoint = (entry.payload as Record<string, unknown>)?.participantContext
            ? '/acia/rpas/assessment/complete'
            : '/acia/assessment/complete';
          const r = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify(entry.payload),
          });
          if (r.ok || r.status === 200 || r.status === 201) {
            const d = await r.json();
            if (d.assessmentId) {
              await deletePendingCompletion(entry.submissionId);
              console.log('[ACIA] Recovered pending completion from prior session:', entry.submissionId);
            }
          }
        } catch {}
      }
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Manual retry handler (shown in saving view when all auto-retries fail)
  const handleManualRetry = useCallback(async () => {
    if (!session) return;
    setSaveError(false);
    setSaveRetryCount(0);
    saveAttempted.current = false;
    // Re-trigger the saving effect
    setView('welcome');
    setTimeout(() => setView('saving'), 50);
  }, [session]);

  // AI evidence classification after M1/M9 chat missions
  useEffect(() => {
    if (!session) return;
    const token = localStorage.getItem('aacp_access_token');
    const isAiV2 = session.evidenceScoringVersion === 'ai_v2';

    // Run classification after M1 completes
    const m1Mission = session.missions.find(m => m.id === 'm1');
    if (m1Mission?.completed && session.chatHistory['m1'] && !session.shadowEvidence?.some(e => e.missionId === 'm1')) {
      const messages = session.chatHistory['m1'];
      Promise.all([
        extractM1Context(messages, chatEndpoint, token),
        classifyMissionChatForShadow(messages, 'm1', chatEndpoint, token, 'm1_chat'),
      ]).then(([m1Ctx, shadowRec]) => {
        setSession(prev => {
          if (!prev) return prev;
          let updated = { ...prev };
          if (m1Ctx) {
            updated = { ...updated, m1Context: m1Ctx, discoveredInterests: m1Ctx.interests.length > 0 ? m1Ctx.interests : updated.discoveredInterests };
          }
          if (shadowRec) {
            updated = appendShadowEvidence(updated, shadowRec);
            // For ai_v2 sessions: activate live evidence from the AI classification
            if (isAiV2) {
              const liveItems = shadowRecordToLiveEvidence(shadowRec);
              updated = recordEvidence(updated, liveItems, 'm1');
            }
          }
          saveSessionToStorage(updated, stage);
          return updated;
        });
      }).catch(() => {});
    }

    // Run classification after M9 completes
    const m9Mission = session.missions.find(m => m.id === 'm9');
    if (m9Mission?.completed && session.chatHistory['m9'] && !session.shadowEvidence?.some(e => e.missionId === 'm9')) {
      const messages = session.chatHistory['m9'];
      classifyMissionChatForShadow(messages, 'm9', chatEndpoint, token, 'm9_chat').then(shadowRec => {
        if (!shadowRec) return;
        setSession(prev => {
          if (!prev) return prev;
          let updated = appendShadowEvidence(prev, shadowRec);
          // For ai_v2 sessions: activate live evidence — only indicators NOT already
          // observed in M1 to prevent double-counting across the session
          if (isAiV2) {
            const m1Indicators = prev.shadowEvidence?.filter(e => e.missionId === 'm1').flatMap(e => e.detectedIndicators) ?? [];
            const newRecord = { ...shadowRec, detectedIndicators: shadowRec.detectedIndicators.filter(i => !m1Indicators.includes(i)) };
            const liveItems = shadowRecordToLiveEvidence(newRecord);
            updated = recordEvidence(updated, liveItems, 'm9');
          }
          saveSessionToStorage(updated, stage);
          return updated;
        });
      }).catch(() => {});
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.missions]);

  // Current adaptive question selected for this slot
  const adaptiveQuestionRef = useRef<{ question: QuestionRecord; variant: string; expectedCorrect?: string } | null>(null);

  // Track whether an adaptive question is pending after a visual mission
  const [pendingAdaptive, setPendingAdaptive] = useState(false);

  function startAssessment(resume = false) {
    if (resume) {
      const saved = loadSessionFromStorage();
      if (saved && saved.stage === stage) {
        const now = new Date().toISOString();
        const newBrowserSessionId = crypto.randomUUID();
        // Version-aware recovery: update uncompleted mission definitions without
        // touching completed missions, evidence, or scores
        const freshMissions = makeInitialSession(isRpas).missions;
        const recoveredMissions = saved.session.missions.map((m, i) => {
          if (m.completed) return m; // never touch a completed mission
          const fresh = freshMissions[i];
          if (!fresh) return m;
          return { ...m, title: fresh.title, subtitle: fresh.subtitle, type: fresh.type, estimatedMinutes: fresh.estimatedMinutes };
        });
        // Insert any new missions added since the session was saved, preserving canonical order
        const savedIds = new Set(saved.session.missions.map(m => m.id));
        for (let fi = 0; fi < freshMissions.length; fi++) {
          const fresh = freshMissions[fi];
          if (savedIds.has(fresh.id)) continue;
          // Insert before the first recovered mission whose canonical index > fi
          const insertBefore = recoveredMissions.findIndex(m => {
            const ci = freshMissions.findIndex(f => f.id === m.id);
            return ci !== -1 && ci > fi;
          });
          if (insertBefore === -1) recoveredMissions.push(fresh);
          else recoveredMissions.splice(insertBefore, 0, fresh);
        }
        const resumedSession: ACIASession = {
          ...saved.session,
          missions: recoveredMissions,
          backNavigationCount: saved.session.backNavigationCount ?? 0,
          sessionRecords: [
            ...(saved.session.sessionRecords ?? []),
            {
              sessionId: newBrowserSessionId,
              startedAt: now,
              isResumption: true,
              missionIndexAtStart: saved.session.currentMissionIndex,
            },
          ],
        };
        setSession(resumedSession);
        saveSessionToStorage(resumedSession, stage);
        // If M1 is already done, return to picker so they choose their next mission
        const m1Done = resumedSession.missions.find(m => m.id === 'm1')?.completed;
        setView(m1Done ? 'picker' : 'preamble');
        return;
      }
    }
    clearSessionStorage();
    const newSession = makeInitialSession(isRpas);
    setSession(newSession);
    saveSessionToStorage(newSession, stage);
    // Mission 1 starts immediately — the welcome screen already briefed the participant.
    // Subsequent missions show the preamble so participants can prepare.
    setView('mission');
  }

  function resetAssessment() {
    clearSessionStorage();
    setSession(null);
    setSavedData(null);
    setSaveError(false);
    setSaveRetryCount(0);
    saveAttempted.current = false;
    submissionId.current = generateSubmissionId();
    adaptiveQuestionRef.current = null;
    setPendingAdaptive(false);
    setView('welcome');
  }

  // Handle completion of visual missions (legacy EvidenceItem path)
  const completeMission = useCallback((
    evidence: Omit<EvidenceItem, 'mission'>[],
    chatHistory?: ChatMessage[],
  ) => {
    setSession(prev => {
      if (!prev) return prev;
      const idx = prev.currentMissionIndex;
      const mission = prev.missions[idx];
      let updated = recordEvidence(prev, evidence, mission.id as MissionId);

      const completedAt = new Date().toISOString();
      const startedAt = updated.missions[idx].startedAt;
      const durationMs = startedAt ? Date.now() - new Date(startedAt).getTime() : undefined;
      const updatedMissions = updated.missions.map((m, i) =>
        i === idx ? { ...m, completed: true, completedAt, durationMs, interrupted: false } : m,
      );

      const updatedHistory = chatHistory
        ? { ...updated.chatHistory, [mission.id]: chatHistory }
        : updated.chatHistory;

      const nextIdx = idx + 1;
      const isLast = nextIdx >= updated.missions.length;

      // After M1 completes, seed all family-01 question IDs into askedQuestionIds
      // so the adaptive engine never re-serves Discovery questions already asked in chat
      const family01Ids = mission.id === 'm1'
        ? QUESTION_BANK.filter(q => q.familyCode === '01').map(q => q.questionId)
        : [];
      const seededAskedIds = family01Ids.length > 0
        ? [...new Set([...updated.askedQuestionIds, ...family01Ids])]
        : updated.askedQuestionIds;

      const nextSession = {
        ...updated,
        missions: updatedMissions,
        chatHistory: updatedHistory,
        currentMissionIndex: isLast ? idx : nextIdx,
        completedAt: isLast ? new Date().toISOString() : undefined,
        askedQuestionIds: seededAskedIds,
      };

      // Auto-save progress after each mission
      if (!isLast) saveSessionToStorage(nextSession, stage);

      // Checkpoint to server after each completed mission
      const token = localStorage.getItem('aacp_access_token');
      if (token) {
        const cpProfile: Record<string, string> = {};
        for (const [k, v] of Object.entries(nextSession.competencies)) {
          if (v) cpProfile[k] = v.state;
        }
        fetch('/acia/checkpoint', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            submissionId: submissionId.current,
            assessmentStage: stage,
            missionId: mission.id,
            missionIndex: idx,
            competencySnapshot: cpProfile,
            evidenceCount: nextSession.evidence.length,
            responseCount: nextSession.responses.length,
          }),
        }).catch(() => {});
      }

      return nextSession;
    });

    setSession(prev => {
      if (!prev) return prev;
      const completedMission = prev.missions[prev.currentMissionIndex];
      const isDebrief = completedMission?.id === 'm9';

      if (isDebrief) {
        // Route to 'saving' view — profile only appears after server confirms persistence
        setTimeout(() => setView('saving'), 100);
        return prev;
      }

      // After M1 or any core mission: show picker.
      // Fire adaptive question after the 2nd and 5th completed core mission.
      const coreDoneCount = prev.missions.filter(m => m.completed && m.id !== 'm1' && m.id !== 'm9').length;
      const triggerAdaptive = coreDoneCount === 2 || coreDoneCount === 5;

      if (triggerAdaptive) {
        const careerStage = localStorage.getItem('aacp_career_stage') ?? undefined;
        const sessionWithInterests = prev.m1Context?.interests?.length
          ? { ...prev, discoveredInterests: prev.m1Context.interests }
          : prev;
        const selected = selectNextQuestion(sessionWithInterests, undefined, careerStage);
        if (selected) {
          adaptiveQuestionRef.current = selected;
          const newSession = {
            ...prev,
            askedQuestionIds: [...prev.askedQuestionIds, selected.question.questionId],
          };
          setTimeout(() => setView('adaptive'), 300);
          return newSession;
        }
      }

      setTransitionMsg('');
      setTimeout(() => setView('picker'), 300);
      return prev;
    });
  }, [stage]);

  // Handle completion of an adaptive question bank interaction
  const completeAdaptiveQuestion = useCallback((qResponse: QuestionResponse) => {
    setSession(prev => {
      if (!prev) return prev;
      const next = {
        ...prev,
        responses: [...prev.responses, qResponse],
      };
      saveSessionToStorage(next, stage);
      return next;
    });

    // For ai_v2 sessions: run shadow classification on the reasoning response
    if (adaptiveQuestionRef.current && session?.evidenceScoringVersion === 'ai_v2') {
      const { question, variant } = adaptiveQuestionRef.current;
      const token = localStorage.getItem('aacp_access_token');
      const currentMissionId = session.missions[session.currentMissionIndex]?.id as MissionId ?? 'm2';
      import('./behaviourEngine').then(({ classifyReasoningResponseForShadow, appendShadowEvidence: appendSE }) => {
        classifyReasoningResponseForShadow(
          question.questionId, variant, qResponse.responseText,
          currentMissionId, chatEndpoint, token,
        ).then(shadowRec => {
          if (!shadowRec) return;
          setSession(prev => {
            if (!prev) return prev;
            const updated = appendSE(prev, shadowRec);
            saveSessionToStorage(updated, stage);
            return updated;
          });
        }).catch(() => {});
      });
    }

    setSession(prev => {
      if (!prev) return prev;
      adaptiveQuestionRef.current = null;
      setTransitionMsg('');
      setView('picker');
      return prev;
    });
  }, [stage]);

  // Jump to a participant-chosen mission from the picker
  const selectMission = useCallback((missionIndex: number) => {
    setSession(prev => {
      if (!prev) return prev;
      const updated = { ...prev, currentMissionIndex: missionIndex };
      saveSessionToStorage(updated, stage);
      return updated;
    });
    setView('preamble');
  }, [stage]);

  // useMemo must be called unconditionally before any early returns (React hooks rule)
  const currentMissionForMemo = session?.missions[session?.currentMissionIndex ?? 0];
  const m9SystemPrompt = useMemo(() => {
    if (!session || currentMissionForMemo?.id !== 'm9') return undefined;
    const completedMissionTitles = session.missions.filter(m => m.completed && m.id !== 'm9').map(m => m.title);
    const interestContext = session.m1Context?.interests?.length
      ? `\n\nCareer interests noted from the opening conversation: ${session.m1Context.interests.join(', ')}.`
      : '';
    const performanceSummary = completedMissionTitles.length > 0
      ? `\n\nThis participant has completed the following missions in this assessment: ${completedMissionTitles.join(', ')}.${interestContext}`
      : interestContext;
    if (!performanceSummary) return undefined;
    return `${MISSION_9_SYSTEM}${performanceSummary}`;
  }, [session, currentMissionForMemo?.id]);

  if (view === 'welcome') {
    return <WelcomeScreen stage={stage} pathwayType={pathwayType} onStart={startAssessment} savedSessionData={savedSessionData} />;
  }

  if (view === 'picker' && session) {
    const debriefId = 'm9';
    const MISSION_ICONS: Record<string, string> = {
      ai_chat: '◈', inspection: '◎', diagnosis: '◇', puzzle: '▦',
      graph: '▱', flight_ops: '△', atc: '◉', engine: '⬡', workload: '◫', reflection: '◐',
    };
    const allCoreComplete = session.missions.every(m => m.id === debriefId || m.completed);
    const indexed = session.missions.map((m, i) => ({ m, i }));
    const availableMissions = indexed.filter(({ m }) => !m.completed && m.id !== debriefId);
    const completedCore = indexed.filter(({ m }) => m.completed && m.id !== debriefId && m.id !== 'm1');
    const debrief = session.missions.find(m => m.id === debriefId);
    const debriefIdx = session.missions.findIndex(m => m.id === debriefId);
    const completedCount = session.missions.filter(m => m.completed).length;
    const totalCount = session.missions.length;
    const pct = Math.round((completedCount / totalCount) * 100);
    // SVG arc for progress ring
    const R = 28, CIRC = 2 * Math.PI * R;
    const dash = (pct / 100) * CIRC;
    return (
      <div className="acia-layout">
        <style>{`
          @keyframes hubFadeUp { from{opacity:0;transform:translateY(16px)} to{opacity:1;transform:none} }
          @keyframes hubPulse { 0%,100%{box-shadow:0 0 0 0 rgba(143,9,9,0)} 50%{box-shadow:0 0 0 8px rgba(143,9,9,0.15)} }
          .hub-card { transition: border-color 0.18s, background 0.18s, transform 0.18s, box-shadow 0.18s; }
          .hub-card:hover { border-color: #8F0909 !important; background: #2a0e18 !important; transform: translateY(-2px); box-shadow: 0 8px 24px rgba(143,9,9,0.18); }
          .hub-card:hover .hub-arrow { opacity: 1; transform: translateX(0); }
          .hub-arrow { opacity: 0; transform: translateX(-6px); transition: opacity 0.18s, transform 0.18s; }
          .hub-debrief { transition: transform 0.2s, box-shadow 0.2s; animation: hubPulse 2.5s ease infinite; }
          .hub-debrief:hover { transform: translateY(-2px); box-shadow: 0 12px 32px rgba(143,9,9,0.35) !important; }
        `}</style>
        <ACIAJourneyPanel
          missions={session.missions}
          currentIndex={session.currentMissionIndex}
          sessionRecords={session.sessionRecords}
          adaptiveCount={session.responses.length}
        />
        <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 16, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          {/* Header */}
          <div style={{ padding: '24px 28px 20px', background: 'linear-gradient(160deg, #100610 0%, #1a0d10 100%)', borderBottom: `1px solid ${C.border}`, display: 'flex', alignItems: 'center', gap: 20 }}>
            {/* Progress ring */}
            <svg width={72} height={72} style={{ flexShrink: 0 }}>
              <circle cx={36} cy={36} r={R} fill="none" stroke="#2d1020" strokeWidth={5} />
              <circle cx={36} cy={36} r={R} fill="none" stroke={C.crimson} strokeWidth={5}
                strokeDasharray={`${dash} ${CIRC}`} strokeLinecap="round"
                transform="rotate(-90 36 36)" style={{ transition: 'stroke-dasharray 0.6s ease' }} />
              <text x={36} y={36} textAnchor="middle" dominantBaseline="central"
                fill={C.white} fontSize={13} fontWeight={700}>{pct}%</text>
            </svg>
            <div style={{ flex: 1 }}>
              <div style={{ color: C.crimson, fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1.2, marginBottom: 4 }}>
                {allCoreComplete ? 'Final Step' : completedCount <= 1 ? 'Mission Hub' : 'Mission Hub'}
              </div>
              <h3 style={{ color: C.white, margin: '0 0 4px', fontSize: '1.15rem', fontFamily: 'Fraunces, serif', fontWeight: 700, lineHeight: 1.3 }}>
                {completedCount <= 1 ? 'Choose where to begin' : allCoreComplete ? 'All missions complete — finish your debrief' : 'What would you like to explore next?'}
              </h3>
              <div style={{ color: C.grey, fontSize: 12 }}>
                {completedCount} of {totalCount} missions complete
              </div>
            </div>
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px' }}>
            {/* Available mission cards */}
            {availableMissions.length > 0 && (
              <>
                <div style={{ color: C.grey, fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 10 }}>
                  Available Missions
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10, marginBottom: 24 }}>
                  {availableMissions.map(({ m, i }, cardIdx) => (
                    <button
                      key={m.id}
                      className="hub-card"
                      onClick={() => selectMission(i)}
                      style={{
                        background: '#160b10', border: `1px solid ${C.border}`, borderRadius: 14,
                        padding: '16px 18px 14px', cursor: 'pointer', textAlign: 'left',
                        animation: `hubFadeUp 0.3s ${cardIdx * 0.05}s ease both`,
                        display: 'flex', flexDirection: 'column', gap: 8,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
                        <div style={{
                          width: 36, height: 36, borderRadius: 10, background: '#2d0f1a',
                          border: `1px solid ${C.border}`, display: 'flex', alignItems: 'center',
                          justifyContent: 'center', fontSize: 16, flexShrink: 0,
                        }}>
                          {MISSION_ICONS[m.type] ?? '◎'}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <div style={{ background: '#2d0f1a', border: `1px solid ${C.border}`, borderRadius: 20, padding: '2px 8px', color: C.grey, fontSize: 10, fontWeight: 600 }}>
                            ~{m.estimatedMinutes} min
                          </div>
                          <span className="hub-arrow" style={{ color: C.crimson, fontSize: 14, fontWeight: 700 }}>→</span>
                        </div>
                      </div>
                      <div>
                        <div style={{ color: '#64748b', fontSize: 10, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 3 }}>
                          Mission {i + 1}
                        </div>
                        <div style={{ color: C.white, fontSize: 13, fontWeight: 600, lineHeight: 1.3, marginBottom: 3 }}>{m.title}</div>
                        <div style={{ color: '#64748b', fontSize: 11, lineHeight: 1.4 }}>{m.subtitle}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </>
            )}

            {/* Debrief — locked or unlocked */}
            {allCoreComplete && debrief && debriefIdx >= 0 ? (
              <button
                className="hub-debrief"
                onClick={() => selectMission(debriefIdx)}
                style={{
                  width: '100%', background: `linear-gradient(135deg, ${C.crimson} 0%, #6b0808 100%)`,
                  border: `1px solid rgba(255,255,255,0.1)`, borderRadius: 14,
                  padding: '20px 24px', cursor: 'pointer', textAlign: 'left',
                  display: 'flex', alignItems: 'center', gap: 18,
                  boxShadow: '0 4px 20px rgba(143,9,9,0.25)',
                }}
              >
                <div style={{ width: 48, height: 48, borderRadius: 14, background: 'rgba(255,255,255,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, color: 'rgba(255,255,255,0.8)', fontWeight: 700, flexShrink: 0 }}>◐</div>
                <div style={{ flex: 1 }}>
                  <div style={{ color: 'rgba(255,255,255,0.65)', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1.2, marginBottom: 4 }}>
                    Final Mission · ~{debrief.estimatedMinutes} min
                  </div>
                  <div style={{ color: '#fff', fontSize: 15, fontWeight: 700, marginBottom: 3 }}>{debrief.title}</div>
                  <div style={{ color: 'rgba(255,255,255,0.65)', fontSize: 12, lineHeight: 1.4 }}>{debrief.subtitle}</div>
                </div>
                <div style={{ color: 'rgba(255,255,255,0.5)', fontSize: 20 }}>→</div>
              </button>
            ) : !allCoreComplete && debrief ? (
              <div style={{ background: '#0e0810', border: `1px dashed #2d1020`, borderRadius: 14, padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 14 }}>
                <div style={{ width: 36, height: 36, borderRadius: 10, background: '#160b10', border: `1px solid #2d1020`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, color: '#3d1020', fontWeight: 700, flexShrink: 0 }}>—</div>
                <div>
                  <div style={{ color: '#3d1020', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 2 }}>
                    Unlocks when all missions are complete
                  </div>
                  <div style={{ color: '#475569', fontSize: 13, fontWeight: 600 }}>{debrief.title}</div>
                </div>
              </div>
            ) : null}

            {/* Completed missions summary */}
            {completedCore.length > 0 && (
              <div style={{ marginTop: 24 }}>
                <div style={{ color: C.grey, fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 10 }}>
                  Completed
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {completedCore.map(({ m, i }) => (
                    <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', background: '#0e0810', borderRadius: 10, border: `1px solid #1a0d10` }}>
                      <div style={{ width: 20, height: 20, borderRadius: '50%', background: '#14532d', border: '1px solid #16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, color: '#4ade80', fontWeight: 700, flexShrink: 0 }}>✓</div>
                      <div style={{ color: '#475569', fontSize: 12 }}>
                        <span style={{ color: '#374151', fontWeight: 600 }}>Mission {i + 1}</span> · {m.title}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (view === 'preamble' && session) {
    return (
      <MissionPreamble
        session={session}
        stage={stage}
        isRpas={isRpas}
        onBegin={() => {
          setSession(prev => {
            if (!prev) return prev;
            const idx = prev.currentMissionIndex;
            const now = new Date().toISOString();
            const updated = {
              ...prev,
              missions: prev.missions.map((m, i) =>
                i === idx && !m.startedAt ? { ...m, startedAt: now } : m,
              ),
            };
            saveSessionToStorage(updated, stage);
            return updated;
          });
          setView('mission');
        }}
        onGoBack={session.currentMissionIndex > 0 ? () => {
          // Record back-navigation for usability analytics — never affects scoring
          setSession(prev => {
            if (!prev) return prev;
            const updated = { ...prev, backNavigationCount: (prev.backNavigationCount ?? 0) + 1 };
            saveSessionToStorage(updated, stage);
            return updated;
          });
          // M1 goes back to welcome; core missions return to the picker
          const currentId = session.missions[session.currentMissionIndex]?.id;
          setView(currentId === 'm1' ? 'welcome' : 'picker');
        } : undefined}
      />
    );
  }

  if (view === 'saving') {
    return (
      <div style={{ minHeight: '60vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 24, padding: '48px 24px', textAlign: 'center' }}>
        <style>{`
          @keyframes acia-pulse { 0%,100%{opacity:0.4;transform:scale(0.95)} 50%{opacity:1;transform:scale(1.05)} }
          @keyframes acia-spin { to{transform:rotate(360deg)} }
        `}</style>
        {!saveError ? (
          <>
            <div style={{ width: 56, height: 56, borderRadius: '50%', border: `3px solid ${C.crimson}`, borderTopColor: 'transparent', animation: 'acia-spin 1s linear infinite' }} />
            <div>
              <div style={{ color: C.white, fontSize: 18, fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: 8 }}>
                Saving Your Career Intelligence
              </div>
              <div style={{ color: C.grey, fontSize: 13 }}>
                {saveRetryCount === 0 ? 'Securing your assessment results…' : `Retrying… (attempt ${saveRetryCount + 1} of 5)`}
              </div>
            </div>
          </>
        ) : (
          <>
            <div style={{ width: 56, height: 56, borderRadius: '50%', background: '#2d1010', border: `2px solid ${C.crimson}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24 }}>⚠</div>
            <div>
              <div style={{ color: C.white, fontSize: 18, fontWeight: 700, marginBottom: 12 }}>
                We're Having Trouble Saving
              </div>
              <div style={{ color: C.grey, fontSize: 14, maxWidth: 420, lineHeight: 1.6, marginBottom: 24 }}>
                We couldn't save your Career Intelligence right now. Your responses have been preserved. Please keep this page open while we retry, or tap below to try again.
              </div>
              <button
                onClick={handleManualRetry}
                style={{ background: C.crimson, color: '#fff', border: 'none', borderRadius: 8, padding: '12px 28px', fontSize: 14, fontWeight: 700, cursor: 'pointer', letterSpacing: '0.04em' }}
              >
                Retry Save
              </button>
            </div>
          </>
        )}
      </div>
    );
  }

  if (view === 'profile' && session) {
    const alignments = computeAlignments(session.evidence, session.responses);
    const participantName = localStorage.getItem('aacp_name') ?? undefined;
    return (
      <div style={{ maxWidth: 720, marginInline: 'auto' }}>
        <ACIACareerProfile
          alignments={alignments}
          evidence={session.evidence}
          responses={session.responses}
          onReset={resetAssessment}
          onDone={onComplete}
          savedData={savedData ?? undefined}
          participantName={participantName}
          stage={stage}
        />
      </div>
    );
  }

  if (view === 'adaptive' && session && adaptiveQuestionRef.current) {
    const { question, variant, expectedCorrect } = adaptiveQuestionRef.current;
    return (
      <div className="acia-layout">
        <ACIAJourneyPanel
          missions={session.missions}
          currentIndex={session.currentMissionIndex}
          sessionRecords={session.sessionRecords}
          adaptiveCount={session.responses.length}
        />
        <div style={{
          background: C.bgCard, border: `1px solid ${C.border}`,
          borderRadius: 16, overflow: 'hidden', display: 'flex', flexDirection: 'column',
        }}>
          <div style={{ padding: '16px 20px', borderBottom: `1px solid ${C.border}`, background: '#12080d' }}>
            <div style={{ color: C.crimson, fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1 }}>
              Intelligence Challenge
            </div>
            <h3 style={{ color: C.white, margin: '4px 0 2px', fontSize: '1rem', fontFamily: 'Fraunces, serif', fontWeight: 700 }}>
              Intelligence Challenge
            </h3>
            <div style={{ color: C.grey, fontSize: 13 }}>Respond with your honest thinking</div>
          </div>
          <div style={{ flex: 1, overflowY: 'auto' }}>
            <AdaptiveQuestion
              key={question.questionId}
              question={question}
              variantText={variant}
              expectedCorrect={expectedCorrect}
              chatEndpoint={chatEndpoint}
              onComplete={completeAdaptiveQuestion}
            />
          </div>
        </div>
      </div>
    );
  }

  if (view === 'transition') {
    return (
      <div style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        padding: 48, gap: 20, minHeight: 280,
        background: 'linear-gradient(160deg, #0f0a0b, #1a0d10)',
        borderRadius: 16, border: `1px solid ${C.border}`,
      }}>
        <style>{`
          @keyframes checkPop { 0%{transform:scale(0);opacity:0} 60%{transform:scale(1.2);opacity:1} 100%{transform:scale(1)} }
          @keyframes fadeUp { from{opacity:0;transform:translateY(12px)} to{opacity:1;transform:none} }
        `}</style>
        <div style={{
          width: 64, height: 64, borderRadius: '50%',
          background: `linear-gradient(135deg, ${C.crimson}, ${C.crimsonD})`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 28, color: 'white',
          animation: 'checkPop 0.5s cubic-bezier(0.175,0.885,0.32,1.275) forwards',
          boxShadow: `0 0 24px ${C.crimson}66`,
        }}>&#10003;</div>
        <div style={{ textAlign: 'center', animation: 'fadeUp 0.4s 0.2s ease both' }}>
          {transitionMsg && (
            <div style={{ color: C.white, fontSize: 16, fontWeight: 700, marginBottom: 6 }}>
              {transitionMsg}
            </div>
          )}
          <div style={{ color: C.grey, fontSize: 13 }}>Loading next mission…</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {[0, 1, 2].map(i => (
            <div key={i} style={{
              width: 6, height: 6, borderRadius: '50%', background: C.crimson,
              animation: `fadeUp 0.4s ${0.3 + i * 0.15}s ease both`, opacity: 0,
            }} />
          ))}
        </div>
      </div>
    );
  }

  if (!session) return null;
  const currentMission = session.missions[session.currentMissionIndex];

  return (
    <div className="acia-layout">
      <ACIAJourneyPanel
        missions={session.missions}
        currentIndex={session.currentMissionIndex}
        sessionRecords={session.sessionRecords}
        adaptiveCount={session.responses.length}
      />
      <div style={{
        background: C.bgCard, border: `1px solid ${C.border}`,
        borderRadius: 16, overflow: 'hidden', display: 'flex', flexDirection: 'column',
      }}>
        <div style={{ padding: '16px 20px', borderBottom: `1px solid ${C.border}`, background: '#12080d' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div style={{ flex: 1 }}>
              <div style={{ color: C.crimson, fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1 }}>
                Mission {session.currentMissionIndex + 1} of {session.missions.length}
              </div>
              <h3 style={{ color: C.white, margin: '4px 0 2px', fontSize: '1rem', fontFamily: 'Fraunces, serif', fontWeight: 700 }}>
                {currentMission.title}
              </h3>
              <div style={{ color: C.grey, fontSize: 13 }}>{currentMission.subtitle}</div>
            </div>
            <button
              onClick={() => {
                setSession(prev => {
                  if (!prev) return prev;
                  const now = new Date().toISOString();
                  const updatedRecords = prev.sessionRecords.map((r, i) =>
                    i === prev.sessionRecords.length - 1 && !r.endedAt ? { ...r, endedAt: now } : r,
                  );
                  const snapshot = { ...prev, sessionRecords: updatedRecords };
                  saveSessionToStorage(snapshot, stage);
                  return snapshot;
                });
                setView('welcome');
              }}
              style={{
                background: 'transparent', border: `1px solid ${C.border}`, borderRadius: 8,
                color: C.grey, fontSize: 11, fontWeight: 600, padding: '6px 12px',
                cursor: 'pointer', letterSpacing: '0.04em', textTransform: 'uppercase',
                flexShrink: 0, marginLeft: 12,
              }}
            >
              Save &amp; Exit
            </button>
          </div>
        </div>
        <div style={{ flex: 1, overflowY: 'auto' }}>
          <MissionRenderer
            key={currentMission.id}
            mission={currentMission}
            chatHistory={session.chatHistory}
            stage={stage}
            chatEndpoint={chatEndpoint}
            isRpas={isRpas}
            sessionId={session.sessionId}
            m9SystemPrompt={m9SystemPrompt}
            onComplete={completeMission}
          />
        </div>
      </div>
    </div>
  );
}

interface MissionRendererProps {
  mission: ACIASession['missions'][0];
  chatHistory: ACIASession['chatHistory'];
  stage: AssessmentStage;
  chatEndpoint: string;
  isRpas?: boolean;
  sessionId?: string;
  m9SystemPrompt?: string;
  onComplete: (evidence: Omit<EvidenceItem, 'mission'>[], chatHistory?: ChatMessage[]) => void;
}

function MissionRenderer({ mission, stage, chatEndpoint, isRpas, sessionId, m9SystemPrompt, onComplete }: MissionRendererProps) {
  const isFollowup = stage === 'followup';
  switch (mission.type) {
    case 'ai_chat':
      return (
        <AIMentorChat
          missionId={mission.id as MissionId}
          systemPrompt={isFollowup ? MISSION_1_FOLLOWUP_SYSTEM : MISSION_1_SYSTEM}
          welcomeMessage={isRpas
            ? "Good to have you with us. I'm ACIA — your Aviation & Aerospace Career Intelligence Advisor, and I'll be guiding you through the RPAS Career Intelligence Assessment. Before we move into the scenario-based missions, I'd like to start with a brief conversation about your background in RPAS and drone operations. Please go ahead and introduce yourself."
            : isFollowup
            ? "Welcome back. It's good to reconnect with you at this stage of your journey. You've completed the 8-week AACP, and now you've had real exposure to the workplace — whether through employment, a placement, mentorship, or work-integrated learning. Before we run through today's assessment, I want to hear directly from you: what has your experience looked like since the program? What have you actually been doing out there?"
            : "Good to have you with us. I'm ACIA — your Aviation & Aerospace Career Intelligence Advisor. Before we get into the missions, I want to start with a real conversation — not a form, not a checklist. Just you and me. Here's my first question: What actually drew you to aviation? Not the polished answer — the honest one. Could be something you saw, something you read, someone you met, or something you still can't quite put into words. Take your time."
          }
          minMessages={3}
          chatEndpoint={chatEndpoint}
          onComplete={(evidence, chat) => onComplete(evidence, chat)}
        />
      );
    case 'inspection':
      if (isRpas) return <AircraftInspection isRpas={true} sessionId={sessionId} onComplete={evidence => onComplete(evidence)} />;
      return <MaintenanceInvestigation sessionId={sessionId} onComplete={evidence => onComplete(evidence)} />;
    case 'diagnosis':
      return <SystemDiagnosis isRpas={isRpas} onComplete={evidence => onComplete(evidence)} />;
    case 'puzzle':
      return <SystemsPuzzle isRpas={isRpas} onComplete={evidence => onComplete(evidence)} />;
    case 'graph':
      return <InstrumentReading isRpas={isRpas} onComplete={evidence => onComplete(evidence)} />;
    case 'decision':
      return <OperationalDecision isRpas={isRpas} onComplete={evidence => onComplete(evidence)} />;
    case 'flight_ops':
      return <FlightOpsAssessment isRpas={isRpas} onComplete={evidence => onComplete(evidence)} />;
    case 'atc':
      return <ATCCommunication isRpas={isRpas} onComplete={evidence => onComplete(evidence)} />;
    case 'engine':
      return <EngineIntelligence isRpas={isRpas} onComplete={evidence => onComplete(evidence)} />;
    case 'workload':
      return <WorkloadPriority isRpas={isRpas} onComplete={evidence => onComplete(evidence)} />;
    case 'reflection':
      return (
        <AIMentorChat
          missionId={mission.id as MissionId}
          systemPrompt={isFollowup ? MISSION_9_FOLLOWUP_SYSTEM : (m9SystemPrompt ?? MISSION_9_SYSTEM)}
          welcomeMessage={isFollowup
            ? "You've completed the 90-Day Follow-Up assessment — this is a significant milestone. You started with the Baseline ACIA, completed the 8-week program, gained real workplace experience, and now you've reassessed. I'd like to close this out with some genuine reflection. Looking back across this whole journey — where do you feel you've grown the most? And what are you still working on?"
            : "You've completed the full assessment — ten missions across inspection, fault diagnosis, systems, instruments, decisions, communication, workload, and engine systems. That takes real commitment. Before we bring up your Career Intelligence Profile, I want to have one more genuine conversation. Here's my first question: was there a mission that felt surprisingly natural — where you found yourself thinking 'I get this' or even 'I could see myself doing this kind of work'?"
          }
          minMessages={3}
          chatEndpoint={chatEndpoint}
          onComplete={(evidence, chat) => onComplete(evidence, chat)}
        />
      );
    default:
      return <div style={{ padding: 20, color: '#94a3b8' }}>Mission type not found.</div>;
  }
}

const RPAS_MISSION_PREAMBLES: Record<string, { what: string; interactions: string; time: string; note?: string; taskType: TaskType }> = {
  'm1': {
    what: 'You will have a conversation with Captain ACIA — an RPAS career mentor. Share your background and what draws you to remotely piloted aviation.',
    interactions: '3 or more exchanges',
    time: '~ 5 minutes',
    note: 'There are no right or wrong answers. Respond naturally.',
    taskType: 'reflective',
  },
  'm2': {
    what: 'You will conduct a pre-flight walkaround inspection of a remotely piloted aircraft (RPA) by tapping zones on a diagram. Document any findings you observe.',
    interactions: 'Up to 15 zones to inspect',
    time: '~ 4 minutes',
    note: 'Once submitted, your inspection report cannot be changed.',
    taskType: 'scenario',
  },
  'm3': {
    what: 'You will work through a diagnostic scenario involving an in-flight RPAS anomaly. You will review telemetry and answer a series of decision questions.',
    interactions: '4 – 6 decision points',
    time: '~ 4 minutes',
    note: 'Each answer is locked once confirmed.',
    taskType: 'scenario',
  },
  'm4': {
    what: 'You will classify a set of RPAS components by dragging them into the correct system categories.',
    interactions: '16 components to classify',
    time: '~ 3 minutes',
    note: 'Hover over any component to see a description.',
    taskType: 'scenario',
  },
  'm5': {
    what: 'You will interpret four telemetry readings from an RPAS ground-control station and answer questions about each reading.',
    interactions: '4 telemetry readings',
    time: '~ 4 minutes',
    note: 'Each answer is locked once confirmed. All information needed is provided with each question.',
    taskType: 'scenario',
  },
  'm6': {
    what: 'You will work through a series of RPAS operational situations and make decisions using the information provided.',
    interactions: '3 scenarios',
    time: '~ 4 minutes',
    note: 'Each decision is locked once confirmed.',
    taskType: 'scenario',
  },
  'm7': {
    what: 'You will compose flight-authorization requests, lost-link reports, and operator handover messages using scenario information provided to you.',
    interactions: '4 exercises',
    time: '~ 4 minutes',
    note: 'Each exercise is locked once submitted. All information needed is provided in the scenario briefing.',
    taskType: 'scenario',
  },
  'm8': {
    what: 'You will rank a set of RPAS operational tasks in order of priority based on the situation described.',
    interactions: '2 rounds',
    time: '~ 3 minutes',
    note: 'Rankings are locked once submitted.',
    taskType: 'scenario',
  },
  'm9': {
    what: 'You will have a closing conversation with Captain ACIA to reflect on your RPAS assessment experience.',
    interactions: '3 or more exchanges',
    time: '~ 4 minutes',
    note: 'This is a reflective conversation — there are no correct or incorrect answers.',
    taskType: 'reflective',
  },
};

// ── Mission Preamble Screen ───────────────────────────────────────────────────
function MissionPreamble({
  session,
  stage,
  isRpas,
  onBegin,
  onGoBack,
}: {
  session: ACIASession;
  stage: AssessmentStage;
  isRpas: boolean;
  onBegin: () => void;
  onGoBack?: () => void;
}) {
  const [oneSittingConfirmed, setOneSittingConfirmed] = useState(false);
  const currentMission = session.missions[session.currentMissionIndex];
  const preamble = (isRpas ? RPAS_MISSION_PREAMBLES : MISSION_PREAMBLES)[currentMission.id];
  const needsConfirmation = currentMission.oneSitting && !oneSittingConfirmed;

  return (
    <div className="acia-layout">
      <ACIAJourneyPanel
        missions={session.missions}
        currentIndex={session.currentMissionIndex}
        sessionRecords={session.sessionRecords}
        adaptiveCount={session.responses.length}
      />
      <div style={{
        background: C.bgCard, border: `1px solid ${C.border}`,
        borderRadius: 16, overflow: 'hidden', display: 'flex', flexDirection: 'column',
      }}>
        <div style={{ padding: '16px 20px', borderBottom: `1px solid ${C.border}`, background: '#12080d' }}>
          <div style={{ color: C.crimson, fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1 }}>
            Mission {session.currentMissionIndex + 1} of {session.missions.length}
          </div>
          <h3 style={{ color: C.white, margin: '4px 0 2px', fontSize: '1rem', fontFamily: 'Fraunces, serif', fontWeight: 700 }}>
            {currentMission.title}
          </h3>
          <div style={{ color: C.grey, fontSize: 13 }}>{currentMission.subtitle}</div>
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: 28, gap: 20 }}>
          {/* Ecosystem connector — narrative context only, no evidence generated */}
          {!isRpas && ECOSYSTEM_CONTEXT[currentMission.id] && (
            <div style={{ background: '#0d1a0f', border: '1px solid #1a3a20', borderRadius: 14, padding: '14px 18px' }}>
              <p style={{ color: '#86efac', fontSize: 13, lineHeight: 1.65, margin: 0 }}>
                {ECOSYSTEM_CONTEXT[currentMission.id]}
              </p>
            </div>
          )}
          {/* Standard briefing card */}
          <div style={{ background: '#0f1520', border: '1px solid #1e3a5f', borderRadius: 14, padding: '18px 22px' }}>
            <div style={{ color: '#60a5fa', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 12 }}>
              Mission Briefing
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <p style={{ color: C.white, fontSize: 14, lineHeight: 1.7, margin: 0 }}>
                {preamble?.what ?? 'You will work through a series of aviation-related situations and make decisions using the information provided.'}
              </p>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                {preamble?.interactions && (
                  <div style={{ background: '#0a0f1e', borderRadius: 8, padding: '7px 13px', fontSize: 12, color: '#93c5fd' }}>
                    <span style={{ color: '#64748b' }}>Interactions: </span>{preamble.interactions}
                  </div>
                )}
                {preamble?.time && (
                  <div style={{ background: '#0a0f1e', borderRadius: 8, padding: '7px 13px', fontSize: 12, color: '#93c5fd' }}>
                    <span style={{ color: '#64748b' }}>Estimated time: </span>{preamble.time}
                  </div>
                )}
              </div>
              {preamble?.note && !currentMission.oneSitting && (
                <p style={{ color: '#94a3b8', fontSize: 12, lineHeight: 1.6, margin: 0, fontStyle: 'italic' }}>{preamble.note}</p>
              )}
            </div>
          </div>

          {/* Resource guidance — required by assessment integrity standards */}
          {preamble?.taskType && (() => {
            const guidance = TASK_TYPE_GUIDANCE[preamble.taskType];
            const isReflective = preamble.taskType === 'reflective';
            return (
              <div style={{ background: isReflective ? '#0d150d' : '#0d1220', border: `1px solid ${isReflective ? '#1a3a1a' : '#1a2a40'}`, borderRadius: 14, padding: '14px 18px', display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <div style={{ color: isReflective ? '#86efac' : '#7dd3fc', fontSize: 16, lineHeight: 1, flexShrink: 0 }}>
                  {isReflective ? '💭' : '📋'}
                </div>
                <div>
                  <div style={{ color: isReflective ? '#86efac' : '#7dd3fc', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 5 }}>
                    {guidance.label}
                  </div>
                  <p style={{ color: isReflective ? '#bbf7d0' : '#bae6fd', fontSize: 13, lineHeight: 1.65, margin: 0 }}>
                    {guidance.instruction}
                  </p>
                </div>
              </div>
            );
          })()}

          {/* One-sitting notice — only for designated missions */}
          {currentMission.oneSitting && (
            <div style={{ background: '#1a1200', border: '1px solid #3a2800', borderRadius: 14, padding: '18px 22px' }}>
              <div style={{ color: '#f59e0b', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 10 }}>
                Complete this mission in one sitting once started
              </div>
              <p style={{ color: '#fde68a', fontSize: 13, lineHeight: 1.7, margin: '0 0 12px' }}>
                This mission is designed to be completed without interruption. Once you begin, please stay with it until the end — it takes approximately {currentMission.estimatedMinutes} minutes.
              </p>
              <p style={{ color: '#94a3b8', fontSize: 12, lineHeight: 1.6, margin: '0 0 14px' }}>
                If your session is interrupted unexpectedly, any responses you have already submitted will be preserved and the interruption will be recorded.
              </p>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={oneSittingConfirmed}
                  onChange={e => setOneSittingConfirmed(e.target.checked)}
                  style={{ marginTop: 2, accentColor: C.crimson, width: 16, height: 16, flexShrink: 0 }}
                />
                <span style={{ color: '#cbd5e1', fontSize: 13, lineHeight: 1.55 }}>
                  I have approximately {currentMission.estimatedMinutes} minutes available and I am ready to begin this mission now.
                </span>
              </label>
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <button
              onClick={onBegin}
              disabled={needsConfirmation}
              style={{
                background: needsConfirmation ? '#2d1118' : `linear-gradient(135deg, ${C.crimson}, ${C.crimsonD})`,
                color: needsConfirmation ? C.grey : 'white',
                border: 'none', borderRadius: 12,
                padding: '14px 32px', fontSize: 15, fontWeight: 700,
                cursor: needsConfirmation ? 'not-allowed' : 'pointer',
                transition: 'background 0.2s',
              }}
            >
              {needsConfirmation ? 'Confirm readiness above to continue' : 'Begin Mission'}
            </button>
            {onGoBack && (
              <button
                onClick={onGoBack}
                style={{ background: 'none', border: 'none', color: C.grey, fontSize: 13, cursor: 'pointer', padding: 0, textDecoration: 'underline' }}
              >
                Go back
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Welcome Screen ────────────────────────────────────────────────────────────
const STAGE_LABELS: Record<AssessmentStage, string> = {
  baseline: 'Baseline ACIA',
  completion: 'AACP Completion ACIA',
  followup: '90-Day Employment Follow-Up ACIA',
  rpas_intake: 'RPAS Career Intelligence',
};

function WelcomeScreen({
  stage,
  pathwayType,
  onStart,
  savedSessionData,
}: {
  stage: AssessmentStage;
  pathwayType?: string;
  onStart: (resume?: boolean) => void;
  savedSessionData: { session: ACIASession; stage: AssessmentStage } | null;
}) {
  const isRpas = pathwayType === 'rpas' || stage === 'rpas_intake';
  const hasProgress = savedSessionData !== null;
  const savedMissions = savedSessionData?.session.missions ?? [];
  const completedMissions = savedMissions.filter(m => m.completed);
  const nextMission = savedMissions.find(m => !m.completed);
  const totalMissions = savedMissions.length || 9;
  const completedCount = completedMissions.length;
  const progressPct = hasProgress ? Math.round((completedCount / totalMissions) * 100) : 0;
  const isFollowup = stage === 'followup';

  const CAREER_AREAS = isRpas ? [
    { icon: '🛸', label: 'RPAS Operations', desc: 'Drone piloting and mission coordination' },
    { icon: '🔬', label: 'Inspection & Quality', desc: 'Regulatory compliance and safety checks' },
    { icon: '📡', label: 'Geomatics & Data', desc: 'Mapping, surveying and data analysis' },
    { icon: '⚙️', label: 'Engineering & Design', desc: 'Systems development and integration' },
  ] : [
    { icon: '🔧', label: 'Aircraft Maintenance', desc: 'AME / AMT — keep aircraft airworthy' },
    { icon: '✈️', label: 'Pilot & Flight Ops', desc: 'Flight crew and operations management' },
    { icon: '📡', label: 'Air Traffic Services', desc: 'ATC / FSS — safe separation and flow' },
    { icon: '🛸', label: 'RPAS & Aerospace', desc: 'Drones, manufacturing and engineering' },
  ];

  return (
    <div style={{ fontFamily: 'DM Sans, sans-serif', maxWidth: 720, marginInline: 'auto' }}>
      <style>{`
        @keyframes aciaFadeUp {
          from { opacity: 0; transform: translateY(10px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        .acia-card { animation: aciaFadeUp 0.4s ease both; }
        .acia-cta { transition: background 0.15s, box-shadow 0.15s; }
        .acia-layout { display: grid; grid-template-columns: 220px 1fr; gap: 20px; min-height: 600px; }
        @media (max-width: 700px) {
          .acia-layout { grid-template-columns: 1fr; }
          .acia-journey-panel { display: none; }
        }
        .acia-cta:hover { background: #721010 !important; box-shadow: 0 4px 16px rgba(143,9,9,0.25) !important; }
        .acia-career-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
        @media (max-width: 600px) { .acia-career-grid { grid-template-columns: repeat(2, 1fr); } }
      `}</style>

      <div className="acia-card" style={{
        background: '#ffffff', border: '1px solid #e2e8f0',
        borderRadius: 16, overflow: 'hidden', boxShadow: '0 1px 6px rgba(0,0,0,0.06)',
      }}>

        {/* Header — progress state changes layout */}
        {hasProgress ? (
          /* ── RESUME STATE ── */
          <div style={{ padding: '24px 28px', borderBottom: '1px solid #f1f5f9' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, marginBottom: 18 }}>
              <div>
                <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#8F0909', marginBottom: 6 }}>
                  AACP™ · Career Intelligence
                </div>
                <h2 style={{ fontFamily: 'Fraunces, serif', fontSize: '1.2rem', fontWeight: 700, color: '#1e293b', margin: 0, lineHeight: 1.3 }}>
                  Welcome back
                </h2>
              </div>
              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <div style={{ fontSize: 26, fontWeight: 800, color: '#1e293b', fontFamily: 'Fraunces, serif', lineHeight: 1 }}>
                  {completedCount}/{totalMissions}
                </div>
                <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#94a3b8', marginTop: 3 }}>
                  Missions Complete
                </div>
              </div>
            </div>

            {/* Progress bar */}
            <div style={{ height: 6, background: '#f1f5f9', borderRadius: 4, overflow: 'hidden', marginBottom: 16 }}>
              <div style={{ height: '100%', width: `${progressPct}%`, background: 'linear-gradient(90deg,#8F0909,#c0032e)', borderRadius: 4, transition: 'width 0.5s ease' }} />
            </div>

            {/* Next mission spotlight */}
            {nextMission && (
              <div style={{ background: '#fff7f7', border: '1px solid #fecaca', borderRadius: 12, padding: '14px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#8F0909', marginBottom: 4 }}>Up Next</div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#1e293b' }}>{nextMission.title}</div>
                  <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{nextMission.subtitle}</div>
                </div>
                <div style={{ fontSize: 12, color: '#94a3b8', flexShrink: 0 }}>≈ {nextMission.estimatedMinutes} min</div>
              </div>
            )}
          </div>
        ) : (
          /* ── FRESH START STATE ── */
          <div style={{ padding: '24px 28px 0', borderBottom: '1px solid #f1f5f9' }}>
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#8F0909', marginBottom: 6 }}>
                AACP™ · Career Intelligence Assessment
              </div>
              <h2 style={{ fontFamily: 'Fraunces, serif', fontSize: '1.25rem', fontWeight: 700, color: '#1e293b', margin: '0 0 10px', lineHeight: 1.3 }}>
                {isRpas ? 'Discover your place in RPAS and drone operations.' : 'Discover which aviation and aerospace careers match how you think.'}
              </h2>
              <p style={{ fontSize: 14, color: '#475569', lineHeight: 1.7, margin: '0 0 18px' }}>
                {isFollowup
                  ? 'Respond based on who you are now, drawing on your real workplace experience. Your responses contribute to your evolving career intelligence profile.'
                  : 'Nine short missions. No experience required. Your responses build a personalised career intelligence report — not a pass/fail exam.'}
              </p>
            </div>

            {/* Canadian ecosystem strip — fresh start only, standard pathway */}
            {!isRpas && !isFollowup && (
              <div style={{ background: '#f0fdf4', borderTop: '1px solid #bbf7d0', padding: '14px 0 16px', marginInline: -28 /* bleed to card edge */, paddingInline: 28 }}>
                <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#15803d' }}>The scenario </span>
                <span style={{ fontSize: 13, color: '#166534', lineHeight: 1.65 }}>
                  A Canadian regional aviation operation is preparing for its first departure — you're joining the team. Over nine missions you'll work alongside AMEs, flight crew, ATC, and aerospace partners. No aviation background needed.
                </span>
              </div>
            )}
          </div>
        )}

        {/* Card body */}
        <div style={{ padding: '22px 28px', display: 'flex', flexDirection: 'column', gap: 20 }}>

          {/* Career areas — fresh start only */}
          {!hasProgress && (
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.09em', color: '#94a3b8', marginBottom: 12 }}>
                {isRpas ? 'RPAS career areas you may explore' : 'Aviation career areas you may explore'}
              </div>
              <div className="acia-career-grid">
                {CAREER_AREAS.map(({ label, desc }) => (
                  <div key={label} style={{
                    background: '#f8fafc', border: '1px solid #e2e8f0',
                    borderRadius: 12, padding: '14px 12px', textAlign: 'center',
                  }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: '#1e293b', marginBottom: 4 }}>{label}</div>
                    <div style={{ fontSize: 11, color: '#64748b', lineHeight: 1.4 }}>{desc}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Policy chips */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {['Progress Automatically Saved', 'Submitted Responses Locked', 'No Pass or Fail'].map(label => (
              <div key={label} style={{
                display: 'flex', alignItems: 'center', gap: 6,
                background: '#f8fafc', border: '1px solid #e2e8f0',
                borderRadius: 6, padding: '5px 12px', fontSize: 12, color: '#475569',
              }}>
                <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                  <circle cx="6" cy="6" r="5.5" stroke="#16a34a" strokeWidth="1"/>
                  <path d="M3.5 6l1.8 1.8L8.5 4" stroke="#16a34a" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
                {label}
              </div>
            ))}
          </div>

          {/* CTA */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, paddingTop: 4 }}>
            <button
              onClick={() => onStart(hasProgress)}
              className="acia-cta"
              style={{
                background: '#8F0909', color: 'white', border: 'none', borderRadius: 10,
                padding: '14px 32px', fontSize: 15, fontWeight: 700, cursor: 'pointer',
                letterSpacing: '0.02em', fontFamily: 'DM Sans, sans-serif',
                boxShadow: '0 2px 8px rgba(143,9,9,0.18)',
              }}
            >
              {hasProgress ? 'Continue Your Journey' : isRpas ? 'Begin RPAS Assessment' : 'Begin Your Journey'}
            </button>
            {!hasProgress && (
              <span style={{ fontSize: 12, color: '#94a3b8' }}>≈ 35 – 45 min total · save and resume any time</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
