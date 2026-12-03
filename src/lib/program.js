// 훈련 방식(형식)별 프로그램 규칙 — 움직임 교과서 '하이브리드 훈련장'(train.html)의 구성 방식을 학교 수업용으로 줄인 것.
// 진행표(timeline)는 미리 보기·예상 시간·'바로 해 보기' 타이머가 같이 쓴다.
// 빈칸 검사(programErrors)는 supabase/schema.sql 의 design_errors 와 같은 규칙이어야 한다.
import { MOVE_COUNT, MOVE_AREAS, REP_SEC, DEFAULT_RUN_PACE } from './content';

// 러닝 위치 — 라운드가 있는 방식(서킷·포타임)은 사양대로 라운드 시작/끝/동작 사이, 나머지는 프로그램 시작 전/마지막
const ROUND_RUN = ['라운드 시작', '라운드 끝', '동작 사이'];
// 예전 값 → 새 값 (저장된 설계도 호환)
export const RUN_WHERE_ALIAS = { 라운드마다: '라운드 끝' };

export const FORMATS = {
  circuit: {
    good: '여러 부위를 쉬지 않고 이어서 해요. 근지구력과 심폐지구력을 같이 키워요.',
    steps: ['장소에 동작 5개의 자리(스테이션)를 정해요. 아래 지도에서 끌어다 놓으면 돼요.', '한 자리에서 정한 횟수·시간만큼 하고, 동작 사이 휴식 동안 다음 자리로 걸어가요.', '5개를 다 돌면 1라운드예요. 라운드 사이 휴식 뒤 다시 1번 자리부터 시작해요.'],
    start: '처음이면 2~3라운드, 동작 사이 휴식 15~20초가 알맞아요.',
    name: '서킷', ko: '동작을 차례로 돌기', from: 'F45식 스테이션',
    rule: '동작을 정한 횟수·시간만큼 하고 다음 동작으로 넘어가요. 다섯 동작을 다 하면 한 바퀴예요.',
    tip: '동작 사이 휴식으로 자세를 다시 잡을 시간을 주세요.',
    fields: ['rounds', 'restMove', 'restRound'], amounts: true, runWhere: ROUND_RUN,
  },
  fortime: {
    together: true,
    good: '같은 프로그램을 다음 시간에 또 해서, 걸린 시간이 줄었는지 비교하기 좋아요.',
    steps: ['몇 라운드 할지 정해요. 보통 2~4라운드예요.', '정해진 휴식 없이 최대한 빨리 해요. 힘들면 스스로 잠깐 쉬어도 돼요.', '시간 제한 안에 다 끝내면, 걸린 시간이 내 기록이에요.'],
    start: '처음이면 2라운드, 시간 제한 10~12분으로 시작해 보세요.',
    name: '포타임', ko: '정해진 양을 빨리', from: '크로스핏 와드 (For Time)',
    rule: '정한 라운드만큼 목록을 최대한 빨리 끝내요. 기록은 걸린 시간이에요.',
    tip: '너무 길어지지 않게 시간 제한을 둬요. 지난 기록보다 빨라졌는지 비교하면 점진성의 원리를 확인할 수 있어요.',
    fields: ['rounds', 'cap'], amounts: true, runWhere: ROUND_RUN,
  },
  amrap: {
    together: true,
    good: '시간이 정해져 있어 수업 시간에 맞추기 쉽고, 내 속도로 할 수 있어요.',
    steps: ['전체 시간을 정해요. 예를 들어 10분.', '1번 동작부터 5번까지 하고, 다시 1번부터 계속 반복해요.', '시간이 끝났을 때 "몇 라운드 + 몇 동작" 했는지가 내 기록이에요.'],
    start: '처음이면 8~10분, 동작마다 횟수는 조금 적게 정해 보세요.',
    name: 'AMRAP', ko: '시간 안에 최대한 많이', from: '크로스핏 와드 (As Many Rounds As Possible)',
    rule: '정한 시간 동안 목록을 계속 반복해요. 기록은 "몇 라운드 + 몇 동작"이에요.',
    tip: '처음에 힘을 다 쓰면 뒤에서 멈춰요. 끝까지 같은 속도를 지키는 게 요령이에요.',
    fields: ['min'], amounts: true, runWhere: ['시작 전', '마지막'],
  },
  emom: {
    together: true,
    good: '쉬는 시간이 저절로 생겨서 자세를 끝까지 지키기 좋아요.',
    steps: ['전체 시간과 간격을 정해요. 보통 1분 간격이에요.', '간격이 시작되면 그 차례 동작을 정한 횟수만큼 하고, 남은 시간은 쉬어요.', '다음 간격에는 다음 동작을 해요. 5번까지 하면 다시 1번부터.'],
    start: '처음이면 10분, 1분 간격, 30~40초 안에 끝낼 수 있는 횟수로 정해요.',
    name: 'EMOM', ko: '매 분 시작마다', from: '크로스핏 와드 (Every Minute On the Minute)',
    rule: '간격이 시작될 때 한 동작을 정한 횟수만큼 하고, 남은 시간은 쉬어요. 동작은 차례로 돌아가요.',
    tip: '간격의 2/3 안에 끝낼 수 있는 횟수로 정해야 쉬는 시간이 생겨요.',
    fields: ['min', 'every'], amounts: true, runWhere: ['시작 전', '마지막'],
  },
  tabata: {
    together: true,
    good: '짧은 시간에 심장을 빨리 뛰게 해요. 순발력과 심폐지구력에 좋아요.',
    steps: ['운동 시간·휴식 시간·몇 번 할지 정해요. 기본은 20초 운동, 10초 휴식, 10번이에요.', '운동 시간에는 최대한 많이, 휴식 시간에는 완전히 쉬어요.', '동작은 1번 → 5번 차례로 돌아가요. 횟수는 따로 안 정해요.'],
    start: '처음이면 운동 20초·휴식 10~20초, 8~10번이 알맞아요.',
    name: '타바타', ko: '20초 운동·10초 휴식', from: '인터벌 훈련',
    rule: '짧게 최대 강도로 운동하고 쉬기를 반복해요. 동작은 차례로 돌아가요.',
    tip: '짧지만 아주 힘들어요. 준비 운동을 충분히 한 뒤에 하세요.',
    fields: ['work', 'rest', 'rounds'], amounts: false, runWhere: ['시작 전', '마지막'],
  },
  race: {
    good: '달리기와 근력 운동을 번갈아 해서 하이브리드 체력을 가장 직접 키워요.',
    steps: ['한 번 달릴 거리를 정해요. 예를 들어 200m.', '달리기 → 동작 1 → 달리기 → 동작 2 … 이렇게 5번 반복해요.', '시간 제한 안에 끝내는 게 목표예요. 달린 뒤 바로 자세를 잡는 게 핵심이에요.'],
    start: '처음이면 한 번에 100~200m, 시간 제한 15분으로 시작해 보세요.',
    name: '하이록스식', ko: '달리기 + 스테이션', from: '하이록스 방식',
    rule: '달리기와 동작(스테이션)을 번갈아 해요. 달리기 → 동작 1 → 달리기 → 동작 2 …',
    tip: '달리기에서 힘을 아껴야 스테이션에서 자세가 무너지지 않아요.',
    fields: ['runM', 'cap'], amounts: true, runWhere: [],
  },
};
export const FORMAT_KEYS = Object.keys(FORMATS);

// 칸 이름·단위·범위·기본값
export const FIELDS = {
  rounds: { label: '라운드(바퀴)', unit: '번', min: 1, max: 20, def: 3, help: '동작 5개를 다 하면 1라운드예요.', presets: [2, 3, 4, 5] },
  restMove: { label: '동작 사이 휴식', unit: '초', min: 0, max: 180, def: 15, help: '한 동작을 끝내고 다음 자리로 가면서 숨 고르는 시간', presets: [0, 10, 15, 20, 30] },
  restRound: { label: '라운드 사이 휴식', unit: '초', min: 0, max: 300, def: 60, help: '5개를 다 돌고 쉬는 시간', presets: [30, 60, 90, 120] },
  cap: { label: '시간 제한', unit: '분', min: 3, max: 30, def: 15, help: '이 시간이 되면 다 못 했어도 멈춰요', presets: [8, 10, 12, 15, 20] },
  min: { label: '전체 시간', unit: '분', min: 3, max: 20, def: 10, help: '프로그램 전체를 하는 시간', presets: [6, 8, 10, 12, 15] },
  every: { label: '간격', unit: '분', min: 1, max: 3, def: 1, help: '몇 분마다 새 동작을 시작할지', presets: [1, 2, 3] },
  work: { label: '운동', unit: '초', min: 10, max: 60, def: 20, help: '한 번 운동하는 시간', presets: [20, 30, 40, 45] },
  rest: { label: '휴식', unit: '초', min: 5, max: 60, def: 10, help: '한 번 쉬는 시간', presets: [10, 15, 20, 30] },
  runMin: { label: '러닝 시간', unit: '분', min: 1, max: 30, def: 3, help: '정한 시간 동안 내 속도로 달려요', presets: [2, 3, 5, 10] },
  runM: { label: '한 번 달리기', unit: 'm', min: 50, max: 400, def: 200, help: '동작 앞마다 달리는 거리', presets: [100, 200, 300, 400] },
};
// 타바타는 '몇 번'(운동+휴식 한 쌍)이라 설명·추천값이 다름
export const fieldInfo = (format, k) => (format === 'tabata' && k === 'rounds'
  ? { ...FIELDS[k], label: '몇 번', help: '운동+휴식 한 쌍을 몇 번 할지. 동작은 차례로 돌아가요.', presets: [8, 10, 15, 20] }
  : FIELDS[k]);
export const RUN_PRESETS = [100, 200, 400, 800, 1000];
/** 러닝 위치 설명 */
export const RUN_WHERE_INFO = {
  '라운드 시작': '라운드마다 시작할 때 한 번',
  '라운드 끝': '라운드마다 끝날 때 한 번',
  '동작 사이': '동작과 동작 사이마다',
  '시작 전': '프로그램 시작 전에 한 번 (준비 운동처럼)',
  '마지막': '프로그램 맨 끝에 한 번 (마무리)',
};

/**
 * 장소에 자리 정하기는 '자리를 옮겨 다니는' 방식만:
 *  - 서킷: 스테이션을 차례로 돌아요 / 하이록스: 달리기 구간과 스테이션 구역을 오가요
 *  - 포타임·AMRAP·EMOM·타바타(크로스핏식): 모두 자기 자리에 도구를 두고, 같은 시계에 맞춰 같은 동작을 동시에 해요 → 자리 배치 없음
 */
export const PLACE_FORMATS = ['circuit', 'race'];
export const TOGETHER_NOTE = '모두 자기 자리에 필요한 도구를 두고, 같은 시계에 맞춰 같은 동작을 동시에 해요. 동작마다 자리를 옮기지 않아서 장소 배치는 하지 않아요.';
/** 러닝을 넣었는지 (선택 항목). 하이록스식은 방식 자체에 달리기가 있음 */
export const runIsOn = (g) => (typeof g.runOn === 'boolean' ? g.runOn : Number(g.runDist) > 0);

/** 장소 — 동작 자리(스테이션) 배치용. 배치는 선택 사항(제출 조건 아님) */
export const PLACES = {
  gym: { name: '체육관', desc: '농구 코트' },
  field: { name: '운동장', desc: '트랙이 있는 운동장' },
  hall: { name: '다목적실', desc: '매트를 까는 좁은 공간' },
};
export const PLACE_KEYS = Object.keys(PLACES);
/** 기본 자리 (오각형으로 한 바퀴) */
export const DEFAULT_SPOTS = [{ x: 22, y: 28 }, { x: 50, y: 18 }, { x: 78, y: 28 }, { x: 70, y: 76 }, { x: 30, y: 76 }];

/** 순서대로 늘어놓은 동작 번호 목록으로 order 를 1~5 로 다시 매김 */
export function applyOrder(g, idxList) {
  const next = structuredClone(g);
  idxList.forEach((i, pos) => { next.moves[i].order = pos + 1; });
  return next;
}

// 타바타는 라운드 기본값이 다름 (다섯 동작을 두 바퀴)
export const fieldDefault = (format, k) => (format === 'tabata' && k === 'rounds' ? 10 : FIELDS[k].def);

const num = (v) => (v === '' || v == null ? NaN : Number(v));
export const formatOf = (g) => (FORMATS[g?.format] ? g.format : 'circuit');

/** 순서대로 정렬한 동작 (순서를 안 정한 동작은 뒤에) */
export function orderedMoves(g) {
  return g.moves.map((m, i) => ({ ...m, i }))
    .sort((a, b) => (Number(a.order) || 99) - (Number(b.order) || 99) || a.i - b.i);
}
const moveSec = (m) => (num(m.val) > 0 ? (m.mode === '초' ? num(m.val) : num(m.val) * REP_SEC) : 0);
const amountTxt = (m) => (num(m.val) > 0 ? `${m.val}${m.mode}` : '');
const paceOf = (runSec) => (runSec ? (runSec * 1.15) / 1000 : DEFAULT_RUN_PACE);

/**
 * 진행표. seg = { kind: 'work'|'rest'|'run'|'amrap', label, sub, dur(초, 정해진 시간이면), est(예상 초) }
 * dur 가 없으면 '다 했으면 누르기'로 넘어감 (횟수 동작·달리기)
 */
export function timeline(g, runSec) {
  const f = formatOf(g), P = (k) => (num(g[k]) >= 0 ? num(g[k]) : fieldDefault(f, k));
  const ms = orderedMoves(g).filter((m) => String(m.name || '').trim() || num(m.val) > 0);
  const pace = paceOf(runSec);
  const segs = [];
  const work = (m, extra = {}) => ({ kind: 'work', label: m.name || `동작 ${m.i + 1}`, sub: amountTxt(m), dur: m.mode === '초' && num(m.val) > 0 ? num(m.val) : null, est: moveSec(m), area: m.area, ...extra });
  const rest = (s, label = '휴식') => (s > 0 ? { kind: 'rest', label, sub: `${s}초`, dur: s, est: s } : null);
  const run = (d) => (d > 0 ? { kind: 'run', label: '러닝', sub: `${d}m`, dur: null, est: Math.round(d * pace) } : null);
  const runT = (mn) => (mn > 0 ? { kind: 'run', label: '러닝', sub: `${mn}분`, dur: mn * 60, est: mn * 60 } : null);
  const push = (s) => { if (s) segs.push(s); };
  const on = f !== 'race' && runIsOn(g);
  const byTime = g.runMode === '분';
  const runAmt = on ? (byTime ? (num(g.runMin) > 0 ? num(g.runMin) : 0) : (num(g.runDist) > 0 ? num(g.runDist) : 0)) : 0;
  const runSeg = () => (byTime ? runT(runAmt) : run(runAmt));
  const where = on ? RUN_WHERE_ALIAS[g.runWhere] || g.runWhere : '';
  if (f !== 'race' && where === '시작 전') push(runSeg());
  if (f === 'circuit' || f === 'fortime') {
    const R = Math.max(1, P('rounds'));
    for (let r = 0; r < R; r++) {
      if (where === '라운드 시작') push(runSeg());
      ms.forEach((m, k) => {
        push(work(m, { round: r + 1 }));
        if (k < ms.length - 1) {
          if (where === '동작 사이') push(runSeg());
          if (f === 'circuit') push(rest(P('restMove')));
        }
      });
      if (where === '라운드 끝') push(runSeg());
      if (f === 'circuit' && r < R - 1) push(rest(P('restRound'), '라운드 휴식'));
    }
  } else if (f === 'amrap') {
    if (ms.length) segs.push({ kind: 'amrap', label: `AMRAP ${P('min')}분`, sub: ms.map((m) => `${m.name} ${amountTxt(m)}`).join(' → '), dur: P('min') * 60, est: P('min') * 60, items: ms.map((m) => work(m)) });
  } else if (f === 'emom') {
    const ev = Math.max(1, P('every')), n = Math.max(1, Math.floor(P('min') / ev));
    if (ms.length) for (let i = 0; i < n; i++) { const m = ms[i % ms.length]; push(work(m, { dur: ev * 60, est: ev * 60, sub: `${amountTxt(m)} 하고 남은 시간 쉬기`, tag: `${i * ev + 1}분째` })); }
  } else if (f === 'tabata') {
    const W = P('work'), Rr = P('rest'), n = Math.max(1, P('rounds'));
    if (ms.length) for (let i = 0; i < n; i++) { push(work(ms[i % ms.length], { dur: W, est: W, sub: `${W}초 최대한`, tag: `${i + 1}/${n}` })); if (i < n - 1) push(rest(Rr)); }
  } else if (f === 'race') {
    ms.forEach((m) => { push(run(P('runM'))); push(work(m)); });
  }
  if (f !== 'race' && where === '마지막') push(runSeg());
  const sum = segs.reduce((t, s) => t + (s.est || 0), 0);
  const cap = f === 'fortime' || f === 'race' ? P('cap') * 60 : null;
  return { format: f, segs, total: Math.round(cap ? Math.min(sum, cap) : sum), raw: Math.round(sum), cap };
}

/** 예상 소요시간 (초) — 예전 estimate() 와 같은 모양으로도 돌려줌 */
export function programEstimate(g, runSec) {
  const t = timeline(g, runSec);
  return { total: t.total, raw: t.raw, cap: t.cap, segs: t.segs.length, format: t.format };
}

/** 빈칸·형식 검사 (schema.sql design_errors 와 같은 규칙) */
export function programErrors(g) {
  const f = formatOf(g), F = FORMATS[f], e = [];
  if (g.format && !FORMATS[g.format]) e.push('훈련 방식');
  g.moves.forEach((m, i) => {
    const lb = `동작 ${i + 1}`;
    const blank = (v) => String(v ?? '').trim() === '';
    if (blank(m.name)) e.push(`${lb} 동작명`);
    if (!MOVE_AREAS.some((a) => a.key === m.area)) e.push(`${lb} 목표 부위`);
    if (m.kind !== '보완' && m.kind !== '향상') e.push(`${lb} 보완/향상`);
    if (blank(m.situation)) e.push(`${lb} 근거 ① 상황`);
    if (blank(m.evidence)) e.push(`${lb} 근거 ② 증거`);
    if (blank(m.link)) e.push(`${lb} 근거 ③ 연결`);
    if (muscleN(m) < 2) e.push(`${lb} 사용 근육 (2개 이상)`);
    if (blank(m.posture)) e.push(`${lb} 정확한 자세`);
    if (blank(m.daily)) e.push(`${lb} 일상 활용`);
    if (F.amounts && !(num(m.val) > 0)) e.push(`${lb} 횟수/시간`);
    if (!(num(m.order) >= 1)) e.push(`${lb} 순서`);
  });
  const orders = g.moves.map((m) => num(m.order)).filter((n) => n >= 1);
  if (orders.length === MOVE_COUNT && new Set(orders).size !== MOVE_COUNT) e.push('동작 순서가 겹침');
  for (const k of F.fields) {
    const v = num(g[k]), d = FIELDS[k];
    if (!(v >= d.min && v <= d.max)) e.push(`${d.label} (${d.min}~${d.max}${d.unit})`);
  }
  if (f !== 'race' && runIsOn(g)) {
    if (g.runMode === '분') { if (!(num(g.runMin) >= FIELDS.runMin.min && num(g.runMin) <= FIELDS.runMin.max)) e.push('러닝 시간 (1~30분)'); }
    else if (!(num(g.runDist) > 0)) e.push('러닝 거리');
    if (!F.runWhere.includes(RUN_WHERE_ALIAS[g.runWhere] || g.runWhere)) e.push('러닝 위치');
  }
  return e;
}

const muscleN = (m) => (Array.isArray(m.muscles) ? m.muscles : String(m.muscle ?? '').split(/[,，、·/]/)).filter((x) => String(x ?? '').trim()).length;

/** 제출은 되지만 알려 줄 것 — 안전 칸이 비면 그 동작은 채점에서 △ */
export function moveWarnings(g) {
  const w = [];
  g.moves.forEach((m, i) => { if (!String(m.safety ?? '').trim()) w.push(`동작 ${i + 1} 안전 유의사항이 비어 있어요 → 이 동작은 △ 처리돼요`); });
  return w;
}

/** 지금 형식에서 고칠 만한 점 (제출은 막지 않음) */
export function programHints(g, runSec) {
  const f = formatOf(g), h = [];
  if (f === 'emom') {
    const ev = (num(g.every) || 1) * 60;
    g.moves.forEach((m, i) => { if (moveSec(m) > ev * 0.75) h.push(`동작 ${i + 1}은 ${Math.round(ev / 60)}분 간격 안에 끝내기 어려워요. 횟수를 줄여 보세요.`); });
  }
  const t = timeline(g, runSec);
  if (t.cap && t.raw > t.cap) h.push(`예상 시간이 시간 제한(${t.cap / 60}분)보다 길어요. 다 못 끝낼 수 있어요.`);
  return h;
}

/** 형식을 바꿀 때 비어 있는 칸에 기본값 채우기 */
export function withFormatDefaults(g, format) {
  const next = { ...g, format };
  for (const k of FORMATS[format].fields) if (next[k] === '' || next[k] == null) next[k] = fieldDefault(format, k);
  if (RUN_WHERE_ALIAS[next.runWhere]) next.runWhere = RUN_WHERE_ALIAS[next.runWhere];
  if (format !== 'race' && !FORMATS[format].runWhere.includes(next.runWhere)) next.runWhere = '';
  return next;
}

/** 진행표를 한 줄씩 짧게 (미리 보기·교사 화면) */
export function timelineSummary(g) {
  const f = formatOf(g), F = FORMATS[f], P = (k) => (g[k] === '' || g[k] == null ? '?' : g[k]);
  const parts = {
    circuit: `${P('rounds')}바퀴 · 동작 사이 ${P('restMove')}초 · 라운드 사이 ${P('restRound')}초`,
    fortime: `${P('rounds')}라운드 · 제한 ${P('cap')}분`,
    amrap: `${P('min')}분 동안 반복`,
    emom: `${P('min')}분 · ${Number(P('every')) > 1 ? `${P('every')}분마다` : '매 분'} 한 동작`,
    tabata: `${P('work')}초 운동 / ${P('rest')}초 휴식 × ${P('rounds')}`,
    race: `${P('runM')}m 달리기 × ${MOVE_COUNT} · 제한 ${P('cap')}분`,
  };
  const amt = g.runMode === '분' ? (g.runMin ? `${g.runMin}분` : '') : (g.runDist ? `${g.runDist}m` : '');
  const run = f === 'race' ? '' : runIsOn(g) ? ` · 러닝 ${amt || '?'} (${g.runWhere || '위치 미정'})` : ' · 러닝 없음';
  return `${F.name} — ${parts[f]}${run}`;
}
