// ── ACIA Competency Dimensions (13) ─────────────────────────────────────────
export type CompetencyKey =
  | 'SR'   // Spatial Reasoning
  | 'MR'   // Mechanical Reasoning
  | 'AP'   // Attention & Precision
  | 'PS'   // Problem Solving
  | 'SO'   // Safety Orientation
  | 'DM'   // Decision Making
  | 'WM'   // Working Memory
  | 'MT'   // Multitasking / Prioritization
  | 'CM'   // Communication
  | 'PR'   // Procedural Reasoning
  | 'SA'   // Situational Awareness
  | 'AL'   // Adaptive Learning
  | 'AK';  // Aviation Knowledge (kept separate from potential indices)

export const COMPETENCY_LABELS: Record<CompetencyKey, string> = {
  SR: 'Spatial Reasoning',
  MR: 'Mechanical Reasoning',
  AP: 'Attention & Precision',
  PS: 'Problem Solving',
  SO: 'Safety Orientation',
  DM: 'Decision Making',
  WM: 'Working Memory',
  MT: 'Multitasking & Prioritization',
  CM: 'Communication',
  PR: 'Procedural Reasoning',
  SA: 'Situational Awareness',
  AL: 'Adaptive Learning',
  AK: 'Aviation Knowledge',
};

// ── Evidence States (participant-facing) ─────────────────────────────────────
export type EvidenceState =
  | 'insufficient'
  | 'emerging'
  | 'developing'
  | 'demonstrated'
  | 'strong';

export const EVIDENCE_STATE_LABELS: Record<EvidenceState, string> = {
  insufficient: 'Insufficient Evidence',
  emerging: 'Emerging',
  developing: 'Developing',
  demonstrated: 'Demonstrated',
  strong: 'Strong Evidence',
};

export type EvidenceConfidence = 'low' | 'moderate' | 'high';

export interface CompetencyObservation {
  key: CompetencyKey;
  state: EvidenceState;
  confidence: EvidenceConfidence;
  observationCount: number;
  rawScore: number; // internal, never shown to participant
}

// ── Career Pathways (60) ─────────────────────────────────────────────────────
export type PathwayId =
  | 'pilot'
  | 'first_officer'
  | 'ame'
  | 'amt'
  | 'avionics'
  | 'assembler'
  | 'structural_repair'
  | 'airport_ops'
  | 'ground_ops'
  | 'atc'
  | 'fss'
  | 'uav'
  | 'aerospace'
  | 'flight_instructor'
  | 'helicopter_pilot'
  | 'bush_pilot'
  | 'float_plane_pilot'
  | 'medevac_pilot'
  | 'cargo_pilot'
  | 'check_pilot'
  | 'sim_instructor'
  | 'composite_tech'
  | 'ndt_technician'
  | 'sheet_metal_tech'
  | 'power_plant_tech'
  | 'airframe_tech'
  | 'quality_inspector'
  | 'qa_engineer'
  | 'safety_investigator'
  | 'aviation_safety_officer'
  | 'sms_coordinator'
  | 'operations_controller'
  | 'flight_dispatcher'
  | 'cns_atm_specialist'
  | 'load_planner'
  | 'fueling_tech'
  | 'airside_safety'
  | 'airport_security'
  | 'wildlife_control'
  | 'cargo_ops'
  | 'rpas_instructor'
  | 'rpas_operations_mgr'
  | 'rpas_inspector'
  | 'satellite_technician'
  | 'propulsion_engineer'
  | 'spacecraft_assembler'
  | 'systems_test_tech'
  | 'aerospace_systems_eng'
  | 'aerospace_quality_eng'
  | 'defense_avionics'
  | 'nav_systems_tech'
  | 'sim_engineer'
  | 'aerospace_instructor'
  | 'aviation_meteorologist'
  | 'airline_ops_manager'
  | 'airport_ops_manager'
  | 'mro_manager'
  | 'aerospace_project_mgr'
  | 'human_factors_specialist'
  | 'passenger_services'
  | 'methods_engineer'
  | 'manufacturing_engineer'
  | 'aircraft_structural_engineer';

export type AlignmentLevel =
  | 'strong'
  | 'promising'
  | 'developing'
  | 'exploratory'
  | 'insufficient';

export const ALIGNMENT_LABELS: Record<AlignmentLevel, string> = {
  strong: 'Strong Alignment',
  promising: 'Promising Alignment',
  developing: 'Developing Alignment',
  exploratory: 'Exploratory Alignment',
  insufficient: 'Insufficient Evidence',
};

export interface CareerAlignment {
  pathwayId: PathwayId;
  label: string;
  alignment: AlignmentLevel;
  description: string;
  observedStrengths: string[];
  developmentOpportunities: string[];
  evidenceConfidence: EvidenceConfidence;
  nextSteps: (string | { text: string; url: string })[];
}

// ── Question Bank Schema ──────────────────────────────────────────────────────
export type InteractionType =
  | 'open_response'
  | 'open_response_scenario'
  | 'visual_spatial'
  | 'memory_recall'
  | 'prioritization'
  | 'communication'
  | 'discovery'
  | 'ai_mentor_chat'
  | 'inspection'
  | 'diagnosis'
  | 'puzzle'
  | 'instrument'
  | 'workload'
  | 'mcq';

export type QuestionDifficulty = 1 | 2 | 3 | 4;
export type QuestionStatus = 'active' | 'draft' | 'retired';

export interface EvidenceIndicator {
  indicator: string;           // internal key
  label: string;               // display label
  description: string;         // what to look for
  competency: CompetencyKey;
  positive: boolean;           // true = presence is positive evidence
}

export interface QuestionRecord {
  questionId: string;
  family: string;
  familyCode: string;
  primaryCompetency: CompetencyKey;
  secondaryCompetencies: CompetencyKey[];
  careerContext: PathwayId[] | 'all';
  difficulty: QuestionDifficulty;
  interactionType: InteractionType;
  priorKnowledgeRequired: boolean;
  questionTemplate: string;
  variantVariables?: Record<string, string[]>;
  variantGenerator?: string;   // named coupled generator in variantEngine.ts
  correctAnswer?: string;      // MCQ only — the correct option letter (e.g. 'B')
  evidenceRubric: EvidenceIndicator[];
  designNote?: string;
  adaptiveFollowUp?: string;
  repeatProtection: boolean;
  status: QuestionStatus;
  version: string;
}

// ── Session & Response Model ──────────────────────────────────────────────────
export interface QuestionResponse {
  questionId: string;
  variantText: string;         // exact variant served
  responseText: string;        // participant's answer
  observedIndicators: string[]; // rubric indicators detected
  competencyEvidence: Partial<Record<CompetencyKey, number>>; // -1 to +1
  timestamp: string;
  responseTimeMs?: number;
}

// ── Legacy evidence types (kept for visual mission compatibility) ─────────────
export type EvidenceKey =
  | 'safety_mindset'
  | 'systematic_reasoning'
  | 'communication_quality'
  | 'decision_quality'
  | 'curiosity'
  | 'learning_agility'
  | 'attention_to_detail'
  | 'situational_awareness'
  | 'stress_response'
  | 'mechanical_reasoning'
  | 'spatial_reasoning'
  | 'analytical_reasoning'
  | 'procedural_compliance'
  | 'multitasking_ability'
  | 'working_memory'
  | 'aviation_knowledge';

// Maps legacy EvidenceKey → CompetencyKey
export const EVIDENCE_KEY_TO_COMPETENCY: Record<EvidenceKey, CompetencyKey> = {
  safety_mindset: 'SO',
  systematic_reasoning: 'PS',
  communication_quality: 'CM',
  decision_quality: 'DM',
  curiosity: 'AL',
  learning_agility: 'AL',
  attention_to_detail: 'AP',
  situational_awareness: 'SA',
  stress_response: 'DM',
  mechanical_reasoning: 'MR',
  spatial_reasoning: 'SR',
  analytical_reasoning: 'PS',
  procedural_compliance: 'PR',
  multitasking_ability: 'MT',
  working_memory: 'WM',
  aviation_knowledge: 'AK',
};

export interface EvidenceItem {
  key: EvidenceKey;
  delta: number;
  mission: MissionId;
  note?: string;
}

// ── Mission model ─────────────────────────────────────────────────────────────
export type MissionId = 'm1' | 'm2' | 'm3' | 'm4' | 'm5' | 'm6' | 'm7' | 'm8' | 'm9' | 'm10';

export type FitLevel = 'strong' | 'good' | 'possible'; // legacy, kept for compatibility

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface Mission {
  id: MissionId;
  title: string;
  subtitle: string;
  type: 'ai_chat' | 'inspection' | 'diagnosis' | 'puzzle' | 'graph' | 'decision' | 'flight_ops' | 'atc' | 'workload' | 'reflection' | 'engine';
  estimatedMinutes: number;
  completed: boolean;
  oneSitting?: boolean;         // mission must be completed without interruption once started
  startedAt?: string;
  completedAt?: string;
  durationMs?: number;          // recorded when mission completes
  interrupted?: boolean;        // true if session ended while mission was in progress
}

// Internal session analytics — never used to adjust competency scoring
export interface SessionRecord {
  sessionId: string;           // unique per browser session
  startedAt: string;
  endedAt?: string;
  isResumption: boolean;       // true if participant had prior saved progress
  missionIndexAtStart: number; // which mission the participant was on when this session began
}

// ── M1 Context (extracted from discovery chat, NOT used in live scoring) ─────
export interface M1Context {
  interests: string[];                     // stated career interests
  educationSignal?: string;                // education background signal (e.g. 'aviation', 'stem', 'other')
  motivationType?: string;                 // intrinsic/extrinsic/exploratory
  transferableBackground?: string;         // relevant prior domain (e.g. 'military', 'trades', 'healthcare')
}

// ── Shadow Evidence (AI-classified, NOT in live scoring pipeline) ─────────────
export interface ShadowEvidenceRecord {
  id: string;                              // unique record id
  missionId: MissionId;
  sourceType: 'chat' | 'reasoning_response' | 'atc_transmission';
  interactionRef?: string;                 // question id or scenario id
  detectedIndicators: string[];            // rubric indicator ids fired
  observedPerformance?: string;            // brief descriptor of what was observed
  explainedReasoning?: string;             // participant's stated reasoning if available
  contradictoryEvidence?: boolean;         // true if indicators conflict with prior observations
  classifiedAt: string;                    // ISO timestamp
  evidenceScoringVersion: 'shadow_v1';     // versioning flag — activating in live scoring requires product owner approval
}

// 'keyword_v1' — original keyword-proxy scoring (historical sessions)
// 'ai_v2'      — evidence-based AI classification (new sessions from Phase C)
export type EvidenceScoringVersion = 'keyword_v1' | 'ai_v2';

export interface ACIASession {
  sessionId: string;
  startedAt: string;
  completedAt?: string;
  evidenceScoringVersion: EvidenceScoringVersion;
  evidence: EvidenceItem[];                // legacy visual mission evidence
  responses: QuestionResponse[];           // question bank responses
  askedQuestionIds: string[];              // repeat protection
  competencies: Partial<Record<CompetencyKey, CompetencyObservation>>;
  missions: Mission[];
  currentMissionIndex: number;
  chatHistory: Record<string, ChatMessage[]>;
  discoveredInterests?: string[];          // career interests from discovery phase
  m1Context?: M1Context;                   // structured context from M1
  shadowEvidence?: ShadowEvidenceRecord[]; // audit trail for AI-classified evidence
  // Internal session analytics
  sessionRecords: SessionRecord[];
  interruptionCount: number;
  backNavigationCount: number; // usability analytics only — never affects scoring
}
