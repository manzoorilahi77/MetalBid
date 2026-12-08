import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const DEV_PORT = 5173

// base './' so the static build works when hosted under a sub-path (GitHub Pages)
export default defineConfig(({ command, mode }) => {
  const base = { base: './', plugins: [react(), tailwindcss()] }
  if (command !== 'serve') return base

  // `npm run dev` only. Out of the box the dev server forwards /api to the shared deployed
  // server (same-origin, so no CORS) and shows the one-click demo sign-in panel, so a fresh
  // clone can log in as any role with no local API or database. Every default below yields
  // to a real env var or .env.local; `vite build` and the test runner never reach this branch.
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env }
  return {
    ...base,
    define: {
      'import.meta.env.VITE_API_URL': JSON.stringify(env.VITE_API_URL ?? `http://localhost:${DEV_PORT}`),
      'import.meta.env.VITE_DEMO': JSON.stringify(env.VITE_DEMO ?? '1'),
    },
    server: {
      port: DEV_PORT,
      strictPort: true,
      proxy: {
        '/api': {
          target: env.DEV_API_PROXY_TARGET ?? 'https://ferrobid.famysys.com',
          changeOrigin: true,
        },
      },
    },
  }
})
