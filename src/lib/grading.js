// 교사 채점 도우미 — 설계도에서 각 항목의 판단 근거를 세어 '추천 점수'로 보여 줌 (점수는 교사가 직접 누름)
// 사양: ②③④ 4~5칸 → 2 / 2~3칸 또는 전부 막연 → 1 / 0~1칸 → 0, ⑤ 4요소 모두+수치 → 2 / 2~3개 또는 수치 없음 → 1 / 0~1개 → 0
// ②·③ 은 동작마다 교사가 표시(✓/막연/빈칸, ✓/△/✗)하고, 그 표시를 센 값이 추천 점수 (2026-12-03). 표시 전에는 자동 판정을 씀.
import { FORMATS, FIELDS, formatOf } from './program';
import { muscleCount } from './design';
import { reasonState } from './weak';

/** 동작별 표시 — ② 근육: ok ✓(2개 이상 구체적) / vague 막연(1개 또는 뭉뚱그림) / empty 빈칸 */
export const MUSCLE_MARKS = [['ok', '✓'], ['vague', '막연'], ['empty', '빈칸']];
/** ③ 자세·안전: ok ✓ / tri △(자세만 구체적, 안전 빈칸) / x ✗ */
export const FORM_MARKS = [['ok', '✓'], ['tri', '△'], ['x', '✗']];

export const SPECIFIC_MIN = 10;   // 10자 미만은 '막연' (화면에서 노란색)
const len = (v) => String(v ?? '').trim().length;
export const cellState = (v) => (len(v) === 0 ? 'empty' : len(v) < SPECIFIC_MIN ? 'short' : 'ok');
const num = (v) => (v === '' || v == null ? NaN : Number(v));

function countRule(nSpecific, nFilled, total = 5) {
  if (nSpecific >= 4) return 2;
  if (nSpecific >= 2 || nFilled >= total - 1) return 1;   // 2~3칸 구체적, 또는 다 채웠지만 막연
  return 0;
}

const EVIDENCE = /[0-9]|기록|평균|뻐근|아프|아팠|통증|숨|떨|무겁|느낌|힘이|자가진단|상위|하위|%|회|초|cm|kg|등급|힘듦|힘들|쉬움|분포|셔틀런|악력|플랭크|푸시업|멀리뛰기|유연성|1km|당기기/;

/** 설계도만 보고 정한 자동 판정 (교사가 표시하기 전 추천) */
export function autoMarks(g) {
  return {
    muscle: g.moves.map((m) => { const n = muscleCount(m); return n >= 2 ? 'ok' : n === 1 ? 'vague' : 'empty'; }),
    form: g.moves.map((m) => {
      if (len(m.posture) === 0) return 'x';
      return len(m.safety) === 0 || cellState(m.posture) !== 'ok' ? 'tri' : 'ok';
    }),
  };
}
/** 교사 표시가 있으면 그것, 없으면 자동 판정 */
export function effectiveMarks(g, marks) {
  const a = autoMarks(g);
  const pick = (k) => a[k].map((v, i) => marks?.[k]?.[i] || v);
  return { muscle: pick('muscle'), form: pick('form') };
}
/** 표시 5개 → 0~2점 (사양 규칙: 4~5 ✓ → 2 / 2~3 ✓ 또는 전부 채움(막연·△) → 1 / 그 외 0) */
export function marksScore(list) {
  const ok = list.filter((v) => v === 'ok').length;
  const filled = list.filter((v) => v === 'ok' || v === 'vague' || v === 'tri').length;
  return countRule(ok, filled);
}

/** 항목별 { facts, suggest(0|1|2), rule } — 순서는 SCORE_ITEMS ①~⑤ */
export function gradingHints(g, weak, marks) {
  const moves = g.moves;
  // ① 동작마다 목표 부위·종류·근거 3칸 (2026-12-03: 맨 위 목표 부위 카드 → 동작별)
  const rs = moves.map((m) => (!m.area || !m.kind ? (reasonState(m) === 'empty' ? 'empty' : 'short')
    : reasonState(m) !== 'ok' ? reasonState(m)
    : len(m.situation) + len(m.evidence) + len(m.link) >= SPECIFIC_MIN && EVIDENCE.test(`${m.situation} ${m.evidence}`) ? 'ok' : 'short'));
  const rOk = rs.filter((x) => x === 'ok').length, rFilled = rs.filter((x) => x !== 'empty').length;
  const one = {
    facts: `동작별 목표·근거: 구체적(증거 있음) ${rOk}개 · 막연 ${rFilled - rOk}개 · 빈칸 ${5 - rFilled}개 · 보완 ${moves.filter((m) => m.kind === '보완').length} / 향상 ${moves.filter((m) => m.kind === '향상').length}`,
    suggest: countRule(rOk, rFilled),
    rule: '근거 3칸이 구체적인 동작 4~5개 → 2 / 2~3개 또는 전부 막연 → 1 / 0~1개 → 0',
  };
  const cells = (pick) => {
    const st = moves.map(pick);
    return { spec: st.filter((x) => x === 'ok').length, filled: st.filter((x) => x !== 'empty').length };
  };
  const rule = '4~5칸 → 2 / 2~3칸 또는 전부 막연 → 1 / 0~1칸 → 0';
  const em = effectiveMarks(g, marks);
  const nOf = (list, v) => list.filter((x) => x === v).length;
  const manual = (k) => (marks?.[k] || []).filter(Boolean).length;
  const dl = cells((m) => cellState(m.daily));
  const fmt = (c) => `구체적 ${c.spec}칸 · 막연 ${c.filled - c.spec}칸 · 빈칸 ${5 - c.filled}칸`;

  // ⑤ 4요소: 순서 / 횟수·시간 / 휴식 / 라운드 (러닝은 선택 항목이라 판정에서 뺌, 2026-12-03)
  const f = formatOf(g), F = FORMATS[f];
  const orders = moves.map((m) => num(m.order)).filter((n) => n >= 1);
  const okField = (k) => num(g[k]) >= FIELDS[k].min && num(g[k]) <= FIELDS[k].max;
  const els = {
    순서: orders.length === 5 && new Set(orders).size === 5,
    '횟수·시간': F.amounts ? moves.every((m) => num(m.val) > 0) : okField('work'),
    휴식: f === 'circuit' ? okField('restMove') && okField('restRound') : f === 'tabata' ? okField('rest') : true,
    라운드: F.fields.filter((k) => !['restMove', 'restRound', 'rest', 'work'].includes(k)).every(okField),
  };
  const nEl = Object.values(els).filter(Boolean).length;
  const five = {
    facts: Object.entries(els).map(([k, v]) => `${k} ${v ? '✓' : '✗'}`).join(' · ') + (f !== 'circuit' && f !== 'tabata' ? ` (${F.name}: 휴식은 방식에 포함)` : ''),
    suggest: nEl >= 4 ? 2 : nEl >= 2 ? 1 : 0,
    rule: '4요소(순서·횟수/시간·휴식·라운드) 모두 + 수치 → 2 / 2~3개 또는 수치 없음 → 1 / 0~1개 → 0',
  };
  return [
    one,
    { facts: `✓ ${nOf(em.muscle, 'ok')} · 막연 ${nOf(em.muscle, 'vague')} · 빈칸 ${nOf(em.muscle, 'empty')}${manual('muscle') < 5 ? ` (교사 표시 ${manual('muscle')}/5, 나머지는 자동 판정)` : ''}`,
      suggest: marksScore(em.muscle), rule: '✓ 4~5개 → 2 / ✓ 2~3개 또는 전부 채움(막연) → 1 / 그 외 0' },
    { facts: `✓ ${nOf(em.form, 'ok')} · △ ${nOf(em.form, 'tri')} · ✗ ${nOf(em.form, 'x')}${manual('form') < 5 ? ` (교사 표시 ${manual('form')}/5, 나머지는 자동 판정)` : ''}`,
      suggest: marksScore(em.form), rule: '✓ 4~5개 → 2 / ✓ 2~3개 또는 전부 △ 이상 → 1 / 그 외 0 · △ = 자세만 구체적, 안전 빈칸' },
    { facts: fmt(dl), suggest: countRule(dl.spec, dl.filled), rule },
    five,
  ];
}
