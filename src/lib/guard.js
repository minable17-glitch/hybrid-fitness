import { useEffect, useRef, useState } from 'react';
import { appendLog } from './offlineQueue';
import { livePing, liveBeacon } from './api';
import { LIVE_PING_MS } from './mirror';

export const awayKey = (no) => `hybrid_away_${no}`;

/**
 * 화면 이탈 기록 — 앱 전체(자가진단~설계도)에서, 설계도를 제출하기 전까지 (2026-12-03 설계도 화면 → 앱 전체로 넓힘).
 * 원래 사양(PRD):
 *  - 붙여넣기·끌어 놓기·우클릭 차단 (paste/drop/contextmenu + beforeinput insertFromPaste)
 *  - 한 번에 많은 글자가 늘면(키보드 클립보드·음성 입력) '의심 입력' 기록
 *  - 다른 탭·앱으로 나갔다 오면(visibilitychange·blur) 1초 이상일 때 '이탈' 기록
 *  - 첫 진입 안내 팝업의 확인을 눌러야 작성·기록 시작
 * 기록은 오프라인 큐(appendLog)에 쌓였다가 서버로 전송된다.
 */
export function useGuard({ active, studentNo, noteRef }) {
  const away = useRef(null);
  useEffect(() => {
    if (!active) return undefined;
    const start = () => {
      if (away.current) return;
      away.current = Date.now();
      try { localStorage.setItem(awayKey(studentNo), String(away.current)); } catch { /* 무시 */ }
    };
    const end = (force) => {
      if (!away.current) return;
      if (!force && (document.hidden || !document.hasFocus())) return;
      const s = away.current;
      away.current = null;
      try { localStorage.removeItem(awayKey(studentNo)); } catch { /* 무시 */ }
      if (Date.now() - s >= 1000) appendLog({ type: 'leave', start: s, end: Date.now(), note: noteRef?.current || undefined });
    };
    const onVis = () => (document.hidden ? start() : end());
    const onBlur = () => {
      // 태블릿에서 선택 목록(select)이 열릴 때 창 포커스가 빠지는 경우는 제외
      if (document.activeElement?.tagName === 'SELECT') return;
      // 앱 안 교과서 창(iframe)을 누르면 창 포커스가 iframe 으로 가지만 앱을 떠난 게 아님
      if (document.activeElement?.tagName === 'IFRAME') return;
      start();
    };
    const onFocus = () => end();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    window.addEventListener('pagehide', start);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pagehide', start);
      end(true);   // 화면을 떠날 때(다른 단계로 이동) 진행 중이던 이탈은 마무리
    };
  }, [active, studentNo]);
}

/** 붙여넣기·끌어 놓기·우클릭 차단 — 앱 전체. (설계도 화면은 안내 문구까지 따로 띄움) */
export function useNoPaste(active, onBulk) {
  const cb = useRef(onBulk);
  cb.current = onBulk;
  useEffect(() => {
    if (!active) return undefined;
    const block = (e) => e.preventDefault();
    // 2026-12-08: 태블릿 키보드의 클립보드 버튼은 paste 가 아니라 '키보드로 친 글'(insertText)로 들어옴 →
    // 글이 칸에 들어가기 전에(beforeinput) 3글자 이상이면 막음. (조합 중 글자는 막을 수 없어 칸의 onChange 에서 한 번 더 되돌림)
    const before = (e) => {
      const t = e.inputType || '';
      if (/^insertFrom(Paste|Drop|Yank)/.test(t)) { e.preventDefault(); cb.current?.(e.data || e.dataTransfer?.getData('text/plain') || '', e.target); return; }
      if (t === 'insertText' || t === 'insertReplacementText') {
        const txt = e.data ?? e.dataTransfer?.getData('text/plain') ?? '';
        if (e.cancelable && graphemes(txt) >= BULK_CHARS) { e.preventDefault(); cb.current?.(txt, e.target); }
      }
    };
    const types = ['paste', 'drop', 'dragover', 'contextmenu'];
    types.forEach((t) => document.addEventListener(t, block, true));
    document.addEventListener('beforeinput', before, true);
    return () => {
      types.forEach((t) => document.removeEventListener(t, block, true));
      document.removeEventListener('beforeinput', before, true);
    };
  }, [active]);
}

/**
 * 실시간 현황판용 소식 (앱 전체, 2026-12-03) — 지금 보는 단계(step)와 함께: 들어옴(enter) · 15초마다(here) · 나감(away, keepalive) · 돌아옴(back).
 * 답으로 받는 집중 모드 끝 시각을 돌려준다.
 */
export function useLive(active, step) {
  const stepRef = useRef(step);
  stepRef.current = step;
  const [focusUntil, setFocusUntil] = useState(null);
  useEffect(() => {
    if (!active) return undefined;
    let alive = true;
    const take = (r) => { if (alive && r) setFocusUntil(r.locked ? null : r.focusUntil ? Date.parse(r.focusUntil) : null); };
    const ping = (st) => livePing(st, Date.now(), stepRef.current).then(take).catch(() => {});
    ping('enter');
    const id = setInterval(() => { if (!document.hidden) ping('here'); }, LIVE_PING_MS);
    const onVis = () => (document.hidden ? liveBeacon('away') : ping('back'));
    const onHide = () => liveBeacon('away');
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onHide);
    return () => {
      alive = false;
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', onHide);
      liveBeacon('away');   // 로그아웃·제출 등으로 앱을 떠남
    };
  }, [active]);
  // 단계를 옮기면 바로 알림
  useEffect(() => {
    if (active && step) livePing('here', Date.now(), step).catch(() => {});
  }, [active, step]);
  return focusUntil;
}

/**
 * 집중 모드 — 뒤로가기·바깥 링크·새로고침(닫기)을 막는다. (홈 버튼·앱 전환은 브라우저가 막을 수 없음 → 이탈로 기록)
 * 설계도(선생님이 켰을 때)와 논술평가(시험 중 항상)에서 씀.
 */
export function useFocusTrap(on, onBlocked) {
  const cb = useRef(onBlocked);
  cb.current = onBlocked;
  useEffect(() => {
    if (!on) return undefined;
    window.__hfFocus = true;   // 집중 모드 중에는 새 버전 자동 새로고침을 미룸 (main.jsx)
    let pushed = 0;
    const fill = () => { while (pushed < 2) { history.pushState({ hfFocus: true }, ''); pushed += 1; } };
    fill();
    const onPop = () => { pushed = Math.max(0, pushed - 1); fill(); cb.current('뒤로가기'); };
    const onClick = (e) => {
      const a = e.target.closest?.('a[href]');
      if (a && !(a.getAttribute('href') || '').startsWith('#')) { e.preventDefault(); e.stopPropagation(); cb.current('링크'); }
    };
    const onBefore = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('popstate', onPop);
    document.addEventListener('click', onClick, true);
    window.addEventListener('beforeunload', onBefore);
    return () => {
      window.__hfFocus = false;
      window.removeEventListener('popstate', onPop);
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('beforeunload', onBefore);
      if (pushed) history.go(-pushed);
    };
  }, [on]);
}

/**
 * 한 번에 들어온 글자 수 (2026-12-07) — 태블릿·휴대폰 키보드의 클립보드, 음성 입력, 글자 끌어 놓기처럼
 * 붙여넣기 이벤트 없이 글이 통째로 들어오는 경우를 잡는다. 바뀐 부분(앞·뒤 같은 부분을 뺀 가운데)의 새 글자 수.
 * 한글을 한 글자씩 치면 1~2 (예: '닭' 다음 'ㅏ' → '달가' 는 2). 2026-12-07 선생님 요청으로 짧은 글도 막음:
 * 3글자 이상 한 번에 들어오면 막음 (추천 단어 누르기도 막힘 — 시험에선 필요 없음). 이모지는 한 글자로 셈.
 */
export const BULK_CHARS = 3;
export function graphemes(s) {
  if (!s) return 0;
  try { return [...new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(s)].length; } catch { return [...s].length; }
}
/** 새로 들어온 글 (앞·뒤 같은 부분을 뺀 가운데) — 의심 입력 기록에 '무슨 글을 넣으려 했는지' 남김 (2026-12-07) */
export function insertedText(prev, next) {
  const a = String(prev ?? ''); const b = String(next ?? '');
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let j = 0;
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return b.slice(i, b.length - j);
}
export const LOG_TEXT_MAX = 500;
export function insertedChars(prev, next) {
  return graphemes(insertedText(prev, next));
}
export const BULK_MSG = '한 번에 여러 글자를 넣을 수 없어요. 붙여넣기·음성 입력은 안 돼요. 직접 쳐서 써 주세요.';
