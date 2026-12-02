// PWA 설치(홈 화면에 추가) 도우미
let deferred = null;
const subs = new Set();
const emit = () => subs.forEach((f) => f());

export function captureInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; emit(); });
  window.addEventListener('appinstalled', () => { deferred = null; emit(); });
}
export function subscribeInstall(f) { subs.add(f); return () => subs.delete(f); }
export const canPromptInstall = () => !!deferred;
export async function promptInstall() {
  if (!deferred) return false;
  const e = deferred; deferred = null; emit();
  e.prompt();
  const r = await e.userChoice.catch(() => null);
  return r?.outcome === 'accepted';
}

export function installEnv() {
  const ua = navigator.userAgent || '';
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
  const inApp = /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\//i.test(ua);
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const samsung = /SamsungBrowser/i.test(ua);
  return { standalone, inApp, ios, samsung };
}
