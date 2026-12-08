import { useEffect, useRef, useState } from 'react';
import { adminEssayGet, adminEssaySet, adminEssayControl, adminEssayLive, adminEssayDetail, adminEssayUnsubmit, adminEssayExport, adminEssayGrade, adminEssayWall, adminEssayAttend } from '../lib/api';
import { partLabel, normQuestions, normAnswers, allBlank, pickText, qChars, markValues, gradeOf, maxTotal } from '../lib/essay';
import { QuestionBody } from './EssayParts';
import EssayDemo from './EssayDemo';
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
// 결석·종이 응시 표시 (2026-12-08) — 선생님이 명단에서 고름. 응시 준비를 안 했을 때 상태로 보여 줌
const ATTEND_LABEL = { 결석: '🚫 결석', 종이: '📄 종이로 응시' };
function AttendSelect({ value, onChange, id }) {
  return (
    <select className="inp attend-sel" value={value || ''} data-attend={id} aria-label="응시 방법" onClick={(e) => e.stopPropagation()}
      onChange={(e) => onChange(e.target.value || null)}>
      <option value="">앱으로 응시</option><option value="결석">🚫 결석</option><option value="종이">📄 종이로 응시</option>
    </select>
  );
}
function stateOf(s, now, phase) {
  if (!s.ready) return s.attend === '결석' ? 'absent' : s.attend === '종이' ? 'paper' : 'none';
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
  const structured = exam.questions.some((q) => Array.isArray(q.parts));   // 여러 칸짜리 시험지(SQL로 넣음)는 여기서 문제를 고치지 않음
  const set = (patch) => { setExam((x) => ({ ...x, ...patch })); setDirty(true); };
  const setQ = (i, patch) => set({ questions: exam.questions.map((q, k) => (k === i ? { ...q, ...patch } : q)) });
  async function save() {
    setPending(true);
    try {
      const r = await adminEssaySet(structured ? { title: exam.title, intro: exam.intro, minutes: exam.minutes } : exam);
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
          {structured && (
            <div className="msg msg-info" id="examStructured">이 시험지의 문항은 SQL로 넣은 것이라 여기서는 제목·제한 시간·유의 사항만 고칠 수 있어요. (정답·예시 답안·채점 기준은 학생 답안을 누르면 채점 칸 옆에 보여요.)
              <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{exam.questions.map((q, i) => <li key={i}>{q.title}</li>)}</ul></div>
          )}
          {!structured && exam.questions.map((q, i) => (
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
            <button className="btn btn-outline" type="button" id="addQ" style={structured ? { visibility: 'hidden' } : undefined} disabled={structured || exam.questions.length >= 20} onClick={() => set({ questions: [...exam.questions, { q: '', max: 0 }] })}>+ 문제 추가</button>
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
    const qs = normQuestions(d.exam.questions);
    const cols = qs.flatMap((q, i) => q.parts.map((p) => ({ i, p, name: partLabel(q, p, i) })));
    const head = ['반', '번호', '이름', '응시', '상태', '제출 시각', ...cols.map((c) => c.name), ...qs.map((_, i) => `${i + 1}번 점수`), '합계', '글자 수'];
    const rows = d.rows.map((r) => {
      const a = r.answers ? normAnswers(qs, r.answers) : null;
      const sc = r.score;
      const base = sc?.base ?? (r.attend !== '종이' && (!a || allBlank(qs, a)));
      return [clsLabel(r.className), r.number, r.name, r.attend === '결석' ? '결석' : r.attend === '종이' ? '종이' : '앱', r.status || (r.attend === '결석' ? '결석' : r.attend === '종이' ? '종이 응시' : '미응시'), r.submittedAt ? new Date(r.submittedAt).toLocaleString('ko-KR') : '',
        ...cols.map((c) => (!a ? '' : c.p.type === 'pick' ? pickText(c.p, a[c.i][c.p.key]) : a[c.i][c.p.key])),
        ...qs.map((_, i) => (base ? '' : sc?.scores?.[i] ?? '')),
        base ? (sc?.baseScore != null ? sc.baseScore : '기본점수') : sc?.total ?? '',
        a ? qs.reduce((n, q, i) => n + qChars(q, a[i]), 0) : 0];
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ...rows]), '답안·점수');
    XLSX.writeFile(wb, `논술평가_답안_${cls ? clsLabel(cls) : '전체'}.xlsx`);
  } catch (e) { showToast(e.message); }
}

/* ── 논술평가 탭 ── */
export default function AdminEssay({ cls }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [watch, setWatch] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [demo, setDemo] = useState(false);
  const [paper, setPaper] = useState(null);
  const [wall, setWall] = useState(false);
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
  const order = { away: 0, stale: 1, write: 2, ready: 3, none: 4, done: 5, paper: 6, absent: 7 };
  async function setAttend(no, kind) {
    setData((d) => ({ ...d, students: d.students.map((x) => (x.studentNo === no ? { ...x, attend: kind } : x)) }));
    try { await adminEssayAttend(no, kind); showToast(kind ? `${ATTEND_LABEL[kind]}(으)로 표시했어요` : '앱으로 응시로 되돌렸어요'); } catch (e) {
      showToast(/admin_essay_attend|function|schema cache/i.test(e.message) ? '결석·종이 표시용 SQL(「논술평가_결석종이.sql」)을 먼저 실행해 주세요' : e.message);
      adminEssayLive(cls).then(setData).catch(() => {});
    }
  }
  const sorted = [...st].sort((a, b) => order[a.state] - order[b.state] || (a.number ?? 0) - (b.number ?? 0));

  const row = (s) => (
    <div className="essay-row-wrap" key={s.studentNo}>
    <button type="button" className={`live-row essay-row ${s.state}`} data-essay-row={s.studentNo} data-state={s.state} onClick={() => setWatch(s.studentNo)}>
      <span className="live-name"><b>{s.number}</b> {s.name}</span>
      <span className="live-state">
        {s.state === 'none' && <span className="muted">아직 준비 안 함</span>}
        {(s.state === 'absent' || s.state === 'paper') && <b>{ATTEND_LABEL[s.attend]}</b>}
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
        {s.ready && s.attend && <span className="chip static warn">{ATTEND_LABEL[s.attend]}로 표시됨</span>}
        {(() => {
          const blank = s.attend !== '종이' && (!s.ready || sum(s.chars) === 0);
          const base = s.score?.base ?? (phase === 'end' && blank);
          if (base) return <span className="chip static" data-score={s.studentNo}>기본점수{s.score?.baseScore != null ? ` ${s.score.baseScore}점` : ''}</span>;
          if (s.score?.total != null) return <span className="chip static on" data-score={s.studentNo}>채점 {s.score.total}점</span>;
          if (s.score) return <span className="chip static" data-score={s.studentNo}>채점 중</span>;
          return null;
        })()}
      </span>
    </button>
    <AttendSelect value={s.attend} id={s.studentNo} onChange={(k) => setAttend(s.studentNo, k)} />
    </div>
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
            <button className="btn btn-primary btn-sm" type="button" id="essayWallBtn" onClick={() => setWall(true)}>🖥 반 전체 화면 보기</button>
            <button className="btn btn-outline btn-sm" type="button" id="essayPaper" disabled={!data.questions}
              onClick={() => setConfirm('paper')}>📄 시험지 미리보기</button>
            <button className="btn btn-outline btn-sm" type="button" id="essayDemo" onClick={() => setDemo(true)}>🎬 학생 화면 미리보기</button>
            <button className="btn btn-outline btn-sm" type="button" id="essayExport" onClick={() => exportAnswers(cls, showToast)}>답안 내려받기</button>
            <button className="btn btn-outline btn-sm" type="button" id="essayReset" onClick={() => setConfirm('reset')}>처음으로 되돌리기</button>
          </div>
        </div>
        {!data.questions && <div className="msg msg-warn" style={{ marginTop: 10, marginBottom: 0 }}>위 ①에서 문제를 먼저 저장해 주세요.</div>}
      </div>
      <div className="msg msg-info">3초마다 새로 읽어요. 학생이 <b>응시 준비</b>를 누르면 '준비됨'으로 떠요. <b>시작</b>을 눌러야 그 반 학생들에게 시험지가 보여요.
        학생을 누르면 지금 쓰고 있는 답을 실시간으로 보고, <b>채점</b>(확인 칸 → 자동 환산 → 합계)도 거기서 해요. 시험 중에는 붙여넣기·뒤로가기·새로고침이 막히고, 화면을 벗어나면 '나가 있음'으로 뜨고 기록돼요.</div>
      <div className="card live-group" id="essayBoard">
        <h3>{clsLabel(cls)} 학생 <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>
          {phase === 'wait' ? `준비됨 ${by('ready').length} · 준비 안 함 ${by('none').length}` : `쓰는 중 ${by('write').length} · 나가 있음 ${by('away').length} · 소식 없음 ${by('stale').length} · 제출 ${by('done').length} · 안 들어옴 ${by('none').length}`}
          {` · 결석 ${by('absent').length} · 종이 ${by('paper').length}`}</span></h3>
        <p className="muted" style={{ margin: '0 0 6px', fontSize: 13 }}>오른쪽 칸에서 <b>🚫 결석</b>·<b>📄 종이로 응시</b>를 고를 수 있어요. 종이로 본 학생은 이름을 눌러 종이 답안을 보며 확인 칸으로 채점해요.</p>
        {sorted.map(row)}
        {!st.length && <p className="muted">이 반에 학생이 없어요</p>}
      </div>
      {wall && <EssayWall cls={cls} onClose={() => setWall(false)} onOpen={setWatch} />}
      {paper && <EssayDemo paper={paper} minutes={paper.minutes} onClose={() => setPaper(null)} />}
      {demo && <EssayDemo minutes={data.minutes} onClose={() => setDemo(false)} />}
      {watch && <EssayWatch key={watch} studentNo={watch} onClose={() => setWatch(null)} showToast={showToast}
        list={[...st].sort((a, b) => (a.number ?? 0) - (b.number ?? 0)).map((x) => x.studentNo)} onGo={setWatch} />}
      {confirm === 'start' && (
        <Modal title="논술평가를 시작할까요?" onClose={() => setConfirm(null)} buttons={[
          { label: '취소', cls: 'btn-outline', onClick: () => setConfirm(null) },
          { label: '시작', id: 'essayStartOk', cls: 'btn-accent', onClick: () => control('start') },
        ]}>
          <p>{clsLabel(cls)} 학생 중 <b>응시 준비를 누른 {readyN}명</b>에게 시험지가 나타나요. (나중에 준비를 누른 학생에게는 누르는 즉시 보여요.)</p>
          {by('none').length > 0 && <p className="msg msg-warn">아직 준비 안 한 학생: {by('none').length}명 (결석·종이 응시로 표시한 학생은 빼고)</p>}
        </Modal>
      )}
      {confirm === 'paper' && (
        <Modal title="📄 실제 시험지를 열까요?" onClose={() => setConfirm(null)} buttons={[
          { label: '취소', cls: 'btn-outline', onClick: () => setConfirm(null) },
          { label: '선생님만 볼게요 — 열기', id: 'essayPaperOk', onClick: () => { setConfirm(null); adminEssayGet().then((r) => setPaper(r.exam)).catch((e) => showToast(e.message)); } },
        ]}>
          <p className="msg msg-warn"><b>실제 시험 문제가 나와요.</b> 교실 TV·전자칠판에 화면이 연결돼 있으면 먼저 끄세요.</p>
          <p>학생들에게 응시 방법을 보여 줄 때는 <b>🎬 학생 화면 미리보기</b>를 쓰세요. 거기에는 연습 예시 문제만 나와요.</p>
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

/* ── 학생 답안 실시간 보기 + 채점 ── */
function EssayWatch({ studentNo, onClose, showToast, list, onGo }) {
  const [m, setM] = useState(null);
  const [error, setError] = useState('');
  const prev = useRef(null);
  const [changed, setChanged] = useState({});
  const [grade, setGrade] = useState(null);       // {marks, manual, base, baseScore} — 처음 읽을 때 서버 값으로
  const [saved, setSaved] = useState('');
  const saveT = useRef(null);
  const now = useServerNow(m?.now);

  useEffect(() => {
    let alive = true;
    const load = () => adminEssayDetail(studentNo).then((d) => {
      if (!alive) return;
      const a = JSON.stringify(d.essay?.answers || []);
      if (prev.current != null && prev.current !== a) {
        const o = JSON.parse(prev.current), n = d.essay?.answers || [], ch = {};
        n.forEach((v, i) => { if (JSON.stringify(v) !== JSON.stringify(o[i])) ch[i] = Date.now(); });
        setChanged((c) => ({ ...c, ...ch }));
      }
      prev.current = a;
      setM(d); setError('');
      setGrade((g) => g || { marks: d.score?.marks || {}, manual: d.score?.manual || {}, base: d.score?.base ?? null, baseScore: d.score?.baseScore ?? null });
    }).catch((e) => { if (alive) setError(e.message); });
    void load();
    const id = setInterval(load, MIRROR_FAST_MS);
    return () => { alive = false; clearInterval(id); clearTimeout(saveT.current); };
  }, [studentNo]);

  const s = m?.student, e = m?.essay;
  const qs = normQuestions(m?.exam?.questions);
  const ans = e ? normAnswers(qs, e.answers) : null;
  const rubric = m?.rubric || [];
  const hasRubric = rubric.length > 0;
  const paperTaker = m?.attend === '종이';
  const blank = !paperTaker && (!ans || allBlank(qs, ans));   // 종이로 본 학생은 앱 답안이 비어도 채점함
  const base = grade?.base ?? blank;             // 미응시·백지 → 기본점수 (자동 환산 안 함)
  const g = gradeOf(rubric, grade, ans);
  const max = maxTotal(qs);

  function update(next) {
    setGrade(next);
    setSaved('저장 중…');
    clearTimeout(saveT.current);
    saveT.current = setTimeout(async () => {
      const r = gradeOf(rubric, next, ans);
      const isBase = next.base ?? blank;
      try {
        await adminEssayGrade(studentNo, { marks: next.marks, manual: next.manual, base: next.base, baseScore: next.baseScore,
          scores: isBase ? [] : r.scores, total: isBase ? next.baseScore : r.total });
        setSaved('채점 저장됨');
      } catch (er) { setSaved('저장 실패'); showToast(er.message); }
    }, 500);
  }
  const setMark = (qi, key, v) => update({ ...grade, marks: { ...grade.marks, [qi]: { ...(grade.marks[qi] || {}), [key]: v } } });
  const setManual = (qi, v) => { const manual = { ...grade.manual }; if (v === '') delete manual[qi]; else manual[qi] = Number(v); update({ ...grade, manual }); };

  let status = <span className="muted">아직 응시 준비를 안 눌렀어요 (미응시)</span>;
  if (m?.attend === '결석') status = <b>🚫 결석</b>;
  if (paperTaker) status = <b>📄 종이로 응시 — 종이 답안을 보며 아래 확인 칸으로 채점해요</b>;
  if (e?.status === '제출') status = <>✅ 제출함 {e.submittedAt ? hm(e.submittedAt) : ''}</>;
  else if (e?.awaySince) status = <b className="n">🚪 나가 있음 {secTxt(Math.max(0, Math.round((now - Date.parse(e.awaySince)) / 1000)))}째</b>;
  else if (e && m.phase === 'wait') status = <>✋ 준비됨 · 시작 기다리는 중</>;
  else if (e?.lastSeenAt && (now - Date.parse(e.lastSeenAt)) / 1000 > LIVE_STALE_SEC) status = <>📴 화면에 없음</>;
  else if (e) status = <>✍️ {e.cur != null ? `${e.cur + 1}번 ` : ''}쓰는 중{e.updatedAt ? ` · 마지막 저장 ${Math.max(0, Math.round((now - Date.parse(e.updatedAt)) / 1000))}초 전` : ''}</>;

  async function unsubmit() {
    try { await adminEssayUnsubmit(studentNo); showToast('제출을 풀었어요. 학생 화면에서 5초 안에 다시 쓸 수 있어요'); } catch (er) { showToast(er.message); }
  }
  const idx = list.indexOf(studentNo);
  return (
    <div className="preview-bg" role="dialog" aria-modal="true" aria-label="학생 답안 보기·채점">
      <div className="preview-bar">
        <b>{s ? `${clsLabel(s.className)} ${s.number}번 ${s.name}` : '학생 답안'}</b>
        <span id="essayWatchState">{status}</span>
        {hasRubric && grade && (
          <b id="essayTotal" className="essay-total">{base ? `기본점수${grade.baseScore != null ? ` ${grade.baseScore}점` : ''}` : `합계 ${g.total ?? '–'} / ${max}점`}</b>
        )}
        {saved && <span style={{ flex: 'none', fontSize: 12 }} id="gradeSaved">{saved}</span>}
        {e?.status === '제출' && m.phase === 'run' && <button className="btn btn-outline btn-sm" type="button" id="essayUnsubmit" onClick={unsubmit}>제출 풀기</button>}
        {m && <AttendSelect value={m.attend} id={`w-${studentNo}`} onChange={async (k) => {
          setM((x) => ({ ...x, attend: k }));
          try { await adminEssayAttend(studentNo, k); } catch (er) { showToast(er.message); }
        }} />}
        <button className="btn btn-outline btn-sm" type="button" id="essayPrev" disabled={idx <= 0} onClick={() => onGo(list[idx - 1])}>← 앞 학생</button>
        <button className="btn btn-outline btn-sm" type="button" id="essayNext" disabled={idx < 0 || idx >= list.length - 1} onClick={() => onGo(list[idx + 1])}>다음 학생 →</button>
        <button className="btn btn-outline btn-sm" type="button" onClick={onClose} id="essayWatchClose">닫기</button>
      </div>
      <div className="mirror-wrap essay-watch">
        {error && <div className="msg msg-error">{error}</div>}
        {!m && !error && <div className="card">불러오는 중…</div>}
        {m && hasRubric && grade && (
          <div className={`card essay-base ${base ? 'on' : ''}`} id="essayBase">
            <label className="row" style={{ gap: 8 }}>
              <input type="checkbox" id="baseChk" checked={base} onChange={(ev) => update({ ...grade, base: ev.target.checked })} />
              <b>미응시·백지 → 기본점수</b>
              <span className="muted" style={{ fontSize: 13 }}>{blank ? (ans ? '(백지예요)' : '(미응시예요)') : ''} 자동 환산하지 않고 "기본점수"로 표시해요.</span>
            </label>
            {base && (
              <label className="row" style={{ gap: 8, marginTop: 8 }}>평가계획서 규정에 따른 점수
                <input className="inp" style={{ width: 90 }} type="number" min="0" max={max} step="0.5" id="baseScore" value={grade.baseScore ?? ''}
                  onChange={(ev) => update({ ...grade, baseScore: ev.target.value === '' ? null : Number(ev.target.value) })} /> 점 <span className="muted" style={{ fontSize: 13 }}>(비워 두면 "기본점수"라고만 표시)</span>
              </label>
            )}
          </div>
        )}
        {m && qs.map((q, i) => {
          const a = ans?.[i];
          const hot = changed[i] && Date.now() - changed[i] < 2500;
          const rq = rubric[i];
          const vals = rq ? markValues(rq, grade?.marks?.[i], a) : {};
          return (
            <div className={`card essay-q ${e?.cur === i && e?.status !== '제출' ? 'cur' : ''}`} key={i} data-wq={i}>
              <h3>{q.title || `${i + 1}번`} <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>글자 수 {a ? qChars(q, a) : 0}</span></h3>
              <details className="essay-details"><summary>문제 보기</summary><QuestionBody q={q} /></details>
              <div className={`essay-answers ${hot ? 'hot' : ''}`}>
                {q.parts.map((p) => {
                  const v = a?.[p.key];
                  const txt = p.type === 'pick' ? (v && v.some((x) => x != null) ? pickText(p, v) : '') : String(v ?? '');
                  return (
                    <div className="essay-ans-part" key={p.key}>
                      {p.label && <div className="essay-part-label">{p.label}</div>}
                      <div className="essay-answer" data-watch={`${i}-${p.key}`}>{txt || <span className="muted">(안 씀)</span>}</div>
                    </div>
                  );
                })}
              </div>
              {rq && grade && !base && (
                <div className="essay-grade" data-grade={i}>
                  <details className="essay-details"><summary>정답·예시 답안·채점 메모 (선생님만 보여요)</summary>
                    {rq.answer && <p><b>정답:</b> {rq.answer}</p>}
                    {rq.example && <p className="essay-text"><b>예시 답안</b>{'\n'}{rq.example}</p>}
                    {rq.rule && <p><b>환산:</b> {rq.rule}</p>}
                    {rq.memo?.length > 0 && <ul>{rq.memo.map((x, k) => <li key={k}>{x}</li>)}</ul>}
                  </details>
                  {rq.checks.map((c) => {
                    const isAuto = c.auto && grade.marks?.[i]?.[c.key] == null;
                    return (
                      <div className="essay-check" key={c.key}>
                        <div className="essay-check-text"><b>{c.label}</b>{isAuto ? <span className="pill ing" style={{ marginLeft: 6 }}>자동 판정</span> : null}<div className="muted">{c.desc}</div></div>
                        <div className="seg-btns">
                          {c.options.map((o) => (
                            <button key={o.v} type="button" data-mark={`${i}-${c.key}-${o.v}`} className={`chip ${vals[c.key] === o.v ? 'on' : ''}`} onClick={() => setMark(i, c.key, o.v)}>{o.label}</button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                  <div className="essay-score row between">
                    <span data-auto={i}>자동 환산: <b>{g.autos[i] != null ? `${g.autos[i]}점` : rq.checks.some((c) => vals[c.key] == null) ? '확인 칸을 모두 눌러 주세요' : '환산표에 없는 조합 → 직접 골라 주세요'}</b></span>
                    <label className="row" style={{ gap: 6 }}>직접 고르기
                      <select className="inp" style={{ width: 110 }} data-manual={i} value={grade.manual?.[i] ?? ''} onChange={(ev) => setManual(i, ev.target.value)}>
                        <option value="">자동</option>
                        {(rq.scoring?.scores || []).map((x) => <option key={x} value={x}>{x}점</option>)}
                      </select>
                      <b className="essay-qscore" data-qscore={i}>{g.scores[i] != null ? `${g.scores[i]}` : '–'} / {q.points}점</b>
                    </label>
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {m && m.logs.length > 0 && (
          <div className="card" id="essayLogs">
            <h3>논술평가 중 기록</h3>
            <div className="chips">
              {m.logs.map((l, i) => (
                <span key={i} className={`chip static ${l.kind === '이탈' && l.seconds <= 30 ? '' : 'warn'}`} data-logtext={l.text ? '' : undefined}>
                  {hms(l.at)} {l.kind === '이탈' ? `🚪 ${secTxt(l.seconds ?? 0)}` : `⚠️ ${l.field} +${l.delta}자`}
                  {l.text && <span className="log-text" title={l.text}> “{l.text.length > 80 ? `${l.text.slice(0, 80)}…` : l.text}”</span>}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ── 한 반 전체 화면 보기 (2026-12-06): 학생마다 한 칸, 지금 쓰는 답이 3초마다 바뀜 ── */
const ansText = (q, a) => q.parts.map((p) => (p.type === 'pick' ? (a?.[p.key]?.some((x) => x != null) ? pickText(p, a[p.key]) : '') : String(a?.[p.key] ?? ''))).filter(Boolean).join('\n');
const WALL_ORDER = { away: 0, stale: 1, write: 2, ready: 3, done: 4, none: 5, paper: 6, absent: 7 };

function EssayWall({ cls, onClose, onOpen }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [cols, setCols] = useState(() => { try { return Number(localStorage.getItem('hf_wall_cols')) || 4; } catch { return 4; } });
  const [mode, setMode] = useState('cur');      // cur 지금 쓰는 문항 | all 모든 문항
  const [sort, setSort] = useState('number');   // number 번호순 | state 상태순(나가 있음 먼저)
  const [font, setFont] = useState(13);
  const prev = useRef({});
  const hot = useRef({});
  const bodies = useRef({});
  const now = useServerNow(d?.now);

  useEffect(() => {
    let alive = true;
    const load = () => adminEssayWall(cls).then((r) => {
      if (!alive) return;
      r.students.forEach((x) => {
        const sig = JSON.stringify(x.answers || null);
        if (prev.current[x.studentNo] !== undefined && prev.current[x.studentNo] !== sig) hot.current[x.studentNo] = Date.now();
        prev.current[x.studentNo] = sig;
      });
      setD(r); setError('');
    }).catch((e) => { if (alive) setError(e.message); });
    void load();
    const id = setInterval(() => { if (!document.hidden) void load(); }, LIVE_POLL_MS);
    return () => { alive = false; clearInterval(id); };
  }, [cls]);
  useEffect(() => { try { localStorage.setItem('hf_wall_cols', String(cols)); } catch { /* 무시 */ } }, [cols]);
  // 지금 쓰는 문항 보기에서는 칸 맨 아래(방금 쓴 곳)를 보여 줌
  useEffect(() => {
    if (mode !== 'cur') return;
    Object.values(bodies.current).forEach((el) => { if (el) el.scrollTop = el.scrollHeight; });
  });

  const qs = normQuestions(d?.questions);
  const phase = d && d.endsAt && d.phase === 'run' && now >= Date.parse(d.endsAt) ? 'end' : d?.phase;
  const list = (d?.students || []).map((x) => ({ ...x, state: stateOf(x, now, phase), ans: x.answers ? normAnswers(qs, x.answers) : null }));
  if (sort === 'state') list.sort((a, b) => WALL_ORDER[a.state] - WALL_ORDER[b.state] || (a.number ?? 0) - (b.number ?? 0));
  const cnt = (k) => list.filter((x) => x.state === k).length;
  const left = phase === 'run' && d?.endsAt ? Math.max(0, Math.round((Date.parse(d.endsAt) - now) / 1000)) : null;

  return (
    <div className="preview-bg" role="dialog" aria-modal="true" aria-label="한 반 전체 화면 보기" id="essayWall">
      <div className="preview-bar">
        <b>🖥 {clsLabel(cls)} 전체 화면</b>
        <span id="wallCount">쓰는 중 {cnt('write')} · 🚪 나가 있음 {cnt('away')} · 📴 소식 없음 {cnt('stale')} · ✅ 제출 {cnt('done')} · 준비 {cnt('ready')} · 안 들어옴 {cnt('none')} · 결석 {cnt('absent')} · 종이 {cnt('paper')}
          {left != null ? ` · 남은 시간 ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : ''}</span>
        <select className="inp wall-sel" value={mode} onChange={(e) => setMode(e.target.value)} aria-label="보기">
          <option value="cur">지금 쓰는 문항</option><option value="all">모든 문항</option>
        </select>
        <select className="inp wall-sel" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="정렬">
          <option value="number">번호순</option><option value="state">나가 있음 먼저</option>
        </select>
        <select className="inp wall-sel" value={cols} onChange={(e) => setCols(Number(e.target.value))} aria-label="한 줄에 몇 명" id="wallCols">
          {[2, 3, 4, 5, 6, 8].map((n) => <option key={n} value={n}>한 줄 {n}명</option>)}
        </select>
        <button className="btn btn-outline btn-sm" type="button" onClick={() => setFont((f) => Math.max(10, f - 1))} aria-label="글자 작게">가−</button>
        <button className="btn btn-outline btn-sm" type="button" onClick={() => setFont((f) => Math.min(20, f + 1))} aria-label="글자 크게">가+</button>
        <button className="btn btn-outline btn-sm" type="button" onClick={onClose} id="wallClose">닫기</button>
      </div>
      <div className="wall-scroll">
        {error && <div className="msg msg-error">{/admin_essay_wall|function|schema cache/i.test(error) ? '전체 화면용 SQL(「논술평가_전체화면.sql」)을 아직 안 돌린 것 같아요.' : error}</div>}
        {!d && !error && <div className="card">불러오는 중…</div>}
        {d && (
          <div className="wall-grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, fontSize: font }}>
            {list.map((x) => {
              const isHot = hot.current[x.studentNo] && Date.now() - hot.current[x.studentNo] < 3500;
              const total = x.ans ? qs.reduce((n, q, i) => n + qChars(q, x.ans[i]), 0) : 0;
              const shown = mode === 'cur' ? [x.cur ?? 0] : qs.map((_, i) => i);
              return (
                <button type="button" key={x.studentNo} className={`wall-tile ${x.state} ${isHot ? 'hot' : ''}`} data-wall={x.studentNo} data-state={x.state} onClick={() => onOpen(x.studentNo)}>
                  <div className="wall-head">
                    <b>{x.number} {x.name}</b>
                    <span className="wall-state">
                      {x.state === 'write' && <>✍️ {x.cur != null ? `${x.cur + 1}번` : ''}</>}
                      {x.state === 'away' && <>🚪 {secTxt(Math.max(0, Math.round((now - Date.parse(x.awaySince)) / 1000)))}째</>}
                      {x.state === 'stale' && <>📴 소식 없음</>}
                      {x.state === 'done' && <>✅ 제출</>}
                      {x.state === 'ready' && <>✋ 준비</>}
                      {x.state === 'none' && <>안 들어옴</>}
                      {(x.state === 'absent' || x.state === 'paper') && <>{ATTEND_LABEL[x.attend]}</>}
                    </span>
                  </div>
                  <div className="wall-meta">
                    <span>글자 {total}</span>
                    {x.leaves > 0 && <span className="warn">🚪 이탈 {x.leaves}번 · {secTxt(x.leaveSec)}</span>}
                    {x.sus > 0 && <span className="warn">⚠️ 의심 {x.sus}</span>}
                  </div>
                  <div className="wall-body" ref={(el) => { bodies.current[x.studentNo] = el; }}>
                    {!x.ans && <span className="muted">{x.ready ? '' : x.attend === '결석' ? '결석' : x.attend === '종이' ? '종이로 응시해요' : '아직 응시 준비를 안 했어요'}</span>}
                    {x.ans && qs.length > 0 && shown.map((i) => qs[i] && (
                      <div className={`wall-ans ${x.cur === i && x.state !== 'done' ? 'cur' : ''}`} key={i}>
                        <i>{i + 1}번</i>{ansText(qs[i], x.ans[i]) || <span className="muted"> (아직 안 씀)</span>}
                      </div>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
