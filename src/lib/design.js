// 설계도·채점 규칙 (순수 함수). 서버(schema.sql)의 design_errors / design_convert / perf_convert 와 같은 규칙.
import { MOVE_COUNT, MOVE_AREAS, QUESTION_COUNT, AREAS, AREA_QUESTIONS } from './content';
import { FORMATS, RUN_WHERE_ALIAS, PLACES, programErrors, programEstimate } from './program';

export const MUSCLE_MAX = 4;
export function splitMuscles(v) {
  const s = String(v ?? '').trim();
  if (!s) return [];
  return s.split(/\s*[,，、·/]\s*|\s+및\s+/).map((x) => x.trim()).filter(Boolean);
}
export const joinMuscles = (list) => (list || []).map((x) => String(x ?? '').trim()).filter(Boolean).join(', ');
export const muscleCount = (m) => (m.muscles || splitMuscles(m.muscle)).filter((x) => String(x ?? '').trim()).length;

const clamp = (v) => Math.min(96, Math.max(4, Math.round(v * 10) / 10));

export function emptyDesign() {
  return {
    moves: Array.from({ length: MOVE_COUNT }, () => ({ name: '', area: '', kind: '', situation: '', evidence: '', link: '', muscles: ['', ''], muscle: '', posture: '', safety: '', daily: '', order: '', mode: '회', val: '' })),
    format: 'circuit',
    restMove: '', restRound: '', rounds: '', runOn: false, runMode: 'm', runDist: '', runMin: '', runWhere: '',
    cap: '', min: '', every: '', emomRep: '', work: '', rest: '', runM: '',
    place: '', spots: [],   // 장소 배치: place = 'gym'|'field'|'hall', spots[i] = { x, y } (0~100 %) — 동작 i 의 스테이션 위치
  };
}

/** 서버에서 온 data를 항상 5칸 구조로 맞춘다 */
export function normalizeDesign(data) {
  const base = emptyDesign();
  if (!data || typeof data !== 'object') return base;
  base.moves = base.moves.map((m, i) => ({ ...m, ...(data.moves?.[i] || {}) }));
  // 예전 형식(자세·안전을 한 칸 'form'에)으로 저장된 설계도는 '정확한 자세' 칸으로 옮김
  base.moves.forEach((m) => { if (m.form && !m.posture) m.posture = m.form; delete m.form; });
  // 사용 근육: 칸 여러 개(muscles). 예전 한 칸(muscle)은 쉼표·가운뎃점으로 나눠 옮김. muscle 은 합친 글로 늘 맞춰 둠
  base.moves.forEach((m, i) => {
    const raw = data.moves?.[i];
    let list = Array.isArray(raw?.muscles) ? raw.muscles.map((x) => String(x ?? '')) : splitMuscles(raw?.muscle);
    list = list.slice(0, MUSCLE_MAX);
    while (list.length < 2) list.push('');
    m.muscles = list;
    m.muscle = joinMuscles(list);
  });
  for (const k of ['format', 'restMove', 'restRound', 'rounds', 'runDist', 'runMin', 'runWhere', 'cap', 'min', 'every', 'emomRep', 'work', 'rest', 'runM']) if (data[k] != null) base[k] = data[k];
  // 러닝은 선택 (2026-12-03). 예전 설계도는 거리가 있으면 '러닝 포함'으로 봄
  base.runOn = typeof data.runOn === 'boolean' ? data.runOn : Number(data.runDist) > 0;
  base.runMode = data.runMode === '분' ? '분' : 'm';
  if (PLACES[data.place]) base.place = data.place;
  if (Array.isArray(data.spots)) {
    base.spots = Array.from({ length: MOVE_COUNT }, (_, i) => {
      const p = data.spots[i];
      return p && Number.isFinite(+p.x) && Number.isFinite(+p.y) ? { x: clamp(+p.x), y: clamp(+p.y) } : null;
    });
  }
  if (!FORMATS[base.format]) base.format = 'circuit';   // 형식이 없던 예전 설계도는 서킷
  if (RUN_WHERE_ALIAS[base.runWhere]) base.runWhere = RUN_WHERE_ALIAS[base.runWhere];
  return base;
}

export const moveLabel = (i) => `동작 ${i + 1}`;

/** 목표 부위와 같은 동작이 몇 칸인지 (설계도 상단·채점 ① 에 표시) */
export function weakShare(g, weakAreas) {
  const counts = Object.fromEntries(MOVE_AREAS.map((a) => [a.key, 0]));
  g.moves.forEach((m) => { if (m.area in counts) counts[m.area] += 1; });
  const hit = g.moves.filter((m) => m.area && weakAreas.includes(m.area)).length;
  return { counts, hit, total: g.moves.length };
}

/** 빈칸 검사 — 훈련 방식별 규칙은 program.js */
export const designErrors = (g) => programErrors(g);

/** 예상 소요시간(초) — 훈련 방식별 진행표로 계산 (program.js) */
export const estimate = (g, runSec) => programEstimate(g, runSec);

export function designConvert(sum, isBlank) {
  if (isBlank) return 2;
  if (sum == null || sum === '') return null;
  // 5항목 합계(0~10): 9~10→14, 8→12, 7→10, 5~6→8, 3~4→6, 0~2(제출)→4
  return sum >= 9 ? 14 : sum >= 8 ? 12 : sum >= 7 ? 10 : sum >= 5 ? 8 : sum >= 3 ? 6 : 4;
}
export function perfConvert(p1, p2) {
  const v = [p1, p2].map((x) => String(x ?? ''));
  if (v.every((x) => x === '')) return null;
  const nums = v.filter((x) => /^[012]$/.test(x)).map(Number);
  if (!nums.length) return 2;
  return { 4: 6, 3: 5, 2: 4, 1: 3, 0: 2 }[nums.reduce((a, b) => a + b, 0)];
}

/* 단계 완료 판정 (서버도 같은 기준으로 done 을 저장) */
export const diagDone = (answers) => answers.length === QUESTION_COUNT && answers.every((v) => v >= 1 && v <= 3);
/** (예전) 목표 부위 단계 완료 판정 — 이제 목표·근거는 설계도의 동작마다 적어서, 진단 결과 단계는 보기만 함 */
export const weakDone = () => true;

/** 부위별 자가진단 합계 (문항 수 n ~ 3n, 미응답이 있으면 null). avg 는 문항 평균(1~3) */
export function diagSums(answers) {
  return AREAS.map((a, ai) => {
    const part = AREA_QUESTIONS[ai].map(({ i }) => answers[i] || 0), n = part.length;
    const sum = part.every((v) => v >= 1) ? part.reduce((x, y) => x + y, 0) : null;
    return { key: a.key, name: a.name, sum, n, max: n * 3, avg: sum == null ? null : sum / n };
  });
}
/** 평균으로 본 단계: 1.4 이하 쉬움 / 2.0 이하 가끔 힘듦 / 그 위 자주 힘듦 (3문항일 때 합계 4·6 기준과 같음) */
export const diagLevel = (avg) => (avg == null ? null : avg <= 1.4 ? 'easy' : avg <= 2 ? 'mid' : 'hard');

/** "4:35", "4분 35초", "275" → 초. 스프레드시트가 시각(4:35:00)으로 바꾼 것도 4분 35초로 읽음 */
export function parseRun(v) {
  const t = String(v ?? '').trim();
  if (!t) return null;
  let m = t.match(/^(\d+):(\d{2}):(\d{2})$/);
  if (m) return Number(m[1]) === 0 ? Number(m[2]) * 60 + Number(m[3]) : Number(m[1]) * 60 + Number(m[2]);
  m = t.match(/^(\d+)\s*[:분'′]\s*(\d+)\s*(초|"|″)?$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  m = t.match(/^(\d+)\s*분$/);
  if (m) return Number(m[1]) * 60;
  m = t.match(/^(\d+(?:\.\d+)?)\s*(초)?$/);
  if (m) return Math.round(Number(m[1]));
  return null;
}

export function fmtSec(s) {
  if (s == null || s === '' || !Number.isFinite(Number(s))) return '-';
  s = Math.round(Number(s));
  return `${Math.floor(s / 60)}분 ${String(s % 60).padStart(2, '0')}초`;
}
export const fmtNum = (v, d = 1) => (v == null || v === '' || !Number.isFinite(Number(v)) ? '-' : String(Math.round(Number(v) * 10 ** d) / 10 ** d));
export const clsLabel = (c) => (/반$/.test(String(c ?? '')) ? String(c) : `${c}반`);
export function fmtTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}
