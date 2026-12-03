import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { adminLive, adminMirror, adminSetFocus } from '../lib/api';
import { normalizeDesign, clsLabel } from '../lib/design';
import { MIRROR_ANCHORS, MIRROR_FIELDS, MIRROR_FAST_MS, LIVE_POLL_MS, LIVE_STALE_SEC } from '../lib/mirror';
import DesignStep from './DesignStep';
import { useToast } from './ui';

const hms = (t) => new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
const STEP_NAME = { diag: '자가진단', measure: '측정 기록', result: '진단 결과', library: '동작 라이브러리', design: '설계도' };
const STEP_ICON = { diag: '📝', measure: '📏', result: '📊', library: '📚', design: '✍️' };
const secTxt = (s) => (s >= 60 ? `${Math.floor(s / 60)}분 ${s % 60}초` : `${s}초`);

/** 서버 시각 기준 '지금' (선생님 PC 시계가 틀려도 N초째가 맞게) */
function useServerNow(serverNow) {
  const base = useRef({ server: 0, local: 0 });
  if (serverNow) base.current = { server: Date.parse(serverNow), local: Date.now() };
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(id); }, []);
  return base.current.server ? base.current.server + (Date.now() - base.current.local) : Date.now();
}

function stateOf(s, now) {
  if (s.designStatus === '제출') return 'done';
  if (!s.lastSeenAt) return 'none';
  if (s.awaySince) return 'away';
  if ((now - Date.parse(s.lastSeenAt)) / 1000 > LIVE_STALE_SEC) return 'stale';
  return 'here';
}

/* ── 실시간 현황판 ── */
export default function AdminLive({ cls }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [watch, setWatch] = useState(null);
  const [toast, showToast] = useToast();
  const now = useServerNow(data?.now);

  useEffect(() => {
    let alive = true;
    const load = () => adminLive(cls).then((d) => { if (alive) { setData(d); setError(''); } }).catch((e) => { if (alive) setError(e.message); });
    void load();
    const id = setInterval(() => { if (!document.hidden) void load(); }, LIVE_POLL_MS);
    return () => { alive = false; clearInterval(id); };
  }, [cls]);

  async function toggleFocus(on) {
    try {
      const r = await adminSetFocus(cls, on);
      setData((d) => d && { ...d, focusUntil: r.focusUntil });
      showToast(on ? '집중 모드를 켰어요 (60분 뒤 저절로 꺼져요). 학생 화면에는 15초 안에 걸려요' : '집중 모드를 껐어요');
    } catch (e) { showToast(e.message); }
  }

  if (error && !data) return <div className="msg msg-error">{error}</div>;
  if (!data) return <div className="card">불러오는 중…</div>;
  const st = data.students.map((s) => ({ ...s, state: stateOf(s, now) }));
  const by = (k) => st.filter((s) => s.state === k);
  const away = by('away').sort((a, b) => Date.parse(a.awaySince) - Date.parse(b.awaySince));
  const focusLeft = data.focusUntil ? Math.max(0, Math.round((Date.parse(data.focusUntil) - now) / 60000)) : 0;
  const focusOn = !!data.focusUntil && Date.parse(data.focusUntil) > now;

  const row = (s) => (
    <button type="button" key={s.studentNo} className={`live-row ${s.state}`} data-live={s.studentNo} onClick={() => setWatch(s.studentNo)}>
      <span className="live-name"><b>{s.number}</b> {s.name}</span>
      <span className="live-state">
        {s.state === 'away' && <>🚪 {STEP_NAME[s.step] ? `${STEP_NAME[s.step]}에서 ` : ''}나가 있음 <b>{secTxt(Math.max(0, Math.round((now - Date.parse(s.awaySince)) / 1000)))}째</b></>}
        {s.state === 'here' && <span data-step={s.step || ''}>{STEP_ICON[s.step] || '👀'} <b>{STEP_NAME[s.step] || '앱'}</b> 보는 중</span>}
        {s.state === 'stale' && <>📴 소식 없음 ({secTxt(Math.round((now - Date.parse(s.lastSeenAt)) / 1000))} 전)</>}
        {s.state === 'none' && <span className="muted">아직 안 들어옴</span>}
        {s.state === 'done' && <>✅ 제출함 <span className="muted">{s.submittedAt ? hms(s.submittedAt).slice(0, 5) : ''}</span></>}
      </span>
      <span className="live-events">
        {s.events.slice(-8).map((e, i) => (
          <span key={i} className={`chip static ${e.kind === 'leave' ? (e.seconds > 30 ? 'warn' : '') : 'in'}`}>
            {hms(e.at)} {e.kind === 'enter' ? '들어옴' : `🚪 ${secTxt(e.seconds ?? 0)}`}
          </span>
        ))}
      </span>
    </button>
  );

  return (
    <>
      <div className="card row between">
        <div>
          <b>{clsLabel(cls)} 앱 화면 실시간</b>{' '}
          <span className="muted">보는 중 {by('here').length} · 나가 있음 {away.length} · 소식 없음 {by('stale').length} · 안 들어옴 {by('none').length} · 제출 {by('done').length}</span>
        </div>
        <div className="row">
          {focusOn
            ? <><span className="pill warn" id="focusState">🔒 집중 모드 켜짐 · {focusLeft}분 남음</span><button className="btn btn-outline btn-sm" type="button" id="focusOff" onClick={() => toggleFocus(false)}>끄기</button></>
            : <button className="btn btn-primary btn-sm" type="button" id="focusOn" onClick={() => toggleFocus(true)}>🔒 집중 모드 켜기 (60분)</button>}
        </div>
      </div>
      <div className="msg msg-info">3초마다 새로 읽어요. 학생이 앱의 어느 단계(자가진단·측정 기록·진단 결과·동작 라이브러리·설계도)를 보고 있는지 나와요. 학생을 누르면 그 학생의 설계도 화면을 실시간으로 볼 수 있어요.
        집중 모드는 제출 전까지 뒤로가기·링크·새로고침을 막아요(홈 버튼·앱 전환은 막을 수 없고, 그건 '나가 있음'으로 보여요).</div>
      {away.length > 0 && <div className="card live-group away"><h3>🚪 지금 나가 있음</h3>{away.map(row)}</div>}
      <div className="card live-group"><h3>지금 앱 보는 중 <span className="muted" id="stepCount" style={{ fontWeight: 400, fontSize: 13 }}>{Object.keys(STEP_NAME).map((k) => `${STEP_NAME[k]} ${by('here').filter((x) => x.step === k).length}`).join(' · ')}</span></h3>{[...by('here'), ...by('stale')].sort((a, b) => a.number - b.number).map(row)}
        {!by('here').length && !by('stale').length && <p className="muted">없어요</p>}</div>
      {by('none').length > 0 && <div className="card live-group"><h3>아직 안 들어옴 (오늘)</h3>{by('none').map(row)}</div>}
      {by('done').length > 0 && <div className="card live-group"><h3>✅ 제출함</h3>{by('done').map(row)}</div>}
      {watch && <MirrorView studentNo={watch} onClose={() => setWatch(null)} />}
      {toast}
    </>
  );
}

/* ── 학생 화면 실시간 보기 (거울) — 영상이 아니라, 학생이 보낸 설계도 내용·위치로 같은 화면을 다시 그림 ── */
function MirrorView({ studentNo, onClose }) {
  const [m, setM] = useState(null);
  const [error, setError] = useState('');
  const [follow, setFollow] = useState(true);
  const wrapRef = useRef(null), boxRef = useRef(null), prevVals = useRef(null);
  const [availW, setAvailW] = useState(800);
  const now = useServerNow(m?.now);

  useEffect(() => {
    let alive = true;
    const load = () => adminMirror(studentNo).then((d) => { if (alive) { setM(d); setError(''); } }).catch((e) => { if (alive) setError(e.message); });
    void load();
    const id = setInterval(load, MIRROR_FAST_MS);
    return () => { alive = false; clearInterval(id); };
  }, [studentNo]);
  useEffect(() => {
    const fit = () => setAvailW(Math.max(280, (wrapRef.current?.clientWidth || 800) - 4));
    fit(); window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  const mir = m?.mirror, saved = m?.design;
  // 제출했거나 저장된 설계도가 거울보다 새것이면 저장된 것을 보여 줌
  const useSaved = saved && (saved.status === '제출' || !mir || Date.parse(saved.updatedAt) > Date.parse(mir.updatedAt));
  const raw = useSaved ? saved.data : mir?.data;
  const view = (!useSaved && mir?.view) || {};
  const w = view.w || 820, h = view.h || 1180, hh = view.hh || 0;
  const scale = Math.min(1, availW / w);

  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box || !raw) return;
    const root = box.querySelector('[data-mirror-root]');
    if (!root) return;
    // ① 커서 칸 주황 테두리 ② 바뀐 칸 잠깐 노랗게
    const fields = [...root.querySelectorAll(MIRROR_FIELDS)];
    const vals = fields.map((el) => el.value);
    fields.forEach((el, i) => {
      el.classList.toggle('mirror-focus', !useSaved && view.focus === i);
      if (prevVals.current && prevVals.current[i] !== undefined && prevVals.current[i] !== vals[i]) {
        el.classList.add('mirror-changed');
        setTimeout(() => el.classList.remove('mirror-changed'), 1200);
      }
    });
    prevVals.current = vals;
    // ③ 따라가기: 학생 화면 맨 위 기준 요소를 같은 위치에
    if (follow && !useSaved && view.anchor != null) {
      const el = root.querySelectorAll(MIRROR_ANCHORS)[view.anchor];
      if (el) {
        const top = (el.getBoundingClientRect().top - box.getBoundingClientRect().top) / scale + box.scrollTop;
        box.scrollTop = Math.max(0, top - ((view.dy ?? 0) - hh));
      }
    }
  });

  const st = m?.student;
  const live = m?.live;
  const updAgo = mir?.updatedAt ? Math.max(0, Math.round((now - Date.parse(mir.updatedAt)) / 1000)) : null;
  const stepTxt = STEP_NAME[live?.step] ? `${STEP_NAME[live.step]} 화면 ` : '';
  let status = <span className="muted">오늘 아직 앱에 안 들어왔어요</span>;
  if (saved?.status === '제출') status = <>✅ 제출함</>;
  else if (live?.awaySince) status = <b className="n">🚪 나가 있음 {secTxt(Math.max(0, Math.round((now - Date.parse(live.awaySince)) / 1000)))}째</b>;
  else if (live?.lastSeenAt && (now - Date.parse(live.lastSeenAt)) / 1000 <= LIVE_STALE_SEC) status = <>{STEP_ICON[live.step] || '👀'} {stepTxt}보는 중{live.step && live.step !== 'design' ? ' (아래는 이 학생의 설계도)' : ''}</>;
  else if (live?.lastSeenAt) status = <>📴 화면에 없음</>;

  return (
    <div className="preview-bg" role="dialog" aria-modal="true" aria-label="학생 화면 실시간 보기">
      <div className="preview-bar">
        <b>{st ? `${clsLabel(st.className)} ${st.number}번 ${st.name}` : '학생 화면'}</b>
        <span id="mirrorState">{status}{updAgo != null && !useSaved ? ` · 화면 소식 ${updAgo}초 전` : ''}{useSaved && saved?.status !== '제출' ? ' · 저장된 설계도' : ''}
          {view.tb ? ' · 📖 교과서 보는 중' : ''}{view.timer ? ' · ▶ 타이머 실행 중' : ''}{view.intro ? ' · 작성 안내 창' : ''}</span>
        <label className="row" style={{ gap: 4, fontSize: 13 }}><input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} id="mfollow" /> 따라가기</label>
        <button className="btn btn-outline btn-sm" type="button" onClick={onClose} id="mclose">닫기</button>
      </div>
      <div className="mirror-wrap" ref={wrapRef}>
        {error && <div className="msg msg-error">{error}</div>}
        {!m && !error && <div className="card">불러오는 중…</div>}
        {m && !raw && <div className="card muted">아직 이 학생의 설계도 화면 소식이 없어요. {stepTxt ? `지금은 ${stepTxt}을 보고 있어요. ` : ''}학생이 설계도 단계에 들어오면 화면이 보여요.</div>}
        {m && raw && (
          <div style={{ width: w * scale, height: (h - hh) * scale, margin: '0 auto' }}>
            <div className="mirror-box" ref={boxRef} style={{ width: w, height: h - hh, transform: `scale(${scale})` }}>
              <div className="app-main mirror-inner">
                <DesignStep studentNo={st.studentNo} preview mirror
                  design={{ data: normalizeDesign(raw), status: saved?.status === '제출' ? '제출' : '작성 중', submittedAt: saved?.submittedAt }}
                  runSec={st.runSec}
                  settings={{ designOpen: true }} onChange={() => {}} onSubmit={async () => ({})} onSaveNow={() => {}} showToast={() => {}} />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
