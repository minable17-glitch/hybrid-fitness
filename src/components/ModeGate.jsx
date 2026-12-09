import { clsLabel } from '../lib/design';

/** 로그인 뒤 고르는 화면 (2026-12-06): 체력 프로그램 구성 / 논술형 평가 */
export default function ModeGate({ student, onPick, onLogout }) {
  return (
    <div className="app-shell" style={{ maxWidth: 560 }}>
      <div className="app-header">
        <div className="header-row">
          <div className="grow"><h1>하이브리드 체력 프로그램</h1><div className="sub">{clsLabel(student.className)} {student.number}번 {student.name}</div></div>
          <button className="hbtn" type="button" onClick={() => onLogout()}>로그아웃</button>
        </div>
      </div>
      <div className="app-main">
        <div className="card center" id="modeGate">
          <h2 style={{ marginBottom: 4 }}>무엇을 할까요?</h2>
          <p className="muted" style={{ marginTop: 0, marginBottom: 20 }}>선생님이 안내한 것을 눌러 주세요</p>
          <div className="stack">
            <button className="mode-btn" type="button" id="pickProgram" onClick={() => onPick('program')}>
              <span className="mode-icon">💪</span>
              <span><b>체력 프로그램 구성</b><small>자가진단 · 측정 기록 · 동작 라이브러리 · 설계도</small></span>
            </button>
            <button className="mode-btn wod" type="button" id="pickWod" onClick={() => onPick('wod')}>
              <span className="mode-icon">🏃</span>
              <span><b>프로그램 수행</b><small>짝과 함께 선생님이 정한 프로그램을 하고, 끝낼 때마다 체크해요</small></span>
            </button>
            <button className="mode-btn essay" type="button" id="pickEssay" onClick={() => onPick('essay')}>
              <span className="mode-icon">📝</span>
              <span><b>논술형 평가</b><small>응시 준비를 누르고, 선생님이 시작하면 시험지가 보여요</small></span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
