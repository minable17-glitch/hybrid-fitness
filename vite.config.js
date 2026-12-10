import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// 배포 버전 표시 (한국 시간 '월-일 시:분') — 화면 구석에 보이고, version.json 으로 새 버전이 나왔는지 확인 (2026-12-07)
const BUILD = new Date(Date.now() + 9 * 3600e3).toISOString().slice(5, 16).replace('T', ' ')
const versionFile = () => ({
  name: 'version-file',
  generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ v: BUILD }) }) },
})

// https://vite.dev/config/
export default defineConfig({
  define: { __BUILD__: JSON.stringify(BUILD), __BUILD_TS__: String(Date.now()) },
  base: process.env.GH_PAGES ? '/hybrid-fitness/' : '/',
  plugins: [
    react(),
    versionFile(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      workbox: {
        cleanupOutdatedCaches: true,
        // 양궁 앱과 같은 전략: 화면을 열 때마다 네트워크에서 최신 버전을 먼저 시도하고,
        // 오프라인일 때만 캐시된 화면을 씀 (카카오톡 인앱 브라우저 등의 옛 버전 고착 방지)
        navigateFallback: null,
        runtimeCaching: [
          {
            urlPattern: ({ request }) => request.mode === 'navigate',
            handler: 'NetworkFirst',
            options: { cacheName: 'html-shell', networkTimeoutSeconds: 3, fetchOptions: { cache: 'no-store' } },
          },
        ],
      },
      manifest: {
        name: '하이브리드 체력 프로그램',
        short_name: '하이브리드 체력',
        description: '내 체력을 진단하고 목표 부위를 정해 하이브리드 체력 프로그램을 설계해요',
        lang: 'ko',
        id: '/hybrid-fitness/',
        orientation: 'any',
        categories: ['education', 'health', 'fitness'],
        theme_color: '#145c4c',
        background_color: '#eaf0ed',
        display: 'standalone',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
