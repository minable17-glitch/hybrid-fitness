import { useEffect, useState } from 'react';
import { canPromptInstall, installEnv, promptInstall, subscribeInstall } from '../lib/install';

/** 시작 화면의 '앱으로 설치' — 크롬·엣지·삼성 인터넷은 바로 설치 창, 아이폰·아이패드·인앱 브라우저는 방법 안내 */
export default function InstallButton() {
  const [, force] = useState(0);
  const [guide, setGuide] = useState(false);
  useEffect(() => subscribeInstall(() => force((x) => x + 1)), []);
  const env = installEnv();
  if (env.standalone) return null;

  const direct = canPromptInstall();
  async function onClick() {
    if (direct) { await promptInstall(); return; }
    setGuide((g) => !g);
  }
  return (
    <div className="card install">
      <div className="row between">
        <div>
          <b>앱으로 설치하기</b>
          <div className="muted" style={{ fontSize: 13 }}>홈 화면 아이콘으로 바로 열 수 있어요</div>
        </div>
        <button className="btn btn-primary btn-sm" type="button" id="install" onClick={onClick}>{direct ? '설치' : '방법 보기'}</button>
      </div>
      {guide && !direct && (
        <ol className="install-guide">
          {env.inApp ? (
            <>
              <li>카카오톡 같은 앱 안에서는 설치가 안 돼요.</li>
              <li>오른쪽 위(또는 아래) <b>⋮ / 공유</b> 메뉴에서 <b>다른 브라우저로 열기</b>를 눌러요.</li>
              <li>크롬이나 사파리에서 이 화면의 <b>앱으로 설치하기</b>를 다시 눌러요.</li>
            </>
          ) : env.ios ? (
            <>
              <li><b>사파리</b>에서 열어요 (다른 앱이면 사파리로 열기).</li>
              <li>아래(아이패드는 위) <b>공유 버튼 □↑</b>을 눌러요.</li>
              <li><b>홈 화면에 추가</b> → <b>추가</b>를 눌러요.</li>
            </>
          ) : (
            <>
              <li>브라우저 오른쪽 위 <b>⋮</b> 메뉴를 눌러요{env.samsung ? ' (삼성 인터넷은 아래 ≡ 메뉴)' : ''}.</li>
              <li><b>앱 설치</b> 또는 <b>홈 화면에 추가</b>를 눌러요.</li>
              <li>메뉴에 없으면 페이지를 새로고침한 뒤 다시 해 봐요.</li>
            </>
          )}
        </ol>
      )}
    </div>
  );
}
