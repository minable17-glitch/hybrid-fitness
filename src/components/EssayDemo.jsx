import { useEffect, useLayoutEffect, useState } from 'react';
import ModeGate from './ModeGate';
import { QuestionBody } from './EssayParts';
import { Modal, useToast } from './ui';
import { normQuestions, growLined, LINED_HINT } from '../lib/essay';
import { useNoPaste, insertedChars, BULK_CHARS, BULK_MSG } from '../lib/guard';

/**
 * 논술형 평가 — 학생 화면 미리보기 (설명용, 2026-12-06)
 * 교실 화면에 띄워 학생들에게 응시 순서를 보여 주는 용도. 로그인부터 제출까지 눌러 볼 수 있지만
 * 서버에는 아무것도 보내지 않는다. 실제 시험 문제가 미리 새지 않게 시험지는 연습 문제로 보여 준다.
 */
// 2026-12-08: 학생에게 띄우는 화면이라 실제 시험의 제목·안내·문제는 하나도 쓰지 않음 (연습 예시만)
const DEMO_TITLE = '논술형 평가 (연습 예시)';
const DEMO_INTRO = '이 화면은 설명용 연습 예시예요. 실제 시험지는 선생님이 시작을 누르면 나와요. 각 문항의 <조건>을 잘 읽고, 문제 아래 답안 칸에 한 편의 글로 쓰세요.';
const DEMO_QS = [
  {
    title: '1번 [연습] 잠과 생활 습관',
    blocks: [
      { t: 'p', text: '다음은 지민이의 하루 생활이다. 잘 읽고 물음에 답하시오.' },
      { t: 'box', title: '<지민이의 하루>', plain: true, lines: ['지민이는 밤 1시가 넘어서까지 휴대폰을 보다가 잠들고, 아침에는 늦잠을 자서 아침밥을 거르는 날이 많다. 오후 수업 시간에는 자주 졸린다.'] },
      { t: 'p', text: '지민이의 생활에서 고칠 점을 하나 찾고, 고치는 방법을 쓰시오.' },
      { t: 'cond', title: '<조건>', lines: ['고칠 점과 그렇게 생각한 까닭을 함께 쓸 것', '고치는 방법은 실천할 수 있게 구체적으로 쓸 것'] },
    ],
  },
  {
    title: '2번 [연습] 내가 좋아하는 놀이',
    blocks: [
      { t: 'p', text: '내가 좋아하는 놀이나 활동을 하나 소개하는 글을 쓰시오.' },
      { t: 'cond', title: '<조건>', lines: ['놀이(활동) 이름과 하는 방법을 쓸 것', '좋아하는 까닭을 내 경험을 들어 쓸 것'] },
    ],
  },
].map((q, i) => ({ ...q, parts: [{ key: 'a', label: `${i + 1}번 답안`, type: 'text', rows: 8, lined: true }] }));
const STEPS = [
  { key: 'role', label: '역할 선택', say: '앱에 들어오면 「학생으로 로그인」을 눌러요.' },
  { key: 'id', label: '학번·이름', say: '학번과 이름을 명렬표와 똑같이 써요. 다른 사람 학번으로는 들어갈 수 없어요.' },
  { key: 'pin', label: '비밀번호', say: '처음이면 숫자 6자리 비밀번호를 만들어요. 다음부터는 그 비밀번호로 들어와요. 잊으면 선생님께 말해요.' },
  { key: 'mode', label: '평가 고르기', say: '「논술형 평가」를 눌러요.' },
  { key: 'intro', label: '응시 준비', say: '안내를 읽고 「응시 준비」를 눌러요. 선생님 화면에 준비됨으로 떠요.' },
  { key: 'wait', label: '기다리기', say: '선생님이 「시작」을 누를 때까지 이 화면 그대로 기다려요. 모두에게 동시에 시험지가 나와요.' },
  { key: 'exam', label: '시험 보기', say: '문제 바로 아래 답안 칸에 써요. 자동으로 저장돼요. 붙여넣기는 안 되고, 다른 앱·탭으로 나가면 기록돼요. 뒤로가기·새로고침도 막혀요.' },
  { key: 'done', label: '제출', say: '다 쓰면 「제출하기」를 눌러요. 제출하면 고칠 수 없어요. 시간이 끝나면 쓴 데까지 자동으로 제출돼요.' },
];
const DEMO_MIN = 45;
const mmss = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

export default function EssayDemo({ minutes, onClose, paper }) {
  // paper = 실제 시험지 {title, intro, questions} → '시험지 미리보기'(선생님만): 시험 화면만, 실제 문제로
  const [step, setStep] = useState(paper ? 'exam' : 'role');
  const realQs = paper ? normQuestions(paper.questions) : null;
  const [answers, setAnswers] = useState({});
  const [no, setNo] = useState('10101');
  const [name, setName] = useState('홍길동');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState(true);
  const [ask, setAsk] = useState(false);
  const [startAt, setStartAt] = useState(() => (paper ? Date.now() : null));
  const [, tick] = useState(0);
  const [zoom, setZoom] = useState(1.15);
  const [toast, showToast] = useToast();
  useNoPaste(step === 'exam', () => showToast(`🚫 ${BULK_MSG}`));   // 실제 시험처럼 붙여넣기·끌어 놓기·우클릭 막기
  const idx = STEPS.findIndex((s) => s.key === step);
  const student = { className: '1', number: 1, name: name || '홍길동' };
  const limit = (minutes || DEMO_MIN) * 60;

  useEffect(() => {
    if (step !== 'exam') return undefined;
    const id = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(id);
  }, [step]);
  useEffect(() => {
    if (saved) return undefined;
    const t = setTimeout(() => setSaved(true), 900);
    return () => clearTimeout(t);
  }, [saved, answers]);

  useLayoutEffect(() => { growLined(); });

  function go(k) {
    setErr('');
    if (k === 'exam' && !startAt) setStartAt(Date.now());
    if (k !== 'exam' && k !== 'done') setStartAt(null);
    setStep(k);
  }
  const left = startAt ? Math.max(0, limit - Math.floor((Date.now() - startAt) / 1000)) : limit;
  const blockPaste = (e) => { e.preventDefault(); showToast('🚫 붙여넣기는 할 수 없어요 (직접 써야 해요)'); };

  let screen;
  if (step === 'role') {
    screen = (
      <div className="app-shell" style={{ maxWidth: 480 }}>
        <div className="app-header"><h1>하이브리드 체력 프로그램</h1><div className="sub">진단하고, 설계하고, 수행하기</div></div>
        <div className="app-main"><div className="card center">
          <h2 style={{ marginBottom: 4 }}>역할을 선택하세요</h2>
          <p className="muted" style={{ marginTop: 0, marginBottom: 20 }}>학생과 선생님의 화면이 달라요</p>
          <div className="stack">
            <button className="btn btn-accent btn-block demo-hot" type="button" id="dmStudent" onClick={() => go('id')} style={{ padding: '14px 16px', fontSize: 16 }}>학생으로 로그인</button>
            <button className="btn btn-outline btn-block" type="button" onClick={() => showToast('학생은 이 버튼을 누르지 않아요')} style={{ padding: '14px 16px', fontSize: 16 }}>선생님으로 로그인</button>
          </div>
        </div></div>
      </div>
    );
  } else if (step === 'id' || step === 'pin') {
    const locked = step === 'pin';
    screen = (
      <div className="app-shell" style={{ maxWidth: 480 }}>
        <div className="app-header"><h1>하이브리드 체력 프로그램</h1><div className="sub">학생 로그인</div></div>
        <div className="app-main"><div className="card">
          <h2>학생 로그인</h2>
          <p className="muted" style={{ marginTop: 0 }}>{locked ? '처음 로그인이에요. 나만 아는 비밀번호를 만들어요. 다음부터는 이 비밀번호로 들어와요.' : '학번과 이름을 명렬표와 똑같이 입력하세요.'}</p>
          <form autoComplete="off" onSubmit={(e) => {
            e.preventDefault();
            if (!locked) { if (!no.trim() || !name.trim()) { setErr('학번과 이름을 모두 입력해주세요.'); return; } go('pin'); return; }
            if (!/^[0-9]{6}$/.test(pin)) { setErr('비밀번호는 숫자 6자리로 만들어주세요.'); return; }
            if (pin !== pin2) { setErr('두 비밀번호가 달라요. 다시 입력해주세요.'); setPin2(''); return; }
            go('mode');
          }}>
            <div className="field"><label htmlFor="dmNo">학번</label><input id="dmNo" type="text" inputMode="numeric" value={no} disabled={locked} onChange={(e) => setNo(e.target.value)} placeholder="예: 10101" /></div>
            <div className="field"><label htmlFor="dmName">이름</label><input id="dmName" type="text" value={name} disabled={locked} onChange={(e) => setName(e.target.value)} placeholder="예: 홍길동" /></div>
            {locked && <>
              <div className="field"><label htmlFor="dmPin">새 비밀번호 (숫자 6자리)</label><input id="dmPin" type="password" inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder="••••••" /></div>
              <div className="field"><label htmlFor="dmPin2">비밀번호 한 번 더</label><input id="dmPin2" type="password" inputMode="numeric" maxLength={6} value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))} placeholder="••••••" />
                <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>생일·123456처럼 쉬운 번호는 피하고, 친구에게 알려주지 마세요. 잊어버리면 선생님께 초기화를 부탁하면 돼요.</div></div>
            </>}
            {err && <div className="msg msg-error">{err}</div>}
            <button className="btn btn-primary btn-block demo-hot" type="submit" id="dmLogin">{locked ? '비밀번호 만들고 들어가기' : '다음'}</button>
          </form>
        </div></div>
      </div>
    );
  } else if (step === 'mode') {
    screen = <ModeGate student={student} onPick={(w) => (w === 'essay' ? go('intro') : showToast('오늘은 「논술형 평가」를 눌러요'))} onLogout={() => go('role')} />;
  } else {
    const ro = step === 'done';
    let body;
    if (step === 'intro') {
      body = (
        <div className="card">
          <h2>📝 {DEMO_TITLE}</h2>
          <p>아래 내용을 읽고, 준비가 되면 <b>응시 준비</b>를 눌러 주세요.</p>
          <ul className="essay-rules">
            <li><b>응시 준비</b>를 누르면 선생님 화면에 '준비됨'으로 떠요.</li>
            <li>선생님이 <b>시작</b>을 누르면 모두에게 동시에 시험지가 나타나요.</li>
            <li>시험 중에는 <b>붙여넣기가 안 되고</b>, 다른 앱·탭으로 나가면 <b>나간 시각과 시간이 기록</b>돼요.</li>
            <li>시험 중에는 뒤로가기·새로고침이 막혀요 (집중 모드). 선생님이 내 화면을 실시간으로 볼 수 있어요.</li>
            <li>쓴 글은 자동으로 저장돼요. 다 쓰면 <b>제출</b>을 눌러요.</li>
          </ul>
          <button className="btn btn-accent btn-block essay-big demo-hot" type="button" id="dmReady" onClick={() => go('wait')}>✋ 응시 준비</button>
        </div>
      );
    } else if (step === 'wait') {
      body = (
        <div className="card center">
          <div className="essay-wait-icon">⏳</div>
          <h2>준비 완료!</h2>
          <p>선생님이 <b>시작</b>을 누르면 시험지가 나타나요.<br />이 화면을 그대로 두고 기다려 주세요.</p>
          <p className="muted" style={{ fontSize: 13 }}>3초마다 확인하고 있어요…</p>
        </div>
      );
    } else {
      body = (
        <>
          {!ro && <div className="focus-bar">🔒 시험 중 · 붙여넣기·뒤로가기·새로고침이 막혀 있고, 화면을 벗어나면 기록돼요</div>}
          {ro && <div className="msg msg-ok">✅ 제출했어요. 수고했어요! 아래는 내가 낸 답이에요.</div>}
          <div className="card"><h2>{paper ? paper.title || '논술형 평가' : DEMO_TITLE}</h2><p className="essay-text">{paper ? paper.intro : DEMO_INTRO}</p></div>
          {(realQs || DEMO_QS).map((q, i) => (
            <div className="card essay-q" key={i} data-pq={i}>
              <h3>{q.title || `${i + 1}번`}</h3>
              <QuestionBody q={q} />
              {q.parts.filter((p) => p.type !== 'pick').map((p) => {
                const k = `${i}-${p.key}`;
                const v = answers[k] || '';
                return (
                  <div className={`essay-part ${p.lined ? 'sheet' : ''}`} key={p.key}>
                    {p.label && <label className="essay-part-label" htmlFor={`dm-${k}`}>{p.label}</label>}
                    {p.lined && !ro && <div className="lined-hint">{LINED_HINT}</div>}
                    <div className="field">
                      <textarea id={i === 0 ? 'dmAns' : `dm-${k}`} rows={p.rows || 8} className={p.lined ? 'lined' : ''} value={v} disabled={ro} placeholder={ro ? '' : '여기에 써요'}
                        autoComplete="off" spellCheck={false} onPaste={blockPaste} onDrop={blockPaste}
                        onChange={(e) => {
                          // 실제 시험과 같게: 키보드 클립보드·음성 입력처럼 한 번에 들어온 글은 받지 않음
                          if (insertedChars(v, e.target.value) >= BULK_CHARS) { showToast(`🚫 ${BULK_MSG}`); return; }
                          setAnswers((x) => ({ ...x, [k]: e.target.value })); setSaved(false);
                        }} />
                    </div>
                    <div className="essay-count">글자 수 <b>{v.length}</b>{p.max > 0 ? ` / ${p.max}자` : '자'}</div>
                  </div>
                );
              })}
            </div>
          ))}
          {!ro && (
            <div className="card row between">
              <span className="muted">다 썼으면 제출해요. 제출하면 고칠 수 없어요.</span>
              <button className="btn btn-accent demo-hot" type="button" id="dmSubmit" onClick={() => setAsk(true)}>제출하기</button>
            </div>
          )}
        </>
      );
    }
    const running = step === 'exam';
    screen = (
      <div className="app-shell">
        <div className="app-header" style={{ position: 'static' }}>
          <div className="header-row">
            <div className="grow"><h1>논술형 평가</h1><div className="sub">1반 1번 {student.name}</div></div>
            {running && <span className={`save-chip ${left <= 60 ? 'warn' : ''}`}>⏱ {mmss(left)}</span>}
            {running && <span className="save-chip">{saved ? '저장됨' : '저장 중…'}</span>}
            {!running && !paper && <button className="hbtn" type="button" onClick={() => go('mode')}>처음 화면</button>}
            {!running && !paper && <button className="hbtn" type="button" onClick={() => go('role')}>로그아웃</button>}
          </div>
        </div>
        <div className="app-main">{body}</div>
      </div>
    );
  }

  return (
    <div className="preview-bg demo" role="dialog" aria-modal="true" aria-label="학생 화면 미리보기 (설명용)">
      <div className="preview-bar">
        <b>{paper ? '📄 시험지 미리보기' : '🎬 학생 화면 미리보기'}</b>
        <span>{paper ? '선생님만 보세요 — 실제 문제예요. 학생이 보는 모양 그대로이고, 써 봐도 저장되지 않아요' : '설명용 · 눌러 볼 수 있지만 아무것도 저장되지 않아요 · 시험지는 연습 문제로 보여요'}</span>
        {paper && (step === 'exam'
          ? <button className="btn btn-outline btn-sm" type="button" onClick={() => setAsk(true)}>제출 화면 보기</button>
          : <button className="btn btn-outline btn-sm" type="button" onClick={() => setStep('exam')}>다시 쓰기</button>)}
        <button className="btn btn-outline btn-sm" type="button" onClick={() => setZoom((z) => Math.max(0.8, +(z - 0.15).toFixed(2)))} aria-label="작게">가−</button>
        <button className="btn btn-outline btn-sm" type="button" onClick={() => setZoom((z) => Math.min(2, +(z + 0.15).toFixed(2)))} aria-label="크게">가+</button>
        <button className="btn btn-outline btn-sm" type="button" onClick={onClose} id="dmClose">닫기</button>
      </div>
      {!paper && <div className="demo-steps">
        {STEPS.map((s, i) => (
          <button key={s.key} type="button" className={`chip ${step === s.key ? 'on' : ''}`} data-dm={s.key} onClick={() => go(s.key)}>{i + 1}. {s.label}</button>
        ))}
      </div>}
      {!paper && <div className="demo-say" id="dmSay">
        <b>{idx + 1}.</b> {STEPS[idx].say}
        {step === 'wait' && <button className="btn btn-accent btn-sm" type="button" id="dmStart" style={{ marginLeft: 10 }} onClick={() => go('exam')}>▶ (선생님이) 시작 누르기</button>}
        <span className="demo-nav">
          <button className="btn btn-outline btn-sm" type="button" disabled={idx === 0} onClick={() => go(STEPS[idx - 1].key)}>← 이전</button>
          <button className="btn btn-primary btn-sm" type="button" id="dmNext" disabled={idx === STEPS.length - 1} onClick={() => go(STEPS[idx + 1].key)}>다음 →</button>
        </span>
      </div>}
      <div className="preview-scroll demo-stage">
        <div style={{ zoom }}>{screen}</div>
      </div>
      {ask && (
        <Modal title="제출할까요?" onClose={() => setAsk(false)} buttons={[
          { label: '더 쓸래요', cls: 'btn-outline', onClick: () => setAsk(false) },
          { label: '제출', id: 'dmSubmitOk', onClick: () => { setAsk(false); go('done'); } },
        ]}>
          <p>제출하면 <b>더 고칠 수 없어요.</b></p>
          {!paper && DEMO_QS.some((_, i) => !(answers[`${i}-a`] || '').trim()) && (
            <p className="msg msg-warn">아직 안 쓴 칸: {DEMO_QS.map((_, i) => i).filter((i) => !(answers[`${i}-a`] || '').trim()).map((i) => `${i + 1}번 답안`).join(', ')}</p>
          )}
        </Modal>
      )}
      {toast}
    </div>
  );
}
