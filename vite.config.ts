import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
export default defineConfig({
  plugins: [react(), tailwind()],
  server: {
    strictPort: true,
    fs: {
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem}',
        '**/.git/**',
        '**/.pgdata/**',
        '**/*.log',
        '**/server/**',
        '**/prisma/**',
      ],
    },
    watch: { ignored: ['**/.pgdata/**', '**/*.log'] },
    proxy: { '/api': 'http://127.0.0.1:' + (process.env.API_PORT || 3001) },
  },
})
