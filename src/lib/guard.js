import { useEffect, useRef } from 'react';
import { appendLog } from './offlineQueue';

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
export function useNoPaste(active) {
  useEffect(() => {
    if (!active) return undefined;
    const block = (e) => e.preventDefault();
    const types = ['paste', 'drop', 'contextmenu'];
    types.forEach((t) => document.addEventListener(t, block));
    return () => types.forEach((t) => document.removeEventListener(t, block));
  }, [active]);
}
