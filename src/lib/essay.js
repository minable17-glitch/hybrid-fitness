/**
 * 논술형 평가 — 문항·답안 모양 맞추기와 채점 환산.
 * 문제·정답·채점 기준 글은 코드에 두지 않는다 (공개 저장소). 모두 DB(essay_exam.questions / rubric)에서 온다.
 *
 * 문항: { title, points, blocks:[{t:'p'|'quote'|'table'|'box'|'cond', …}], parts:[{key, label, type:'short'|'text'|'pick', rows, max, groups}] }
 *   예전 모양 { q, max } 도 받아서 칸 하나짜리 문항으로 바꾼다.
 * 답안: 문항마다 { 칸key: '글' | [고른 번호, …] }  (예전 모양: 글 하나)
 */
export function normQuestions(questions) {
  return (questions || []).map((q, i) => (Array.isArray(q.parts)
    ? q
    : { title: `${i + 1}번`, blocks: [{ t: 'p', text: q.q || '' }], parts: [{ key: 'a', label: '', type: 'text', rows: 10, max: Number(q.max) || 0 }] }));
}
export function normAnswers(questions, answers) {
  return questions.map((q, i) => {
    const raw = answers?.[i];
    const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : { [q.parts[0].key]: typeof raw === 'string' ? raw : '' };
    const out = {};
    q.parts.forEach((p) => {
      const v = obj[p.key];
      out[p.key] = p.type === 'pick' ? p.groups.map((_, g) => (Array.isArray(v) && Number.isInteger(v[g]) ? v[g] : null)) : String(v ?? '');
    });
    return out;
  });
}
export const partEmpty = (p, v) => (p.type === 'pick' ? !Array.isArray(v) || v.some((x) => x == null) : !String(v ?? '').trim());
export const partLabel = (q, p, qi) => (String(p.label || '').startsWith(`${qi + 1}번`) ? p.label : `${qi + 1}번${p.label ? ` ${p.label}` : ''}`);
/** 아직 안 쓴 칸 이름들 */
export function blankParts(questions, answers) {
  const out = [];
  questions.forEach((q, qi) => q.parts.forEach((p) => { if (partEmpty(p, answers[qi]?.[p.key])) out.push(partLabel(q, p, qi)); }));
  return out;
}
export const allBlank = (questions, answers) => questions.every((q, qi) => q.parts.every((p) => {
  const v = answers[qi]?.[p.key];
  return p.type === 'pick' ? !Array.isArray(v) || v.every((x) => x == null) : !String(v ?? '').trim();
}));
export const qChars = (q, a) => q.parts.reduce((n, p) => n + (p.type === 'pick' ? 0 : String(a?.[p.key] ?? '').length), 0);
export const pickText = (p, v) => p.groups.map((g, i) => `${g.label}: ${v?.[i] != null ? g.options[v[i]] : '(안 고름)'}`).join(' / ');

/* ── 채점 ── */
/** 선택값으로 자동 판정하는 확인 칸 (예: 고르기 조합이 정답과 같은지) */
export function autoMark(check, ansQ) {
  if (!check.auto) return null;
  const v = ansQ?.[check.auto.part];
  return Array.isArray(v) && check.auto.equals.every((x, i) => v[i] === x) ? 1 : 0;
}
/** 확인 칸 값들 {key: 값|null} — 교사가 누른 값이 먼저, 없으면 자동 판정 */
export function markValues(rq, marksQ, ansQ) {
  const out = {};
  (rq?.checks || []).forEach((c) => { out[c.key] = marksQ?.[c.key] ?? autoMark(c, ansQ); });
  return out;
}
/** 확인 칸 → 점수. 덜 눌렀거나 환산표에 없는 조합이면 null (교사가 직접 고름) */
export function autoScore(rq, vals) {
  const s = rq?.scoring;
  if (!s) return null;
  const list = (rq.checks || []).map((c) => vals[c.key]);
  if (list.some((v) => v == null)) return null;
  if (s.type === 'count') return s.table[list.filter((v) => v > 0).length] ?? null;
  if (s.type === 'sum') return s.table[list.reduce((a, b) => a + b, 0)] ?? null;
  if (s.type === 'pair') {
    const c = s.pairs.map(([ck]) => vals[ck]), p = s.pairs.map(([, pk]) => vals[pk]);
    if (c.every((x) => x === 0)) return s.none;
    if (c.every((x) => x >= 1)) {
      const lack = c.filter((x) => x === 1).length + p.filter((x) => x === 0).length;
      return lack === 0 ? s.full : lack === 1 ? s.one : s.two;
    }
    // 한 친구만 비평: 그 친구가 비평 ◎ + 제안 ○ 일 때만 환산
    const k = c.findIndex((x) => x >= 1);
    return c[k] === 2 && p[k] === 1 ? s.two : null;
  }
  return null;
}
/** 채점 한 벌 계산: {scores:[문항별 점수|null], autos:[…], total|null} */
export function gradeOf(rubric, grade, answers) {
  const autos = (rubric || []).map((rq, i) => autoScore(rq, markValues(rq, grade?.marks?.[i], answers?.[i])));
  const scores = autos.map((a, i) => (grade?.manual?.[i] != null ? Number(grade.manual[i]) : a));
  const total = scores.length && scores.every((x) => x != null) ? scores.reduce((a, b) => a + b, 0) : null;
  return { autos, scores, total };
}
export const maxTotal = (questions) => questions.reduce((n, q) => n + (Number(q.points) || 0), 0);

/** 줄 쳐진 답안 칸: 쓴 만큼 아래로 늘어남 (칸 안 스크롤 없이 계속 쓰기) */
export function growLined(root = document) {
  root.querySelectorAll('textarea.lined').forEach((el) => {
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  });
}
export const LINED_HINT = '✏️ 글자 수 제한 없이 이어서 쓸 수 있어요. 줄이 모자라면 답안 칸이 아래로 저절로 늘어나요.';
