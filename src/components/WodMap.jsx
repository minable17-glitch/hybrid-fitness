import { useRef, useState } from 'react';

const clamp = (v) => Math.min(96, Math.max(4, Math.round(v * 10) / 10));

/**
 * 자리 배치 그림: 네모의 왼쪽 = 문, 오른쪽 = 단상. 팀마다 동그라미 하나.
 * onMove 가 있으면 끌어서 옮길 수 있다 (손을 뗄 때 한 번만 알림).
 * teams = [{ id, names, pos:{x,y} }] (id 순서대로 1팀, 2팀 …), tone(t) = 색 구분용 class
 */
export default function WodMap({ teams, myId, onMove, tone, small }) {
  const box = useRef(null);
  const [drag, setDrag] = useState(null);   // { id, x, y }
  const at = (e) => { const r = box.current.getBoundingClientRect(); return { x: clamp(((e.clientX - r.left) / r.width) * 100), y: clamp(((e.clientY - r.top) / r.height) * 100) }; };
  const placed = teams.map((t, i) => ({ ...t, n: i + 1 })).filter((t) => t.pos);
  if (!placed.length) return null;
  return (
    <div className={`wod-map ${small ? 'small' : ''} ${onMove ? 'edit' : ''}`} ref={box} data-wod-map>
      <span className="wod-map-door">🚪<br />문</span>
      <span className="wod-map-stage">단상</span>
      {placed.map((t) => {
        const p = drag?.id === t.id ? drag : t.pos;
        return (
          <div key={t.id} className={`wod-spot ${t.id === myId ? 'mine' : ''} ${tone ? tone(t) : ''} ${drag?.id === t.id ? 'drag' : ''}`} data-wod-spot={t.id}
            style={{ left: `${p.x}%`, top: `${p.y}%` }}
            onPointerDown={onMove ? (e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); setDrag({ id: t.id, ...t.pos }); } : undefined}
            onPointerMove={onMove ? (e) => { if (drag?.id === t.id) setDrag({ id: t.id, ...at(e) }); } : undefined}
            onPointerUp={onMove ? (e) => { if (drag?.id === t.id) { const q = at(e); setDrag(null); onMove(t.id, q); } } : undefined}
            onPointerCancel={() => setDrag(null)}>
            <b>{t.n}팀</b>
            <small>{(t.names || []).join(' ')}</small>
          </div>
        );
      })}
    </div>
  );
}
