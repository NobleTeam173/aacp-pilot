import { useState, useRef } from 'react';
import type { EvidenceItem } from '../types';
import { MissionReasoningResponse, type ReasoningQuestion, type ReasoningResponses } from './MissionReasoningResponse';
import { TermGlossary } from '../TermTip';

// ── Color palette — engine / MRO facility ────────────────────────────────────
const C = {
  bg: '#080c14',
  panel: '#0c1220',
  card: '#101828',
  border: '#1a2a40',
  borderL: '#1e3a5f',
  text: '#d4e0ec',
  dim: '#4a5a6a',
  dimM: '#6e8090',
  amber: '#d97706',
  amberL: '#fbbf24',
  amberXL: '#fde68a',
  green: '#16a34a',
  greenL: '#4ade80',
  red: '#dc2626',
  action: '#78350f',
  actionH: '#92400e',
};

// ── Scenario definition ───────────────────────────────────────────────────────
interface EngScenario {
  id: string;
  label: string;
  question: string;
  context: string;
  placeholder: string;
  indicators: { id: string; label: string; competency: string; positive: boolean }[];
}

const SCENARIO_IMAGES: Record<string, string> = {
  s1: '/images/engine-cutaway.webp',
  s2: '/images/engine-gauges.webp',
  s3: '/images/engine-borescope.webp',
  s4: '/images/engine-safety-walk.webp',
};

const SCENARIOS: EngScenario[] = [
  {
    id: 's1',
    label: 'Thermodynamic Reasoning',
    question: "A rotating machine has three stages: air enters, gets compressed, then passes through a section where fuel is added and burned, and finally exits through a turbine that spins the compressor. If the compression stage is not performing as expected, what effect would you anticipate at the output — and what would you check first to understand why?",
    context: 'Consider how each stage depends on the one before it. Focus on what a compression problem would mean for the rest of the system.',
    placeholder: 'Describe the effect you would expect and what you would look at first…',
    indicators: [
      { id: 'traces_effect_forward', label: 'Connects reduced compression to downstream power loss', competency: 'mechanical_reasoning', positive: true },
      { id: 'checks_input_first', label: 'Looks upstream (air inlet, filters) before assuming the stage itself is faulty', competency: 'systematic_reasoning', positive: true },
      { id: 'considers_multiple_causes', label: 'Names more than one possible cause', competency: 'systematic_reasoning', positive: true },
      { id: 'applies_general_reasoning', label: 'Reasons from mechanical principles rather than recalled facts', competency: 'mechanical_reasoning', positive: true },
      { id: 'guesses_without_reasoning', label: 'States a cause without mechanical logic', competency: 'mechanical_reasoning', positive: false },
    ],
  },
  {
    id: 's2',
    label: 'Combined Parameter Assessment',
    question: "A technician is running checks on a large engine after a maintenance task. Two readings come in at the same time: the oil pressure is slightly lower than normal, and the temperature at one section is slightly higher than normal. Neither reading alone would trigger an immediate stop. How would you approach this situation?",
    context: 'Consider whether these two readings might be related. Think about what the combination tells you, beyond what each individual reading means on its own.',
    placeholder: 'Describe how you would interpret the combined readings and what you would do…',
    indicators: [
      { id: 'reads_combination', label: 'Treats the two readings as potentially related', competency: 'systematic_reasoning', positive: true },
      { id: 'does_not_dismiss', label: 'Does not decide "both within limits, so no action" without more investigation', competency: 'attention_to_detail', positive: true },
      { id: 'applies_caution', label: 'Considers stopping or reducing load before escalating', competency: 'safety_mindset', positive: true },
      { id: 'documents_before_acting', label: 'Records both readings and time before acting', competency: 'attention_to_detail', positive: true },
      { id: 'continues_without_concern', label: 'Continues without action because neither limit is exceeded', competency: 'safety_mindset', positive: false },
    ],
  },
  {
    id: 's3',
    label: 'Visual Inspection Findings',
    question: "You are inspecting the internal components of an engine using a camera on a long, flexible probe. You can see the surface of several components. One has a small, smooth, shallow depression — like a minor dent. Another has a fine crack running along it. A third has surface discolouration but no physical damage. Walk through how you would assess each finding and what your next step would be for each.",
    context: 'Each finding is different. Consider what each one might indicate and whether they all warrant the same response.',
    placeholder: 'Describe how you would assess each finding and what you would do next…',
    indicators: [
      { id: 'treats_each_independently', label: 'Evaluates each finding separately rather than grouping them', competency: 'attention_to_detail', positive: true },
      { id: 'crack_as_most_serious', label: 'Flags the crack as requiring immediate escalation', competency: 'safety_mindset', positive: true },
      { id: 'seeks_reference_for_dent', label: 'Refers to a manual or standard for the dent rather than deciding from memory', competency: 'procedural_compliance', positive: true },
      { id: 'documents_all_three', label: 'Records all three findings, not just the most serious one', competency: 'attention_to_detail', positive: true },
      { id: 'dismisses_discolouration', label: 'Accepts discolouration as cosmetic without checking for heat or chemical damage', competency: 'mechanical_reasoning', positive: false },
    ],
  },
  {
    id: 's4',
    label: 'Safety Walk Before Work',
    question: "Before starting a maintenance task on a large engine, you are doing your pre-work safety walk. You notice: a small fuel stain on the floor near the engine, a ventilation fan that is not running, and a tool left on top of the engine from a previous shift. You have a time-sensitive task to complete. Walk through how you handle this situation before you begin.",
    context: 'Think about what hazards are present and which ones are most urgent. Consider whether any of them interact with each other.',
    placeholder: 'Describe what you do before starting the task and in what order…',
    indicators: [
      { id: 'does_not_start_with_hazards', label: 'Does not begin the task until hazards are addressed', competency: 'safety_mindset', positive: true },
      { id: 'fuel_stain_first', label: 'Identifies the fuel stain as the most immediate hazard', competency: 'attention_to_detail', positive: true },
      { id: 'ventilation_before_work', label: 'Restores ventilation before starting, especially given the fuel presence', competency: 'safety_mindset', positive: true },
      { id: 'removes_foreign_object', label: 'Removes or logs the tool left on the engine', competency: 'attention_to_detail', positive: true },
      { id: 'starts_despite_hazards', label: 'Begins the task with hazards present, citing time pressure', competency: 'safety_mindset', positive: false },
    ],
  },
];

const REFLECTION_QUESTIONS: ReasoningQuestion[] = [
  {
    id: 'pattern',
    label: 'Pattern Recognition',
    prompt: 'Looking at the scenarios you just worked through, was there a moment where something felt more natural than you expected — where you found yourself reasoning through it without struggling? What do you think that tells you?',
    placeholder: 'Reflect on where you felt most grounded in the scenarios…',
    minLength: 60,
  },
  {
    id: 'uncertainty',
    label: 'Working with Incomplete Information',
    prompt: 'In several of these scenarios, you didn\'t have all the information you would want before making a decision. How did you handle that? What\'s your instinct when the picture isn\'t complete?',
    placeholder: 'Describe how you approach decisions when information is limited…',
    minLength: 60,
  },
  {
    id: 'transfer',
    label: 'Transferable Experience',
    prompt: 'Did any of these situations remind you of something from a job, a project, or a course you\'ve been part of — even if it had nothing to do with aircraft engines? If so, what was the connection you noticed?',
    placeholder: 'Describe any experience this reminded you of and what the connection was…',
    minLength: 50,
  },
];

// ── AI classification ─────────────────────────────────────────────────────────
async function classifyResponse(
  scenarioContext: string,
  question: string,
  response: string,
  indicators: { id: string; label: string }[],
  chatEndpoint: string,
  token: string | null,
): Promise<string[]> {
  try {
    const list = indicators.map(i => `- ${i.id}: ${i.label}`).join('\n');
    const prompt = `You are an aviation competency evidence classifier for a structured scenario assessment.

SCENARIO CONTEXT: ${scenarioContext}
QUESTION: "${question}"
PARTICIPANT RESPONSE: "${response}"

BEHAVIOURAL INDICATORS TO CHECK:
${list}

Determine which indicators are evidenced in the participant's response. Be generous — partial or implicit evidence counts. Focus on meaning and intent.

Reply with ONLY a JSON object: { "detected": ["indicator_id_1", "indicator_id_2"] }`;

    const res = await fetch(chatEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        systemPrompt: prompt,
        messages: [{ role: 'user', content: 'Classify this response.' }],
      }),
    });
    if (!res.ok) return [];
    const data = await res.json() as { reply?: string };
    if (!data.reply) return [];
    const match = data.reply.match(/\{[\s\S]*\}/);
    if (!match) return [];
    const parsed = JSON.parse(match[0]) as { detected?: string[] };
    return parsed.detected ?? [];
  } catch {
    return [];
  }
}

function indicatorsToDeltas(
  detected: string[],
  indicators: { id: string; competency: string; positive: boolean }[],
): Record<string, number> {
  const scores: Record<string, { sum: number; count: number }> = {};
  for (const ind of indicators) {
    const key = ind.competency;
    if (!scores[key]) scores[key] = { sum: 0, count: 0 };
    const delta = ind.positive
      ? (detected.includes(ind.id) ? 0.8 : 0.0)
      : (detected.includes(ind.id) ? -0.3 : 0.0);
    if (delta !== 0) { scores[key].sum += delta; scores[key].count += 1; }
  }
  const result: Record<string, number> = {};
  for (const [key, data] of Object.entries(scores)) {
    result[key] = data.count > 0 ? data.sum / data.count : 0;
  }
  return result;
}

// ── Sub-components ─────────────────────────────────────────────────────────────
function ScenarioHeader({ num, total, label }: { num: number; total: number; label: string }) {
  return (
    <div style={{
      background: C.panel, borderBottom: `1px solid ${C.border}`,
      padding: '7px 14px', display: 'flex', alignItems: 'center', gap: 10,
    }}>
      <span style={{ color: C.amberXL, fontSize: 9, fontWeight: 700, fontFamily: 'monospace', letterSpacing: 1.5 }}>
        ACIA
      </span>
      <div style={{ width: 1, height: 10, background: C.border }} />
      <span style={{ color: C.amberL, fontSize: 9, fontFamily: 'monospace', letterSpacing: 1 }}>
        MISSION 10
      </span>
      <div style={{ width: 1, height: 10, background: C.border }} />
      <span style={{ color: C.dim, fontSize: 9, fontFamily: 'monospace' }}>
        {String(num).padStart(2, '0')}/{String(total).padStart(2, '0')} {label.toUpperCase()}
      </span>
      <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{
          display: 'inline-block', width: 6, height: 6, borderRadius: '50%',
          background: C.amberL, boxShadow: `0 0 5px ${C.amberL}`,
        }} />
        <span style={{ color: C.amberL, fontSize: 8, fontFamily: 'monospace', letterSpacing: 1 }}>
          ENGINE SYSTEMS ACTIVE
        </span>
      </div>
    </div>
  );
}

function ScenarioBrief({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      background: 'rgba(13,20,32,0.95)', border: `1px solid ${C.borderL}`,
      borderRadius: 8, padding: '12px 14px', marginBottom: 12,
    }}>
      <div style={{ color: C.amberL, fontSize: 9, fontFamily: 'monospace', letterSpacing: 1.5, marginBottom: 6 }}>
        SCENARIO BRIEF
      </div>
      {children}
    </div>
  );
}

function TextInput({ question, context, placeholder, onSubmit }: {
  question: string;
  context: string;
  placeholder: string;
  onSubmit: (text: string) => Promise<void>;
}) {
  const [text, setText] = useState('');
  const [tooShort, setTooShort] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    if (text.trim().length < 30) { setTooShort(true); return; }
    setTooShort(false);
    setSubmitting(true);
    try { await onSubmit(text.trim()); } finally { setSubmitting(false); }
  }

  if (submitting) return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '20px 0', color: C.amberL, fontSize: 12, fontFamily: 'monospace' }}>
      <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: C.amberL }} />
      PROCESSING RESPONSE…
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{
        background: 'rgba(120,53,15,0.08)', border: `1px solid rgba(217,119,6,0.2)`,
        borderRadius: 8, padding: '12px 14px',
      }}>
        <div style={{ color: C.amberL, fontSize: 9, fontFamily: 'monospace', letterSpacing: 1.5, marginBottom: 8 }}>
          SCENARIO
        </div>
        <p style={{ color: C.text, fontSize: 13, lineHeight: 1.7, margin: 0 }}>{question}</p>
      </div>

      <div style={{ color: C.dimM, fontSize: 12, lineHeight: 1.5 }}>{context}</div>

      <textarea
        value={text}
        onChange={e => setText(e.target.value)}
        rows={4}
        placeholder={placeholder}
        style={{
          background: C.panel, border: `1px solid ${C.border}`,
          borderRadius: 8, color: C.text, padding: '10px 12px',
          fontSize: 13, resize: 'vertical', outline: 'none', fontFamily: 'inherit', lineHeight: 1.6,
        }}
      />

      {tooShort && (
        <div style={{ color: C.amberL, fontSize: 11, fontFamily: 'monospace' }}>
          ADD MORE DETAIL BEFORE SUBMITTING
        </div>
      )}

      <button
        onClick={handleSubmit}
        style={{
          background: text.trim().length < 30
            ? C.card
            : `linear-gradient(135deg, ${C.action}, ${C.actionH})`,
          color: text.trim().length < 30 ? C.dim : '#fff',
          border: `1px solid ${text.trim().length < 30 ? C.border : C.action}`,
          borderRadius: 8, padding: '11px 16px',
          fontWeight: 700, fontSize: 13, letterSpacing: 0.5,
          cursor: text.trim().length < 30 ? 'not-allowed' : 'pointer',
          touchAction: 'manipulation', fontFamily: 'monospace',
        }}
      >
        SUBMIT RESPONSE
      </button>
    </div>
  );
}

function FeedbackCard({ onNext, nextLabel = 'CONTINUE' }: { onNext: () => void; nextLabel?: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{
        background: 'rgba(22,163,74,0.07)', border: `1px solid rgba(22,163,74,0.2)`,
        borderRadius: 8, padding: '12px 14px',
        color: C.dimM, fontSize: 13, lineHeight: 1.6,
      }}>
        Response recorded. Moving to the next scenario.
      </div>
      <button onClick={onNext} style={{
        background: `linear-gradient(135deg, ${C.action}, ${C.actionH})`,
        color: '#fff', border: 'none', borderRadius: 8, padding: '12px 16px',
        fontWeight: 700, fontSize: 12, cursor: 'pointer', touchAction: 'manipulation',
        fontFamily: 'monospace', letterSpacing: 1,
      }}>
        {nextLabel}
      </button>
    </div>
  );
}

// ── Welcome screen ────────────────────────────────────────────────────────────
function WelcomeScreen({ onEnter }: { onEnter: () => void }) {
  return (
    <div style={{ position: 'relative', minHeight: 480, overflow: 'hidden' }}>
      <img
        src="/images/engine-cutaway.webp"
        alt=""
        aria-hidden
        style={{
          position: 'absolute', inset: 0, width: '100%', height: '100%',
          objectFit: 'cover', objectPosition: 'center',
        }}
      />
      <div style={{
        position: 'absolute', inset: 0,
        background: 'linear-gradient(to bottom, rgba(8,12,20,0.5) 0%, rgba(8,12,20,0.75) 45%, rgba(8,12,20,0.98) 100%)',
      }} />
      <div style={{
        position: 'relative', zIndex: 1,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end',
        minHeight: 480, padding: '32px 24px 36px', gap: 18, textAlign: 'center',
      }}>
        <div style={{
          background: 'rgba(120,53,15,0.2)', border: '1px solid rgba(217,119,6,0.4)',
          borderRadius: 6, padding: '4px 14px',
          color: C.amberXL, fontSize: 9, fontFamily: 'monospace', letterSpacing: 2.5, fontWeight: 700,
        }}>
          ACIA — MISSION 10 — ENGINE SYSTEMS
        </div>

        <div>
          <h1 style={{ color: '#fff', fontSize: 26, fontWeight: 700, margin: '0 0 6px', lineHeight: 1.2, textShadow: '0 2px 16px rgba(0,0,0,0.9)' }}>
            Engine & Gas Turbine Systems Intelligence
          </h1>
          <p style={{ color: C.amberL, fontSize: 13, margin: 0, fontStyle: 'italic', letterSpacing: 0.5 }}>
            Reason. Inspect. Assess. Adapt.
          </p>
        </div>

        <div style={{
          background: 'rgba(8,12,20,0.88)', border: `1px solid rgba(26,42,64,0.95)`,
          borderRadius: 10, padding: '16px 20px', maxWidth: 440,
          display: 'flex', flexDirection: 'column', gap: 10,
          backdropFilter: 'blur(8px)',
        }}>
          <div style={{ color: C.amberL, fontSize: 10, fontWeight: 700, letterSpacing: 1.2, fontFamily: 'monospace' }}>
            ACIA™ — YOUR CAREER INTELLIGENCE ADVISOR
          </div>
          <p style={{ color: '#f1f5f9', fontSize: 14, lineHeight: 1.7, margin: 0, fontWeight: 500 }}>
            Welcome to Mission 10.
          </p>
          <p style={{ color: '#cbd5e1', fontSize: 14, lineHeight: 1.7, margin: 0 }}>
            Aircraft engine and gas turbine maintenance involves precise reasoning, rigorous inspection, and careful decision-making. In this mission you will work through realistic scenarios drawn from the engine and gas turbine workforce environment.
          </p>
          <p style={{ color: '#cbd5e1', fontSize: 14, lineHeight: 1.7, margin: 0 }}>
            No specialized engine knowledge is required. These scenarios are designed to surface your reasoning, safety orientation, and approach to technical work — not to test memorized facts.
          </p>
        </div>

        <button
          onClick={onEnter}
          style={{
            background: `linear-gradient(135deg, ${C.action}, ${C.actionH})`,
            color: '#fff', border: 'none', borderRadius: 10, padding: '14px 32px',
            fontWeight: 700, fontSize: 14, cursor: 'pointer', touchAction: 'manipulation',
            letterSpacing: 0.5, fontFamily: 'monospace',
            boxShadow: `0 4px 20px rgba(120,53,15,0.4)`,
          }}
        >
          ENTER ENGINE SYSTEMS FACILITY
        </button>
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
type Phase = 'welcome' | 'scenario' | 'feedback' | 'reflection' | 'done';

interface EngineIntelligenceProps {
  isRpas: boolean;
  onComplete: (evidence: EvidenceItem[]) => void;
}

export function EngineIntelligence({ onComplete }: EngineIntelligenceProps) {
  const [phase, setPhase] = useState<Phase>('welcome');
  const [scenarioIndex, setScenarioIndex] = useState(0);
  const accumulatedEvidence = useRef<Omit<EvidenceItem, 'mission'>[]>([]);

  const currentScenario = SCENARIOS[scenarioIndex];

  async function handleScenarioSubmit(text: string) {
    const token = localStorage.getItem('aacp_access_token');
    const detected = await classifyResponse(
      currentScenario.label,
      currentScenario.question,
      text,
      currentScenario.indicators,
      '/acia/chat',
      token,
    );
    const deltas = indicatorsToDeltas(detected, currentScenario.indicators);
    for (const [key, delta] of Object.entries(deltas)) {
      if (delta !== 0) {
        accumulatedEvidence.current.push({ key: key as EvidenceItem['key'], delta: Math.min(0.80, delta) });
      }
    }
    setPhase('feedback');
  }

  function handleFeedbackNext() {
    const nextIndex = scenarioIndex + 1;
    if (nextIndex < SCENARIOS.length) {
      setScenarioIndex(nextIndex);
      setPhase('scenario');
    } else {
      setPhase('reflection');
    }
  }

  function handleReflectionComplete(_responses: ReasoningResponses) {
    const combined: EvidenceItem[] = accumulatedEvidence.current.map(e => ({ ...e, mission: 'm10' as const }));
    onComplete(combined);
  }

  if (phase === 'welcome') {
    return <WelcomeScreen onEnter={() => setPhase('scenario')} />;
  }

  if (phase === 'reflection') {
    return (
      <div style={{ background: C.bg }}>
        <ScenarioHeader num={SCENARIOS.length + 1} total={SCENARIOS.length + 1} label="Reflection" />
        <div style={{ padding: 16 }}>
          <MissionReasoningResponse
            storageKey="acia_m10_reasoning"
            questions={REFLECTION_QUESTIONS}
            onComplete={handleReflectionComplete}
          />
        </div>
      </div>
    );
  }

  return (
    <div style={{ background: C.bg }}>
      <ScenarioHeader
        num={scenarioIndex + 1}
        total={SCENARIOS.length}
        label={currentScenario.label}
      />
      <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {scenarioIndex === 0 && (
          <TermGlossary entries={[
            { term: 'Gas turbine engine', def: 'The type of engine used in most commercial and military aircraft. It burns fuel to spin a turbine, which powers the compressor and generates thrust. Also called a jet engine or turbofan.' },
            { term: 'Engine run-up', def: 'A ground test where the engine is run at various power settings after maintenance to verify correct operation before returning the aircraft to service.' },
            { term: 'Borescope inspection', def: 'A visual inspection inside the engine using a small flexible camera (borescope) inserted through access ports. Used to check internal components for damage without fully disassembling the engine.' },
            { term: 'Hot section', def: 'The part of the gas turbine engine that operates at the highest temperatures — includes the combustion chamber, turbine blades and nozzle. Subject to the most wear and strictest inspection limits.' },
            { term: 'Torque check', def: 'Verifying that fasteners (bolts, nuts) are tightened to the correct specification using a calibrated torque wrench. Essential to prevent loosening under vibration.' },
          ]} />
        )}
        <ScenarioBrief>
          <p style={{ color: C.dimM, fontSize: 12, lineHeight: 1.6, margin: 0 }}>
            Scenario {scenarioIndex + 1} of {SCENARIOS.length} — Engine & Gas Turbine Systems facility. Read the situation carefully and respond in your own words.
          </p>
        </ScenarioBrief>

        {phase === 'scenario' && (
          <>
            {SCENARIO_IMAGES[currentScenario.id] && (
              <div style={{ borderRadius: 8, overflow: 'hidden', marginBottom: 4 }}>
                <img
                  src={SCENARIO_IMAGES[currentScenario.id]}
                  alt=""
                  aria-hidden
                  style={{ width: '100%', height: 160, objectFit: 'cover', objectPosition: 'center', display: 'block' }}
                />
              </div>
            )}
            <TextInput
              question={currentScenario.question}
              context={currentScenario.context}
              placeholder={currentScenario.placeholder}
              onSubmit={handleScenarioSubmit}
            />
          </>
        )}

        {phase === 'feedback' && (
          <FeedbackCard
            onNext={handleFeedbackNext}
            nextLabel={scenarioIndex + 1 < SCENARIOS.length ? 'NEXT SCENARIO' : 'PROCEED TO REFLECTION'}
          />
        )}
      </div>
    </div>
  );
}

export default EngineIntelligence;
