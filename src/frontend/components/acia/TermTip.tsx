import { useState, useEffect, useRef } from 'react';

// TermTip — inline ⓘ icon with plain-language definition tooltip.
// Tap/click the icon to show; dismiss by clicking again, Escape, or clicking outside.
// Never auto-shows. Never reveals expected answers.
//
// Usage: <TermTip term="NOTAM" def="Notice to Air Missions — ..." />

interface TermTipProps {
  term: string;
  def: string;
}

export function TermTip({ term, def }: TermTipProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleKey(e: KeyboardEvent) { if (e.key === 'Escape') setOpen(false); }
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleClick);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleClick);
    };
  }, [open]);

  return (
    <span ref={ref} style={{ position: 'relative', display: 'inline' }}>
      <span style={{ fontWeight: 600 }}>{term}</span>
      <button
        onClick={e => { e.stopPropagation(); setOpen(v => !v); }}
        aria-label={`Definition: ${term}`}
        style={{
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          width: 16, height: 16, borderRadius: '50%',
          background: open ? '#8F0909' : 'rgba(148,163,184,0.18)',
          border: 'none', cursor: 'pointer', color: open ? '#fff' : '#94a3b8',
          fontSize: 10, fontWeight: 700, lineHeight: 1,
          marginLeft: 3, verticalAlign: 'middle',
          minWidth: 16,
          // 44px touch target via padding
          padding: 0,
          position: 'relative',
          transition: 'background 0.15s',
        }}
      >
        <span style={{ pointerEvents: 'none' }}>ⓘ</span>
        {/* Invisible expanded tap target for mobile */}
        <span style={{
          position: 'absolute', inset: -14,
          display: 'block',
        }} aria-hidden />
      </button>
      {open && (
        <span style={{
          position: 'absolute', zIndex: 100, bottom: '130%', left: '50%',
          transform: 'translateX(-50%)',
          background: '#1a0d10', border: '1px solid #3d1020',
          borderRadius: 8, padding: '8px 12px',
          width: 240, maxWidth: '90vw',
          boxShadow: '0 4px 16px rgba(0,0,0,0.6)',
          pointerEvents: 'none',
        }}>
          <span style={{ color: '#f59e0b', fontSize: 11, fontWeight: 700, display: 'block', marginBottom: 4 }}>{term}</span>
          <span style={{ color: '#94a3b8', fontSize: 12, lineHeight: 1.6 }}>{def}</span>
          {/* Arrow */}
          <span style={{
            position: 'absolute', bottom: -6, left: '50%', transform: 'translateX(-50%)',
            width: 10, height: 10, background: '#1a0d10',
            border: '1px solid #3d1020', borderTop: 'none', borderLeft: 'none',
            rotate: '45deg',
          }} />
        </span>
      )}
    </span>
  );
}

// TermGlossary — collapsible panel showing a list of terms and definitions.
// Drop-in for any mission. Follows ATCBriefing's existing pattern.
// Place before the main scenario content; starts collapsed.

interface GlossaryEntry { term: string; def: string; }

interface TermGlossaryProps {
  entries: GlossaryEntry[];
  label?: string;
}

export function TermGlossary({ entries, label = 'Aviation terminology — tap to expand' }: TermGlossaryProps) {
  const [open, setOpen] = useState(false);

  const C = {
    bgCard: '#1a0d10',
    border: '#3d1020',
    grey: '#94a3b8',
    amber: '#f59e0b',
  };

  return (
    <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: 'hidden', marginBottom: 4 }}>
      <button
        onClick={() => setOpen(v => !v)}
        style={{
          width: '100%', background: C.bgCard, border: 'none',
          padding: '10px 14px', display: 'flex', justifyContent: 'space-between',
          alignItems: 'center', cursor: 'pointer',
        }}
      >
        <span style={{ color: C.grey, fontSize: 12, fontWeight: 600 }}>{label}</span>
        <span style={{ color: C.grey, fontSize: 14 }}>{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {entries.map(({ term, def }) => (
            <div key={term}>
              <span style={{ color: C.amber, fontSize: 12, fontWeight: 700 }}>{term}: </span>
              <span style={{ color: C.grey, fontSize: 12, lineHeight: 1.6 }}>{def}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
