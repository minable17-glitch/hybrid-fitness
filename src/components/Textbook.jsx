import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AREAS, TEXTBOOK_LINKS, TEXTBOOK_SCENES, areaName } from '../lib/content';

/** 교과서 바로가기 — 두 줄: [처음 · 훈련 방식 · 부위 탭] / [고른 부위의 장면들]. 목표 부위가 먼저 */
export function TextbookShortcuts({ weakAreas = [], onOpen, current, startArea }) {
  const order = [...weakAreas, ...AREAS.map((a) => a.key).filter((k) => !weakAreas.includes(k))];
  const [area, setArea] = useState(startArea && order.includes(startArea) ? startArea : order[0]);
  const btn = (label, url, extra = {}) => (
    <button key={label} type="button" className={`tb-chip ${current === url ? 'on' : ''}`} onClick={() => onOpen(url)} {...extra}>{label}</button>
  );
  return (
    <div className="tb-links">
      <div className="tb-bar">
        {btn('교과서 처음', TEXTBOOK_LINKS.home)}
        {btn('훈련 방식 배우기', TEXTBOOK_LINKS.train, { 'data-tb': 'train' })}
        <span className="tb-sep" aria-hidden="true" />
        {order.map((k) => (
          <button key={k} type="button" className={`tb-area ${area === k ? 'on' : ''} ${weakAreas.includes(k) ? 'weak' : ''}`} onClick={() => setArea(k)}
            aria-pressed={area === k}>{areaName(k)}{weakAreas.includes(k) ? ' ★' : ''}</button>
        ))}
      </div>
      <div className="tb-bar">
        <span className="muted tb-hint">{areaName(area)} 장면</span>
        {(TEXTBOOK_SCENES[area] || []).map(([name, move, scene]) => btn(name, TEXTBOOK_LINKS.scene(move, scene)))}
      </div>
    </div>
  );
}

/** 앱 안에 교과서 띄우기 (iframe). 교과서는 원래 사이트에서 불러오므로 앱이 무거워지지 않음 */
export function TextbookFrame({ src, height = '72vh' }) {
  return (
    <div className="tb-frame" style={{ height }}>
      <iframe src={src} title="움직임 교과서" allow="fullscreen; camera" allowFullScreen />
    </div>
  );
}

const SIZES = [['작게', 30], ['보통', 42], ['크게', 58]];
const sizeKey = 'hybrid_tb_dock';
const readSize = () => { try { const v = Number(localStorage.getItem(sizeKey)); return SIZES.some(([, h]) => h === v) ? v : 42; } catch { return 42; } };

/**
 * 설계도 화면용 교과서 (앱 안이라 이탈로 기록되지 않음).
 * 기본은 '위에 고정': 화면 위쪽에 교과서가 붙어 있고, 아래에서 설계도를 스크롤하며 쓴다.
 * '전체 화면'으로 바꾸면 예전처럼 화면을 다 덮는다.
 * 안에는 입력칸(input·select)을 두지 않는다 — 선생님 거울 화면과 칸 순서가 같아야 함.
 */
export function TextbookPanel({ weakAreas, onClose, startArea, startSrc }) {
  const [src, setSrc] = useState(startSrc || TEXTBOOK_LINKS.home);
  const [full, setFull] = useState(false);
  const [links, setLinks] = useState(!startSrc || !!startArea);
  const [size, setSize] = useState(readSize);
  useEffect(() => { try { localStorage.setItem(sizeKey, String(size)); } catch { /* 무시 */ } }, [size]);
  const open = (u) => { setSrc(u); if (!full) setLinks(false); };
  // 교과서 창은 같은 화면(app-shell)의 머리글이 위에 붙어 있으면 그 바로 아래, 아니면(선생님 '학생 화면 미리보기' 등) 맨 위(0)에 붙인다.
  // 머리글 높이는 화면 폭마다 달라서 직접 잰다.
  const dockRef = useRef(null);
  const [top, setTop] = useState(null);
  useLayoutEffect(() => {
    if (full) return undefined;
    const el = dockRef.current;
    const head = el?.closest('.app-shell')?.querySelector('.app-header');
    const fit = () => {
      const pos = head ? getComputedStyle(head).position : '';
      setTop(head && (pos === 'sticky' || pos === 'fixed') ? Math.round(head.getBoundingClientRect().height) : 0);
    };
    fit();
    const ro = head && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    ro?.observe(head);
    window.addEventListener('resize', fit);
    return () => { ro?.disconnect(); window.removeEventListener('resize', fit); };
  }, [full]);
  if (full) {
    return (
      <div className="tb-panel" role="dialog" aria-modal="true" aria-label="움직임 교과서">
        <div className="preview-bar">
          <b>움직임 교과서</b>
          <span>앱 안에서 보는 중 · 설계도는 내 말로 적어요</span>
          <button className="btn btn-outline btn-sm" type="button" onClick={() => setFull(false)} id="tbdock">⬆ 위에 고정하고 쓰기</button>
          <a className="btn btn-outline btn-sm" href={src} target="_blank" rel="noopener noreferrer" id="tbnew">새 창</a>
          <button className="btn btn-outline btn-sm" type="button" onClick={onClose} id="tbclose">닫기</button>
        </div>
        <div className="tb-panel-links"><TextbookShortcuts weakAreas={weakAreas} onOpen={setSrc} current={src} startArea={startArea} /></div>
        <iframe key={src} src={src} title="움직임 교과서" allow="fullscreen" allowFullScreen />
      </div>
    );
  }
  return (
    <div className="tb-dock" ref={dockRef} style={{ height: `${size}vh`, top: top ?? undefined }} role="region" aria-label="움직임 교과서 (위에 고정)" id="tbDock">
      <div className="tb-dock-bar">
        <b>📖 교과서</b>
        <button type="button" className={`tb-chip ${links ? 'on' : ''}`} onClick={() => setLinks((x) => !x)} id="tblinks">장면 고르기 {links ? '▴' : '▾'}</button>
        <span className="tb-dock-sp" />
        {SIZES.map(([label, h]) => (
          <button key={h} type="button" className={`tb-size ${size === h ? 'on' : ''}`} onClick={() => setSize(h)} aria-pressed={size === h}>{label}</button>
        ))}
        <button type="button" className="tb-size" onClick={() => setFull(true)} id="tbfull" title="전체 화면">⛶</button>
        <button type="button" className="tb-size" onClick={onClose} id="tbclose" aria-label="교과서 닫기">✕</button>
      </div>
      {links && <div className="tb-panel-links"><TextbookShortcuts weakAreas={weakAreas} onOpen={open} current={src} startArea={startArea} /></div>}
      <iframe key={src} src={src} title="움직임 교과서" allow="fullscreen" allowFullScreen />
      <div className="tb-dock-tip">교과서를 보면서 아래에 내 말로 적어요 · 아래로 스크롤해도 교과서는 위에 그대로 있어요</div>
    </div>
  );
}
