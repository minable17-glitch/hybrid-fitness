import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MOVE_COUNT, MOVE_AREAS, REP_SEC, WARN_MIN, TEXTBOOK_LINKS, TEXTBOOK_SCENES } from '../lib/content';
import { designErrors, moveLabel, weakShare, fmtSec, fmtTime, joinMuscles, muscleCount, MUSCLE_MAX } from '../lib/design';
import { WEAK_KINDS, REASON_PARTS, REASON_SOURCES, targetAreas } from '../lib/weak';
import { ResultSummary } from './StudentSteps';
import { FORMATS, FORMAT_KEYS, formatOf, timeline, timelineSummary, programHints, withFormatDefaults, fieldInfo, applyOrder, orderedMoves, moveWarnings, runIsOn, RUN_PRESETS, RUN_WHERE_INFO, RUN_WHERE_ALIAS, TOGETHER_NOTE, ROUND_NOTE, FORMAT_IMG, formatImg, CF3, CF3_NOTE, STEP3, emomTable, repsOnly, EMOM_REP, emomRepOf } from '../lib/program';
import { NumStep, OrderList, TimeRibbon } from './ProgramParts';
import { TextbookPanel } from './Textbook';
import ProgramTimer from './ProgramTimer';
import { appendLog } from '../lib/offlineQueue';
import { mirrorPush } from '../lib/api';
import { readView, MIRROR_FAST_MS, MIRROR_SLOW_MS, MIRROR_SAME_MS } from '../lib/mirror';
import { Modal } from './ui';
import { useFocusTrap, insertedChars, insertedText, graphemes, LOG_TEXT_MAX, BULK_CHARS, BULK_MSG } from '../lib/guard';

const NUM_FIELDS = ['order', 'val', 'restMove', 'restRound', 'rounds', 'runDist', 'runMin', 'cap', 'min', 'every', 'emomRep', 'work', 'rest', 'runM'];

// 이탈 기록(useGuard)은 앱 전체에서 하도록 lib/guard.js 로 옮김 (2026-12-03). 여기는 붙여넣기 차단·의심 입력 기록만.

/** 학생 화면 거울 — 선생님이 볼 때만 1.5초, 아니면 8초에 한 번 (같은 내용이면 30초 동안 안 보냄) */
function useMirrorPush(active, rootRef, dataRef, extraRef) {
  useEffect(() => {
    if (!active) return undefined;
    let watched = false, last = 0, lastSig = '', busy = false, stop = false;
    const id = setInterval(async () => {
      if (busy || stop || document.hidden || !rootRef.current) return;
      const now = Date.now();
      if (!watched && now - last < MIRROR_SLOW_MS) return;
      const view = readView(rootRef.current, extraRef.current);
      const sig = JSON.stringify([dataRef.current, view]);
      if (sig === lastSig && now - last < MIRROR_SAME_MS) return;
      busy = true;
      try {
        const r = await mirrorPush(dataRef.current, view);
        last = Date.now(); lastSig = sig; watched = !!r?.watched;
        if (r?.locked) stop = true;
      } catch { last = Date.now(); }
      busy = false;
    }, MIRROR_FAST_MS);
    return () => clearInterval(id);
  }, [active, rootRef, dataRef, extraRef]);
}

export default function DesignStep({ studentNo, design, runSec, settings, onChange, onSubmit, onReopen, onSaveNow, showToast, preview, mirror, diag, focusUntil = null }) {
  const submitted = design.status === '제출';
  // 미리보기(교사)는 열기/닫기와 상관없이 눌러 볼 수 있게 — 저장·기록은 하지 않음
  const editable = (preview || !!settings.designOpen) && !submitted;
  const [introOk, setIntroOk] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [tb, setTb] = useState(null);   // { area, src, n } — 열려 있으면 교과서가 위에 고정
  const showTb = !!tb;
  const tbAnchor = useRef(null);
  const [showTimer, setShowTimer] = useState(false);
  const [allMode, setAllMode] = useState('회');
  const [allVal, setAllVal] = useState('');
  const boxRef = useRef(null);
  const g = design.data;

  // 실시간 현황판·거울·집중 모드 — 학생 본인 화면에서만 (미리보기·거울 화면 제외), 제출 전까지
  const real = !preview && !mirror && !submitted;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!focusUntil) return undefined;
    const id = setInterval(() => tick((x) => x + 1), 10000);   // 60분이 지나면 저절로 풀리게
    return () => clearInterval(id);
  }, [focusUntil]);
  const focusOn = real && !!focusUntil && Date.now() < focusUntil;
  const [focusMsg, setFocusMsg] = useState('');
  useFocusTrap(focusOn, (what) => setFocusMsg(what));
  const dataRef = useRef(g);
  dataRef.current = g;
  const extraRef = useRef({});
  extraRef.current = { tb: showTb, timer: showTimer, intro: editable && !introOk };
  useMirrorPush(real, boxRef, dataRef, extraRef);
  useLayoutEffect(() => {
    const a = tbAnchor.current;
    tbAnchor.current = null;
    if (!a || !a.el.isConnected) return;
    const d = a.el.getBoundingClientRect().top - a.top;
    if (Math.abs(d) > 2) window.scrollBy(0, d);
  }, [tb]);

  // 붙여넣기 차단 — React 합성 이벤트에는 beforeinput 의 inputType 이 없어 직접 등록
  useEffect(() => {
    const el = boxRef.current;
    if (!el || !editable) return undefined;
    const block = (e) => {
      e.preventDefault();
      if (e.type === 'paste' || e.type === 'drop') showToast('이 화면에서는 붙여넣기를 할 수 없어요');
    };
    const before = (e) => {
      if (e.defaultPrevented) return;   // 앱 전체 막기(useNoPaste)가 이미 막고 기록함
      if (/^insertFrom(Paste|Drop|Yank)/.test(e.inputType || '')) { e.preventDefault(); showToast('이 화면에서는 붙여넣기를 할 수 없어요'); return; }
      // 키보드 클립보드 버튼(insertText 로 들어옴) — 3글자 이상 한 번에 들어오면 칸에 들어가기 전에 막음 (미리보기 포함)
      if ((e.inputType === 'insertText' || e.inputType === 'insertReplacementText') && e.cancelable && graphemes(e.data ?? e.dataTransfer?.getData('text/plain') ?? '') >= BULK_CHARS) {
        e.preventDefault(); e.stopPropagation(); showToast(BULK_MSG);
        const txt = e.data ?? e.dataTransfer?.getData('text/plain') ?? '';
        if (!preview) appendLog({ type: 'paste', field: `${e.target?.getAttribute?.('aria-label') || e.target?.getAttribute?.('data-d') || '입력란'} (막음)`.slice(0, 60), at: Date.now(), delta: graphemes(txt), text: String(txt).slice(0, LOG_TEXT_MAX) });
      }
    };
    ['paste', 'drop', 'dragover', 'contextmenu'].forEach((t) => el.addEventListener(t, block));
    el.addEventListener('beforeinput', before);
    return () => {
      ['paste', 'drop', 'dragover', 'contextmenu'].forEach((t) => el.removeEventListener(t, block));
      el.removeEventListener('beforeinput', before);
    };
  }, [editable, showToast, preview]);

  // 태블릿 키보드 클립보드·음성 입력처럼 한 번에 통째로 들어온 글은 받지 않음 (2026-12-07)
  function bulk(value, prev, field) {
    if (typeof value !== 'string') return false;
    const added = insertedChars(prev, value);
    if (added < BULK_CHARS) return false;
    if (!preview) appendLog({ type: 'paste', field: `${field} (막음)`.slice(0, 60), at: Date.now(), delta: added, text: insertedText(prev, value).slice(0, LOG_TEXT_MAX) });
    showToast(BULK_MSG);
    return true;
  }
  function set(path, value, label, prev) {
    if (label && bulk(value, prev, label)) return;
    const keys = path.split('.');
    const last = keys.pop();
    const next = structuredClone(g);
    const target = keys.reduce((o, k) => o[k], next);
    if (repsOnly(formatOf(next))) next.moves.forEach((m) => { m.mode = '회'; });   // 횟수로만 정하는 방식
    target[last] = NUM_FIELDS.includes(last) ? (value === '' ? '' : Number(value)) : value;
    if (label && typeof value === 'string' && !preview) {
      const delta = value.length - String(prev ?? '').length;
      if (delta >= (settings.suspiciousChars || 20)) appendLog({ type: 'paste', field: label, at: Date.now(), delta, text: insertedText(prev, value).slice(0, LOG_TEXT_MAX) });
    }
    onChange(next);
  }
  const text = (path, label, value, multiline, placeholder) => {
    const props = {
      value: value ?? '', disabled: !editable, autoComplete: 'off', spellCheck: false, 'data-d': path, placeholder, 'aria-label': label,
      onChange: (e) => set(path, e.target.value, label, value),
    };
    return multiline ? <textarea rows={3} {...props} /> : <input type="text" {...props} />;
  };
  const numIn = (path, value, label) => (
    <input type="number" inputMode="numeric" min="0" value={value ?? ''} disabled={!editable} data-d={path} aria-label={label}
      onChange={(e) => set(path, e.target.value)} />
  );

  const share = weakShare(g, []);
  const targets = targetAreas(g);
  const warns = moveWarnings(g);
  const runOn = runIsOn(g);
  function setMuscle(i, k, value, prev) {
    if (bulk(value, prev, `동작 ${i + 1} 사용 근육`)) return;
    const next = structuredClone(g);
    const list = next.moves[i].muscles.slice();
    if (value === null) list.splice(k, 1); else list[k] = value;
    while (list.length < 2) list.push('');
    next.moves[i].muscles = list;
    next.moves[i].muscle = joinMuscles(list);
    if (typeof value === 'string' && !preview) {
      const delta = value.length - String(prev ?? '').length;
      if (delta >= (settings.suspiciousChars || 20)) appendLog({ type: 'paste', field: `동작 ${i + 1} 사용 근육`, at: Date.now(), delta, text: insertedText(prev, value).slice(0, LOG_TEXT_MAX) });
    }
    onChange(next);
  }
  // 임시저장: 저장은 하되, 근육 1칸·안전 빈칸은 알려 줌
  function saveNow() {
    onSaveNow();
    const few = g.moves.map((m, i) => (muscleCount(m) === 1 ? `동작 ${i + 1} 사용 근육: 2개 이상 적어주세요` : null)).filter(Boolean);
    if (few.length || warns.length) {
      setDialog({ title: '저장했어요. 확인할 점이 있어요', body: <>
        {few.length > 0 && <div className="msg msg-warn"><b>근육은 2개 이상 적어야 해요. (1개만 적으면 점수가 깎여요)</b><ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{few.map((x) => <li key={x}>{x}</li>)}</ul></div>}
        {warns.length > 0 && <div className="msg msg-warn"><b>안전 칸이 비어 있으면 이 동작은 △ 처리됩니다.</b><ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{warns.map((x) => <li key={x}>{x}</li>)}</ul></div>}
      </> });
    }
  }
  const f = formatOf(g), F = FORMATS[f];
  const tl = timeline(g, runSec);
  const over = tl.total > WARN_MIN * 60;
  const hints = programHints(g, runSec);
  const orders = g.moves.map((m) => Number(m.order)).filter((n) => n >= 1);
  const dup = new Set(orders).size !== orders.length;
  const runWhere = RUN_WHERE_ALIAS[g.runWhere] || g.runWhere;
  // 교과서를 위에 붙이면 내용이 아래로 밀리므로, 누른 칸이 화면에서 같은 자리에 있게 스크롤을 맞춤
  function openTb(area, src, el) {
    tbAnchor.current = el ? { el, top: el.getBoundingClientRect().top } : null;
    setTb((cur) => ({ area, src, n: (cur?.n || 0) + 1 }));
  }
  function applyAll() {
    const next = structuredClone(g);
    next.moves.forEach((m) => { m.mode = repsOnly(f) ? '회' : allMode; m.val = Number(allVal); });
    onChange(next);
  }

  function askSubmit() {
    // 2026-12-03: 빈칸이 있어도 제출할 수 있음 (빈칸은 알려 주기만 — 채점에서 그만큼 점수가 없음)
    const errs = designErrors(g);
    setDialog({
      title: '최종 제출할까요?',
      body: <>
        <p>제출한 뒤에도 설계도 작성이 열려 있는 동안에는 <b>‘다시 고치기’</b>로 고칠 수 있어요. 고친 뒤에는 다시 제출해야 해요.</p>
        {errs.length > 0 && (
          <div className="msg msg-warn" id="submitBlanks"><b>아직 비어 있는 칸이 {errs.length}개 있어요.</b> 이대로 제출할 수 있지만, 빈칸은 점수를 받지 못해요.
            <details style={{ marginTop: 4 }}><summary>빈칸 보기</summary><ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{errs.map((x) => <li key={x}>{x}</li>)}</ul></details>
          </div>
        )}
        {over && <div className="msg msg-warn">예상 시간이 {WARN_MIN}분을 넘어요. 그래도 제출할까요?</div>}
        {warns.length > 0 && <div className="msg msg-warn"><b>안전 칸이 비어 있으면 이 동작은 △ 처리됩니다.</b><ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{warns.map((x) => <li key={x}>{x}</li>)}</ul></div>}
      </>,
      buttons: [
        { label: '더 고칠래요', cls: 'btn-outline', onClick: () => setDialog(null) },
        { label: errs.length ? '빈칸이 있어도 제출하기' : '제출하기', onClick: doSubmit },
      ],
    });
  }
  function askReopen() {
    setDialog({
      title: '제출한 설계도를 다시 고칠까요?',
      body: <p>다시 고치면 <b>‘작성 중’</b>으로 바뀌어요. 고친 뒤에 <b>최종 제출을 다시 눌러야</b> 제출돼요.</p>,
      buttons: [
        { label: '그대로 둘래요', cls: 'btn-outline', onClick: () => setDialog(null) },
        { label: '다시 고치기', onClick: async () => {
          setDialog(null); setBusy(true);
          try {
            const res = await onReopen();
            if (res?.code === 'CLOSED') setDialog({ title: '지금은 고칠 수 없어요', body: <p>선생님이 설계도 작성을 닫았어요.</p> });
          } catch (err) {
            setDialog({ title: '다시 열지 못했어요', body: <p>{err.network ? '인터넷 연결을 확인하고 다시 눌러 주세요.' : err.message}</p> });
          } finally { setBusy(false); }
        } },
      ],
    });
  }
  async function doSubmit() {
    setDialog(null);
    setBusy(true);
    try {
      const res = await onSubmit();
      // 앱은 빈칸이 있어도 제출하는데, 서버(Supabase)가 예전 버전이면 거절함 → 선생님이 알 수 있게 (2026-12-07)
      if (res.code === 'INCOMPLETE') setDialog({ title: '제출하지 못했어요 (서버 확인 필요)', body: <>
        <p id="serverOld">서버가 아직 <b>빈칸이 있으면 제출을 막는 예전 설정</b>이에요. 선생님께 이 화면을 보여 주세요. 작성한 내용은 저장되어 있어요.</p>
        <details><summary>서버가 알려 준 빈칸</summary><ul>{res.errors.map((x) => <li key={x}>{x}</li>)}</ul></details>
      </> });
      else if (res.code === 'CLOSED') setDialog({ title: '제출 시간이 아니에요', body: <p>선생님이 설계도 작성을 닫았어요. 작성한 내용은 저장되어 있어요.</p> });
    } catch (err) {
      setDialog({
        title: '제출하지 못했어요',
        body: <p>{err.network ? '인터넷 연결이 끊겼어요. 작성한 내용은 이 기기에 보관돼 있으니, 연결되면 다시 제출하세요.' : err.message}</p>,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={boxRef} data-mirror-root className={showTb ? 'tb-docked' : ''}>
      {tb && <TextbookPanel key={tb.n} weakAreas={targets} startArea={tb.area} startSrc={tb.src} onClose={() => setTb(null)} />}
      {focusOn && <div className="focus-bar" id="focusBar">🔒 집중 모드 · 제출할 때까지 뒤로가기·링크·새로고침이 막혀요</div>}
      {submitted && (
        <div className="msg msg-ok">제출 완료 ({fmtTime(design.submittedAt)}).
          {onReopen && !mirror && (settings.designOpen
            ? <> 고칠 곳이 있으면 다시 고칠 수 있어요. <button className="btn btn-outline btn-sm" type="button" id="dreopen" disabled={busy} onClick={askReopen}>✏️ 다시 고치기</button></>
            : <> 지금은 설계도 작성 시간이 아니라서 고칠 수 없어요.</>)}
        </div>
      )}
      {!preview && !submitted && !settings.designOpen && <div className="msg msg-warn">지금은 설계도 작성 시간이 아니에요. 선생님이 열어 주면 작성할 수 있어요. (보는 것은 가능)</div>}
      <div className="card">
        <h2>하이브리드 체력 프로그램 설계도</h2>
        <button type="button" className="btn btn-outline btn-sm" style={{ float: 'right' }} onClick={(e) => openTb(null, null, e.currentTarget)} id="dtextbook">📖 교과서 보기</button>
        <p className="muted" style={{ margin: 0 }}>동작 5개를 직접 적어요. <b>동작마다</b> 목표 부위와 그 근거를 먼저 적고, 동작 내용을 채워요. 이 화면은 붙여넣기가 안 되고, 나갔다 오면 기록돼요.</p>
        <p className="muted" style={{ margin: '6px 0 0' }}>{REASON_SOURCES}</p>
      </div>
      {diag && <ResultSummary {...diag} />}

      <div className="card share" id="share">
        <div className="row between">
          <b>동작별 목표 부위</b>
          <span className="muted">{share.total - g.moves.filter((m) => !m.area).length}개 / {share.total}개 고름</span>
        </div>
        <div className="share-bar" aria-hidden="true">
          {g.moves.map((m, i) => <i key={i} className={!m.area ? 'empty' : 'fill'} />)}
        </div>
        <div className="chips" style={{ marginTop: 8 }}>
          {MOVE_AREAS.map((a) => (
            <span key={a.key} className={`chip static ${share.counts[a.key] ? 'on' : ''}`}>{a.name} {share.counts[a.key]}</span>
          ))}
        </div>
      </div>

      {g.moves.slice(0, MOVE_COUNT).map((m, i) => {
        const lb = moveLabel(i);
        const mN = muscleCount(m);
        const tbSrc = m.area && TEXTBOOK_SCENES[m.area] ? TEXTBOOK_LINKS.scene(TEXTBOOK_SCENES[m.area][0][1], TEXTBOOK_SCENES[m.area][0][2]) : null;
        return (
          <div className={`card move ${m.area ? '' : 'other'}`} key={i} data-move={i}>
            <h3>{lb}{m.name ? ` · ${m.name}` : ''}
              <button type="button" className="btn btn-outline btn-sm mv-tb" onClick={(e) => openTb(m.area || null, tbSrc, e.currentTarget)} data-mvtb={i}>📖 교과서 보며 쓰기</button></h3>

            <div className="mv-sec"><span className="mv-sec-n">1</span> 목표와 근거 <span className="muted">이 동작으로 어느 부위를, 왜 키우나요?</span></div>
            <div className="grid2">
              <div className="field"><label>목표 부위</label>
                <select value={m.area || ''} disabled={!editable} data-d={`moves.${i}.area`} onChange={(ev) => set(`moves.${i}.area`, ev.target.value)}>
                  <option value="">선택</option>
                  {MOVE_AREAS.map((a) => <option key={a.key} value={a.key}>{a.name}</option>)}
                </select>
              </div>
              <div className="field"><label>종류</label>
                <div className="kind-row" role="radiogroup" aria-label={`${lb} 목표 종류`}>
                  {WEAK_KINDS.map((k) => (
                    <button key={k.key} type="button" role="radio" aria-checked={m.kind === k.key} className={`rwbtn ${m.kind === k.key ? 'on' : ''}`}
                      disabled={!editable} data-kind={`${i}-${k.key}`} onClick={() => set(`moves.${i}.kind`, k.key)}>
                      <b>{k.key}</b><small>{k.desc}</small>
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="grid3 reason3">
              {REASON_PARTS.map((p) => (
                <div className="field" key={p.key}><label>근거 {p.label} <span className="muted">{p.q}</span></label>
                  {text(`moves.${i}.${p.key}`, `${lb} 근거 ${p.label}`, m[p.key], true, p.ph)}</div>
              ))}
            </div>

            <div className="mv-sec"><span className="mv-sec-n">2</span> 동작 내용</div>
            <div className="field"><label>동작명</label>{text(`moves.${i}.name`, `${lb} 동작명`, m.name)}</div>
            <div className="field"><label>사용 근육 <span className="muted">2개 이상 (한 칸에 하나씩)</span></label>
              <div className="muscles">
                {m.muscles.map((mu, k) => (
                  <div className="muscle" key={k}>
                    <span className="muscle-n">근육 {'①②③④'[k]}</span>
                    <input type="text" value={mu ?? ''} disabled={!editable} autoComplete="off" spellCheck={false} data-d={`moves.${i}.muscles.${k}`} aria-label={`동작 ${i + 1} 사용 근육`}
                      placeholder={k === 0 ? '예: 가슴(대흉근)' : k === 1 ? '예: 팔 뒤쪽(삼두근)' : '더 쓰는 근육'}
                      onChange={(ev) => setMuscle(i, k, ev.target.value, mu)} />
                    {k >= 2 && <button type="button" className="nbtn sm" disabled={!editable} onClick={() => setMuscle(i, k, null)} aria-label={`근육 ${k + 1} 지우기`}>✕</button>}
                  </div>
                ))}
                {m.muscles.length < MUSCLE_MAX && <button type="button" className="btn btn-outline btn-sm" disabled={!editable} onClick={() => setMuscle(i, m.muscles.length, '')} data-addmuscle={i}>+ 추가</button>}
              </div>
              {mN === 1 && <div className="warn-text" data-mwarn={i}>2개 이상 적어주세요</div>}
            </div>
            <div className="grid2">
              <div className="field"><label>정확한 자세</label><small className="fhint">교과서의 <b>단계별 동작 따라해보기</b>와 <b>바른 자세</b>를 활용해서 써요.</small>{text(`moves.${i}.posture`, `${lb} 정확한 자세`, m.posture, true, '핵심 포인트 (예: 무릎이 발끝을 넘지 않게)')}</div>
              <div className="field"><label>안전 유의사항</label><small className="fhint"><b>잘못된 자세</b>와 다칠 수 있는 <b>부상 부위</b>를 꼭 넣어서 써요.</small>{text(`moves.${i}.safety`, `${lb} 안전 유의사항`, m.safety, true, '잘못된 자세 + 부상 부위 (예: 허리를 꺾고 반동을 쓰면 허리를 다칠 수 있음)')}
                {!String(m.safety || '').trim() && (String(m.posture || '').trim() || String(m.name || '').trim()) && <div className="warn-text" data-swarn={i}>안전 칸이 비어 있으면 이 동작은 △ 처리됩니다</div>}</div>
            </div>
            <div className="field"><label>일상·스포츠 활용</label><small className="fhint">이 동작이 <b>일상</b>이나 <b>스포츠</b>의 어떤 움직임과 닮았는지 써요. 딱 맞는 게 없으면, 이 운동을 하면 일상이나 스포츠에서 <b>어디에 도움이 되는지</b> 써요.</small>{text(`moves.${i}.daily`, `${lb} 일상·스포츠 활용`, m.daily, true, '예: 무거운 가방을 들 때 / 농구에서 점프할 때 / 오래 달려도 덜 지쳐서 축구 후반전에 도움이 됨')}</div>
            <div className="grid2">
              <div className="field"><label>순서</label>
                <select value={m.order ?? ''} disabled={!editable} data-d={`moves.${i}.order`} onChange={(ev) => set(`moves.${i}.order`, ev.target.value)}>
                  <option value="">선택</option>
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}번째</option>)}
                </select>
              </div>
              <div className="field"><label>횟수 또는 시간</label>
                <div className="muted" style={{ padding: '10px 0' }} data-amtnote={i}>
                  {!F.amounts ? '타바타는 운동·휴식 시간을 따라요' : <>{Number(m.val) > 0 ? <b style={{ color: 'var(--primary)' }}>{m.val}{m.mode} · </b> : null}아래 <b>프로그램 구성 3단계</b>에서 동작마다 정해요</>}
                </div>
              </div>
            </div>
          </div>
        );
      })}

      <div className="card" id="formatCard">
        <h2>프로그램 구성</h2>
        <p className="muted" style={{ margin: 0 }}>단계대로 내 프로그램을 만들어요. 고칠 때마다 아래 <b>미리 보기</b>와 <b>예상 시간</b>이 바로 바뀌어요.</p>

        <div className="pstep"><span className="pstep-n">1</span><b>훈련 방식 고르기</b>
          <button type="button" className="btn btn-outline btn-sm" style={{ marginLeft: 'auto' }} onClick={(e) => openTb(null, TEXTBOOK_LINKS.train, e.currentTarget)}>📖 교과서에서 배우기</button></div>
        <div className="fmt-grid" role="radiogroup" aria-label="훈련 방식">
          {FORMAT_KEYS.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={f === k} className={`fmt ${f === k ? 'on' : ''}`} disabled={!editable}
              data-format={k} onClick={() => onChange(withFormatDefaults(g, k))}>
              <b>{FORMATS[k].name}</b><small>{FORMATS[k].ko}</small>
            </button>
          ))}
        </div>
        <div className="fmt-desc">
          <b>{F.name}</b>{F.read ? ` (${F.read})` : ''} <span className="muted">— {F.ko} ({F.from})</span>
          {F.game && <p className="fmt-game">🎮 <b>게임으로 비유하면</b> {F.game} <span className="muted">· 핵심 질문: {F.ask}</span></p>}
          <p>{F.rule}</p>
          {FORMAT_IMG[f] && <img className="fmt-img" id="fmtImg" src={formatImg(FORMAT_IMG[f])} alt={`${F.name} 설명 그림: ${F.rule}`} width="1672" height="941" loading="lazy" />}
          <div className="fmt-round" id="roundNote">
            <b>🔁 라운드란?</b> {ROUND_NOTE}
            {orderedMoves(g).some((m) => m.name) && <div className="muted">내 프로그램의 1라운드: {orderedMoves(g).map((m) => `${m.name || `동작 ${m.i + 1}`}${F.amounts && Number(m.val) > 0 ? ` ${m.val}${m.mode}` : ''}`).join(' → ')}</div>}
            <div>{F.round}</div>
            <details className="fmt-ex" id="roundImg">
              <summary>그림으로 보기</summary>
              <img className="fmt-img" src={formatImg('round')} alt="라운드 설명 그림: 동작 5개를 한 바퀴 돌면 1라운드, 3바퀴면 3라운드" width="1672" height="941" loading="lazy" />
            </details>
          </div>
          <div className="fmt-how"><b>어떻게 해요?</b>
            <ol>{F.steps.map((x) => <li key={x}>{x}</li>)}</ol>
          </div>
          {F.record && <p className="fmt-rec" id="fmtRecord">📝 <b>기록</b> {F.record.what} → <b>{F.record.better}</b> <span className="muted">({F.record.how})</span></p>}
          {F.example && (
            <details className="fmt-ex" id="fmtExample">
              <summary>예시로 보기: {F.example.title}</summary>
              <ul>{F.example.items.map((x) => <li key={x}>{x}</li>)}</ul>
              {F.example.lines.map((x) => <p key={x}>{x}</p>)}
            </details>
          )}
          {F.caution && <p>⚠️ {F.caution}</p>}
          {CF3.includes(f) && (
            <details className="fmt-ex" id="cf3">
              <summary>포타임 · AMRAP · EMOM 한눈에 비교</summary>
              <p>{CF3_NOTE}</p>
              <div className="cf3-wrap"><table className="cf3">
                <thead><tr><th>이름</th><th>게임으로 비유하면</th><th>핵심 질문</th><th>기록</th></tr></thead>
                <tbody>{CF3.map((k) => (
                  <tr key={k} className={k === f ? 'on' : ''}><td><b>{FORMATS[k].name}</b></td><td>{FORMATS[k].game}</td><td>{FORMATS[k].ask}</td><td>{FORMATS[k].record.better}</td></tr>
                ))}</tbody>
              </table></div>
            </details>
          )}
          <p>👍 <b>이럴 때 좋아요</b> {F.good}</p>
          <p>🌱 <b>처음이라면</b> {F.start}</p>
          <p className="muted">💡 {F.tip}</p>
          {F.together && <p className="fmt-together" id="togetherNote">📍 <b>자리</b> {TOGETHER_NOTE}</p>}
          {tl.segs.length > 0 && (
            <div className="fmt-mine"><b>내 동작으로 하면</b> {tl.segs.slice(0, 7).map((sg) => `${sg.label}${sg.sub ? ` ${sg.sub}` : ''}`).join(' → ')}{tl.segs.length > 7 ? ' → …' : ''}</div>
          )}
        </div>

        <div className="pstep"><span className="pstep-n">2</span><b>동작 순서 정하기</b>
          <span className="muted pstep-sub">☰를 잡고 끌거나 ↑↓를 눌러요</span></div>
        <OrderList g={g} disabled={!editable} showAmount={F.amounts} onOrder={(l) => onChange(applyOrder(g, l))} />

        <div className="pstep"><span className="pstep-n">3</span><b>{STEP3[f].title}</b></div>
        {F.amounts && (<>
          {STEP3[f].amt && <p className="step3-note" id="step3Note">{STEP3[f].amt}</p>}
          {repsOnly(f)
            ? <p className="muted" style={{ margin: '0 0 6px' }} id="repsOnlyNote">이 방식은 <b>횟수(몇 개)</b>로만 정해요. 동작마다 달라도 돼요. (예: 스쿼트 15회, 푸시업 8회)</p>
            : <p className="muted" style={{ margin: '0 0 6px' }}>동작마다 <b>횟수(회)</b>로 할지 <b>시간(초)</b>으로 할지 고르고, 숫자를 정해요. 동작마다 달라도 돼요. (예: 스쿼트 15회, 플랭크 30초)</p>}
          <div className="amtlist" id="amtList">
            {orderedMoves(g).map((m, pos) => {
              const i = m.i; const stepBy = m.mode === '초' ? 5 : 1; const v = Number(m.val) || 0;
              const bump = (d) => set(`moves.${i}.val`, Math.max(1, v + d));
              return (
                <div className="amtrow" key={i} data-amt={i}>
                  <span className="onum">{pos + 1}</span>
                  <span className="oname">{m.name || <span className="muted">동작 {i + 1} (이름 없음)</span>}</span>
                  {!repsOnly(f) && (
                    <select value={m.mode} disabled={!editable} data-d={`moves.${i}.mode`} aria-label={`${moveLabel(i)} 단위`} onChange={(ev) => set(`moves.${i}.mode`, ev.target.value)}>
                      <option value="회">횟수(회)</option><option value="초">시간(초)</option>
                    </select>
                  )}
                  <button type="button" className="nbtn" disabled={!editable || v <= 1} onClick={() => bump(-stepBy)} aria-label="줄이기">−</button>
                  {numIn(`moves.${i}.val`, m.val, `${moveLabel(i)} 횟수/시간`)}
                  <button type="button" className="nbtn" disabled={!editable} onClick={() => bump(stepBy)} aria-label="늘리기">+</button>
                  <span className="amtunit">{m.mode}</span>
                </div>
              );
            })}
          </div>
          <div className="allset">
            <span>모두 똑같이 하려면</span>
            {!repsOnly(f) && (
              <select value={allMode} disabled={!editable} onChange={(e) => setAllMode(e.target.value)} aria-label="한 번에 정하기 단위">
                <option value="회">횟수(회)</option><option value="초">시간(초)</option>
              </select>
            )}
            <input type="number" inputMode="numeric" min="1" value={allVal} disabled={!editable} onChange={(e) => setAllVal(e.target.value)} aria-label="한 번에 정하기 값" />
            <button type="button" className="btn btn-outline btn-sm" disabled={!editable || !(Number(allVal) > 0)} onClick={applyAll} id="allApply">모든 동작에 적용</button>
          </div>
        </>)}
        <div className="grid3">
          {F.fields.map((k) => (
            <NumStep key={k} path={k} value={g[k]} info={fieldInfo(f, k)} disabled={!editable} onSet={(v) => set(k, v)} />
          ))}
          {f === 'emom' && <NumStep path="emomRep" value={emomRepOf(g)} info={EMOM_REP} disabled={!editable} onSet={(v) => set('emomRep', v)} />}
        </div>
        {f === 'emom' && (() => {
          const et = emomTable(g); const show = et.rows.slice(0, 10);
          return et.n > 0 && (
            <div className="emom-box" id="emomTable">
              <b>🔔 내 EMOM 시간표</b> <span className="muted">종이 {et.n}번 울려요{et.even ? ` · 동작마다 ${et.per}번씩` : ''}{et.rep > 1 ? ` · 같은 동작 ${et.rep}번 연달아` : ''}</span>
              <div className="cf3-wrap"><table className="cf3">
                <thead><tr><th>시간</th><th>할 일</th><th>걸리는 시간(예상)</th><th>쉬는 시간</th></tr></thead>
                <tbody>{show.map((r) => (
                  <tr key={r.at} className={`${r.rest != null && r.rest <= 0 ? 'bad' : ''} ${et.rep > 1 && r.first ? 'grp' : ''}`}>
                    <td>{r.at}</td><td>{r.name} {r.amt || <span className="muted">횟수 미정</span>}</td>
                    <td>{r.est > 0 ? `약 ${r.est}초` : '-'}</td>
                    <td>{r.rest == null ? '-' : r.rest > 0 ? `약 ${r.rest}초` : '⚠️ 쉬는 시간 없음'}</td>
                  </tr>
                ))}{et.rows.length > 10 && <tr><td colSpan="4" className="muted">… 같은 순서로 {et.rows[et.rows.length - 1].at}까지</td></tr>}</tbody>
              </table></div>
              <span className="muted">횟수 1개는 약 {REP_SEC}초로 계산했어요. 뒤로 갈수록 느려져서 쉬는 시간이 줄어들어요.</span>
            </div>
          );
        })()}
        {F.record && <p className="step3-note">📝 <b>내 기록은</b> {F.record.what}로 적어요. {F.record.better}이에요. <span className="muted">({F.record.how})</span></p>}

        <div className="pstep"><span className="pstep-n">4</span><b>러닝 포함</b> <span className="muted pstep-sub">(선택) 넣지 않아도 돼요</span></div>
        {f === 'race' ? (
          <p className="muted" style={{ margin: 0 }}>하이록스식은 방식 자체에 달리기가 들어 있어요. 동작 앞마다 {g.runM || '?'}m씩(3단계에서 정함), 모두 {MOVE_COUNT}번 달려요.</p>
        ) : (
          <>
            <button type="button" role="switch" aria-checked={runOn} className={`runtoggle ${runOn ? 'on' : ''}`} disabled={!editable} id="runOn"
              onClick={() => onChange({ ...structuredClone(g), runOn: !runOn })}>
              <span className="rt-knob" aria-hidden="true" /> 러닝 포함 {runOn ? '켜짐' : '꺼짐'}
            </button>
            {runOn && (
              <div className="grid2" style={{ marginTop: 10 }}>
                <div>
                  <div className="kind-row" role="radiogroup" aria-label="러닝을 무엇으로 정할까요" style={{ marginBottom: 8 }}>
                    {[['m', '거리로 정하기'], ['분', '시간으로 정하기']].map(([k, label]) => (
                      <button key={k} type="button" role="radio" aria-checked={(g.runMode || 'm') === k} className={`rwbtn ${(g.runMode || 'm') === k ? 'on' : ''}`}
                        disabled={!editable} data-runmode={k} onClick={() => onChange({ ...structuredClone(g), runMode: k })}><b>{label}</b></button>
                    ))}
                  </div>
                  {g.runMode === '분'
                    ? <NumStep path="runMin" value={g.runMin} disabled={!editable} onSet={(v) => set('runMin', v)} info={fieldInfo(f, 'runMin')} />
                    : <NumStep path="runDist" value={g.runDist} disabled={!editable} onSet={(v) => set('runDist', v)}
                      info={{ label: '러닝 거리', unit: 'm', min: 1, max: 5000, def: 200, presets: RUN_PRESETS, help: '운동장 트랙 한 바퀴는 보통 200m예요' }} />}
                </div>
                <div className="field"><label>러닝 위치 <span className="muted">(언제 달릴까요?)</span></label>
                  <div className="runwhere" role="radiogroup" aria-label="러닝 위치">
                    {F.runWhere.map((x) => (
                      <button key={x} type="button" role="radio" aria-checked={runWhere === x} className={`rwbtn ${runWhere === x ? 'on' : ''}`}
                        disabled={!editable} data-runwhere={x} onClick={() => set('runWhere', x)}>
                        <b>{x}</b><small>{RUN_WHERE_INFO[x]}</small>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </>
        )}

      </div>

      <div className="card">
        <h2>미리 보기</h2>
        <div className="grid2">
          <div className="preview">
            <b>진행표</b> <span className="muted">{timelineSummary(g)}</span>
            <TimeRibbon segs={tl.segs} />
            <div className="ribbon-key muted"><i className="rb-work" />운동 <i className="rb-rest" />휴식 <i className="rb-run" />러닝</div>
            <ol className="tl" id="orderpv">
              {tl.segs.slice(0, 30).map((sg, k) => (
                <li key={k} className={`tl-${sg.kind}`}>{sg.tag ? <span className="muted">{sg.tag} </span> : null}{sg.label} <span className="muted">{sg.sub}</span></li>
              ))}
              {tl.segs.length > 30 && <li className="muted">… 모두 {tl.segs.length}칸</li>}
              {!tl.segs.length && <li className="muted">동작을 적으면 여기에 보여요</li>}
            </ol>
            {dup && <div className="msg msg-warn" style={{ marginTop: 8 }}>순서 번호가 겹쳐요.</div>}
          </div>
          <div>
            <b>예상 소요시간</b>
            <div className={`est ${over ? 'over' : ''}`} id="est">{fmtSec(tl.total)}</div>
            <div className="muted">
              {tl.cap ? `시간 제한 ${tl.cap / 60}분 · ` : ''}횟수는 1회 약 {REP_SEC}초, 러닝은 {runSec ? '내 1km 기록보다 조금 느린 속도' : '1km 7분 속도'}로 계산
            </div>
            {over && <div className="msg msg-warn" style={{ marginTop: 8 }}>{WARN_MIN}분을 넘어요. 시간·라운드·횟수를 줄여 보세요.</div>}
            {hints.map((h) => <div key={h} className="msg msg-info" style={{ marginTop: 8 }}>{h}</div>)}
            <button type="button" className="btn btn-accent" style={{ marginTop: 10 }} disabled={!tl.segs.length} onClick={() => setShowTimer(true)} id="dplay">▶ 바로 해 보기</button>
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>타이머로 내 프로그램을 따라 해 봐요. 저장과는 상관없어요.</div>
          </div>
        </div>
      </div>

      {!submitted && (
        <div className="row end">
          <button className="btn btn-outline" type="button" disabled={!editable} onClick={saveNow} id="dsave">임시저장</button>
          <button className="btn btn-primary" type="button" disabled={!editable || busy} onClick={askSubmit} id="dsubmit">{busy ? '제출 중…' : '최종 제출'}</button>
        </div>
      )}

      {focusMsg && (
        <Modal title="집중 모드예요" buttons={[{ label: '계속 작성하기', onClick: () => setFocusMsg(''), id: 'focusOk' }]} onClose={() => setFocusMsg('')}>
          <p>선생님이 집중 모드를 켜서 설계도를 <b>제출할 때까지</b> {focusMsg === '링크' ? '다른 페이지로 가는 링크' : '뒤로가기'}를 쓸 수 없어요.</p>
          <p className="muted">교과서는 이 화면의 📖 교과서 보기를 누르면 위에 붙여 놓고 보면서 쓸 수 있어요.</p>
        </Modal>
      )}
      {editable && !introOk && !mirror && (
        <Modal title="설계도 작성 전에 꼭 읽어 주세요" buttons={[{ label: '확인하고 작성 시작', onClick: () => setIntroOk(true) }]}>
          <p>이 화면은 <b>붙여넣기가 안 되고</b>, 다른 탭이나 앱으로 <b>나갔다 오면 기록</b>됩니다. (나갔다 온 기록은 자가진단부터 앱 전체에서 남아요.)</p>
          <p className="muted">기록은 감점이 아니라 선생님이 확인하는 용도예요. 알림·화면 꺼짐도 기록될 수 있으니, 그런 일이 있었다면 선생님께 말씀드리면 돼요.</p>
        </Modal>
      )}
      {dialog && (
        <Modal title={dialog.title} buttons={dialog.buttons} onClose={() => setDialog(null)}>{dialog.body}</Modal>
      )}
      {showTimer && <ProgramTimer design={g} runSec={runSec} onClose={() => setShowTimer(false)} />}
    </div>
  );
}
