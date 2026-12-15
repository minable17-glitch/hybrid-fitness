import { useEffect, useMemo, useRef, useState } from 'react';
import { BUILD_TS } from './UpdateBanner';
import { adminOverview } from '../lib/api';
import { adminWodGet, adminWodLive, adminWodSet, adminWodTeams, adminWodControl, adminStudentDetail, adminWodFlag, adminWodHistory, adminWodHistoryDelete, adminWodSpots, adminWodAbsent, adminWodPresets, adminWodPresetSave, adminWodPresetDelete } from '../lib/api';
import { FORMATS, FORMAT_KEYS, fieldInfo, fieldDefault, repsOnly, RUN_PRESETS } from '../lib/program';
import { progressText as progressTextSafe, wodInfo, normProgram, emptyProgram, rankTeams, levelScores, makePairs, mmss, trioPlusOf, trioModeOf, trioBoost, bumpVal, boostText, TRIO_RATE, autoSpots, presentCount, RACE_RUN, raceRunOf, RACE_ROUNDS, raceRoundsOf, WOD_POLL_MS, WOD_MOVE_MAX, WOD_FLAG_MAX } from '../lib/wod';
import { clsLabel } from '../lib/design';
import { NumStep } from './ProgramParts';
import { Modal, useToast } from './ui';
import WodApp, { BoardRow, makeDemoApi } from './WodApp';
import WodMap from './WodMap';

/** 서버 시각 기준 '지금' */
function useServerNow(serverNow) {
  const base = useRef({ server: 0, local: 0 });
  if (serverNow) base.current = { server: Date.parse(serverNow), local: Date.now() };
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick((x) => x + 1), 250); return () => clearInterval(id); }, []);
  return base.current.server ? base.current.server + (Date.now() - base.current.local) : Date.now();
}

/* ── ① 프로그램 정하기 ── */
function ProgramEditor({ cls, data, locked, onSaved, onDirty, showToast }) {
  const [title, setTitle] = useState(data.title || '');
  const [g, setG] = useState(() => normProgram(Object.keys(data.program || {}).length ? data.program : emptyProgram()));
  const [dirty, setDirty] = useState(!Object.keys(data.program || {}).length);
  const [busy, setBusy] = useState(false);
  const [from, setFrom] = useState('');
  useEffect(() => { onDirty?.(dirty); }, [dirty]);   // eslint-disable-line react-hooks/exhaustive-deps
  const [box, setPresets] = useState(null);   // 반별 보관함 { mine, others } (null = 아직 못 불러옴·SQL 전)
  const presets = box?.mine || null, others = box?.others || [];
  const [delP, setDelP] = useState(null);
  useEffect(() => { adminWodPresets(cls).then((b) => setPresets(b && Array.isArray(b.mine) ? b : null)).catch(() => setPresets(null)); }, [cls]);
  const autoTitle = () => title.trim() || `${F.name} ${new Date().toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' }).replace(/\s/g, '')}`;
  function loadPreset(p) {
    setG(normProgram(p.program)); setTitle(p.title); setDirty(true);
    showToast(`「${p.title}」을 불러왔어요. 「프로그램 저장」을 누르면 이 반에 적용되고 이 반 보관함에도 들어가요`);
  }
  async function keep() {
    try { setPresets(await adminWodPresetSave(cls, autoTitle(), { ...g, moves: named.map((m, i) => ({ ...m, order: i + 1 })) })); if (!title.trim()) setTitle(autoTitle()); showToast(`${clsLabel(cls)} 보관함에 「${autoTitle()}」로 넣었어요`); }
    catch (e) { showToast(/function|does not exist|schema cache/i.test(e.message) ? '「수행_보관함_반별」 SQL을 먼저 실행해 주세요' : e.message); }
  }
  const F = FORMATS[g.format];
  const info = useMemo(() => wodInfo({ ...g, moves: g.moves.filter((m) => m.name.trim()) }), [g]);
  const set = (patch) => { setG((x) => ({ ...x, ...patch })); setDirty(true); };
  const setMove = (i, patch) => set({ moves: g.moves.map((m, k) => (k === i ? { ...m, ...patch } : m)) });
  const ro = repsOnly(g.format), amounts = F.amounts;
  const named = g.moves.filter((m) => m.name.trim());
  const errs = [];
  if (!named.length) errs.push('동작 이름을 하나 이상 적어 주세요');
  if (amounts && named.some((m) => !(Number(m.val) > 0))) errs.push('동작마다 횟수(시간)를 적어 주세요');

  function pickFormat(f) {
    const patch = { format: f };
    for (const k of FORMATS[f].fields) if (g[k] === undefined || g[k] === '') patch[k] = fieldDefault(f, k);
    if (FORMATS[f].runWhere.length && !FORMATS[f].runWhere.includes(g.runWhere)) patch.runWhere = FORMATS[f].runWhere[0];
    set(patch);
  }
  async function copyFrom(no) {
    setFrom(no);
    if (!no) return;
    try {
      const d = await adminStudentDetail(no);
      if (!d?.design?.data) { showToast('이 학생은 설계도가 없어요'); return; }
      const p = normProgram(d.design.data);
      p.moves = p.moves.filter((m) => m.name.trim());
      if (!p.moves.length) { showToast('이 학생 설계도에 동작이 없어요'); return; }
      setG(p); setDirty(true);
      if (!title) setTitle(`${d.student.name}의 프로그램`);
      showToast('설계도를 가져왔어요. 확인하고 「프로그램 저장」을 눌러요');
    } catch (e) { showToast(e.message); }
  }
  async function save() {
    setBusy(true);
    try {
      const p = { ...g, moves: named.map((m, i) => ({ ...m, order: i + 1 })) };
      const inf = wodInfo(p);
      const tt = autoTitle();
      // 저장한 선생님 화면의 앱 버전을 같이 적어 둠 → 그보다 예전 버전인 학생 기기는 스스로 새로고침 (순서·칸 수가 기기마다 달라지는 일 방지)
      onSaved(await adminWodSet(cls, tt, BUILD_TS ? { ...p, ts: BUILD_TS } : p, inf.total, inf.limitSec));
      setG(normProgram(p)); setTitle(tt); setDirty(false);
      let kept = false;
      try { setPresets(await adminWodPresetSave(cls, tt, p)); kept = true; } catch { /* 보관함 SQL 전이면 반에만 저장 */ }
      showToast(kept ? '프로그램을 저장했어요 (보관함에도 넣었어요)' : '프로그램을 저장했어요');
    } catch (e) { showToast(e.message); } finally { setBusy(false); }
  }

  return (
    <div className="card" id="wodEditor">
      <div className="row between"><h3 style={{ margin: 0 }}>① 프로그램 정하기</h3>
        <select className="field-inline" value={from} disabled={locked} onChange={(e) => copyFrom(e.target.value)} aria-label="학생 설계도에서 가져오기" id="wodFrom">
          <option value="">학생 설계도에서 가져오기…</option>
          {data.students.filter((s) => s.hasDesign).map((s) => <option key={s.studentNo} value={s.studentNo}>{s.number}번 {s.name}</option>)}
        </select>
      </div>
      {presets && (
        <div className="wod-presets" id="wodPresets">
          <b>📁 {clsLabel(cls)} 보관함</b> <span className="muted">{presets.length ? '눌러서 불러와요 · 저장할 때 이름이 같으면 덮어써요' : '아직 없어요. 「프로그램 저장」을 누르면 여기에도 들어가요'}</span>
          <div className="row" style={{ marginTop: 6 }}>
            {presets.map((p) => (
              <span key={p.id} className="wod-st-wrap">
                <button type="button" className={`chip ${p.title === title.trim() && !dirty ? 'on' : ''}`} data-wod-preset={p.title} disabled={locked} onClick={() => loadPreset(p)}>{p.title} <small>· {FORMATS[normProgram(p.program).format].name}</small></button>
                {!locked && <button type="button" className="wod-x" aria-label={`${p.title} 지우기`} onClick={() => setDelP(p)}>✕</button>}
              </span>
            ))}
            {others.length > 0 && (
              <select className="field-inline" id="wodOther" value="" disabled={locked} aria-label="다른 반 보관함에서 가져오기"
                onChange={(e) => { const p = others.find((x) => String(x.id) === e.target.value); if (p) loadPreset(p); }}>
                <option value="">다른 반 것 가져오기…</option>
                {others.map((p) => <option key={p.id} value={p.id}>{p.className ? clsLabel(p.className) : '공용'} · {p.title}</option>)}
              </select>
            )}
          </div>
        </div>
      )}
      {locked && <div className="msg" style={{ marginTop: 8 }}>진행 중에는 바꿀 수 없어요.</div>}
      <div className="field" style={{ marginTop: 10 }}>
        <label htmlFor="wodTitle">이름 <span className="muted">(학생 화면에 보여요)</span></label>
        <input id="wodTitle" value={title} maxLength={60} disabled={locked} placeholder="예: 1반 하이록스 도전" onChange={(e) => { setTitle(e.target.value); setDirty(true); }} />
      </div>
      <div className="field">
        <label>방식</label>
        <div className="row">
          {FORMAT_KEYS.map((f) => <button key={f} type="button" className={`chip ${g.format === f ? 'on' : ''}`} data-wod-format={f} disabled={locked} onClick={() => pickFormat(f)}>{FORMATS[f].name}</button>)}
        </div>
        <div className="muted" style={{ marginTop: 6 }}>{F.rule}</div>
      </div>

      <div className="field">
        <label>동작 <span className="muted">(위에서부터 하는 순서)</span></label>
        <div className="stack">
          {g.moves.map((m, i) => (
            <div key={i} className="wod-move">
              <span className="wod-move-n">{i + 1}</span>
              <input value={m.name} maxLength={30} disabled={locked} placeholder="동작 이름 (예: 스쿼트)" data-wod-move={i} aria-label={`동작 ${i + 1} 이름`} onChange={(e) => setMove(i, { name: e.target.value })} />
              {amounts && <>
                <input type="number" inputMode="numeric" min={1} max={999} value={m.val} disabled={locked} data-wod-val={i} aria-label={`동작 ${i + 1} 양`} onChange={(e) => setMove(i, { val: e.target.value === '' ? '' : Number(e.target.value) })} />
                {ro ? <span className="muted">회</span> : (
                  <select value={m.mode} disabled={locked} aria-label={`동작 ${i + 1} 단위`} onChange={(e) => setMove(i, { mode: e.target.value })}><option>회</option><option>초</option></select>
                )}
              </>}
              <button type="button" className="btn btn-outline btn-sm" disabled={locked || i === 0} aria-label="위로" onClick={() => { const a = [...g.moves]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; set({ moves: a }); }}>↑</button>
              <button type="button" className="btn btn-outline btn-sm" disabled={locked || g.moves.length <= 1} aria-label="빼기" onClick={() => set({ moves: g.moves.filter((_, k) => k !== i) })}>✕</button>
            </div>
          ))}
        </div>
        {g.moves.length < WOD_MOVE_MAX && <button type="button" className="btn btn-outline btn-sm" style={{ marginTop: 8 }} id="wodAddMove" disabled={locked} onClick={() => set({ moves: [...g.moves, { name: '', mode: '회', val: 10, order: g.moves.length + 1 }] })}>＋ 동작 더하기</button>}
      </div>

      <div className="wod-fields">
        {g.format === 'race' && <NumStep path="wod.raceRounds" value={g.raceRounds ?? raceRoundsOf(g)} info={RACE_ROUNDS} disabled={locked} onSet={(v) => set({ raceRounds: v })} />}
        {F.fields.filter((k) => k !== 'runM').map((k) => <NumStep key={k} path={`wod.${k}`} value={g[k] ?? fieldDefault(g.format, k)} info={fieldInfo(g.format, k)} disabled={locked} onSet={(v) => set({ [k]: v })} />)}
      </div>

      {g.format === 'race' && (
        <div className="field" id="wodRace">
          <label>러닝 <span className="muted">(동작마다 한 번씩)</span></label>
          <div className="row">
            {RACE_RUN.map(([k, label]) => <button key={k} type="button" className={`chip ${raceRunOf(g) === k ? 'on' : ''}`} data-wod-race={k} disabled={locked} onClick={() => set({ raceRun: k })}>{label}</button>)}
          </div>
          {raceRunOf(g) !== 'none' && (
            <div className="row" style={{ marginTop: 8 }}>
              <input id="wodRunText" value={g.runText ?? ''} maxLength={30} disabled={locked} style={{ maxWidth: 320 }} placeholder={`한 번에 달릴 양 (비우면 ${Number(g.runM) > 0 ? g.runM : 200}m)`} aria-label="러닝 양" onChange={(e) => set({ runText: e.target.value })} />
              <span className="muted">직접 적어요. 예: 강당 왕복 3번, 콘 돌아오기 5번, 40m</span>
            </div>
          )}
        </div>
      )}
      {F.runWhere.length > 0 && (
        <div className="field">
          <label>러닝</label>
          <div className="row">
            <button type="button" className={`chip ${!g.runOn ? 'on' : ''}`} disabled={locked} onClick={() => set({ runOn: false })}>없음</button>
            <button type="button" className={`chip ${g.runOn ? 'on' : ''}`} disabled={locked} id="wodRunOn" onClick={() => set({ runOn: true, runMode: 'm', runDist: Number(g.runDist) > 0 ? g.runDist : 200, runWhere: F.runWhere.includes(g.runWhere) ? g.runWhere : F.runWhere[0] })}>넣기</button>
            {g.runOn && <>
              <input value={g.runText ?? ''} maxLength={30} disabled={locked} style={{ width: 200 }} placeholder="직접 적기 (예: 강당 3바퀴)" aria-label="러닝 양 직접 적기" id="wodRunText2" onChange={(e) => set({ runText: e.target.value })} />
              <select value={g.runDist} disabled={locked || !!String(g.runText || '').trim()} aria-label="러닝 거리" onChange={(e) => set({ runDist: Number(e.target.value), runMode: 'm' })}>
                {[...new Set([...RUN_PRESETS, Number(g.runDist)])].filter((x) => x > 0).sort((a, b) => a - b).map((d) => <option key={d} value={d}>{d}m</option>)}
              </select>
              <select value={g.runWhere} disabled={locked} aria-label="러닝 위치" onChange={(e) => set({ runWhere: e.target.value })}>
                {F.runWhere.map((w) => <option key={w}>{w}</option>)}
              </select>
            </>}
          </div>
        </div>
      )}

      {F.amounts && (
        <div className="field">
          <label>3명 팀 횟수 맞추기 <span className="muted">(초 동작·달리기는 그대로)</span></label>
          <div className="row">
            {[['rate', `횟수 ${TRIO_RATE}배 (추천)`], ['plus', '몇 개 더하기'], ['none', '안 맞춤']].map(([k, label]) => (
              <button key={k} type="button" className={`chip ${trioModeOf(g) === k ? 'on' : ''}`} data-wod-trio-mode={k} disabled={locked} onClick={() => set({ trioMode: k })}>{label}</button>
            ))}
            {trioModeOf(g) === 'plus' && <input id="wodTrio" type="number" inputMode="numeric" min={0} max={50} style={{ width: 90 }} value={g.trioPlus ?? trioPlusOf(g)} disabled={locked} aria-label="3명 팀에 더할 개수"
              onChange={(e) => set({ trioPlus: e.target.value === '' ? '' : Number(e.target.value) })} />}
          </div>
          <div className="muted" id="wodTrioHelp" style={{ marginTop: 6 }}>
            {trioModeOf(g) === 'rate' && <>팀이 횟수를 나눠서 채울 때 한 사람이 하는 양이 2명 팀과 같아져요. 예: {named.filter((m) => Number(m.val) > 0).slice(0, 3).map((m) => `${m.name} ${m.val} → ${bumpVal(Number(m.val), trioBoost(g))}`).join(' · ') || '스쿼트 10 → 15'}</>}
            {trioModeOf(g) === 'plus' && <>동작마다 같은 개수를 더해요. 횟수가 적은 동작에서는 3명 팀이 불리해질 수 있어요. 예: 스쿼트 10 → {10 + trioPlusOf(g)}</>}
            {trioModeOf(g) === 'none' && <>3명 팀도 2명 팀과 같은 횟수를 해요. 모두가 각자 횟수를 다 채우는 방식일 때 알맞아요.</>}
          </div>
        </div>
      )}
      <div className="wod-preview" id="wodPreview">
        <b>학생이 체크할 칸 {info.total ? `${info.total}개` : '(시간 끝까지 반복)'}</b>
        <span className="muted"> · {info.name}{info.rounds ? ` ${info.rounds}라운드` : ''}{info.limitSec ? ` · 제한 ${Math.round(info.limitSec / 60)}분` : ''} · 예상 약 {Math.max(1, Math.round(info.estSec / 60))}분</span>
        <div className="muted" style={{ marginTop: 4 }}>{(info.cycle || info.list.filter((s) => !info.rounds || s.round == null || s.round === 1)).map((s) => `${s.label}${s.sub ? ` ${s.sub}` : ''}`).join(' → ') || '동작을 적으면 여기에 순서가 나와요'}</div>
      </div>
      {errs.length > 0 && <div className="msg msg-error">{errs.join(' · ')}</div>}
      <div className="row end" style={{ marginTop: 10 }}>
        {dirty && !locked && <span className="muted">아직 저장 안 됨</span>}
        <button type="button" className="btn btn-outline" id="wodKeep" disabled={busy || errs.length > 0} onClick={keep} title="이 반에는 적용하지 않고 보관함에만 넣어요">📁 보관함에만 넣기</button>
        <button type="button" className="btn btn-primary" id="wodSave" disabled={locked || busy || errs.length > 0 || !dirty} onClick={save}>프로그램 저장</button>
      </div>
      {delP && (
        <Modal title="보관함에서 지울까요?" onClose={() => setDelP(null)} buttons={[{ label: '취소', cls: 'btn-outline', onClick: () => setDelP(null) },
          { label: '지우기', cls: 'btn-danger', id: 'wodPresetDelOk', onClick: async () => { const id = delP.id; setDelP(null); try { setPresets(await adminWodPresetDelete(cls, id)); } catch (e) { showToast(e.message); } } }]}>
          <p>「{delP.title}」을 보관함에서 지워요. 지금 반에 적용된 프로그램은 그대로예요.</p>
        </Modal>
      )}
    </div>
  );
}

/* ── ② 짝 정하기 ── */
function PairEditor({ cls, data, locked, onSaved, showToast }) {
  const byNo = useMemo(() => Object.fromEntries(data.students.map((s) => [s.studentNo, s])), [data.students]);
  const scores = useMemo(() => levelScores(data.students), [data.students]);
  const saved = useMemo(() => data.teams.map((t) => t.members), [data.teams]);
  const [teams, setTeams] = useState(saved);
  const [out, setOut] = useState(() => new Set());        // 빠지는 학생 (결석 등)
  const [sel, setSel] = useState(null);                    // 자리 바꾸려고 고른 학번
  const [mode, setMode] = useState('');
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(teams) !== JSON.stringify(saved);
  const placed = new Set(teams.flat());
  const free = data.students.filter((s) => !placed.has(s.studentNo) && !out.has(s.studentNo));

  function auto(m) {
    setMode(m); setSel(null);
    setTeams(makePairs(data.students.filter((s) => !out.has(s.studentNo)), m, scores));
  }
  function toggleOut(no) {
    setOut((o) => { const n = new Set(o); if (n.has(no)) n.delete(no); else n.add(no); return n; });
    setTeams((ts) => ts.map((t) => t.filter((x) => x !== no)).filter((t) => t.length));
    setSel(null);
  }
  // 학생을 누르고 → 다른 학생을 누르면 자리를 바꿈 / 팀 밖 학생을 누르고 팀을 누르면 그 팀에 넣음
  function tap(no) {
    if (locked) return;
    if (sel == null) return setSel(no);
    if (sel === no) return setSel(null);
    setTeams((ts) => {
      const a = ts.map((t) => [...t]);
      const pa = a.findIndex((t) => t.includes(sel)), pb = a.findIndex((t) => t.includes(no));
      if (pa >= 0 && pb >= 0) { a[pa][a[pa].indexOf(sel)] = no; a[pb][a[pb].indexOf(no)] = sel; if (pa === pb) return ts; }
      else if (pa < 0 && pb >= 0) a[pb].push(sel);
      else if (pa >= 0 && pb < 0) a[pa].push(no);
      else a.push([sel, no]);
      return a;
    });
    setSel(null);
  }
  const removeFromTeam = (no) => setTeams((ts) => ts.map((t) => t.filter((x) => x !== no)).filter((t) => t.length));
  async function save() {
    setBusy(true);
    try {
      const d = await adminWodTeams(cls, teams);
      // 자리도 번호 순으로 자동 배치 (남학생 단상 쪽, 여학생 문 쪽)
      try { const l = await adminWodSpots(cls, autoSpots(d.teams, d.students)); d.teams = l.teams; } catch { /* 자리 SQL 전이면 자리 없이 */ }
      onSaved(d); showToast(`짝 ${teams.length}팀을 저장하고 자리를 배치했어요`);
    } catch (e) { showToast(e.message); } finally { setBusy(false); }
  }
  const chip = (no) => {
    const s = byNo[no]; if (!s) return null;
    return (
      <button key={no} type="button" className={`wod-st ${s.sex === '여' ? 'f' : s.sex === '남' ? 'm' : ''} ${sel === no ? 'sel' : ''}`} data-wod-st={no} disabled={locked} onClick={() => tap(no)}>
        <b>{s.number}</b> {s.name} <small>{scores[no] != null ? scores[no] : '–'}</small>
      </button>
    );
  };
  const mixed = (t) => new Set(t.map((no) => byNo[no]?.sex || '')).size > 1;

  return (
    <div className="card" id="wodPairs">
      <h3 style={{ marginTop: 0 }}>② 짝 정하기 <span className="muted">같은 성별끼리 · 이름 옆 숫자는 측정 기록 종합 수준(같은 성별 안에서 0~100)</span></h3>
      <div className="row">
        <button type="button" className={`btn ${mode === 'level' ? 'btn-primary' : 'btn-outline'}`} id="wodPairLevel" disabled={locked} onClick={() => auto('level')}>📊 수준 비슷한 학생끼리</button>
        <button type="button" className={`btn ${mode === 'balance' ? 'btn-primary' : 'btn-outline'}`} id="wodPairBalance" disabled={locked} onClick={() => auto('balance')}>⚖️ 팀 점수 합 비슷하게</button>
        <button type="button" className={`btn ${mode === 'random' ? 'btn-primary' : 'btn-outline'}`} id="wodPairRandom" disabled={locked} onClick={() => auto('random')}>🎲 무작위</button>
        <span className="muted">다시 누르면 새로 섞어요. 한 성별이 홀수면 한 팀은 3명이 돼요.</span>
      </div>
      {locked && <div className="msg" style={{ marginTop: 8 }}>진행 중에는 바꿀 수 없어요.</div>}

      <div className="wod-teams" id="wodTeamList">
        {teams.map((t, i) => (
          <div key={i} className={`wod-team ${mixed(t) ? 'warn' : ''}`} data-wod-pair={i}>
            <span className="wod-team-n">{i + 1}팀</span>
            {t.map((no) => <span key={no} className="wod-st-wrap">{chip(no)}{!locked && <button type="button" className="wod-x" aria-label="팀에서 빼기" onClick={() => removeFromTeam(no)}>✕</button>}</span>)}
            <span className="wod-sum" data-wod-sum={i}>합 {t.reduce((x, no) => x + (scores[no] ?? 0), 0)}</span>
            {mixed(t) && <small className="wod-warn">성별이 달라요</small>}
          </div>
        ))}
        {!teams.length && <p className="muted">위 버튼으로 짝을 지어 보세요.</p>}
      </div>
      {teams.length > 1 && (() => { const sums = teams.filter((t) => t.length === 2).map((t) => t.reduce((x, no) => x + (scores[no] ?? 0), 0)); return sums.length > 1 ? <p className="muted" id="wodSumRange" style={{ margin: '6px 0' }}>2명 팀 점수 합: 가장 낮은 팀 <b>{Math.min(...sums)}</b> ~ 가장 높은 팀 <b>{Math.max(...sums)}</b> (차이 {Math.max(...sums) - Math.min(...sums)})</p> : null; })()}
      {!locked && teams.length > 0 && <p className="muted" style={{ margin: '6px 0' }}>바꾸려면 학생을 누르고 → 바꿀 학생을 눌러요. ✕는 팀에서 빼요.</p>}

      {(free.length > 0 || out.size > 0) && (
        <div className="wod-free">
          {free.length > 0 && <div><b>아직 팀이 없는 학생</b> <span className="muted">(눌러서 팀 학생과 묶거나, 「빠짐」으로 표시)</span>
            <div className="row" style={{ marginTop: 6 }}>{free.map((s) => <span key={s.studentNo} className="wod-st-wrap">{chip(s.studentNo)}{!locked && <button type="button" className="wod-x" data-wod-out={s.studentNo} onClick={() => toggleOut(s.studentNo)}>빠짐</button>}</span>)}</div></div>}
          {out.size > 0 && <div style={{ marginTop: 8 }}><b>빠지는 학생</b> <span className="muted">(누르면 다시 넣어요)</span>
            <div className="row" style={{ marginTop: 6 }}>{[...out].map((no) => <button key={no} type="button" className="wod-st off" disabled={locked} onClick={() => toggleOut(no)}><b>{byNo[no]?.number}</b> {byNo[no]?.name}</button>)}</div></div>}
        </div>
      )}
      {!teams.length && !locked && data.students.length > 0 && (
        <details style={{ marginTop: 8 }}><summary className="muted">오늘 빠지는 학생이 있으면 먼저 표시해요</summary>
          <div className="row" style={{ marginTop: 6 }}>{data.students.map((s) => <button key={s.studentNo} type="button" className={`wod-st ${out.has(s.studentNo) ? 'off' : ''}`} data-wod-pre={s.studentNo} onClick={() => toggleOut(s.studentNo)}><b>{s.number}</b> {s.name}</button>)}</div>
        </details>
      )}
      <div className="row end" style={{ marginTop: 10 }}>
        {dirty && !locked && <span className="muted">아직 저장 안 됨 · 저장하면 진행판은 처음으로 돌아가요(지난 기록은 남아요)</span>}
        <button type="button" className="btn btn-primary" id="wodPairSave" disabled={locked || busy || !dirty || !teams.length} onClick={save}>짝 저장</button>
      </div>
    </div>
  );
}

/* ── 자리 배치 ── */
function SpotEditor({ cls, teams, students, onTeams, showToast }) {
  const by = useMemo(() => Object.fromEntries(students.map((s) => [s.studentNo, s])), [students]);
  const tone = (t) => { const k = new Set(t.members.map((no) => by[no]?.sex || '')); return k.size > 1 ? '' : k.has('남') ? 'm' : k.has('여') ? 'f' : ''; };
  const save = async (spots, msg) => {
    onTeams((ts) => ts.map((t) => (spots[t.id] ? { ...t, pos: spots[t.id] } : t)));
    try { const l = await adminWodSpots(cls, spots); onTeams(() => l.teams); if (msg) showToast(msg); }
    catch (e) { showToast(/function|does not exist|schema cache|column/i.test(e.message) ? '「수행_자리배치」 SQL을 먼저 실행해 주세요' : e.message); }
  };
  if (!teams.length) return null;
  const none = !teams.some((t) => t.pos);
  return (
    <div className="card" id="wodSpots">
      <div className="row between">
        <h3 style={{ margin: 0 }}>③ 자리 배치 <span className="muted">파랑 = 남학생 팀(단상 쪽) · 분홍 = 여학생 팀(문 쪽) · 동그라미를 끌어서 옮겨요</span></h3>
        <button type="button" className="btn btn-outline" id="wodSpotAuto" onClick={() => save(autoSpots(teams, students), '번호 순으로 다시 배치했어요')}>↺ 번호 순 자동 배치</button>
      </div>
      {none ? <p className="muted">「번호 순 자동 배치」를 누르면 자리가 정해져요.</p>
        : <WodMap teams={teams} tone={tone} onMove={(id, pos) => save({ [id]: pos })} />}
      <p className="muted" style={{ marginBottom: 0 }}>학생 화면에도 같은 그림이 나오고, 자기 팀 자리가 주황색으로 보여요.</p>
    </div>
  );
}

/** 결과 엑셀: 팀 순위 + 학생별(선생님 체크) */
async function exportResult(XLSX, info, teams, name) {
  const ranked = rankTeams(teams || []);
  const rows = [['순위', '팀', '인원', '완료 칸', '어디까지', '기록'], ...ranked.map((t) => [t.rank, t.names.join(' · '), t.members.length, t.done,
    t.finMs != null ? '완주' : info ? progressTextSafe(info, t.done) : '', t.finMs != null ? mmss(t.finMs) : t.lastMs != null ? `${mmss(t.lastMs)} (마지막 체크)` : ''])];
  const per = [['번호', '이름', '팀 순위', '팀', '완료 칸', '기록', '감점 체크', '결석'], ...ranked.flatMap((t) => (t.people || []).map((p) => [p.number, p.name, t.rank, t.names.join(' · '), t.done,
    t.finMs != null ? mmss(t.finMs) : '', Number(t.flags?.[p.no]) || 0, (t.absent || []).includes(p.no) ? '결석' : ''])).sort((a, b) => a[0] - b[0])];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), '팀 결과');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(per), '학생별');
  XLSX.writeFile(wb, `${name}.xlsx`);
}

/** 모든 반 · 모든 회차의 학생별 참여 결과 — 반마다 시트 하나, 학생 한 줄에 회차별 칸이 옆으로 (2026-12-15) */
async function exportAllRuns() {
  const XLSX = await import('xlsx');
  const ov = await adminOverview();
  const classes = [...new Set((ov.students || []).map((s) => s.className))].sort((a, b) => String(a).localeCompare(String(b), 'ko', { numeric: true }));
  const wb = XLSX.utils.book_new();
  const sum = [['반', '회차', '날짜·시각', '프로그램', '방식', '팀 수', '참여', '결석', '팀 없음', '완주 팀']];
  for (const c of classes) {
    const runs = (await adminWodHistory(c)).slice().sort((a, b) => new Date(a.startedAt) - new Date(b.startedAt));
    const studs = ov.students.filter((s) => s.className === c);
    const day = (t) => new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
    const head = ['번호', '이름'], rows = studs.map((s) => [s.number, s.name]), joined = studs.map(() => 0), flags = studs.map(() => 0);
    runs.forEach((r, k) => {
      const info = Object.keys(r.program || {}).length ? wodInfo(r.program) : null, ranked = rankTeams(r.teams || []);
      head.push(...['참여', '팀', '팀 순위', '어디까지', '기록', '감점 체크'].map((h) => `${k + 1}회(${day(r.startedAt)}) ${h}`));
      let nJoin = 0, nAbs = 0, nNone = 0;
      studs.forEach((s, i) => {
        const t = ranked.find((x) => (x.members || []).includes(s.studentNo));
        if (!t) { nNone += 1; rows[i].push('팀 없음', '', '', '', '', ''); return; }
        const absent = (t.absent || []).includes(s.studentNo), fl = Number(t.flags?.[s.studentNo]) || 0;
        if (absent) nAbs += 1; else { nJoin += 1; joined[i] += 1; }
        flags[i] += fl;
        rows[i].push(absent ? '결석' : '참여', t.names.join(' · '), t.rank, t.finMs != null ? '완주' : info ? progressTextSafe(info, t.done) : `${t.done}칸`,
          t.finMs != null ? mmss(t.finMs) : t.lastMs != null ? `${mmss(t.lastMs)} (마지막 체크)` : '', fl);
      });
      sum.push([clsLabel(c), k + 1, day(r.startedAt), r.title || '', info?.name || '', ranked.length, nJoin, nAbs, nNone, ranked.filter((t) => t.finMs != null).length]);
    });
    head.push('참여 횟수', '감점 체크 합계');
    rows.forEach((row, i) => row.push(joined[i], flags[i]));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ...rows]), `${String(c).replace(/반$/, '')}반`.slice(0, 31));
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sum), '회차 요약');
  const d = new Date();
  XLSX.writeFile(wb, `프로그램수행_참여결과_${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.xlsx`);
}

/* ── ④ 지난 기록 ── */
function History({ cls, stamp, showToast }) {
  const [list, setList] = useState(null);
  const [open, setOpen] = useState(null);
  const [del, setDel] = useState(null);
  const load = () => adminWodHistory(cls).then(setList).catch(() => setList([]));
  useEffect(() => { void load(); }, [cls, stamp]);   // eslint-disable-line react-hooks/exhaustive-deps
  const when = (t) => new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
  if (!list) return null;
  return (
    <div className="card" id="wodHistory">
      <h3 style={{ marginTop: 0 }}>⑤ 지난 기록 <span className="muted">끝내거나 다시 시작하면 저절로 저장돼요 · 최근 {list.length}번</span></h3>
      <div className="row" style={{ marginBottom: 8 }}>
        <button type="button" className="btn btn-primary btn-sm" id="wodExportAll" onClick={() => exportAllRuns().catch((e) => showToast(e.message))}>모든 반 참여 결과 내려받기 (.xlsx)</button>
        <span className="muted">반마다 시트 하나 · 학생별로 회차마다 참여·결석·기록·감점 체크</span>
      </div>
      {!list.length && <p className="muted">아직 저장된 기록이 없어요.</p>}
      {list.map((r) => {
        const info = Object.keys(r.program || {}).length ? wodInfo(r.program) : null, ranked = rankTeams(r.teams || []);
        return (
          <div key={r.id} className="wod-hist" data-wod-hist={r.id}>
            <div className="row between">
              <button type="button" className="wod-hist-t" onClick={() => setOpen(open === r.id ? null : r.id)}>{open === r.id ? '▾' : '▸'} <b>{when(r.startedAt)}</b> {r.title || info?.name} <span className="muted">· {ranked.length}팀{info?.total ? ` · 완주 ${ranked.filter((t) => t.finMs != null).length}팀` : ''}</span></button>
              <span className="row">
                <button type="button" className="btn btn-outline btn-sm" onClick={async () => exportResult(await import('xlsx'), info, r.teams, `프로그램수행_${clsLabel(cls)}_${new Date(r.startedAt).toLocaleDateString('ko-KR').replace(/[. ]+/g, '-').replace(/-$/, '')}`)}>내려받기</button>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setDel(r)}>지우기</button>
              </span>
            </div>
            {open === r.id && info && <div className="wod-hist-body">{ranked.map((t) => (
              <div key={t.id} className="wod-trow"><BoardRow t={t} info={info} />
                <span className="wod-tinfo"><small className="muted">{[...(t.people || []).filter((p) => (t.absent || []).includes(p.no)).map((p) => `${p.name} 결석`), ...(t.people || []).filter((p) => Number(t.flags?.[p.no]) > 0).map((p) => `${p.name} 체크 ${t.flags[p.no]}`)].join(' · ')}</small></span></div>
            ))}</div>}
          </div>
        );
      })}
      {del && (
        <Modal title="이 기록을 지울까요?" onClose={() => setDel(null)} buttons={[{ label: '취소', cls: 'btn-outline', onClick: () => setDel(null) },
          { label: '지우기', cls: 'btn-danger', id: 'wodHistDelOk', onClick: async () => { const id = del.id; setDel(null); try { await adminWodHistoryDelete(id); await load(); showToast('지웠어요'); } catch (e) { showToast(e.message); } } }]}>
          <p>{when(del.startedAt)} {del.title} 기록을 지워요. 되돌릴 수 없어요.</p>
        </Modal>
      )}
    </div>
  );
}

/** 학생 화면 미리보기 — 선생님이 화면을 보여 주며 설명할 때. 서버에는 아무것도 저장하지 않음 */
function Preview({ cls, data, info, onClose }) {
  const api = useMemo(() => makeDemoApi(data.program, data.title, info.total, info.limitSec), [data, info]);
  const [, force] = useState(0);
  const btn = (label, fn, id) => <button className="hbtn" type="button" id={id} onClick={() => { fn(); force((x) => x + 1); }}>{label}</button>;
  return (
    <div className="preview-bg" id="wodPreviewScreen">
      <WodApp student={{ className: cls, number: 1, name: '학생 화면 미리보기' }} api={api}
        demo={<>{btn('▶ 시작', api.start, 'wodDemoStart')}{btn('■ 끝내기', api.end, 'wodDemoEnd')}{btn('처음으로', api.reset, 'wodDemoReset')}<button className="hbtn" type="button" id="wodDemoClose" onClick={onClose}>✕ 닫기</button></>} />
    </div>
  );
}

/* ── ③ 진행 · 실시간 현황 ── */
function LiveBoard({ cls, live, info, trio, title, unsaved, hasProgram, onControl, onFlag, onAbsent, onPreview, busy }) {
  const now = useServerNow(live.now);
  const [confirm, setConfirm] = useState(null);
  const boardRef = useRef(null);
  const startMs = live.startedAt ? Date.parse(live.startedAt) : null;
  const elapsed = startMs != null ? now - startMs : null;
  const limitMs = live.limitSec ? live.limitSec * 1000 : null;
  const timeUp = live.phase === 'run' && limitMs != null && elapsed >= limitMs;
  const phase = timeUp ? 'end' : live.phase;
  const counting = phase === 'run' && elapsed < 0;
  const ranked = rankTeams(live.teams || []);
  const fin = ranked.filter((t) => t.finMs != null).length;
  const endMs = live.endedAt ? Date.parse(live.endedAt) - startMs : limitMs != null ? Math.min(limitMs, elapsed ?? 0) : elapsed;
  const clockTxt = phase === 'wait' ? '0:00' : counting ? `출발 ${Math.ceil(-elapsed / 1000)}초 전`
    : phase === 'end' ? mmss(endMs) : limitMs != null ? `${mmss(elapsed)} / ${mmss(limitMs)}` : mmss(elapsed);
  const canStart = hasProgram && ranked.length > 0 && !unsaved;

  async function download() {
    const XLSX = await import('xlsx');
    await exportResult(XLSX, info, live.teams, `프로그램수행_${clsLabel(cls)}`);
  }

  return (
    <div className="card wod-live" id="wodLive" ref={boardRef}>
      <div className="row between">
        <h3 style={{ margin: 0 }}>④ 진행 <span className="muted">{phase === 'wait' ? '시작 전' : phase === 'run' ? (counting ? '출발 대기' : '진행 중') : '끝남'} · {ranked.length}팀{phase !== 'wait' && info?.total ? ` · 완주 ${fin}팀` : ''}</span></h3>
        <div className="row">
          {phase === 'wait' && <button type="button" className="btn btn-primary" id="wodStart" disabled={busy || !canStart} onClick={() => setConfirm('start')}>▶ 시작</button>}
          {phase === 'run' && <button type="button" className="btn btn-danger" id="wodEnd" disabled={busy} onClick={() => setConfirm('end')}>■ 끝내기</button>}
          {phase === 'end' && <button type="button" className="btn btn-primary" id="wodAgain" disabled={busy || !canStart} onClick={() => setConfirm('start')}>▶ 다시 시작</button>}
          {phase !== 'run' && live.startedAt && <button type="button" className="btn btn-outline" id="wodReset" disabled={busy} onClick={() => setConfirm('reset')}>처음으로</button>}
          {phase === 'end' && <button type="button" className="btn btn-outline" onClick={download}>결과 내려받기</button>}
          <button type="button" className="btn btn-outline" id="wodPreviewBtn" disabled={!hasProgram || unsaved} onClick={onPreview}>🎬 학생 화면 미리보기</button>
          <button type="button" className="btn btn-outline" id="wodFull" onClick={() => { const el = boardRef.current; if (document.fullscreenElement) document.exitFullscreen(); else el?.requestFullscreen?.().catch(() => {}); }}>⛶ 크게 보기</button>
        </div>
      </div>
      {!canStart && phase === 'wait' && <div className="msg" style={{ marginTop: 8 }}>{!hasProgram ? '① 프로그램을 저장하고 ' : ''}{!ranked.length ? '② 짝을 저장하면 ' : ''}시작할 수 있어요.</div>}
      {unsaved && phase !== 'run' && <div className="msg msg-error" id="wodUnsaved" style={{ marginTop: 8 }}>① 프로그램에 <b>저장 안 된 변경</b>이 있어요. 「프로그램 저장」을 눌러야 학생 화면에 적용돼요. (지금 시작하면 예전 내용으로 진행돼서 시작을 막아 두었어요)</div>}
      {info && <div className="wod-applied" id="wodApplied">지금 적용된 프로그램: <b>{title || info.name}</b> · {info.name}{info.rounds ? ` ${info.rounds}라운드` : ''} · {info.total ? `체크 ${info.total}칸` : '시간 끝까지 반복'}{info.limitSec ? ` · 제한 ${Math.round(info.limitSec / 60)}분` : ''}</div>}
      <div className={`wod-tclock ${counting ? 'count' : ''}`} id="wodTClock">{clockTxt}</div>
      <div className="wod-tboard" id="wodTBoard">
        {info && ranked.map((t) => {
          const stale = phase === 'run' && (!t.seenAt || now - Date.parse(t.seenAt) > 20000);
          return (
            <div key={t.id} className="wod-trow">
              <BoardRow t={t} info={info} big />
              <span className="wod-tinfo">
                {presentCount(t) >= 3 && trio && <small className="wod-trio" data-wod-trio={t.id}>3명 · {boostText(trio)}</small>}
                {t.finMs == null && t.lastMs != null && <small className="muted">마지막 체크 {mmss(t.lastMs)}</small>}
                {stale && <small className="wod-warn" data-wod-stale={t.id}>📴 접속 안 함</small>}
              </span>
              <div className="wod-flags">
                {(t.people || []).map((p) => {
                  const n = Number(t.flags?.[p.no]) || 0, ab = (t.absent || []).includes(p.no);
                  return (
                    <span key={p.no} className={`wod-flag ${ab ? 'absent' : ''}`} data-wod-flag={p.no} data-n={n} data-absent={ab ? '1' : '0'}>
                      <b>{p.number} {p.name}</b>
                      <button type="button" className={`wod-ab ${ab ? 'on' : ''}`} data-wod-absent={p.no} onClick={() => onAbsent(t.id, p.no, !ab)}>결석</button>
                      {Array.from({ length: WOD_FLAG_MAX }, (_, k) => (
                        <button key={k} type="button" className={k < n ? 'on' : ''} disabled={ab} aria-label={`${p.name} 감점 ${k + 1}`} onClick={() => onFlag(t.id, p.no, n === k + 1 ? k : k + 1)} />
                      ))}
                      <em>{n || ''}</em>
                    </span>
                  );
                })}
              </div>
            </div>
          );
        })}
        {ranked.length > 0 && <p className="muted" style={{ marginBottom: 0 }}>「결석」을 누르면 그 학생은 빠진 것으로 표시돼요(다시 누르면 풀려요). 네모는 감점 체크 칸이에요. 열심히 하지 않을 때마다 한 칸씩 누르고, 마지막 칸을 다시 누르면 한 칸 지워져요. 학생 화면에는 감점이 안 보여요. 「크게 보기」에서도 똑같이 누를 수 있어요.</p>}
        {!ranked.length && <p className="muted">아직 팀이 없어요.</p>}
      </div>
      {confirm && (
        <Modal title={confirm === 'start' ? '시작할까요?' : confirm === 'end' ? '끝낼까요?' : '처음으로 돌릴까요?'} onClose={() => setConfirm(null)}
          buttons={[{ label: '취소', cls: 'btn-outline', onClick: () => setConfirm(null) },
            { label: confirm === 'start' ? '시작' : confirm === 'end' ? '끝내기' : '처음으로', id: 'wodConfirmOk', cls: confirm === 'start' ? 'btn-primary' : 'btn-danger', onClick: () => { const a = confirm; setConfirm(null); onControl(a); } }]}>
          {confirm === 'start' && <p>10초 뒤 모든 팀의 시계가 같이 출발해요. {live.startedAt ? '지금 기록은 「지난 기록」에 남고 새로 시작해요. ' : ''}학생들이 「프로그램 수행」 화면을 열어 두었는지 확인해 주세요.</p>}
          {confirm === 'end' && <p>지금 상태로 멈춰요. 학생 화면에서 더 체크할 수 없어요.</p>}
          {confirm === 'reset' && <p>시작 전으로 돌려요. 지금 기록은 「지난 기록」에 남아요. 프로그램과 짝은 그대로예요.</p>}
        </Modal>
      )}
    </div>
  );
}

export default function AdminWod({ cls }) {
  const [data, setData] = useState(null);
  const [live, setLive] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, showToast] = useToast();
  const [preview, setPreview] = useState(false);
  const [unsaved, setUnsaved] = useState(false);

  useEffect(() => {
    let alive = true;
    adminWodGet(cls).then((d) => { if (alive) { setData(d); setLive(d); } }).catch((e) => { if (alive) setError(e.message); });
    const id = setInterval(() => { if (!document.hidden) adminWodLive(cls).then((d) => { if (alive) { setLive(d); setError(''); } }).catch(() => {}); }, WOD_POLL_MS);
    return () => { alive = false; clearInterval(id); };
  }, [cls]);

  const info = useMemo(() => (data && Object.keys(data.program || {}).length ? wodInfo(data.program) : null), [data]);
  if (error && !data) return <div className="msg msg-error">{/function|does not exist|schema cache/i.test(error) ? '서버 준비가 아직 안 됐어요. 「프로그램_수행」 SQL을 먼저 실행해 주세요.' : error}</div>;
  if (!data || !live) return <div className="card">불러오는 중…</div>;
  const locked = live.phase === 'run' && !(live.limitSec && live.startedAt && Date.parse(live.now) > Date.parse(live.startedAt) + live.limitSec * 1000);
  const saved = (d) => { setData(d); setLive(d); };

  async function control(action) {
    setBusy(true);
    try { setLive(await adminWodControl(cls, action)); showToast(action === 'start' ? '10초 뒤 출발해요!' : action === 'end' ? '끝냈어요. 기록을 저장했어요' : '처음으로 돌렸어요'); }
    catch (e) { showToast(e.message); } finally { setBusy(false); }
  }

  async function flag(teamId, no, n) {
    setLive((l) => l && { ...l, teams: l.teams.map((t) => (t.id === teamId ? { ...t, flags: { ...t.flags, [no]: n } } : t)) });
    try { setLive(await adminWodFlag(teamId, no, n)); } catch (e) { showToast(e.message); }
  }
  async function absent(teamId, no, on) {
    setLive((l) => l && { ...l, teams: l.teams.map((t) => (t.id === teamId ? { ...t, absent: on ? [...(t.absent || []), no] : (t.absent || []).filter((x) => x !== no) } : t)) });
    try { setLive(await adminWodAbsent(teamId, no, on)); }
    catch (e) { showToast(/function|does not exist|schema cache/i.test(e.message) ? '「수행_결석체크」 SQL을 먼저 실행해 주세요' : e.message); }
  }
  const trio = info ? trioBoost(data.program) : null;
  const board = <LiveBoard cls={cls} live={live} info={info} trio={FORMATS[info?.format]?.amounts ? trio : null} title={data.title} unsaved={unsaved && !!info} hasProgram={!!info} onControl={control} onFlag={flag} onAbsent={absent} onPreview={() => setPreview(true)} busy={busy} />;
  return (
    <div className="stack" id="adminWod">
      {live.phase !== 'wait' && board}
      <ProgramEditor key={`p-${cls}`} cls={cls} data={data} locked={locked} onSaved={saved} onDirty={setUnsaved} showToast={showToast} />
      <PairEditor key={`t-${cls}-${data.teams.map((t) => t.id).join(',')}`} cls={cls} data={data} locked={locked} onSaved={saved} showToast={showToast} />
      <SpotEditor cls={cls} teams={live.teams} students={data.students} showToast={showToast}
        onTeams={(fn) => setLive((l) => l && { ...l, teams: fn(l.teams) })} />
      {live.phase === 'wait' && board}
      <History cls={cls} stamp={`${live.results ?? ''}-${live.phase}-${live.startedAt}`} showToast={showToast} />
      {preview && info && <Preview cls={cls} data={data} info={info} onClose={() => setPreview(false)} />}
      {toast}
    </div>
  );
}
