// 동작별 목표·근거 (2026-12-03) — 예전에는 설계도 맨 위에 '목표 부위' 하나와 이유 한 칸이 있었지만,
// 이제 동작 카드마다 목표 부위(area)·종류(kind)·근거 3칸(situation·evidence·link)을 적는다.
// 빈칸 규칙은 program.js programErrors / schema.sql design_errors 와 같아야 한다.
export const WEAK_KINDS = [
  { key: '보완', desc: '부족해서 채우고 싶어요' },
  { key: '향상', desc: '더 키우고 싶어요' },
];

/** 근거 3칸 */
export const REASON_PARTS = [
  { key: 'situation', label: '① 상황', q: '언제, 어떤 상황에서', ph: '예: 체육 시간 턱걸이 측정 때 / 가방 멜 때' },
  { key: 'evidence', label: '② 증거', q: '무엇이 어땠나 (숫자나 몸의 느낌)', ph: '예: 0개였다 / 평균보다 낮았다 / 어깨가 금방 뻐근했다' },
  { key: 'link', label: '③ 연결', q: '그래서 왜 이 부위인가', ph: '예: 당기는 힘이 약해서 이 동작으로 키우고 싶다' },
];
export const REASON_SOURCES = '약한 부위가 없어도 돼요. 더 키우고 싶은 부위를 골라도 돼요. 근거는 진단 결과(측정 기록·자가진단·평균 대비 위치)뿐 아니라 일상 경험, 하는 운동·취미, 자세·통증, 강점 강화, 이루고 싶은 목표도 될 수 있어요.';

const t = (v) => String(v ?? '').trim();
/** 한 동작의 근거 상태: ok(세 칸 모두) / short(일부) / empty */
export function reasonState(m) {
  const n = REASON_PARTS.filter((p) => t(m[p.key])).length;
  return n === 3 ? 'ok' : n > 0 ? 'short' : 'empty';
}
/** 세 칸을 한 줄 글로 (내보내기용) */
export const composeReason = (m) => REASON_PARTS.map((p) => (t(m[p.key]) ? `${p.label.slice(2)}: ${t(m[p.key])}` : '')).filter(Boolean).join(' / ');
/** 설계도에 나온 목표 부위들 (많이 고른 순) */
export function targetAreas(g) {
  const c = {};
  g.moves.forEach((m) => { if (m.area) c[m.area] = (c[m.area] || 0) + 1; });
  return Object.keys(c).sort((a, b) => c[b] - c[a]);
}
