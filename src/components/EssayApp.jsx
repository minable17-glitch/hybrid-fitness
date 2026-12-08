import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { essayState, essayReady, essaySave, essaySubmit, essayBeacon } from '../lib/api';
import { appendLog, setQueueStudent, flushAll } from '../lib/offlineQueue';
import { useGuard, useNoPaste, useFocusTrap, awayKey, insertedChars, insertedText, graphemes, LOG_TEXT_MAX, BULK_CHARS, BULK_MSG } from '../lib/guard';
import { clsLabel } from '../lib/design';
import { Modal, useToast, useHeaderHeight } from './ui';
import { normQuestions, normAnswers, blankParts, partLabel, growLined, LINED_HINT } from '../lib/essay';
import { QuestionBody } from './EssayParts';

const draftKey = (no) => `hybrid_essay_${no}`;
const SUS_CHARS = 20;          // 한 번에 이만큼 글자가 늘면 '의심 입력'으로 기록
const WAIT_POLL_MS = 3000;     // 시작 기다리는 동안
const RUN_POLL_MS = 5000;      // 시험 중 (끝났는지·선생님이 다시 열었는지 확인 + '보는 중' 소식)
const SAVE_MS = 1000, SAVE_MAX_MS = 3000;
const mmss = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
const NOTE = { current: '논술평가' };

function readDraft(no) {
  try { return JSON.parse(localStorage.getItem(draftKey(no)) || 'null'); } catch { return null; }
}

/**
 * 논술형 평가 (2026-12-06)
 * 응시 준비 → (선생님이 시작할 때까지 대기) → 시험지 → 제출.
 * 시험 중에는 붙여넣기 차단 · 이탈 기록 · 집중 모드(뒤로가기·링크·새로고침 막음)가 항상 켜진다.
 * 답은 1초마다 자동 저장되고(기기에도 보관), 선생님은 실시간으로 볼 수 있다.
 */
export default function EssayApp({ student, onLogout, onHome }) {
  setQueueStudent(student.studentNo);
  const no = student.studentNo;
  const [st, setSt] = useState(null);
  const [error, setError] = useState('');
  const [answers, setAnswers] = useState([]);
  const [saveState, setSaveState] = useState('saved');   // saved | dirty | saving | offline
  const [dialog, setDialog] = useState(null);
  const [focusMsg, setFocusMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);
  const [toast, showToast] = useToast();
  const headerRef = useRef(null);
  useHeaderHeight(headerRef);

  const ansRef = useRef([]), revRef = useRef(0), curRef = useRef(null), inited = useRef(false);
  const saveT = useRef(null), firstDirty = useRef(0), saving = useRef(false), again = useRef(false);
  const clock = useRef({ server: 0, local: 0 }), autoDone = useRef(false);

  const take = useCallback((r) => {
    if (!r) return;
    clock.current = { server: Date.parse(r.now), local: Date.now() };
    if (r.answers && !inited.current) {
      // 처음 받을 때: 기기에 남은 사본이 서버보다 새것이면 그걸로 이어서
      inited.current = true;
      const d = readDraft(no);
      const useDraft = d && Array.isArray(d.answers) && d.rev > (Number(r.rev) || 0) && r.status !== '제출';
      const a = normAnswers(normQuestions(r.exam?.questions), useDraft ? d.answers : r.answers);
      ansRef.current = a; revRef.current = useDraft ? d.rev : Number(r.rev) || 0;
      setAnswers(a);
      if (useDraft) { setSaveState('dirty'); firstDirty.current = Date.now(); }
    }
    if (r.status === '제출' && r.answers && saveState !== 'dirty') { ansRef.current = normAnswers(normQuestions(r.exam?.questions), r.answers); setAnswers(ansRef.current); }
    setSt(r);
    setError('');
  }, [no, saveState]);
  const takeRef = useRef(take);
  takeRef.current = take;

  const now = () => (clock.current.server ? clock.current.server + (Date.now() - clock.current.local) : Date.now());
  const endsAt = st?.endsAt ? Date.parse(st.endsAt) : null;
  const timeUp = !!endsAt && now() >= endsAt;
  const phase = !st ? null : st.phase === 'run' && timeUp ? 'end' : st.phase;
  const submitted = st?.status === '제출';
  const running = !!st?.ready && phase === 'run' && !submitted && !!st.exam;
  const rawQs = st?.exam?.questions;
  const questions = useMemo(() => normQuestions(rawQs), [JSON.stringify(rawQs || [])]);   // eslint-disable-line react-hooks/exhaustive-deps

  // 처음 불러오기 + 주기적으로 상태 확인
  useEffect(() => {
    let alive = true;
    const load = (state = 'here') => essayState(state).then((r) => { if (alive) takeRef.current(r); })
      .catch((e) => { if (!alive) return; if (!e.network) { onLogout(e.message); return; } setError('인터넷 연결을 확인해주세요. 쓴 내용은 기기에 보관돼요.'); });
    void load();
    const ms = running ? RUN_POLL_MS : WAIT_POLL_MS;
    const id = setInterval(() => { if (!document.hidden) void load(); }, ms);
    const onVis = () => { if (document.hidden) { if (st?.ready && !submitted) essayBeacon(); } else { void load('back'); setTimeout(() => void flushAll(), 1500); } };
    const onHide = () => { if (st?.ready && !submitted) essayBeacon(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onHide);
    return () => { alive = false; clearInterval(id); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('pagehide', onHide); };
  }, [running, st?.ready, submitted, onLogout]);

  // 남은 시간 표시 (1초마다)
  useEffect(() => {
    if (!running || !endsAt) return undefined;
    const id = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(id);
  }, [running, endsAt]);

  // 지난번에 나간 채로 창을 닫았으면 → 지금을 돌아온 시각으로 기록
  useEffect(() => {
    if (!running) return;
    try {
      const away = Number(localStorage.getItem(awayKey(no)));
      if (away) { appendLog({ type: 'leave', start: away, end: Date.now(), note: '논술평가: 화면을 닫은 뒤 다시 들어옴' }); localStorage.removeItem(awayKey(no)); }
    } catch { /* 무시 */ }
  }, [running, no]);

  useLayoutEffect(() => { growLined(); });   // 줄 쳐진 답안 칸 높이를 쓴 만큼
  useGuard({ active: running, studentNo: no, noteRef: NOTE });
  useNoPaste(running, (txt, el) => {
    showToast(BULK_MSG);
    const f = el?.getAttribute?.('aria-label');
    appendLog({ type: 'paste', field: `논술 ${f || '답안'} (막음)`.slice(0, 60), at: Date.now(), delta: graphemes(txt), text: String(txt).slice(0, LOG_TEXT_MAX) });
  });
  useFocusTrap(running, (what) => setFocusMsg(what));

  const doSave = useCallback(async () => {
    if (saving.current) { again.current = true; return; }
    saving.current = true;
    clearTimeout(saveT.current);
    const rev = revRef.current;
    setSaveState('saving');
    try {
      const r = await essaySave(ansRef.current, rev, curRef.current);
      firstDirty.current = 0;
      if (!r.ok) essayState().then((x) => takeRef.current(x)).catch(() => {});
      if (revRef.current === rev) setSaveState('saved'); else again.current = true;
    } catch (e) {
      setSaveState(e.network ? 'offline' : 'dirty');
      if (e.network) saveT.current = setTimeout(() => void doSave(), 4000);   // 연결이 돌아오면 다시
    }
    saving.current = false;
    if (again.current) { again.current = false; void doSave(); }
  }, []);

  function change(i, part, value) {
    if (!running) return;
    if (typeof value === 'string') {
      const prev = String(ansRef.current[i]?.[part.key] ?? '');
      const added = insertedChars(prev, value);
      if (added >= BULK_CHARS) {   // 한 번에 통째로 들어온 글은 받지 않음 (칸은 이전 글로 되돌아감)
        appendLog({ type: 'paste', field: `논술 ${partLabel(questions[i], part, i)} (막음)`.slice(0, 60), at: Date.now(), delta: added, text: insertedText(prev, value).slice(0, LOG_TEXT_MAX) });
        showToast(BULK_MSG);
        return;
      }
      const delta = value.length - prev.length;
      if (delta >= SUS_CHARS) appendLog({ type: 'paste', field: `논술 ${partLabel(questions[i], part, i)}`.slice(0, 60), at: Date.now(), delta, text: insertedText(prev, value).slice(0, LOG_TEXT_MAX) });
    }
    const base = normAnswers(questions, ansRef.current);
    const next = base.map((a, k) => (k === i ? { ...a, [part.key]: value } : a));
    ansRef.current = next; revRef.current = Date.now(); curRef.current = i;
    setAnswers(next);
    try { localStorage.setItem(draftKey(no), JSON.stringify({ answers: next, rev: revRef.current })); } catch { /* 무시 */ }
    setSaveState('dirty');
    if (!firstDirty.current) firstDirty.current = Date.now();
    clearTimeout(saveT.current);
    const wait = Math.max(0, Math.min(SAVE_MS, firstDirty.current + SAVE_MAX_MS - Date.now()));
    saveT.current = setTimeout(() => void doSave(), wait);
  }
  // 기기 사본으로 이어 쓰게 된 경우 바로 서버에 올림
  useEffect(() => { if (running && saveState === 'dirty' && !saveT.current) saveT.current = setTimeout(() => void doSave(), 300); }, [running, saveState, doSave]);
  useEffect(() => () => clearTimeout(saveT.current), []);

  const submit = useCallback(async (auto) => {
    setBusy(true);
    clearTimeout(saveT.current);
    try {
      const r = await essaySubmit(ansRef.current, revRef.current || Date.now());
      if (r.ok) {
        try { localStorage.removeItem(draftKey(no)); } catch { /* 무시 */ }
        setSaveState('saved');
        setSt((s) => s && { ...s, status: r.status, submittedAt: r.submittedAt });
        if (r.answers) { ansRef.current = normAnswers(questions, r.answers); setAnswers(ansRef.current); }
        void flushAll();
        if (!auto) showToast('제출했어요');
      } else essayState().then((x) => takeRef.current(x)).catch(() => {});
    } catch (e) {
      if (auto) autoDone.current = false;
      showToast(e.network ? '인터넷이 끊겨 제출하지 못했어요. 연결되면 다시 눌러 주세요' : e.message);
    }
    setBusy(false);
    setDialog(null);
  }, [no, showToast, questions]);

  // 시간이 끝났거나 선생님이 끝냈으면 → 지금까지 쓴 것을 자동으로 제출
  useEffect(() => {
    if (phase === 'run') autoDone.current = false;   // 선생님이 다시 열면 다음 끝날 때 또 자동 제출
    if (st?.ready && phase === 'end' && !submitted && inited.current && !autoDone.current) { autoDone.current = true; void submit(true); }
  }, [st?.ready, phase, submitted, submit]);

  async function ready() {
    setBusy(true);
    try { take(await essayReady()); } catch (e) { showToast(e.network ? '인터넷 연결을 확인해주세요' : e.message); }
    setBusy(false);
  }
  function askSubmit() {
    const blanks = blankParts(questions, answers);
    const over = [];
    questions.forEach((q, i) => q.parts.forEach((p) => { if (p.max > 0 && String(answers[i]?.[p.key] ?? '').length > p.max) over.push(partLabel(q, p, i)); }));
    setDialog({ blanks, over });
  }

  const left = running && endsAt ? Math.max(0, Math.round((endsAt - now()) / 1000)) : null;
  const saveText = { saved: '저장됨', dirty: '저장 중…', saving: '저장 중…', offline: '연결 끊김 · 기기에 보관 중' }[saveState];
  const sub = `${clsLabel(student.className)} ${student.number}번 ${student.name}`;

  let body;
  if (!st) body = <div className="card">{error || '불러오는 중…'}</div>;
  else if (!st.ready) {
    body = (
      <div className="card" id="essayIntro">
        <h2>📝 {st.title || '논술형 평가'}</h2>
        <p>아래 내용을 읽고, 준비가 되면 <b>응시 준비</b>를 눌러 주세요.</p>
        <ul className="essay-rules">
          <li><b>응시 준비</b>를 누르면 선생님 화면에 '준비됨'으로 떠요.</li>
          <li>선생님이 <b>시작</b>을 누르면 모두에게 동시에 시험지가 나타나요.</li>
          <li>시험 중에는 <b>붙여넣기가 안 되고</b>, 다른 앱·탭으로 나가면 <b>나간 시각과 시간이 기록</b>돼요.</li>
          <li>시험 중에는 뒤로가기·새로고침이 막혀요 (집중 모드). 선생님이 내 화면을 실시간으로 볼 수 있어요.</li>
          <li>쓴 글은 자동으로 저장돼요. 다 쓰면 <b>제출</b>을 눌러요.</li>
        </ul>
        <button className="btn btn-accent btn-block essay-big" type="button" id="essayReady" disabled={busy} onClick={ready}>✋ 응시 준비</button>
      </div>
    );
  } else if (phase === 'wait') {
    body = (
      <div className="card center" id="essayWait">
        <div className="essay-wait-icon">⏳</div>
        <h2>준비 완료!</h2>
        <p>선생님이 <b>시작</b>을 누르면 시험지가 나타나요.<br />이 화면을 그대로 두고 기다려 주세요.</p>
        <p className="muted" style={{ fontSize: 13 }}>3초마다 확인하고 있어요…</p>
      </div>
    );
  } else {
    const ro = !running;
    body = (
      <>
        {running && <div className="focus-bar" id="essayFocus">🔒 시험 중 · 붙여넣기·뒤로가기·새로고침이 막혀 있고, 화면을 벗어나면 기록돼요</div>}
        {submitted && <div className="msg msg-ok" id="essayDone">✅ 제출했어요{st.submittedAt ? ` (${new Date(st.submittedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })})` : ''}. 수고했어요! 아래는 내가 낸 답이에요.</div>}
        {!submitted && phase === 'end' && <div className="msg msg-warn">시험이 끝났어요. 지금까지 쓴 내용을 제출하는 중이에요…</div>}
        <div className="card">
          <h2>{st.exam?.title || '논술형 평가'}</h2>
          {st.exam?.intro && <p className="essay-text">{st.exam.intro}</p>}
        </div>
        {questions.map((q, i) => (
          <div className="card essay-q" key={i} data-q={i}>
            <h3>{q.title || `${i + 1}번`}</h3>
            <QuestionBody q={q} />
            {q.parts.map((p) => {
              const v = answers[i]?.[p.key];
              const id = `${i}-${p.key}`;
              if (p.type === 'pick') {
                return (
                  <div className="essay-part" key={p.key} data-part={id}>
                    <div className="essay-part-label">{p.label}</div>
                    {p.groups.map((g, gi) => (
                      <div className="essay-pick" key={gi}>
                        <span className="essay-pick-label">{g.label}</span>
                        <div className="chips">
                          {g.options.map((o, oi) => (
                            <button key={oi} type="button" disabled={ro} data-pick={`${id}-${gi}-${oi}`} className={`chip ${v?.[gi] === oi ? 'on' : ''}`}
                              onClick={() => { curRef.current = i; change(i, p, p.groups.map((_, k) => (k === gi ? oi : v?.[k] ?? null))); }}>{o}</button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              }
              const len = String(v ?? '').length;
              const over = p.max > 0 && len > p.max;
              const props = {
                value: v ?? '', disabled: ro, 'data-essay': id, 'aria-label': partLabel(q, p, i), id: `es-${id}`,
                autoComplete: 'off', autoCorrect: 'off', spellCheck: false, placeholder: ro ? '' : '여기에 써요', className: over ? 'bad' : '',
                onFocus: () => { curRef.current = i; },
                                onChange: (e) => change(i, p, e.target.value),
              };
              return (
                <div className={`essay-part ${p.lined ? 'sheet' : ''}`} key={p.key} data-part={id}>
                  {p.label && <label className="essay-part-label" htmlFor={`es-${id}`}>{p.label}</label>}
                  {p.lined && !ro && <div className="lined-hint">{LINED_HINT}</div>}
                  <div className="field">{p.type === 'short' ? <input type="text" maxLength={40} {...props} /> : <textarea rows={p.rows || 6} {...props} className={`${props.className} ${p.lined ? 'lined' : ''}`} />}</div>
                  {p.type !== 'short' && <div className={`essay-count ${over ? 'over' : ''}`} data-count={id}>글자 수 <b>{len}</b>{p.max > 0 ? ` / ${p.max}자` : '자'}{over ? ' · 글자 수를 넘었어요' : ''}</div>}
                </div>
              );
            })}
          </div>
        ))}
        {running && (
          <div className="card row between">
            <span className="muted">다 썼으면 제출해요. 제출하면 고칠 수 없어요.</span>
            <button className="btn btn-accent" type="button" id="essaySubmit" disabled={busy} onClick={askSubmit}>제출하기</button>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="app-shell">
      <div className="app-header" ref={headerRef}>
        <div className="header-row">
          <div className="grow"><h1>논술형 평가</h1><div className="sub">{sub}</div></div>
          {left != null && <span className={`save-chip ${left <= 60 ? 'warn' : ''}`} id="essayLeft">⏱ {mmss(left)}</span>}
          {running && <span className={`save-chip ${saveState === 'offline' ? 'warn' : ''}`} id="essaySave">{saveText}</span>}
          {!running && <button className="hbtn" type="button" id="essayHome" onClick={onHome}>처음 화면</button>}
          {!running && <button className="hbtn" type="button" onClick={() => onLogout()}>로그아웃</button>}
        </div>
      </div>
      <div className="app-main">
        {error && st && <div className="msg msg-warn">{error}</div>}
        {body}
      </div>
      {dialog && (
        <Modal title="제출할까요?" onClose={() => setDialog(null)} buttons={[
          { label: '더 쓸래요', cls: 'btn-outline', onClick: () => setDialog(null) },
          { label: busy ? '제출 중…' : '제출', id: 'essaySubmitOk', disabled: busy, onClick: () => submit(false) },
        ]}>
          <p>제출하면 <b>더 고칠 수 없어요.</b></p>
          {dialog.blanks.length > 0 && <p className="msg msg-warn" id="essayBlanks">아직 안 쓴 칸: {dialog.blanks.join(', ')}</p>}
          {dialog.over.length > 0 && <p className="msg msg-warn">글자 수를 넘은 칸: {dialog.over.join(', ')}</p>}
        </Modal>
      )}
      {focusMsg && (
        <Modal title="🔒 시험 중이에요" onClose={() => setFocusMsg('')}>
          <p>제출할 때까지 {focusMsg === '링크' ? '다른 페이지로 가는 링크' : '뒤로가기'}를 쓸 수 없어요.</p>
        </Modal>
      )}
      {toast}
    </div>
  );
}
