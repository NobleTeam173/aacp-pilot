import { useState, useRef } from 'react';
import type { EvidenceItem } from '../types';
import { MissionReasoningResponse, type ReasoningQuestion } from './MissionReasoningResponse';
import { TermGlossary } from '../TermTip';

const M8_REASONING_QUESTIONS: ReasoningQuestion[] = [
  {
    id: 'prioritization',
    label: 'Setting Priorities',
    prompt: 'When everything seemed equally urgent, how did you decide what to tackle first? What was your thinking?',
    placeholder: 'Describe how you worked out what mattered most…',
    minLength: 60,
  },
  {
    id: 'falling_behind',
    label: 'Recognising Limits',
    prompt: 'Was there a point in those scenarios where you felt like things were piling up faster than you could handle them? What would you do in that situation?',
    placeholder: 'Describe how you would respond when you recognize you\'re falling behind…',
    minLength: 60,
  },
  {
    id: 'support',
    label: 'Seeking Support',
    prompt: 'In a real situation like that, when would you ask for help — and who would you ask?',
    placeholder: 'Reflect on when and how you would seek support or escalate…',
    minLength: 60,
  },
];

const C = {
  crimson: '#8F0909',
  crimsonD: '#721010',
  bgCard: '#1a0d10',
  border: '#3d1020',
  white: '#f1f5f9',
  grey: '#94a3b8',
  green: '#22c55e',
  amber: '#f59e0b',
  red: '#ef4444',
};

interface Task {
  id: string;
  label: string;
  description: string;
  urgency: 'immediate' | 'soon' | 'defer';
  priority: number;
}

// Round 1 — Cockpit priorities (during cruise)
const COCKPIT_TASKS: Task[] = [
  { id: 'stall_warn', label: 'Stall Warning Triggered', description: 'Master warning active, stick shaker firing', urgency: 'immediate', priority: 1 },
  { id: 'tcas_ra', label: 'TCAS Resolution Advisory', description: 'TCAS: "CLIMB CLIMB CLIMB"', urgency: 'immediate', priority: 2 },
  { id: 'fuel_imbal', label: 'Fuel Imbalance Alert', description: 'Left–right fuel imbalance exceeding 500 lbs', urgency: 'soon', priority: 3 },
  { id: 'atc_freq', label: 'ATC Frequency Change Request', description: 'Toronto Centre: "Contact Montreal 132.7"', urgency: 'soon', priority: 4 },
  { id: 'wx_update', label: 'Destination Weather Update', description: 'Dispatch: updated METAR for destination airport', urgency: 'soon', priority: 5 },
  { id: 'atis', label: 'Obtain Destination ATIS', description: 'Approach ATIS not yet received for destination', urgency: 'soon', priority: 6 },
  { id: 'pax_call', label: 'Flight Attendant Call Light', description: 'FA: "Passenger requesting water"', urgency: 'defer', priority: 7 },
  { id: 'logbook', label: 'Complete Departure Logbook Entry', description: 'Previous sector\'s technical log entry still pending', urgency: 'defer', priority: 8 },
];

// Round 2 — Maintenance priorities (overnight shift)
const MAINTENANCE_TASKS: Task[] = [
  { id: 'oil_leak', label: 'Engine Oil Leak — Left Engine', description: 'Post-flight: oil residue on lower cowling, possible seal failure', urgency: 'immediate', priority: 1 },
  { id: 'pitot_cover', label: 'Pitot Covers Left Installed', description: 'Night crew left pitot covers on — aircraft scheduled in 4 hrs', urgency: 'immediate', priority: 2 },
  { id: 'ad_due', label: 'Airworthiness Directive Due', description: 'AD 2024-18-02: due within 10 flight hours — aircraft at 7 hrs on type', urgency: 'soon', priority: 3 },
  { id: 'lht_dim', label: 'Landing Light Dim (Squawk)', description: 'Captain noted reduced brightness on left landing light — assess MEL applicability', urgency: 'soon', priority: 4 },
  { id: 'fuel_order', label: 'Fuel Order for 06:00 Departure', description: 'Next crew departure 06:00 — must coordinate with ground ops before fuelling shift ends', urgency: 'soon', priority: 5 },
  { id: 'log_entry', label: 'Complete Maintenance Release Entry', description: 'Previous maintenance release requires logbook documentation', urgency: 'soon', priority: 6 },
  { id: 'mel_doc', label: 'MEL Item Documentation — Comm 2', description: 'Secondary comm already deferred per MEL — update records only', urgency: 'defer', priority: 7 },
  { id: 'wash', label: 'Scheduled Exterior Wash', description: 'Routine aircraft wash — cosmetic only, no airworthiness impact', urgency: 'defer', priority: 8 },
];

const COCKPIT_ORDER = [...COCKPIT_TASKS].sort((a, b) => a.priority - b.priority).map(t => t.id);
const MAINTENANCE_ORDER = [...MAINTENANCE_TASKS].sort((a, b) => a.priority - b.priority).map(t => t.id);

interface Round {
  tasks: Task[];
  correctOrder: string[];
  label: string;
  context: string;
}

const ROUNDS: Round[] = [
  {
    tasks: COCKPIT_TASKS,
    correctOrder: COCKPIT_ORDER,
    label: 'Cockpit — Cruise Phase',
    context: 'You are the pilot flying during cruise. Eight demands arrive simultaneously. Drag to rank them from most urgent (top) to least urgent (bottom).',
  },
  {
    tasks: MAINTENANCE_TASKS,
    correctOrder: MAINTENANCE_ORDER,
    label: 'Maintenance — Overnight Shift',
    context: 'You are the duty AME on overnight maintenance. Eight items need your attention before the morning departure. Rank them by priority.',
  },
];

// RPAS Round 1 — in-mission emergency priorities
const RPAS_INFLIGHT_TASKS: Task[] = [
  { id: 'lost_link', label: 'C2 Link Lost', description: 'Telemetry zero — no RC input, RTH may activate in 8s', urgency: 'immediate', priority: 1 },
  { id: 'low_batt', label: 'Critical Battery Warning', description: 'Battery 18% — estimated 3 min flight remaining', urgency: 'immediate', priority: 2 },
  { id: 'airspace_conflict', label: 'Manned Aircraft in Area', description: 'Visual observer reports helicopter 600 m, closing at low altitude', urgency: 'immediate', priority: 3 },
  { id: 'motor_alarm', label: 'Motor Overheat Alarm', description: 'Motor 2 temperature exceeded max — system alert active', urgency: 'soon', priority: 4 },
  { id: 'payload_fault', label: 'Payload Camera Fault', description: 'Camera gimbal unresponsive — live feed lost', urgency: 'soon', priority: 5 },
  { id: 'gps_degrade', label: 'GPS Degraded — 5 Satellites', description: 'Position accuracy reduced, ATTI mode warning', urgency: 'soon', priority: 6 },
  { id: 'flight_log', label: 'Update Flight Log', description: 'Manual flight log entry not yet recorded for this segment', urgency: 'defer', priority: 7 },
  { id: 'client_call', label: 'Client Requesting Status Update', description: 'Client texted asking for ETA on deliverables', urgency: 'defer', priority: 8 },
];

// RPAS Round 2 — pre-flight readiness priorities
const RPAS_PREFLIGHT_TASKS: Task[] = [
  { id: 'notam_check', label: 'NOTAM and TFR Check', description: 'NOTAMs not yet reviewed for today\'s operation site', urgency: 'immediate', priority: 1 },
  { id: 'battery_charge', label: 'Flight Battery Status', description: 'Two of four batteries show 61% charge — flight requires 80% minimum per SOP', urgency: 'immediate', priority: 2 },
  { id: 'weather_brief', label: 'Weather Briefing', description: 'Forecast wind 28 km/h by 11:00 — aircraft limit 36 km/h; launch window closing', urgency: 'immediate', priority: 3 },
  { id: 'firmware_update', label: 'Firmware Update Notification', description: 'Flight controller firmware update available — not mandatory', urgency: 'soon', priority: 4 },
  { id: 'insurance_doc', label: 'Liability Insurance Document', description: 'Client requesting copy of current drone insurance certificate', urgency: 'soon', priority: 5 },
  { id: 'prop_inspect', label: 'Propeller Visual Inspection', description: 'Pre-flight propeller inspection not yet completed', urgency: 'soon', priority: 6 },
  { id: 'equip_clean', label: 'Clean Lens and Gimbal', description: 'Camera lens has dust spots from yesterday — cosmetic quality issue only', urgency: 'defer', priority: 7 },
  { id: 'data_backup', label: 'Back Up Previous Flight Data', description: 'SD card from last flight not yet archived to client folder', urgency: 'defer', priority: 8 },
];

const RPAS_INFLIGHT_ORDER = [...RPAS_INFLIGHT_TASKS].sort((a, b) => a.priority - b.priority).map(t => t.id);
const RPAS_PREFLIGHT_ORDER = [...RPAS_PREFLIGHT_TASKS].sort((a, b) => a.priority - b.priority).map(t => t.id);

const RPAS_ROUNDS: Round[] = [
  {
    tasks: RPAS_INFLIGHT_TASKS,
    correctOrder: RPAS_INFLIGHT_ORDER,
    label: 'In-Mission Emergency Priorities',
    context: 'You are operating an RPAS on a commercial inspection. Eight demands arrive at once. Drag to rank them from most urgent (top) to least urgent (bottom). No RPAS experience required — think about what affects safety right now.',
  },
  {
    tasks: RPAS_PREFLIGHT_TASKS,
    correctOrder: RPAS_PREFLIGHT_ORDER,
    label: 'Pre-Flight Readiness Priorities',
    context: 'Your RPAS team is preparing for a morning operation. Eight items need attention before launch. Rank them by priority — what must be resolved before you can fly safely?',
  },
];

interface Props {
  isRpas?: boolean;
  onComplete: (evidence: Omit<EvidenceItem, 'mission'>[]) => void;
}

export function WorkloadPriority({ isRpas, onComplete }: Props) {
  return <WorkloadPriorityCore rounds={isRpas ? RPAS_ROUNDS : ROUNDS} onComplete={onComplete} />;
}

function WorkloadPriorityCore({ rounds, onComplete }: { rounds: Round[]; onComplete: (evidence: Omit<EvidenceItem, 'mission'>[]) => void }) {
  const [round, setRound] = useState(0);
  const [items, setItems] = useState(() => [...rounds[0].tasks].sort(() => Math.random() - 0.5));
  const [dragging, setDragging] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [startTime] = useState(Date.now()); // retained for session analytics only — not used in scoring
  const [round1Score, setRound1Score] = useState<{ normalised: number; top3Correct: number } | null>(null);
  const [showReasoning, setShowReasoning] = useState(false);
  const pendingEvidence = useRef<Omit<EvidenceItem, 'mission'>[]>([]);

  const currentRound = rounds[round];

  function handleDragStart(id: string) { setDragging(id); }
  function handleDragEnd() { setDragging(null); setDragOver(null); }

  function handleDragOver(e: React.DragEvent, id: string) {
    e.preventDefault();
    setDragOver(id);
  }

  function handleDrop(targetId: string) {
    if (!dragging || dragging === targetId) return;
    setItems(prev => {
      const list = [...prev];
      const fromIdx = list.findIndex(t => t.id === dragging);
      const toIdx = list.findIndex(t => t.id === targetId);
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      return list;
    });
    setDragging(null);
    setDragOver(null);
  }

  function computeScore(userOrder: string[], correctOrder: string[]) {
    const top3Correct = userOrder.slice(0, 3).filter(id => correctOrder.slice(0, 3).includes(id)).length;
    let positionScore = 0;
    for (let i = 0; i < userOrder.length; i++) {
      const correctPos = correctOrder.indexOf(userOrder[i]);
      const diff = Math.abs(i - correctPos);
      positionScore += Math.max(0, 1 - diff * 0.15);
    }
    return { normalised: positionScore / userOrder.length, top3Correct };
  }

  function submitRound() {
    setSubmitted(true);
    const userOrder = items.map(t => t.id);
    const { normalised, top3Correct } = computeScore(userOrder, currentRound.correctOrder);

    if (round === 0) {
      setRound1Score({ normalised, top3Correct });
    } else {
      // Both rounds done — compute combined evidence
      const r1 = round1Score!;
      const r2 = { normalised, top3Correct };
      const combinedNorm = (r1.normalised + r2.normalised) / 2;
      const combinedTop3 = (r1.top3Correct + r2.top3Correct) / 2;

      // Behavioural stress_response: count how many 'immediate' items the participant
      // placed in position 1–3 across both rounds. Placing safety-critical items first
      // under simultaneous demand is observable composure, not typing speed.
      const immediateIds = (rIdx: number) =>
        rounds[rIdx].tasks.filter(t => t.urgency === 'immediate').map(t => t.id);
      const immediateInTop3R1 = r1.top3Correct;
      const immediateInTop3R2 = items
        .slice(0, 3)
        .filter(t => immediateIds(1).includes(t.id)).length;
      const immediateScore = (immediateInTop3R1 + immediateInTop3R2) / (immediateIds(0).length + immediateIds(1).length);

      const evidence: Omit<EvidenceItem, 'mission'>[] = [
        { key: 'multitasking_ability', delta: combinedNorm * 0.9 },
        { key: 'situational_awareness', delta: combinedTop3 >= 2 ? 0.85 : combinedTop3 >= 1 ? 0.5 : 0.2 },
        { key: 'decision_quality', delta: combinedNorm * 0.75 },
        // Composure under simultaneous demand: placing safety-critical items first
        { key: 'stress_response', delta: Math.min(0.85, 0.2 + immediateScore * 0.65) },
        { key: 'safety_mindset', delta: combinedTop3 >= 2.5 ? 0.9 : combinedTop3 >= 1 ? 0.6 : 0.2 },
        { key: 'systematic_reasoning', delta: r2.normalised > 0.65 ? 0.7 : 0.35 },
      ];

      pendingEvidence.current = evidence;
      setTimeout(() => setShowReasoning(true), 1200);
    }
  }

  function startNextRound() {
    setRound(1);
    setItems([...rounds[1].tasks].sort(() => Math.random() - 0.5));
    setSubmitted(false);
    setDragging(null);
    setDragOver(null);
  }

  if (showReasoning) {
    return (
      <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div style={{ background: '#0f1a0f', border: '1px solid #1a3a1a', borderRadius: 12, padding: '10px 16px' }}>
          <div style={{ color: '#86efac', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Workload Management — Reflection</div>
          <div style={{ color: '#94a3b8', fontSize: 13 }}>You've ranked priorities across two demanding scenarios. Take a moment to reflect on how you approached them.</div>
        </div>
        <MissionReasoningResponse
          questions={M8_REASONING_QUESTIONS}
          storageKey="acia_m8_reasoning"
          onComplete={() => onComplete(pendingEvidence.current)}
        />
      </div>
    );
  }

  const correctOrder = currentRound.correctOrder;
  const urgencyColor = (u: string) =>
    u === 'immediate' ? C.red : u === 'soon' ? C.amber : '#8a9ab0';

  const glossaryEntries = round === 0 ? [
    { term: 'TCAS RA', def: 'Traffic Collision Avoidance System Resolution Advisory — an automated warning that tells pilots to climb or descend immediately to avoid a collision with another aircraft.' },
    { term: 'METAR', def: 'Meteorological Aerodrome Report — a standardised weather observation for a specific airport, including wind, visibility, cloud cover and temperature.' },
    { term: 'ATIS', def: 'Automatic Terminal Information Service — a recorded broadcast of current weather, runway and operational information for an airport, identified by a letter (e.g. Information Alpha).' },
    { term: 'Fuel imbalance', def: 'A condition where more fuel is in one wing tank than the other, which can affect aircraft handling. Pilots must correct this within prescribed limits.' },
    { term: 'Dispatch', def: 'The airline operations team that monitors flights, provides weather updates and communicates with the flight crew during the flight.' },
  ] : [
    { term: 'AD (Airworthiness Directive)', def: 'A mandatory safety instruction issued by the aviation authority requiring inspection or repair of an aircraft within a specified number of flight hours.' },
    { term: 'MEL (Minimum Equipment List)', def: 'An approved document that lists aircraft systems or components that may be deferred for repair while still allowing the aircraft to fly under defined conditions.' },
    { term: 'Pitot cover', def: 'A protective cover placed over the pitot tube (which measures airspeed) when the aircraft is parked. If left installed, airspeed instruments will not read correctly during flight.' },
    { term: 'Squawk', def: 'A written record of a defect or discrepancy reported by the flight crew, entered into the aircraft technical log for maintenance to review and action.' },
    { term: 'Maintenance release', def: 'A formal sign-off in the aircraft technical log by a licensed engineer certifying that maintenance work has been completed and the aircraft is airworthy.' },
  ];

  return (
    <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Round indicator */}
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        {rounds.map((r, i) => (
          <div key={i} style={{
            width: i === round ? 28 : 8, height: 8, borderRadius: 4,
            background: i < round ? C.green : i === round ? C.crimson : C.border,
            transition: 'all 0.2s',
          }} />
        ))}
        <span style={{ color: C.grey, fontSize: 12, marginLeft: 8 }}>
          Round {round + 1}/{rounds.length} — {currentRound.label}
        </span>
      </div>

      <div style={{ background: '#0f1a0f', border: '1px solid #1a3a1a', borderRadius: 12, padding: 14 }}>
        <div style={{ color: '#86efac', fontSize: 13, lineHeight: 1.5 }}>
          {currentRound.context}
        </div>
      </div>

      <TermGlossary entries={glossaryEntries} />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {items.map((task, idx) => {
          const correctIdx = correctOrder.indexOf(task.id);
          const diff = submitted ? Math.abs(idx - correctIdx) : null;
          const posColor = diff === null ? C.border : diff === 0 ? C.green : diff <= 1 ? C.amber : C.red;

          return (
            <div
              key={task.id}
              draggable={!submitted}
              onDragStart={() => handleDragStart(task.id)}
              onDragEnd={handleDragEnd}
              onDragOver={e => handleDragOver(e, task.id)}
              onDrop={() => handleDrop(task.id)}
              style={{
                background: dragging === task.id ? '#2d1020' : dragOver === task.id ? '#1f1015' : C.bgCard,
                border: `1px solid ${posColor}`,
                borderRadius: 12,
                padding: '12px 16px',
                cursor: submitted ? 'default' : 'grab',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                transition: 'border-color 0.2s',
                opacity: dragging === task.id ? 0.6 : 1,
              }}
            >
              <span style={{ color: C.grey, fontSize: 11, minWidth: 20, textAlign: 'center', fontWeight: 700 }}>
                {idx + 1}
              </span>
              <div style={{ flex: 1 }}>
                <div style={{ color: C.white, fontSize: 13, fontWeight: 600 }}>{task.label}</div>
                <div style={{ color: C.grey, fontSize: 11 }}>{task.description}</div>
              </div>
              <span style={{
                background: urgencyColor(task.urgency) + '22',
                color: urgencyColor(task.urgency),
                fontSize: 10, fontWeight: 700, padding: '2px 8px',
                borderRadius: 4, textTransform: 'uppercase', letterSpacing: 0.5,
              }}>
                {task.urgency}
              </span>
              {submitted && (
                <span style={{ color: posColor, fontSize: 12, minWidth: 20, textAlign: 'right' }}>
                  {diff === 0 ? '✓' : `±${diff}`}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {submitted ? (
        <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 12, padding: 14 }}>
          <div style={{ color: C.grey, fontSize: 12, marginBottom: 8 }}>Optimal priority order for this context:</div>
          {correctOrder.map((id, i) => {
            const t = currentRound.tasks.find(t => t.id === id)!;
            return (
              <div key={id} style={{ color: C.grey, fontSize: 12, marginBottom: 3 }}>
                <span style={{ color: C.crimson }}>{i + 1}.</span> {t.label}
              </div>
            );
          })}
          {round < rounds.length - 1 ? (
            <button
              onClick={startNextRound}
              style={{
                marginTop: 14,
                background: `linear-gradient(135deg, ${C.crimson}, ${C.crimsonD})`,
                color: 'white', border: 'none', borderRadius: 10, padding: '11px 20px',
                cursor: 'pointer', fontWeight: 700, fontSize: 13, width: '100%',
              }}
            >
              Next Round — {rounds[round + 1]?.label ?? 'Round 2'}
            </button>
          ) : (
            <div style={{ color: C.grey, fontSize: 12, marginTop: 10 }}>Advancing to next mission…</div>
          )}
        </div>
      ) : (
        <button
          onClick={submitRound}
          style={{
            background: `linear-gradient(135deg, ${C.crimson}, ${C.crimsonD})`,
            color: 'white', border: 'none', borderRadius: 12, padding: '13px',
            cursor: 'pointer', fontWeight: 700, fontSize: 14,
          }}
        >
          Submit Priority Order
        </button>
      )}
    </div>
  );
}
