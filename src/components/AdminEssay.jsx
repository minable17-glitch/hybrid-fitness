import { useEffect, useRef, useState } from 'react';
import { adminEssayGet, adminEssaySet, adminEssayControl, adminEssayLive, adminEssayDetail, adminEssayUnsubmit, adminEssayExport } from '../lib/api';
import { clsLabel } from '../lib/design';
import { LIVE_POLL_MS, LIVE_STALE_SEC, MIRROR_FAST_MS } from '../lib/mirror';
import { Modal, useToast } from './ui';

const hm = (t) => new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });
const hms = (t) => new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
const secTxt = (s) => (s >= 60 ? `${Math.floor(s / 60)}분 ${s % 60}초` : `${s}초`);
const sum = (a) => (a || []).reduce((x, y) => x + (Number(y) || 0), 0);

function useServerNow(serverNow) {
  const base = useRef({ server: 0, local: 0 });
  if (serverNow) base.current = { server: Date.parse(serverNow), local: Date.now() };
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(id); }, []);
  return base.current.server ? base.current.server + (Date.now() - base.current.local) : Date.now();
}

/** 학생 한 명의 상태: none 준비 전 | ready 준비됨 | away 나가 있음 | stale 소식 없음 | write 작성 중 | done 제출 */
function stateOf(s, now, phase) {
  if (!s.ready) return 'none';
  if (s.status === '제출') return 'done';
  if (s.awaySince) return 'away';
  if (s.lastSeenAt && (now - Date.parse(s.lastSeenAt)) / 1000 > LIVE_STALE_SEC) return 'stale';
  return phase === 'wait' ? 'ready' : 'write';
}

/* ── 시험지 만들기 ── */
function ExamEditor({ showToast, onSaved }) {
  const [exam, setExam] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    adminEssayGet().then((r) => { setExam(r.exam); if (!r.exam.questions.length) setOpen(true); }).catch((e) => showToast(e.message));
  }, [showToast]);
  if (!exam) return <div className="card">시험지를 불러오는 중…</div>;
  const set = (patch) => { setExam((x) => ({ ...x, ...patch })); setDirty(true); };
  const setQ = (i, patch) => set({ questions: exam.questions.map((q, k) => (k === i ? { ...q, ...patch } : q)) });
  async function save() {
    setPending(true);
    try {
      const r = await adminEssaySet(exam);
      setExam(r.exam); setDirty(false); setOpen(false); onSaved?.();
      showToast('시험지를 저장했어요');
    } catch (e) { showToast(e.message); }
    setPending(false);
  }
  return (
    <div className="card" id="examEditor">
      <div className="row between">
        <h2 style={{ margin: 0 }}>① 시험지 <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>{exam.title} · 문제 {exam.questions.length}개 · {exam.minutes > 0 ? `${exam.minutes}분` : '시간 제한 없음'}{dirty ? ' · 저장 안 됨' : ''}</span></h2>
        <button className="btn btn-outline btn-sm" type="button" id="examToggle" onClick={() => setOpen(!open)}>{open ? '접기' : '문제 고치기'}</button>
      </div>
      {open && (
        <div style={{ marginTop: 12 }}>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <div className="field grow"><label htmlFor="exTitle">시험 제목</label><input id="exTitle" type="text" value={exam.title} onChange={(e) => set({ title: e.target.value })} /></div>
            <div className="field" style={{ width: 150 }}><label htmlFor="exMin">제한 시간(분, 0=없음)</label><input id="exMin" type="number" min="0" max="600" value={exam.minutes} onChange={(e) => set({ minutes: e.target.value })} /></div>
          </div>
          <div className="field"><label htmlFor="exIntro">유의 사항 (시험지 맨 위에 보여요)</label><textarea id="exIntro" rows={3} value={exam.intro} onChange={(e) => set({ intro: e.target.value })} placeholder="예) 각 문제를 읽고 자신의 생각을 근거와 함께 쓰세요." /></div>
          {exam.questions.map((q, i) => (
            <div className="essay-edit-q" key={i}>
              <div className="row between">
                <b>{i + 1}번 문제</b>
                <div className="row">
                  <label className="muted" style={{ fontSize: 13 }}>글자 수 제한(0=없음) <input className="inp" style={{ width: 90 }} type="number" min="0" data-qmax={i} value={q.max ?? 0} onChange={(e) => setQ(i, { max: e.target.value })} /></label>
                  <button className="btn btn-outline btn-sm" type="button" onClick={() => set({ questions: exam.questions.filter((_, k) => k !== i) })}>삭제</button>
                </div>
              </div>
              <div className="field"><textarea rows={4} data-q={i} value={q.q} onChange={(e) => setQ(i, { q: e.target.value })} placeholder="문제를 적어 주세요" aria-label={`${i + 1}번 문제`} /></div>
            </div>
          ))}
          <div className="row between">
            <button className="btn btn-outline" type="button" id="addQ" disabled={exam.questions.length >= 20} onClick={() => set({ questions: [...exam.questions, { q: '', max: 0 }] })}>+ 문제 추가</button>
            <button className="btn btn-primary" type="button" id="examSave" disabled={pending || !dirty} onClick={save}>{pending ? '저장 중…' : '시험지 저장'}</button>
          </div>
          <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>시험지는 모든 반이 같이 써요. 학생에게는 선생님이 그 반의 <b>시작</b>을 누른 뒤에만 보여요. 제한 시간은 시작을 누르는 순간부터 재요.</p>
        </div>
      )}
    </div>
  );
}

async function exportAnswers(cls, showToast) {
  try {
    const XLSX = await import('xlsx');
    const d = await adminEssayExport(cls);
    const qs = d.exam.questions || [];
    const head = ['반', '번호', '이름', '상태', '제출 시각', ...qs.flatMap((_, i) => [`${i + 1}번 답`, `${i + 1}번 글자 수`])];
    const rows = d.rows.map((r) => [clsLabel(r.className), r.number, r.name, r.status, r.submittedAt ? new Date(r.submittedAt).toLocaleString('ko-KR') : '',
      ...qs.flatMap((_, i) => [r.answers?.[i] || '', (r.answers?.[i] || '').length])]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ...rows]), '답안');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['번호', '문제'], ...qs.map((q, i) => [i + 1, q.q])]), '문제');
    XLSX.writeFile(wb, `논술평가_답안_${cls ? clsLabel(cls) : '전체'}.xlsx`);
  } catch (e) { showToast(e.message); }
}

/* ── 논술평가 탭 ── */
export default function AdminEssay({ cls }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [watch, setWatch] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [toast, showToast] = useToast();
  const now = useServerNow(data?.now);

  useEffect(() => {
    let alive = true;
    const load = () => adminEssayLive(cls).then((d) => { if (alive) { setData(d); setError(''); } }).catch((e) => { if (alive) setError(e.message); });
    void load();
    const id = setInterval(() => { if (!document.hidden) void load(); }, LIVE_POLL_MS);
    return () => { alive = false; clearInterval(id); };
  }, [cls]);

  async function control(action, min) {
    setConfirm(null);
    try {
      setData(await adminEssayControl(cls, action, min));
      showToast({ start: '시작했어요. 준비한 학생 화면에 3초 안에 시험지가 나타나요', end: '끝냈어요. 쓰던 답은 자동으로 제출돼요', reopen: '다시 열었어요 (시간 제한 없이)', extend: `${min}분 늘렸어요`, reset: '이 반의 논술평가를 처음 상태로 되돌렸어요' }[action]);
    } catch (e) { showToast(e.message); }
  }

  if (error && !data) {
    return <div className="msg msg-error">{/essay|function|schema cache/i.test(error) ? '논술평가용 SQL을 아직 안 돌린 것 같아요. Supabase SQL Editor에서 「논술평가.sql」을 한 번 실행해 주세요.' : error}</div>;
  }
  if (!data) return <div className="card">불러오는 중…</div>;

  const phase = data.endsAt && data.phase === 'run' && now >= Date.parse(data.endsAt) ? 'end' : data.phase;
  const st = data.students.map((s) => ({ ...s, state: stateOf(s, now, phase) }));
  const by = (k) => st.filter((s) => s.state === k);
  const readyN = st.filter((s) => s.ready).length;
  const left = phase === 'run' && data.endsAt ? Math.max(0, Math.round((Date.parse(data.endsAt) - now) / 1000)) : null;
  const order = { away: 0, stale: 1, write: 2, ready: 3, none: 4, done: 5 };
  const sorted = [...st].sort((a, b) => order[a.state] - order[b.state] || (a.number ?? 0) - (b.number ?? 0));

  const row = (s) => (
    <button type="button" key={s.studentNo} className={`live-row essay-row ${s.state}`} data-essay-row={s.studentNo} data-state={s.state} onClick={() => setWatch(s.studentNo)}>
      <span className="live-name"><b>{s.number}</b> {s.name}</span>
      <span className="live-state">
        {s.state === 'none' && <span className="muted">아직 준비 안 함</span>}
        {s.state === 'ready' && <>✋ <b>준비됨</b> <span className="muted">{s.readyAt ? hm(s.readyAt) : ''}</span></>}
        {s.state === 'write' && <>✍️ {s.cur != null ? <b>{s.cur + 1}번</b> : ''} 쓰는 중</>}
        {s.state === 'away' && <>🚪 나가 있음 <b>{secTxt(Math.max(0, Math.round((now - Date.parse(s.awaySince)) / 1000)))}째</b></>}
        {s.state === 'stale' && <>📴 소식 없음 ({secTxt(Math.round((now - Date.parse(s.lastSeenAt)) / 1000))} 전)</>}
        {s.state === 'done' && <>✅ 제출 <span className="muted">{s.submittedAt ? hm(s.submittedAt) : ''}</span></>}
      </span>
      <span className="live-events">
        {s.ready && phase !== 'wait' && <span className="chip static in" data-chars={s.studentNo}>글자 {sum(s.chars)}{s.chars?.length > 1 ? ` (${s.chars.join(' · ')})` : ''}</span>}
        {s.leaves > 0 && <span className={`chip static ${s.leaveSec > 30 ? 'warn' : ''}`} data-leaves={s.studentNo}>🚪 이탈 {s.leaves}번 · {secTxt(s.leaveSec)}</span>}
        {s.sus > 0 && <span className="chip static warn">⚠️ 의심 입력 {s.sus}번</span>}
      </span>
    </button>
  );

  return (
    <>
      <ExamEditor showToast={showToast} onSaved={() => adminEssayLive(cls).then(setData).catch(() => {})} />
      <div className="card" id="essayControl">
        <div className="row between">
          <div>
            <h2 style={{ margin: 0 }}>② {clsLabel(cls)} 진행</h2>
            <div id="essayPhase" data-phase={phase} style={{ marginTop: 4 }}>
              {phase === 'wait' && <><span className="pill ing">시작 전</span> 준비됨 <b id="readyCount">{readyN}</b> / {st.length}명</>}
              {phase === 'run' && <><span className="pill warn">진행 중</span> {hm(data.startedAt)} 시작{left != null ? <> · 남은 시간 <b>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</b></> : ' · 시간 제한 없음'} · 제출 {by('done').length} / {readyN}명</>}
              {phase === 'end' && <><span className="pill sub">끝남</span> 제출 {by('done').length} / {readyN}명</>}
            </div>
          </div>
          <div className="row">
            {phase === 'wait' && <button className="btn btn-accent" type="button" id="essayStart" disabled={!data.questions} onClick={() => setConfirm('start')}>▶ 시작 (시험지 보여 주기)</button>}
            {phase === 'run' && <>
              {left != null && <button className="btn btn-outline btn-sm" type="button" id="essayExtend" onClick={() => control('extend', 5)}>+5분</button>}
              <button className="btn btn-danger" type="button" id="essayEnd" onClick={() => setConfirm('end')}>■ 끝내기</button>
            </>}
            {phase === 'end' && <button className="btn btn-outline btn-sm" type="button" id="essayReopen" onClick={() => control('reopen')}>다시 열기</button>}
            <button className="btn btn-outline btn-sm" type="button" id="essayExport" onClick={() => exportAnswers(cls, showToast)}>답안 내려받기</button>
            <button className="btn btn-outline btn-sm" type="button" id="essayReset" onClick={() => setConfirm('reset')}>처음으로 되돌리기</button>
          </div>
        </div>
        {!data.questions && <div className="msg msg-warn" style={{ marginTop: 10, marginBottom: 0 }}>위 ①에서 문제를 먼저 저장해 주세요.</div>}
      </div>
      <div className="msg msg-info">3초마다 새로 읽어요. 학생이 <b>응시 준비</b>를 누르면 '준비됨'으로 떠요. <b>시작</b>을 눌러야 그 반 학생들에게 시험지가 보여요.
        학생을 누르면 지금 쓰고 있는 답을 실시간으로 볼 수 있어요. 시험 중에는 붙여넣기·뒤로가기·새로고침이 막히고, 화면을 벗어나면 '나가 있음'으로 뜨고 기록돼요.</div>
      <div className="card live-group" id="essayBoard">
        <h3>{clsLabel(cls)} 학생 <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>
          {phase === 'wait' ? `준비됨 ${by('ready').length} · 준비 안 함 ${by('none').length}` : `쓰는 중 ${by('write').length} · 나가 있음 ${by('away').length} · 소식 없음 ${by('stale').length} · 제출 ${by('done').length} · 안 들어옴 ${by('none').length}`}</span></h3>
        {sorted.map(row)}
        {!st.length && <p className="muted">이 반에 학생이 없어요</p>}
      </div>
      {watch && <EssayWatch studentNo={watch} onClose={() => setWatch(null)} showToast={showToast} />}
      {confirm === 'start' && (
        <Modal title="논술평가를 시작할까요?" onClose={() => setConfirm(null)} buttons={[
          { label: '취소', cls: 'btn-outline', onClick: () => setConfirm(null) },
          { label: '시작', id: 'essayStartOk', cls: 'btn-accent', onClick: () => control('start') },
        ]}>
          <p>{clsLabel(cls)} 학생 중 <b>응시 준비를 누른 {readyN}명</b>에게 시험지가 나타나요. (나중에 준비를 누른 학생에게는 누르는 즉시 보여요.)</p>
          {readyN < st.length && <p className="msg msg-warn">아직 준비 안 한 학생: {st.length - readyN}명</p>}
        </Modal>
      )}
      {confirm === 'end' && (
        <Modal title="논술평가를 끝낼까요?" onClose={() => setConfirm(null)} buttons={[
          { label: '취소', cls: 'btn-outline', onClick: () => setConfirm(null) },
          { label: '끝내기', id: 'essayEndOk', cls: 'btn-danger', onClick: () => control('end') },
        ]}>
          <p>아직 제출 안 한 학생은 <b>지금까지 쓴 내용이 자동으로 제출</b>돼요. 끝낸 뒤에도 '다시 열기'로 이어 쓰게 할 수 있어요.</p>
        </Modal>
      )}
      {confirm === 'reset' && (
        <Modal title="처음으로 되돌릴까요?" onClose={() => setConfirm(null)} buttons={[
          { label: '취소', cls: 'btn-outline', onClick: () => setConfirm(null) },
          { label: '답안까지 모두 지우기', id: 'essayResetOk', cls: 'btn-danger', onClick: () => control('reset') },
        ]}>
          <p><b>{clsLabel(cls)} 학생들의 답안과 준비 상태가 모두 지워져요.</b> 되돌릴 수 없어요. (연습으로 해 본 뒤 실제 시험 전에 쓰는 기능이에요. 필요하면 먼저 '답안 내려받기'를 해 두세요.)</p>
        </Modal>
      )}
      {toast}
    </>
  );
}

/* ── 학생 답안 실시간 보기 ── */
function EssayWatch({ studentNo, onClose, showToast }) {
  const [m, setM] = useState(null);
  const [error, setError] = useState('');
  const prev = useRef(null);
  const [changed, setChanged] = useState({});
  const now = useServerNow(m?.now);

  useEffect(() => {
    let alive = true;
    const load = () => adminEssayDetail(studentNo).then((d) => {
      if (!alive) return;
      const a = d.essay?.answers || [];
      if (prev.current) {
        const ch = {};
        a.forEach((v, i) => { if (v !== prev.current[i]) ch[i] = Date.now(); });
        if (Object.keys(ch).length) setChanged((c) => ({ ...c, ...ch }));
      }
      prev.current = a;
      setM(d); setError('');
    }).catch((e) => { if (alive) setError(e.message); });
    void load();
    const id = setInterval(load, MIRROR_FAST_MS);
    return () => { alive = false; clearInterval(id); };
  }, [studentNo]);

  const s = m?.student, e = m?.essay;
  let status = <span className="muted">아직 응시 준비를 안 눌렀어요</span>;
  if (e?.status === '제출') status = <>✅ 제출함 {e.submittedAt ? hm(e.submittedAt) : ''}</>;
  else if (e?.awaySince) status = <b className="n">🚪 나가 있음 {secTxt(Math.max(0, Math.round((now - Date.parse(e.awaySince)) / 1000)))}째</b>;
  else if (e && m.phase === 'wait') status = <>✋ 준비됨 · 시작 기다리는 중</>;
  else if (e?.lastSeenAt && (now - Date.parse(e.lastSeenAt)) / 1000 > LIVE_STALE_SEC) status = <>📴 화면에 없음</>;
  else if (e) status = <>✍️ {e.cur != null ? `${e.cur + 1}번 ` : ''}쓰는 중{e.updatedAt ? ` · 마지막 저장 ${Math.max(0, Math.round((now - Date.parse(e.updatedAt)) / 1000))}초 전` : ''}</>;

  async function unsubmit() {
    try { await adminEssayUnsubmit(studentNo); showToast('제출을 풀었어요. 학생 화면에서 5초 안에 다시 쓸 수 있어요'); } catch (er) { showToast(er.message); }
  }
  const qs = m?.exam?.questions || [];
  return (
    <div className="preview-bg" role="dialog" aria-modal="true" aria-label="학생 답안 실시간 보기">
      <div className="preview-bar">
        <b>{s ? `${clsLabel(s.className)} ${s.number}번 ${s.name}` : '학생 답안'}</b>
        <span id="essayWatchState">{status}</span>
        {e?.status === '제출' && m.phase === 'run' && <button className="btn btn-outline btn-sm" type="button" id="essayUnsubmit" onClick={unsubmit}>제출 풀기</button>}
        <button className="btn btn-outline btn-sm" type="button" onClick={onClose} id="essayWatchClose">닫기</button>
      </div>
      <div className="mirror-wrap essay-watch">
        {error && <div className="msg msg-error">{error}</div>}
        {!m && !error && <div className="card">불러오는 중…</div>}
        {m && qs.map((q, i) => {
          const a = e?.answers?.[i] || '';
          const hot = changed[i] && Date.now() - changed[i] < 2500;
          return (
            <div className={`card essay-q ${e?.cur === i && e?.status !== '제출' ? 'cur' : ''}`} key={i}>
              <h3>{i + 1}번 <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>글자 수 {a.length}{q.max > 0 ? ` / ${q.max}` : ''}</span></h3>
              <p className="essay-text muted">{q.q}</p>
              <div className={`essay-answer ${hot ? 'hot' : ''}`} data-watch={i}>{a || <span className="muted">(아직 안 씀)</span>}</div>
            </div>
          );
        })}
        {m && m.logs.length > 0 && (
          <div className="card" id="essayLogs">
            <h3>논술평가 중 기록</h3>
            <div className="chips">
              {m.logs.map((l, i) => (
                <span key={i} className={`chip static ${l.kind === '이탈' && l.seconds <= 30 ? '' : 'warn'}`}>
                  {hms(l.at)} {l.kind === '이탈' ? `🚪 ${secTxt(l.seconds ?? 0)}` : `⚠️ ${l.field} +${l.delta}자`}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
