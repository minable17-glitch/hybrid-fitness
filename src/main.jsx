import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App.jsx'
import { captureInstallPrompt } from './lib/install'

// 설치 안내 이벤트는 화면이 뜨기 전에 올 수 있어서 가장 먼저 붙잡아 둔다
captureInstallPrompt()

// 새 버전이 배포되면 앱을 자동으로 새로고침해서 최신 코드를 바로 받도록 함 (양궁 앱과 동일)
registerSW({
  immediate: true,
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;
    setInterval(() => registration.update(), 60 * 1000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') registration.update();
    });
  },
});

let refreshingForUpdate = false;
navigator.serviceWorker?.addEventListener('controllerchange', () => {
  if (refreshingForUpdate) return;
  if (window.__hfFocus) return;   // 집중 모드 중에는 새로고침하지 않음 (다음에 열 때 새 버전)
  refreshingForUpdate = true;
  window.location.reload();
});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
