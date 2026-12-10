// 프로그램 수행 (2026-12-09): 선생님이 정한 프로그램을 짝(팀)이 함께 하면서 한 칸씩 체크한다.
// 진행표는 설계도와 같은 timeline() 을 쓰고, 휴식 칸은 체크 목록에서 뺀다. (순수 함수)
import { timeline, formatOf, FORMATS, RUN_WHERE_ALIAS, runIsOn, repsOnly } from './program';
import { MEASURES } from './content';

export const WOD_POLL_MS = 3000;
export const WOD_COUNTDOWN_SEC = 10;   // 선생님이 '시작'을 누른 뒤 출발까지 (모든 기기가 소식을 받을 시간)
export const WOD_MOVE_MAX = 10;
/** 하이록스식 러닝 자리: before(러닝 → 동작) | after(동작 → 러닝) | none */
export const RACE_RUN = [['before', '러닝 먼저 (러닝 → 동작)'], ['after', '동작 먼저 (동작 → 러닝)'], ['none', '러닝 없이']];
/** 하이록스식 라운드 수 (기본 1) */
export const RACE_ROUNDS = { label: '라운드(바퀴)', unit: '번', min: 1, max: 10, def: 1, presets: [1, 2, 3, 4], help: '러닝 + 동작 묶음을 처음부터 끝까지 몇 번 할지. 1번이면 한 번만 해요.' };
export const raceRoundsOf = (g) => { const v = Math.round(Number(g?.raceRounds)); return v >= 1 && v <= RACE_ROUNDS.max ? v : 1; };
export const raceRunOf = (g) => (['after', 'none'].includes(g?.raceRun) ? g.raceRun : 'before');
export const WOD_FLAG_MAX = 10;        // 선생님 체크 칸 (학생마다)
export const TRIO_PLUS_DEF = 10;       // 3명 팀은 동작마다 몇 개 더
/** 3명(이상) 팀에 더하는 횟수 */
export const trioPlusOf = (g) => { const v = Math.round(Number(g?.trioPlus)); return g?.trioPlus === '' || g?.trioPlus == null || !Number.isFinite(v) ? TRIO_PLUS_DEF : Math.min(50, Math.max(0, v)); };
/** 오늘 실제로 하는 팀원 수 (결석 빼고) */
export const presentCount = (team) => (team?.members || []).filter((no) => !(team.absent || []).includes(no)).length;
/**
 * 3명 팀 보정 방식. rate = 횟수 1.5배(기본 — 팀이 횟수를 나눠서 채울 때 1인당 양이 2명 팀과 같아짐) | plus = 동작마다 n개 더 | none
 */
export const TRIO_RATE = 1.5;
export const trioModeOf = (g) => (['plus', 'none'].includes(g?.trioMode) ? g.trioMode : 'rate');
export const trioBoost = (g) => { const mode = trioModeOf(g); return mode === 'none' || (mode === 'plus' && !trioPlusOf(g)) ? null : { mode, n: trioPlusOf(g) }; };
export const bumpVal = (val, b) => (!b ? val : b.mode === 'rate' ? Math.round(val * TRIO_RATE) : val + b.n);
export const boostText = (b) => (!b ? '' : b.mode === 'rate' ? `횟수 ${TRIO_RATE}배` : `+${b.n}개`);
/** 이 팀에 적용할 보정 (3명 이상이 실제로 할 때만) */
export const teamExtra = (program, team) => (presentCount(team) >= 3 ? trioBoost(program) : null);

export const emptyProgram = () => ({
  format: 'fortime', rounds: 3, cap: 15,
  moves: [{ name: '', mode: '회', val: 10, order: 1 }, { name: '', mode: '회', val: 10, order: 2 }, { name: '', mode: '회', val: 10, order: 3 }],
  runOn: false, runMode: 'm', runDist: 200, runWhere: '라운드 시작',
});

/** 저장·설계도 가져오기 뒤 모양 맞추기 (수행에 필요한 칸만 남김) */
export function normProgram(p) {
  const g = p && typeof p === 'object' ? p : {};
  const moves = (Array.isArray(g.moves) ? g.moves : []).slice(0, WOD_MOVE_MAX)
    .map((m, i) => ({ name: String(m?.name || '').slice(0, 30), mode: m?.mode === '초' ? '초' : '회', val: m?.val ?? '', order: Number(m?.order) || i + 1 }))
    .sort((a, b) => a.order - b.order).map((m, i) => ({ ...m, order: i + 1 }));
  const out = { ...emptyProgram(), ...g, moves: moves.length ? moves : emptyProgram().moves, format: formatOf(g) };
  for (const k of ['restMove', 'restRound', 'rounds', 'cap', 'min', 'every', 'work', 'rest', 'runM', 'runDist', 'runMin']) if (out[k] === undefined) delete out[k];
  return out;
}

/**
 * 체크 목록. list = 한 번씩 하는 칸, cycle = AMRAP 처럼 끝없이 도는 칸(없으면 null).
 * 칸 = { label, sub, kind: 'work'|'run', round(없으면 null) }
 * total = 전체 칸 수 (0 = 정해진 끝이 없음), limitSec = 시간 제한(없으면 null), rounds = 전체 라운드 수(없으면 null)
 */
export function wodInfo(program, extra = null) {
  const g = normProgram(program);
  // 3명 팀: 횟수 동작을 보정 (초 동작·달리기는 그대로)
  if (extra) g.moves = g.moves.map((m) => ((m.mode === '회' || repsOnly(g.format)) && Number(m.val) > 0 ? { ...m, val: bumpVal(Number(m.val), extra) } : m));
  const tl = timeline(g, null);
  const f = tl.format;
  const where = f !== 'race' && runIsOn(g) ? RUN_WHERE_ALIAS[g.runWhere] || g.runWhere : '';
  const list = [];
  let cycle = null, limitSec = tl.cap || null;
  const segs = tl.segs;
  segs.forEach((s, i) => {
    if (s.kind === 'rest') return;
    if (s.kind === 'amrap') {
      cycle = s.items.map((x) => ({ label: x.label, sub: x.sub, kind: 'work', round: null }));
      limitSec = s.dur;
      return;
    }
    if (cycle) return;   // AMRAP 뒤 '마지막' 러닝은 체크 목록에 넣지 않음
    let round = s.round ?? null;
    if (s.kind === 'run' && (f === 'circuit' || f === 'fortime')) {
      const next = segs.slice(i + 1).find((x) => x.kind === 'work'), prev = [...segs.slice(0, i)].reverse().find((x) => x.kind === 'work');
      if (where === '라운드 시작') round = next?.round ?? null;
      else if (where === '라운드 끝' || where === '동작 사이') round = prev?.round ?? null;
    }
    list.push({ label: s.label, sub: s.sub || '', kind: s.kind, round, tag: s.tag || '' });
  });
  // 러닝 양을 선생님이 직접 적었으면 그 글로 (예: "강당 3바퀴")
  const runText = String(g.runText || '').trim();
  if (runText) list.forEach((x) => { if (x.kind === 'run') x.sub = runText; });
  // 하이록스식: 러닝을 동작 앞/뒤/없음 중에서 고름 (기본은 앞)
  if (f === 'race') {
    const works = list.filter((x) => x.kind === 'work');
    const run = () => ({ label: '러닝', sub: runText || `${Number(g.runM) > 0 ? g.runM : 200}m`, kind: 'run', round: null, tag: '' });
    const pos = raceRunOf(g);
    const R = raceRoundsOf(g);
    list.length = 0;
    for (let r = 1; r <= R; r++) works.forEach((w) => {
      const rd = R > 1 ? r : null;
      if (pos === 'before') list.push({ ...run(), round: rd });
      list.push({ ...w, round: rd });
      if (pos === 'after') list.push({ ...run(), round: rd });
    });
  }
  if (f === 'emom') limitSec = segs.reduce((t, s) => t + (s.dur || 0), 0) || null;
  const rounds = f === 'circuit' || f === 'fortime' || (f === 'race' && raceRoundsOf(g) > 1) ? Math.max(0, ...list.map((s) => s.round || 0)) || null : null;
  return { format: f, name: FORMATS[f].name, list, cycle, total: cycle ? 0 : list.length, limitSec, rounds, estSec: f === 'race' ? tl.total * raceRoundsOf(g) : tl.total };
}

/** i 번째(0부터) 칸 */
export function stepAt(info, i) {
  if (i < 0) return null;
  if (i < info.list.length) return info.list[i];
  if (!info.cycle?.length) return null;
  const k = i - info.list.length, n = info.cycle.length;
  return { ...info.cycle[k % n], round: Math.floor(k / n) + 1 };
}

/** 끝낸 라운드 수 */
export function roundsDone(info, done) {
  if (info.cycle?.length) return Math.max(0, Math.floor((done - info.list.length) / info.cycle.length));
  if (!info.rounds) return 0;
  let n = 0;
  for (let r = 1; r <= info.rounds; r++) {
    let last = -1;
    info.list.forEach((s, i) => { if (s.round === r) last = i; });
    if (last >= 0 && last < done) n = r; else break;
  }
  return n;
}

/** 어디까지 했는지 한 줄: "2라운드 완료 · 3라운드 스쿼트 완료" */
export function progressText(info, done) {
  if (!done) return '아직 시작 전';
  if (info.total && done >= info.total) return '모두 완료';
  const last = stepAt(info, done - 1), rd = roundsDone(info, done);
  const parts = [];
  if (rd > 0) parts.push(`${rd}라운드 완료`);
  if (last && (last.round == null || last.round > rd)) parts.push(`${last.round ? `${last.round}라운드 ` : ''}${last.label} 완료`);
  if (!parts.length && last) parts.push(`${last.label} 완료`);
  return parts.join(' · ');
}

/** 진행 비율 0~1 (끝이 없는 방식은 null) */
export const progressRatio = (info, done) => (info.total ? Math.min(1, done / info.total) : null);

export const mmss = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/**
 * 순위: 다 끝낸 팀(빨리 끝낸 순) → 많이 한 팀 → 같은 칸이면 먼저 체크한 팀.
 * teams = [{ id, done, lastMs, finMs }]
 */
export function rankTeams(teams) {
  const key = (t) => [t.finMs != null ? 0 : 1, t.finMs ?? 0, -(t.done || 0), t.lastMs ?? Infinity];
  return [...teams].sort((a, b) => { const x = key(a), y = key(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1; return a.id - b.id; })
    .map((t, i) => ({ ...t, rank: i + 1 }));
}

/** 학생 화면 옆 순위표: 상위 3 + 내 바로 앞 1팀 + 나 + 내 바로 뒤 2팀 (겹치면 한 번만, gap = 사이가 떨어진 곳) */
export function boardFor(ranked, myId) {
  const me = ranked.findIndex((t) => t.id === myId);
  const pick = new Set([0, 1, 2]);
  if (me >= 0) [me - 1, me, me + 1, me + 2].forEach((i) => pick.add(i));
  const idx = [...pick].filter((i) => i >= 0 && i < ranked.length).sort((a, b) => a - b);
  return idx.map((i, k) => ({ ...ranked[i], mine: i === me, gap: k > 0 && i - idx[k - 1] > 1 }));
}

/* ── 짝 짓기 ── */

/**
 * 측정 기록 종합 수준 (0~100, 클수록 좋음): 같은 성별 안에서 항목마다 '앞서는 비율'을 내고 평균.
 * students = [{ studentNo, sex, runSec, vals: {shuttle, …} }] → { 학번: 점수 | null }
 */
export function levelScores(students) {
  const out = {};
  const keys = [...MEASURES.map((m) => m.key), 'run'];
  const val = (s, k) => { const v = k === 'run' ? s.runSec : s.vals?.[k]; const n = Number(v); return v === '' || v == null || !Number.isFinite(n) || n <= 0 && k !== 'sitreach' ? null : n; };
  for (const sex of [...new Set(students.map((s) => s.sex || ''))]) {
    const grp = students.filter((s) => (s.sex || '') === sex);
    const sums = {};
    for (const k of keys) {
      const have = grp.map((s) => [s, val(s, k)]).filter(([, v]) => v != null);
      if (have.length < 2) continue;
      for (const [s, v] of have) {
        const worse = have.filter(([, x]) => (k === 'run' ? x > v : x < v)).length, same = have.filter(([, x]) => x === v).length - 1;
        (sums[s.studentNo] ||= []).push(((worse + same / 2) / (have.length - 1)) * 100);
      }
    }
    for (const s of grp) { const a = sums[s.studentNo]; out[s.studentNo] = a?.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null; }
  }
  return out;
}

function shuffle(a, rnd) {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}

/**
 * 같은 성별끼리 둘씩. mode 'level' = 수준이 비슷한 학생끼리, 'balance' = 팀 점수 합이 비슷하게(높은 학생 + 낮은 학생), 'random' = 무작위.
 * 한 성별이 홀수면 마지막 팀이 3명. 한 명뿐이면 혼자.
 * → [[학번, 학번], …]
 */
export function makePairs(students, mode, scores = {}, rnd = Math.random) {
  const teams = [];
  const sexes = [...new Set(students.map((s) => s.sex || ''))].sort();
  for (const sex of sexes) {
    let grp = students.filter((s) => (s.sex || '') === sex);
    if (mode === 'level') {
      // 기록이 없는 학생은 뒤로. 점수가 같으면 무작위
      grp = shuffle(grp, rnd).sort((a, b) => (scores[b.studentNo] ?? -1) - (scores[a.studentNo] ?? -1));
    } else grp = shuffle(grp, rnd);
    if (mode === 'balance') {
      // 팀 점수 합이 비슷하게: 점수 순으로 세워 가장 높은 학생과 가장 낮은 학생부터 짝. 기록 없는 학생은 가운데(50)로 봄
      const sc = (x) => scores[x.studentNo] ?? 50;
      const a = shuffle(grp, rnd).sort((x, y) => sc(y) - sc(x));
      const made = [];
      let mid = null;
      if (a.length >= 3 && a.length % 2 === 1) mid = a.splice((a.length - 1) / 2, 1)[0];   // 홀수면 가운데 학생은 따로 두었다가
      while (a.length >= 2) made.push([a.shift(), a.pop()]);
      if (a.length) made.push([a[0]]);
      if (mid) made.sort((x, y) => x.reduce((t, m) => t + sc(m), 0) - y.reduce((t, m) => t + sc(m), 0))[0].push(mid);   // 합이 가장 낮은 팀에
      made.forEach((tm) => teams.push(tm.map((m) => m.studentNo)));
      continue;
    }
    const nos = grp.map((s) => s.studentNo);
    for (let i = 0; i < nos.length; i += 2) teams.push(nos.slice(i, i + 2));
    const last = teams[teams.length - 1];
    if (nos.length >= 3 && last.length === 1) { teams.pop(); teams[teams.length - 1].push(last[0]); }
  }
  return teams;
}

/* ── 자리 배치 ── */
/**
 * 번호 순 자동 배치. 네모의 오른쪽이 단상(앞), 왼쪽이 문(뒤).
 * 남학생 팀이 단상 쪽 줄부터, 여학생 팀이 그 뒤(문 쪽) 줄에. 한 줄 안에서는 위에서 아래로 번호 순.
 * teams = [{ id, members }], students = [{ studentNo, number, sex }] → { 팀 id: {x, y} } (%)
 */
export function autoSpots(teams, students) {
  const by = Object.fromEntries(students.map((s) => [s.studentNo, s]));
  const minNo = (t) => Math.min(...t.members.map((no) => by[no]?.number ?? 999));
  const sexOf = (t) => { const k = new Set(t.members.map((no) => by[no]?.sex || '')); return k.size === 1 ? [...k][0] : ''; };
  const sorted = (sex) => teams.filter((t) => (sex === '기타' ? !['남', '여'].includes(sexOf(t)) : sexOf(t) === sex)).sort((a, b) => minNo(a) - minNo(b));
  const groups = [sorted('남'), sorted('여'), sorted('기타')].filter((g) => g.length);
  const n = teams.length, R = n <= 9 ? 3 : n <= 16 ? 4 : 5;
  const cols = [];
  for (const g of groups) for (let i = 0; i < g.length; i += R) cols.push(g.slice(i, i + R));   // 성별이 바뀌면 새 줄
  const step = cols.length > 1 ? Math.min(20, 70 / (cols.length - 1)) : 0;
  const out = {};
  cols.forEach((col, k) => col.forEach((t, r) => { out[t.id] = { x: Math.round(85 - k * step), y: Math.round(((r + 0.5) / R) * 80 + 10) }; }));
  return out;
}
