import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  devtools: false,
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    // Set VITE_API_BASE_URL=/api/v1 to exercise same-origin requests in development.
    proxy: { '/api': { target: 'http://127.0.0.1:5000', changeOrigin: true } },
  },
})
