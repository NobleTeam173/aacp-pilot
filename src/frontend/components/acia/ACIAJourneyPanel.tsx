import type { Mission, SessionRecord } from './types';

const C = {
  crimson: '#8F0909',
  crimsonD: '#721010',
  bgCard: '#1a0d10',
  border: '#3d1020',
  white: '#f1f5f9',
  grey: '#94a3b8',
};

interface Props {
  missions: Mission[];
  currentIndex: number;
  sessionRecords: SessionRecord[];
  adaptiveCount?: number;
}

// Groups: Discovery (M1), Core Assessment (M2–M7 + M10), Completion (M8 Workload + M9 Debrief)
const MISSION_GROUPS = [
  { label: 'Discovery', indices: [0] },
  { label: 'Core Assessment', indices: [1, 2, 3, 4, 5, 6, 7] },
  { label: 'Completion', indices: [8, 9] },
];

function computeActiveMinutes(sessionRecords: SessionRecord[]): number {
  let totalMs = 0;
  const now = Date.now();
  for (const rec of sessionRecords) {
    const start = new Date(rec.startedAt).getTime();
    const end = rec.endedAt ? new Date(rec.endedAt).getTime() : now;
    if (end > start) totalMs += end - start;
  }
  return Math.min(Math.floor(totalMs / 60000), 999); // cap at 999m
}

export function ACIAJourneyPanel({ missions, currentIndex, sessionRecords, adaptiveCount = 0 }: Props) {
  const completed = missions.filter(m => m.completed).length;
  const total = missions.length;
  // Progress considers both fixed missions and adaptive questions
  const totalInteractions = total + 5; // 5 adaptive slots expected
  const completedInteractions = completed + adaptiveCount;
  const pct = Math.min(100, Math.round((completedInteractions / totalInteractions) * 100));
  const elapsedMin = computeActiveMinutes(sessionRecords);
  const currentMission = missions[currentIndex];

  return (
    <div className="acia-journey-panel" style={{
      background: C.bgCard, border: `1px solid ${C.border}`,
      borderRadius: 16, padding: 20,
      display: 'flex', flexDirection: 'column', gap: 20,
    }}>
      <div>
        <div style={{ color: C.grey, fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 }}>
          Assessment Journey
        </div>
        <div style={{ height: 6, background: '#2d1020', borderRadius: 4, overflow: 'hidden' }}>
          <div style={{
            height: '100%', width: `${pct}%`,
            background: `linear-gradient(90deg, ${C.crimson}, #c0032e)`,
            borderRadius: 4, transition: 'width 0.6s ease',
          }} />
        </div>
        <div style={{ color: C.grey, fontSize: 12, marginTop: 6 }}>
          {completedInteractions} of ~{totalInteractions} interactions
        </div>
      </div>

      {currentMission && (
        <div style={{
          background: '#2d0f1a', border: `1px solid ${C.crimson}`,
          borderRadius: 12, padding: '12px 14px',
        }}>
          <div style={{ color: C.crimson, fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 4 }}>
            Current Mission
          </div>
          <div style={{ color: C.white, fontSize: 13, fontWeight: 600 }}>{currentMission.title}</div>
          <div style={{ color: C.grey, fontSize: 12, marginTop: 3 }}>{currentMission.subtitle}</div>
          <div style={{ color: C.grey, fontSize: 11, marginTop: 6 }}>≈ {currentMission.estimatedMinutes} min</div>
        </div>
      )}

      <div>
        <div style={{ color: C.grey, fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 10 }}>
          Missions
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
          {MISSION_GROUPS.map(group => (
            <div key={group.label}>
              <div style={{ color: C.grey, fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.8, padding: '8px 4px 4px', opacity: 0.6 }}>
                {group.label}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 6 }}>
                {group.indices.filter(i => i < missions.length).map(i => {
                  const m = missions[i];
                  const isCurrent = i === currentIndex;
                  const isCompleted = m.completed;
                  const isFuture = i > currentIndex && !isCompleted;
                  return (
                    <div key={m.id} style={{
                      display: 'flex', alignItems: 'center', gap: 10,
                      padding: '8px 10px', borderRadius: 10,
                      background: isCurrent ? '#2d0f1a' : 'transparent',
                      border: `1px solid ${isCurrent ? C.crimson : 'transparent'}`,
                      opacity: 1,
                    }}>
                      <div style={{
                        width: 22, height: 22, borderRadius: '50%',
                        background: isCompleted ? '#16a34a' : isCurrent ? C.crimson : '#2d1020',
                        border: `2px solid ${isCompleted ? '#16a34a' : isCurrent ? C.crimson : C.border}`,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        flexShrink: 0, fontSize: 10, color: isFuture ? '#475569' : 'white', fontWeight: 700,
                      }}>
                        {isCompleted ? '✓' : i + 1}
                      </div>
                      <div style={{ color: isCurrent ? C.white : isCompleted ? C.grey : '#64748b', fontSize: 12, fontWeight: isCurrent ? 600 : 400 }}>
                        {m.title}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {adaptiveCount > 0 && (
        <div style={{
          background: '#0f1520', border: '1px solid #1e3a5f',
          borderRadius: 10, padding: '10px 12px',
        }}>
          <div style={{ color: '#60a5fa', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 4 }}>
            Intelligence Challenges
          </div>
          <div style={{ color: C.grey, fontSize: 12 }}>
            {adaptiveCount} adaptive question{adaptiveCount !== 1 ? 's' : ''} completed
          </div>
        </div>
      )}

      <div style={{ borderTop: `1px solid ${C.border}`, paddingTop: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <div>
            <div style={{ color: C.grey, fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.8 }}>Progress</div>
            <div style={{ color: C.white, fontSize: 16, fontWeight: 700 }}>{pct}%</div>
          </div>
          <div>
            <div style={{ color: C.grey, fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.8 }}>Remaining</div>
            <div style={{ color: C.white, fontSize: 16, fontWeight: 700 }}>{total - completed}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
