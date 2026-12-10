import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { wodState, wodCheck } from '../lib/api';
import { clsLabel } from '../lib/design';
import { wodInfo, stepAt, progressText, progressRatio, roundsDone, rankTeams, boardFor, mmss, teamExtra, boostText, WOD_POLL_MS } from '../lib/wod';
import { useToast, useHeaderHeight } from './ui';
import WodMap from './WodMap';
import { BUILD_TS, hardReload } from './UpdateBanner';

let audio = null;
function beep(freq = 880, len = 0.12) {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), gn = audio.createGain();
    o.frequency.value = freq; gn.gain.value = 0.15;
    o.connect(gn); gn.connect(audio.destination);
    o.start(); o.stop(audio.currentTime + len);
  } catch { /* 소리를 낼 수 없는 기기 */ }
}

/** 순위표 한 줄 (학생 화면 옆·선생님 화면 공용) */
export function BoardRow({ t, info, big }) {
  const ratio = progressRatio(info, t.done);
  return (
    <div className={`wod-brow ${t.mine ? 'mine' : ''} ${t.finMs != null ? 'fin' : ''} ${big ? 'big' : ''}`} data-wod-team={t.id} data-rank={t.rank}>
      <span className="wod-rank">{t.rank}</span>
      <span className="wod-who">
        <b>{(t.names || []).join(' · ') || '?'}</b>
        <small>{t.finMs != null ? `🏁 완주 ${mmss(t.finMs)}` : progressText(info, t.done)}</small>
        {ratio != null && <i className="wod-bar"><i style={{ width: `${Math.round(ratio * 100)}%` }} /></i>}
      </span>
      <span className="wod-cnt">{info.total ? `${t.done}/${info.total}` : `${t.done}칸`}</span>
    </div>
  );
}

/**
 * 프로그램 수행 (학생): 짝이 기기 한 대로 같이 본다.
 * 왼쪽 크게 = 시계 + 지금 할 동작 + '완료' 버튼, 오른쪽 = 순위권 3팀과 내 앞뒤 팀.
 */
const REAL_API = { state: wodState, check: wodCheck };

/**
 * 미리보기용 가짜 서버 (선생님이 학생 화면을 보여 주며 설명할 때). 서버에 아무것도 저장하지 않는다.
 * 우리 팀 + 가짜 팀 5개가 저마다 다른 빠르기로 나아간다.
 */
export function makeDemoApi(program, title, steps, limitSec) {
  const d = { startedAt: null, endedAt: null, done: 0, marks: [], fin: null };
  const others = [['하늘', '바다', 14], ['구름', '바람', 19], ['나무', '숲', 24], ['별', '달', 31], ['강', '산', 40]];
  const snap = () => {
    const now = Date.now(), el = d.startedAt ? (d.endedAt || now) - d.startedAt : -1;
    const over = d.startedAt && limitSec && now > d.startedAt + limitSec * 1000;
    const teams = [{ id: 1, members: ['a', 'b'], names: ['나', '내 짝'], done: d.done, lastMs: d.marks.at(-1) ?? null, finMs: d.fin, pos: { x: 85, y: 23 } },
      ...others.map(([a, b, pace], i) => {
        let n = el > 0 ? Math.floor(el / (pace * 1000)) : 0;
        if (steps) n = Math.min(steps, n);
        return { id: i + 2, members: ['x', 'y'], names: [a, b], pos: { x: 85 - Math.floor((i + 1) / 3) * 25, y: 23 + ((i + 1) % 3) * 27 }, done: n, lastMs: n ? n * pace * 1000 : null, finMs: steps && n >= steps ? steps * pace * 1000 : null };
      })];
    return { now: new Date(now).toISOString(), phase: !d.startedAt ? 'wait' : d.endedAt || over ? 'end' : 'run', title, program, steps, limitSec,
      startedAt: d.startedAt ? new Date(d.startedAt).toISOString() : null, endedAt: d.endedAt ? new Date(d.endedAt).toISOString() : null, teamId: 1, teams };
  };
  return {
    state: async () => snap(),
    check: async (from, to) => {
      if (d.startedAt && Date.now() >= d.startedAt && !d.endedAt && from === d.done) {
        const ms = Date.now() - d.startedAt, v = steps ? Math.min(steps, Math.max(0, to)) : Math.max(0, to);
        d.marks = v > d.done ? [...d.marks, ...Array(v - d.done).fill(ms)] : d.marks.slice(0, v);
        d.done = v; d.fin = steps && v >= steps ? d.fin ?? ms : null;
      }
      return snap();
    },
    start: () => { Object.assign(d, { startedAt: Date.now() + 5000, endedAt: null, done: 0, marks: [], fin: null }); },
    end: () => { if (d.startedAt && !d.endedAt) d.endedAt = Date.now(); },
    reset: () => { Object.assign(d, { startedAt: null, endedAt: null, done: 0, marks: [], fin: null }); },
  };
}

export default function WodApp({ student, onLogout, onHome, api = REAL_API, demo = null }) {
  const [st, setSt] = useState(null);
  const [error, setError] = useState('');
  const [want, setWant] = useState(null);   // 아직 서버에 안 간 체크 (칸 수). null = 없음
  const [, tick] = useState(0);
  const [toast, showToast] = useToast();
  const headerRef = useRef(null);
  useHeaderHeight(headerRef);
  const clock = useRef({ server: 0, local: 0 });
  const wantRef = useRef(null), sending = useRef(false), wake = useRef(null), lastBeep = useRef('');

  const take = useCallback((r) => {
    if (!r) return;
    clock.current = { server: Date.parse(r.now), local: Date.now() };
    setSt(r);
    setError('');
  }, []);

  useEffect(() => {
    let alive = true;
    const load = () => api.state().then((r) => { if (alive) take(r); }).catch((e) => { if (alive) setError(e.network ? '인터넷 연결을 확인하고 있어요…' : /function|does not exist|schema cache/i.test(e.message) ? '아직 준비 중이에요. 선생님께 알려 주세요.' : e.message); });
    void load();
    const id = setInterval(() => { if (!document.hidden && !sending.current) void load(); }, demo ? 700 : WOD_POLL_MS);
    const vis = () => { if (!document.hidden) void load(); };
    document.addEventListener('visibilitychange', vis);
    return () => { alive = false; clearInterval(id); document.removeEventListener('visibilitychange', vis); };
  }, [take, api]);
  useEffect(() => { const id = setInterval(() => tick((x) => x + 1), 250); return () => clearInterval(id); }, []);

  const now = () => (clock.current.server ? clock.current.server + (Date.now() - clock.current.local) : Date.now());
  const team = st?.teams?.find((t) => t.id === st.teamId) || null;
  const extra = st?.program ? teamExtra(st.program, team) : null;
  const extraKey = extra ? `${extra.mode}${extra.n}` : '';
  const info = useMemo(() => (st?.program ? wodInfo(st.program, extra) : null), [JSON.stringify(st?.program || null), extraKey]);   // eslint-disable-line react-hooks/exhaustive-deps
  const startMs = st?.startedAt ? Date.parse(st.startedAt) : null;
  const elapsed = startMs != null ? now() - startMs : null;
  const limitMs = st?.limitSec ? st.limitSec * 1000 : null;
  const timeUp = st?.phase === 'run' && limitMs != null && elapsed >= limitMs;
  const phase = !st ? null : timeUp ? 'end' : st.phase;
  const counting = phase === 'run' && elapsed < 0;
  const going = phase === 'run' && elapsed >= 0;
  const serverDone = team?.done || 0;
  const done = want ?? serverDone;
  // 예전 버전 앱 가려내기: ① 선생님이 저장한 앱 버전보다 내 기기가 예전이거나 ② 서버가 아는 칸 수와 내가 계산한 칸 수가 다르면
  //  → 순서·칸 수가 기기마다 달라질 수 있으므로 완주로 치지 않고 스스로 새 버전을 받음. ③ 새 버전이 나왔으면 진행 중이 아닐 때 받음.
  const needTs = Number(st?.program?.ts) || 0;
  const old = !demo && BUILD_TS > 0 && needTs > BUILD_TS;
  const stale = !demo && (old || (!!info && Number(st?.steps) !== info.total));
  const finished = !!info?.total && !stale && done >= info.total;
  const idle = !demo && !!st && st.phase !== 'run' && !!window.__hfNext;
  const reloaded = useRef(false);
  useEffect(() => {
    if (!(stale || idle) || reloaded.current) return;
    let last = 0; try { last = Number(sessionStorage.getItem('wod_reload')) || 0; } catch { /* 무시 */ }
    if (Date.now() - last < 30000) return;   // 방금 새로고침했는데도 그대로면 30초 뒤에 다시
    reloaded.current = true;
    try { sessionStorage.setItem('wod_reload', String(Date.now())); } catch { /* 무시 */ }
    hardReload();
  }, [stale, idle, st]);

  // 화면 꺼짐 방지 (진행 중일 때)
  useEffect(() => {
    if (phase !== 'run') return undefined;
    let off = false;
    const ask = () => { try { navigator.wakeLock?.request('screen').then((w) => { if (off) w.release(); else wake.current = w; }).catch(() => {}); } catch { /* 무시 */ } };
    ask();
    const vis = () => { if (!document.hidden) ask(); };
    document.addEventListener('visibilitychange', vis);
    return () => { off = true; document.removeEventListener('visibilitychange', vis); try { wake.current?.release(); } catch { /* 무시 */ } };
  }, [phase]);

  // 출발 신호음
  if (counting) {
    const left = Math.ceil(-elapsed / 1000);
    if (left <= 3 && lastBeep.current !== `c${left}`) { lastBeep.current = `c${left}`; beep(660); }
  } else if (going && elapsed < 1500 && lastBeep.current !== 'go') { lastBeep.current = 'go'; beep(1100, 0.3); }

  // 체크 보내기: 서버가 아는 칸 수(from) → 내가 누른 칸 수(to). 인터넷이 끊기면 다음에 다시 보냄
  const flush = useCallback(async () => {
    if (sending.current || wantRef.current == null) return;
    sending.current = true;
    try {
      while (wantRef.current != null) {
        const to = wantRef.current, from = stRef.current?.teams?.find((t) => t.id === stRef.current.teamId)?.done || 0;
        if (to === from) { wantRef.current = null; break; }
        const r = await api.check(from, to);
        take(r); stRef.current = r;
        if (wantRef.current === to) wantRef.current = null;   // 그사이 더 누르지 않았으면 끝 (서버가 안 받았으면 서버 값으로 돌아감)
      }
      setWant(wantRef.current);
    } catch (e) {
      if (!e.network) { wantRef.current = null; setWant(null); showToast(e.message); }
    } finally { sending.current = false; }
  }, [take, showToast, api]);
  const stRef = useRef(null);
  stRef.current = st;
  useEffect(() => { if (want != null) { const id = setInterval(() => void flush(), 2500); return () => clearInterval(id); } return undefined; }, [want, flush]);

  function setDone(n) {
    if (!going) return;
    const v = Math.max(0, info?.total ? Math.min(info.total, n) : n);
    wantRef.current = v; setWant(v);
    if (v > done) beep(info?.total && v >= info.total ? 1300 : 990, 0.15);
    void flush();
  }

  const header = (
    <div className="app-header" ref={headerRef}>
      <div className="header-row">
        <div className="grow"><h1>프로그램 수행</h1><div className="sub">{clsLabel(student.className)} {student.number}번 {student.name}{team ? ` · 우리 팀: ${team.names.join(' · ')}` : ''}</div></div>
        {demo ? demo : <>
          {phase !== 'run' && onHome && <button className="hbtn" type="button" onClick={onHome}>처음 화면</button>}
          {phase !== 'run' && <button className="hbtn" type="button" onClick={() => onLogout()}>로그아웃</button>}
        </>}
      </div>
    </div>
  );

  let body;
  if (!st) body = <div className="card">{error || '불러오는 중…'}</div>;
  else if (!info) body = <div className="card center" id="wodNone"><h2>아직 프로그램이 없어요</h2><p className="muted">선생님이 프로그램을 정하면 여기에 나와요.</p></div>;
  else {
    const ranked = rankTeams(st.teams || []);
    const board = boardFor(ranked, st.teamId);
    const mine = ranked.find((t) => t.id === st.teamId);
    const cur = stepAt(info, done), next = stepAt(info, done + 1), prev = stepAt(info, done - 1);
    const rd = roundsDone(info, done);
    const endAt = st.endedAt ? Date.parse(st.endedAt) - startMs : limitMs != null ? Math.min(limitMs, elapsed) : elapsed;
    const clockTxt = counting ? Math.ceil(-elapsed / 1000) : phase === 'wait' ? '0:00'
      : team?.finMs != null ? mmss(team.finMs)
      : phase === 'end' ? mmss(endAt)
      : limitMs != null ? mmss(limitMs - elapsed) : mmss(elapsed);
    const clockLabel = counting ? '곧 출발!' : team?.finMs != null ? '우리 팀 기록' : limitMs != null && phase === 'run' ? '남은 시간' : phase === 'wait' ? '선생님이 시작하면 출발해요' : '지난 시간';

    const main = (
      <div className="wod-main">
        <div className={`wod-clock ${counting ? 'count' : ''} ${phase === 'end' || finished ? 'stop' : ''}`}>
          <small>{clockLabel}</small>
          <b id="wodClock">{clockTxt}</b>
          <span id="wodProgress">{info.rounds ? `총 ${info.rounds}라운드 중 ${rd}라운드 완료 · ` : info.cycle ? `${rd}라운드 완료 · ` : ''}{info.total ? `${done}/${info.total}칸` : `${done}칸`}{mine ? ` · 지금 ${mine.rank}등` : ''}</span>
        </div>

        {stale && <div className="msg msg-error" id="wodStale">앱이 예전 버전이에요. 새 버전을 받는 중… 그대로면 <button type="button" className="btn btn-sm btn-primary" onClick={hardReload}>새로고침</button>을 눌러요.</div>}
        {!team && <div className="msg msg-error" id="wodNoTeam">아직 짝이 정해지지 않았어요. 선생님께 알려 주세요.</div>}

        {extra && <div className="msg" id="wodExtra">우리 팀은 3명이라 동작 <b>{boostText(extra)}</b>{extra.mode === 'plus' ? '씩 더 해요' : '로 해요'}. 한 사람이 하는 양은 2명 팀과 비슷해요. (아래 횟수에 이미 반영돼 있어요)</div>}
        {phase === 'wait' && (
          <div className="card" id="wodPlan">
            <h3 style={{ marginTop: 0 }}>{st.title || '오늘의 프로그램'} <span className="muted">· {info.name}{info.rounds ? ` ${info.rounds}라운드` : ''}{info.limitSec ? ` · 제한 ${Math.round(info.limitSec / 60)}분` : ''}</span></h3>
            <ol className="wod-plan">
              {(info.cycle || info.list.filter((s) => !info.rounds || s.round == null || s.round === 1)).map((s, i) => (
                <li key={i}><b>{s.label}</b> <span className="muted">{s.sub}</span></li>
              ))}
            </ol>
            <p className="muted" style={{ marginBottom: 0 }}>{info.cycle ? '시간이 끝날 때까지 위 순서를 계속 반복해요.' : info.rounds > 1 ? `위 순서가 1라운드예요. ${info.rounds}라운드를 해요.` : '위 순서대로 한 번 해요.'} 한 칸을 끝낼 때마다 「완료」를 눌러요.</p>
          </div>
        )}

        {phase === 'wait' && team?.pos && (
          <div className="card" id="wodMyspot">
            <h3 style={{ marginTop: 0 }}>우리 자리 <span className="muted">주황색 동그라미로 가요</span></h3>
            <WodMap teams={st.teams} myId={st.teamId} small />
          </div>
        )}
        {team && phase === 'run' && !finished && (
          <div className="wod-now" id="wodNow">
            <small>{cur?.round ? `${cur.round}라운드` : cur?.tag || '지금 할 것'}</small>
            <b id="wodCur">{cur?.label || '-'}</b>
            <span>{cur?.sub}</span>
            <button type="button" className="wod-done" id="wodDone" disabled={!going} onClick={() => setDone(done + 1)}>{counting ? '준비…' : '완료 ✓'}</button>
            <div className="wod-next">{next ? <>다음: <b>{next.round && next.round !== cur?.round ? `${next.round}라운드 ` : ''}{next.label}</b> {next.sub}</> : info.total ? '마지막 칸이에요!' : ''}</div>
          </div>
        )}
        {team && (finished || phase === 'end') && (
          <div className="wod-now fin" id="wodFin">
            <small>{finished ? '🏁 완주!' : '끝났어요'}</small>
            <b>{team.finMs != null ? mmss(team.finMs) : progressText(info, done)}</b>
            <span>{mine ? `${ranked.length}팀 중 ${mine.rank}등` : ''}</span>
          </div>
        )}
        {team && going && done > 0 && (
          <div className="center"><button type="button" className="btn btn-outline btn-sm" id="wodUndo" onClick={() => setDone(done - 1)}>↩ 방금 체크 취소 ({prev?.label})</button></div>
        )}
        {want != null && error && <div className="msg msg-error">인터넷이 끊겼어요. 체크는 기기에 남아 있고, 연결되면 보내요.</div>}

        {team && phase !== 'wait' && info.total > 0 && (
          <div className="card wod-list" id="wodList">
            {info.list.map((s, i) => (
              <div key={i} className={`wod-li ${i < done ? 'ok' : i === done ? 'cur' : ''}`} data-step={i}>
                <span>{i < done ? '✅' : i === done ? '👉' : '⬜'}</span>
                <span>{s.round ? <em>{s.round}R</em> : null} {s.label} <small className="muted">{s.sub}</small></span>
              </div>
            ))}
          </div>
        )}
      </div>
    );

    body = (
      <div className="wod-wrap">
        {main}
        <aside className="wod-side card" id="wodBoard">
          <h3 style={{ marginTop: 0 }}>순위 <span className="muted">{ranked.length}팀</span></h3>
          {board.map((t) => (
            <div key={t.id}>{t.gap && <div className="wod-gap">⋯</div>}<BoardRow t={t} info={info} /></div>
          ))}
          {!board.length && <p className="muted">아직 팀이 없어요</p>}
        </aside>
      </div>
    );
  }

  return (
    <div className={`app-shell wide ${demo ? 'wod-demo' : ''}`}>
      {header}
      <div className="app-main">{error && st && want == null ? <div className="msg msg-error">{error}</div> : null}{body}</div>
      {toast}
    </div>
  );
}
