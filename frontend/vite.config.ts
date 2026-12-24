import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import type { Plugin } from 'vite';
import { fetchGuides, guidePageHtml, safeId } from './scripts/guide-html.mjs';
import { SHELL_GLOB } from './scripts/shell.mjs';

/**
 * Prerendered guides (#156, PF 19.2): after the build, dist/destinations/<id>/index.html holds each guide's
 * name and summary, so they show before JavaScript, fonts or the API arrive. The guides come from
 * PRERENDER_API_URL (the build's API); without it, or when it cannot be reached, pages are served by
 * the app alone as before. PRERENDER_REQUIRED=1 makes that a build failure.
 */
function prerenderGuides(apiBase: string | undefined, required: boolean): Plugin {
  return {
    name: 'abhijatri-prerender-guides',
    apply: 'build',
    async closeBundle() {
      if (!apiBase) {
        if (required) throw new Error('PRERENDER_REQUIRED is set but PRERENDER_API_URL is not');
        return;
      }
      const dist = fileURLToPath(new URL('./dist/', import.meta.url));
      try {
        const [html, guides] = await Promise.all([readFile(`${dist}index.html`, 'utf8'), fetchGuides(apiBase)]);
        let written = 0;
        for (const guide of guides) {
          if (!safeId(guide.id)) continue;
          await mkdir(`${dist}destinations/${guide.id}`, { recursive: true });
          await writeFile(`${dist}destinations/${guide.id}/index.html`, guidePageHtml(html, guide));
          written += 1;
        }
        console.log(`prerendered ${written} guide pages`);
      } catch (failure) {
        if (required) throw failure;
        console.warn(`guide pages not prerendered: ${failure instanceof Error ? failure.message : String(failure)}`);
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const backendTarget = env.VITE_API_BASE_URL || 'http://localhost:8000';

  return {
    plugins: [
      react(),
      // Installable PWA and offline shell (Gantt R12; Frontend-Implemented 5i). The worker is
      // src/sw.ts; caching rules live there. Disabled in `npm run dev` so development stays fast.
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        registerType: 'prompt',
        injectRegister: false,
        injectManifest: {
          // App shell only: code, styles, boot assets and icons. Destination photos, self-hosted fonts,
          // prerendered guide pages and online-only pages are excluded (scripts/shell.mjs; PF 18.1, 19.3)
          // and cached at runtime in src/sw.ts so the precache stays under 1 MiB. Manifest icons are added
          // by the plugin itself (includeManifestIcons).
          ...SHELL_GLOB,
          maximumFileSizeToCacheInBytes: 1024 * 1024,
        },
        manifest: {
          id: '/',
          name: 'অভিযাত্রী · Abhijatri',
          short_name: 'অভিযাত্রী',
          description: 'বাংলাদেশ ভ্রমণের বাংলা-প্রথম সঙ্গী: গন্তব্য গাইড, সতর্কতা ও রিভিউ।',
          lang: 'bn',
          dir: 'ltr',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait',
          theme_color: '#f7f6f2',
          background_color: '#f7f6f2',
          categories: ['travel'],
          icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        devOptions: { enabled: false },
      }),
      prerenderGuides(env.PRERENDER_API_URL, env.PRERENDER_REQUIRED === '1'),
    ],
    resolve: {
      // shadcn/ui import alias: '@/components/ui/button' -> src/components/ui/button
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: backendTarget,
          changeOrigin: true,
          secure: false,
        },
      },
    },
  };
});
