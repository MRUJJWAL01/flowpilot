import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const configuration = loadEnv(mode, '.', '')
  const proxyTarget = configuration.DEV_API_PROXY_TARGET || 'http://127.0.0.1:5000'
  const parsed = new URL(proxyTarget)
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password ||
      parsed.pathname !== '/' || parsed.search || parsed.hash) throw new Error('Invalid DEV_API_PROXY_TARGET')
  return {
    devtools: false,
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173, strictPort: true,
      proxy: { '/api': { target: parsed.origin, changeOrigin: true } },
    },
    build: {
      rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'validation', test: /[\\/]node_modules[\\/]zod[\\/]/ }] } } },
    },
    test: {
      environment: 'jsdom', setupFiles: ['./src/tests/setup.js'],
      include: ['src/tests/**/*.test.{js,jsx}'], restoreMocks: true,
      fileParallelism: false,
    },
  }
})
