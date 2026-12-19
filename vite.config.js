import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [vue()],
    server: {
      proxy: {
        '/api/llm': {
          target: 'https://api.deepseek.com',
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/api\/llm/, '/chat/completions'),
          headers: env.DEEPSEEK_API_KEY
            ? { Authorization: `Bearer ${env.DEEPSEEK_API_KEY}` }
            : {},
        },
        '/api/asr': {
          target: 'http://127.0.0.1:8765',
          changeOrigin: true,
        },
      },
    },
  }
})
