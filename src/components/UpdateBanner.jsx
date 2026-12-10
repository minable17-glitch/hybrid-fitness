import { useEffect, useState } from 'react';
import { flushAll } from '../lib/offlineQueue';

/* eslint-disable no-undef */
export const BUILD = typeof __BUILD__ !== 'undefined' ? __BUILD__ : 'dev';
export const BUILD_TS = typeof __BUILD_TS__ !== 'undefined' ? Number(__BUILD_TS__) : 0;   // 버전 앞뒤 비교용 (숫자)
/* eslint-enable no-undef */

/** 새 버전을 받아 다시 열기 — 서비스 워커가 새 파일을 받으면 main.jsx 가 알아서 새로고침, 6초 안에 안 되면 그냥 새로고침 */
export function hardReload() {
  window.__hfFocus = false;
  navigator.serviceWorker?.getRegistration?.().then((r) => r?.update()).catch(() => {});
  setTimeout(() => window.location.reload(), 6000);
}

/**
 * 새 버전 알림 (2026-12-07) — 태블릿에 예전 앱이 남아 있으면(서비스 워커 캐시·집중 모드 중 새로고침 안 함)
 * 붙여넣기 막기 같은 고친 기능이 안 먹으므로, 1분마다 version.json 을 보고 다르면 새로고침 버튼을 띄운다.
 * 화면 구석에 지금 버전도 작게 표시 (선생님이 학생 기기 버전을 눈으로 확인).
 */
export default function UpdateBanner() {
  const [next, setNext] = useState(null);
  useEffect(() => {
    if (BUILD === 'dev') return undefined;
    let alive = true;
    const check = async () => {
      try {
        const r = await fetch(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!r.ok) return;
        const { v } = await r.json();
        if (alive && v && v !== BUILD) { setNext(v); window.__hfNext = v; }
      } catch { /* 오프라인 — 무시 */ }
    };
    check();
    const id = setInterval(check, 60 * 1000);
    const onVis = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { alive = false; clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
  }, []);
  async function reload() {
    try { await flushAll(); } catch { /* 무시 */ }
    window.__hfFocus = false;
    window.location.reload();
  }
  return (
    <>
      {next && (
        <div className="update-bar" id="updateBar" role="status">
          <span>🔄 새 버전이 나왔어요. 쓴 내용은 저장돼 있어요.</span>
          <button type="button" className="btn btn-sm btn-primary" id="updateNow" onClick={reload}>지금 새로고침</button>
        </div>
      )}
      <div className="build-tag" id="buildTag" aria-hidden="true">버전 {BUILD}</div>
    </>
  );
}
