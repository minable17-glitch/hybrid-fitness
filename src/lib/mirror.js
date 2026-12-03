// 학생 화면 거울 규격 — 학생 기기와 선생님 화면이 같은 순서로 요소를 센다 (data-mirror-root 안에서만)
export const MIRROR_ANCHORS = '.card, textarea, input:not([type=hidden]), select';
export const MIRROR_FIELDS = 'textarea, input:not([type=hidden]), select';
export const MIRROR_FAST_MS = 1500;   // 선생님이 보고 있을 때
export const MIRROR_SLOW_MS = 8000;   // 아무도 안 볼 때
export const MIRROR_SAME_MS = 30000;  // 내용이 같으면 이 동안 안 보냄
export const LIVE_PING_MS = 15000;    // '보는 중' 소식 간격
export const LIVE_STALE_SEC = 45;     // 이만큼 소식 없으면 '소식 없음'
export const LIVE_POLL_MS = 3000;     // 현황판 다시 읽기

/** 학생 기기: 지금 보고 있는 위치 */
export function readView(root, extra) {
  const head = document.querySelector('.app-header');
  // 교과서를 위에 고정해 두면 그 아래부터가 학생이 보는 설계도
  const dock = root.querySelector('.tb-dock');
  const hh = Math.max(0, Math.round(Math.max(head ? head.getBoundingClientRect().bottom : 0, dock ? dock.getBoundingClientRect().bottom : 0)));
  const anchors = [...root.querySelectorAll(MIRROR_ANCHORS)];
  let anchor = 0, dy = 0;
  for (let i = 0; i < anchors.length; i++) {
    const r = anchors[i].getBoundingClientRect();
    if (!r.height) continue;
    if (r.bottom > hh) { anchor = i; dy = Math.round(r.top); break; }
  }
  const fields = [...root.querySelectorAll(MIRROR_FIELDS)];
  const fi = fields.indexOf(document.activeElement);
  return { w: window.innerWidth, h: window.innerHeight, hh, anchor, dy, focus: fi >= 0 ? fi : null, ...extra };
}
