import { defineConfig, loadEnv } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// VITE_BASE     – underkatalog vid publicering, t.ex. "/flux-zero/" på GitHub Pages (standard "/")
// VITE_SITE_URL – absolut publik URL, används i Open Graph-taggar och delningslänk
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const base = env.VITE_BASE || '/';
  const siteUrl = (env.VITE_SITE_URL || 'https://sinthaetic.github.io/flux-zero/').replace(/\/?$/, '/');
  return {
    base,
    define: { __SITE_URL__: JSON.stringify(siteUrl) },
    plugins: [
      // HTTPS krävs för lutningssensorn på telefon: kör `npm run dev:https`
      ...(process.env.HTTPS ? [basicSsl()] : []),
      {
        name: 'site-url',
        transformIndexHtml: (html: string) => html.replaceAll('__SITE_URL__', siteUrl),
      },
    ],
    build: { target: 'es2020', chunkSizeWarningLimit: 900 },
    server: { host: true },
  };
});
