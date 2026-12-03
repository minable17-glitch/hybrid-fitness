import { useRef, useState } from 'react';
import { moveAreaName } from '../lib/content';
import { PLACES, PLACE_KEYS, DEFAULT_SPOTS, orderedMoves } from '../lib/program';

/*
 * 프로그램 구성 화면 조각들.
 * 끌기는 모두 포인터 이벤트로 한다 — 설계도 화면은 붙여넣기 막기 때문에 HTML 끌어 놓기(drop)를 막아 두었다.
 * 끄는 동안은 화면에서만 움직이고, 손을 뗄 때 한 번만 저장한다 (저장·거울 전송이 몰리지 않게).
 */

const pct = (v) => Math.min(96, Math.max(4, Math.round(v * 10) / 10));

/** 숫자 칸 + − 버튼 + 추천값 */
export function NumStep({ path, value, info, disabled, onSet }) {
  const v = value === '' || value == null ? null : Number(value);
  const step = info.unit === '초' ? 5 : info.unit === 'm' ? 50 : 1;
  const bump = (d) => {
    const base = v == null ? info.def : v;
    onSet(Math.min(info.max, Math.max(info.min, base + d * step)));
  };
  const bad = v != null && !(v >= info.min && v <= info.max);
  return (
    <div className="field nstep">
      <label>{info.label} <span className="muted">({info.unit})</span></label>
      <div className="nstep-row">
        <button type="button" className="nbtn" disabled={disabled || (v != null && v <= info.min)} onClick={() => bump(-1)} aria-label={`${info.label} 줄이기`}>−</button>
        <input type="number" inputMode="numeric" min={info.min} max={info.max} value={value ?? ''} disabled={disabled} data-d={path} aria-label={info.label}
          className={bad ? 'bad' : ''} onChange={(e) => onSet(e.target.value === '' ? '' : Number(e.target.value))} />
        <button type="button" className="nbtn" disabled={disabled || (v != null && v >= info.max)} onClick={() => bump(1)} aria-label={`${info.label} 늘리기`}>+</button>
      </div>
      {info.presets && (
        <div className="nstep-pre">
          {info.presets.map((p) => (
            <button key={p} type="button" className={`pchip ${v === p ? 'on' : ''}`} disabled={disabled} onClick={() => onSet(p)}>{p}{info.unit}</button>
          ))}
        </div>
      )}
      <div className={`nstep-help ${bad ? 'bad' : ''}`}>{info.help}{bad ? ` · ${info.min}~${info.max}${info.unit} 사이로 정해요` : ''}</div>
    </div>
  );
}

/** 동작 순서 — 끌어서 바꾸기 (☰ 손잡이) + ↑↓ 버튼 */
export function OrderList({ g, disabled, onOrder, showAmount }) {
  const sorted = orderedMoves(g).map((m) => m.i);
  const [drag, setDrag] = useState(null);   // { list, from, y0 }
  const rows = useRef([]);
  const list = drag ? drag.list : sorted;
  const unset = g.moves.some((m) => !(Number(m.order) >= 1));

  const move = (from, to) => {
    const l = [...sorted];
    const [x] = l.splice(from, 1);
    l.splice(to, 0, x);
    onOrder(l);
  };
  const down = (e, pos) => {
    if (disabled) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDrag({ list: sorted, at: pos, id: sorted[pos] });
  };
  const over = (e) => {
    if (!drag) return;
    const y = e.clientY;
    let to = drag.list.length - 1;
    for (let k = 0; k < rows.current.length; k++) {
      const r = rows.current[k]?.getBoundingClientRect();
      if (r && y < r.top + r.height / 2) { to = k; break; }
    }
    const from = drag.list.indexOf(drag.id);
    if (to === from) return;
    const l = [...drag.list];
    l.splice(from, 1);
    l.splice(to, 0, drag.id);
    setDrag({ ...drag, list: l });
  };
  const up = () => {
    if (!drag) return;
    const l = drag.list;
    setDrag(null);
    if (l.join() !== sorted.join() || unset) onOrder(l);
  };

  return (
    <div className="olist" onPointerMove={over} onPointerUp={up} onPointerCancel={up}>
      {list.map((i, pos) => {
        const m = g.moves[i];
        return (
          <div key={i} ref={(el) => { rows.current[pos] = el; }} className={`orow ${drag?.id === i ? 'drag' : ''}`} data-orow={i}>
            <span className={`ohandle ${disabled ? 'off' : ''}`} onPointerDown={(e) => down(e, pos)} aria-hidden="true">☰</span>
            <span className="onum">{Number(m.order) >= 1 && !unset ? pos + 1 : '?'}</span>
            <span className="oname"><b>{m.name || `동작 ${i + 1}`}</b> <span className="muted">{moveAreaName(m.area)}</span></span>
            {showAmount && <span className="muted oamt">{Number(m.val) > 0 ? `${m.val}${m.mode}` : '횟수 미정'}</span>}
            <button type="button" className="nbtn sm" disabled={disabled || pos === 0} onClick={() => move(pos, pos - 1)} aria-label="위로">↑</button>
            <button type="button" className="nbtn sm" disabled={disabled || pos === list.length - 1} onClick={() => move(pos, pos + 1)} aria-label="아래로">↓</button>
          </div>
        );
      })}
      {unset && !disabled && (
        <button type="button" className="btn btn-outline btn-sm" onClick={() => onOrder(sorted)} id="orderAuto">이 순서로 정하기</button>
      )}
    </div>
  );
}

/** 장소 그림 (SVG, 100 × 62) */
function PlaceArt({ place }) {
  if (place === 'field') {
    return (
      <g>
        <rect x="0" y="0" width="100" height="62" fill="#c98f5b" />
        <rect x="6" y="5" width="88" height="52" rx="26" fill="#b5462f" />
        <rect x="12" y="11" width="76" height="40" rx="20" fill="#6aa84f" />
        {[0, 1, 2].map((k) => <rect key={k} x={7.5 + k * 1.6} y={6.5 + k * 1.6} width={85 - k * 3.2} height={49 - k * 3.2} rx={25 - k * 1.6} fill="none" stroke="#f3d9cf" strokeWidth="0.25" />)}
        <line x1="50" y1="11" x2="50" y2="51" stroke="#e9f5e2" strokeWidth="0.4" />
        <circle cx="50" cy="31" r="6" fill="none" stroke="#e9f5e2" strokeWidth="0.4" />
        <text x="50" y="59.5" textAnchor="middle" fontSize="2.6" fill="#fff">트랙 한 바퀴 약 200m</text>
      </g>
    );
  }
  if (place === 'hall') {
    return (
      <g>
        <rect x="0" y="0" width="100" height="62" fill="#e9e2d6" />
        {Array.from({ length: 10 }, (_, k) => <line key={`v${k}`} x1={k * 10} y1="0" x2={k * 10} y2="62" stroke="#d8cfbf" strokeWidth="0.3" />)}
        {Array.from({ length: 7 }, (_, k) => <line key={`h${k}`} x1="0" y1={k * 10} x2="100" y2={k * 10} stroke="#d8cfbf" strokeWidth="0.3" />)}
        <rect x="2" y="2" width="96" height="58" fill="none" stroke="#8b7f6b" strokeWidth="0.8" />
        <rect x="44" y="58.5" width="12" height="3" fill="#fff" stroke="#8b7f6b" strokeWidth="0.3" />
        <text x="50" y="57" textAnchor="middle" fontSize="2.4" fill="#6b604e">출입문</text>
        <rect x="3.5" y="20" width="3" height="22" fill="#c4b59c" />
        <text x="9" y="31.5" fontSize="2.4" fill="#6b604e">거울</text>
      </g>
    );
  }
  return (
    <g>
      <rect x="0" y="0" width="100" height="62" fill="#e7c48f" />
      {Array.from({ length: 14 }, (_, k) => <line key={k} x1="0" y1={k * 4.5} x2="100" y2={k * 4.5} stroke="#dcb47c" strokeWidth="0.25" />)}
      <g fill="none" stroke="#fff" strokeWidth="0.5">
        <rect x="5" y="5" width="90" height="52" />
        <line x1="50" y1="5" x2="50" y2="57" />
        <circle cx="50" cy="31" r="6" />
        <rect x="5" y="23" width="15" height="16" />
        <rect x="80" y="23" width="15" height="16" />
        <path d="M5 13 A 20 20 0 0 1 5 49" transform="translate(0 0)" />
        <path d="M95 13 A 20 20 0 0 0 95 49" />
      </g>
    </g>
  );
}

const LOOPS = ['circuit', 'fortime', 'amrap', 'emom', 'tabata'];

/** 장소에 동작 자리 배치 — 동그라미를 끌어 놓기. 화살표는 하는 순서 */
export function PlaceMap({ g, format, disabled, onPlace, runText }) {
  const box = useRef(null);
  const [drag, setDrag] = useState(null);   // { i, spots }
  const place = PLACES[g.place] ? g.place : 'gym';
  const saved = g.spots?.length ? g.spots : [];
  const placed = saved.some(Boolean);
  const spots = drag ? drag.spots : DEFAULT_SPOTS.map((d, i) => saved[i] || d);
  const seq = orderedMoves(g).map((m) => m.i);
  const posOf = new Map(seq.map((i, k) => [i, k + 1]));
  const ordered = g.moves.every((m) => Number(m.order) >= 1);
  const race = format === 'race';

  const pointAt = (e) => {
    const r = box.current.getBoundingClientRect();
    return { x: pct(((e.clientX - r.left) / r.width) * 100), y: pct(((e.clientY - r.top) / r.height) * 100) };
  };
  const down = (e, i) => {
    if (disabled) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDrag({ i, spots: spots.map((p) => ({ ...p })) });
  };
  const moveP = (e) => {
    if (!drag) return;
    const s = drag.spots.slice();
    s[drag.i] = pointAt(e);
    setDrag({ ...drag, spots: s });
  };
  const up = () => {
    if (!drag) return;
    const s = drag.spots;
    setDrag(null);
    onPlace({ place, spots: s });
  };

  // 화살표 (하는 순서). 한 바퀴 도는 방식은 마지막 → 처음도 점선으로
  const arrows = [];
  for (let k = 0; k < seq.length - 1; k++) arrows.push([seq[k], seq[k + 1], false]);
  if (LOOPS.includes(format) && seq.length > 1) arrows.push([seq[seq.length - 1], seq[0], true]);
  const Y = (y) => (y * 62) / 100;
  const shorten = (a, b) => {
    const ax = a.x, ay = Y(a.y), bx = b.x, by = Y(b.y);
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, r = 4.2;
    return [ax + (dx / L) * r, ay + (dy / L) * r, bx - (dx / L) * r, by - (dy / L) * r, L];
  };

  return (
    <div className="pmap-wrap">
      <div className="pmap-places" role="radiogroup" aria-label="장소">
        {PLACE_KEYS.map((k) => (
          <button key={k} type="button" role="radio" aria-checked={place === k} className={`pchip ${place === k && (g.place || placed) ? 'on' : ''}`}
            disabled={disabled} data-place={k} onClick={() => onPlace({ place: k, spots: placed ? saved : [] })}>
            {PLACES[k].name} <small className="muted">{PLACES[k].desc}</small>
          </button>
        ))}
      </div>
      <div className={`pmap ${placed ? '' : 'unplaced'}`} ref={box} onPointerMove={moveP} onPointerUp={up} onPointerCancel={up} id="pmap">
        <svg viewBox="0 0 100 62" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <marker id="pmArrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
              <path d="M0 0 L10 5 L0 10 z" fill={race ? '#c2410c' : '#1c2522'} />
            </marker>
          </defs>
          <PlaceArt place={place} />
          {ordered && arrows.map(([a, b, back], k) => {
            const [x1, y1, x2, y2, L] = shorten(spots[a], spots[b]);
            if (L < 9) return null;
            return <line key={k} x1={x1} y1={y1} x2={x2} y2={y2} stroke={race ? '#c2410c' : '#1c2522'} strokeOpacity={back ? 0.45 : 0.8}
              strokeWidth="0.55" strokeDasharray={back || race ? '1.4 1' : undefined} markerEnd="url(#pmArrow)" />;
          })}
        </svg>
        {g.moves.map((m, i) => (
          <div key={i} className={`ptok ${drag?.i === i ? 'drag' : ''} ${disabled ? 'off' : ''}`} data-spot={i}
            style={{ left: `${spots[i].x}%`, top: `${spots[i].y}%` }} onPointerDown={(e) => down(e, i)}>
            <span className="ptok-n">{ordered ? posOf.get(i) : '?'}</span>
            <span className="ptok-name">{m.name || `동작 ${i + 1}`}</span>
          </div>
        ))}
        {!placed && !disabled && <div className="pmap-hint">동그라미를 끌어서 동작 자리를 정해요</div>}
      </div>
      <div className="muted pmap-legend">
        {ordered ? (race ? '주황 점선: 달려서 다음 자리로 이동' : '화살표: 하는 순서 · 점선: 다음 라운드는 다시 처음 자리로') : '순서를 정하면 이동 화살표가 보여요'}
        {runText ? ` · 🏃 ${runText}` : ''}
      </div>
    </div>
  );
}

/** 시간 띠 — 진행표를 시간 길이만큼 색 막대로 */
export function TimeRibbon({ segs }) {
  const total = segs.reduce((t, s) => t + (s.est || 0), 0);
  if (!total) return null;
  return (
    <div className="ribbon" aria-hidden="true">
      {segs.map((s, k) => (s.est ? (
        <i key={k} className={`rb-${s.kind}`} style={{ flexGrow: s.est }} title={`${s.label} ${s.sub || ''}`} />
      ) : null))}
    </div>
  );
}
