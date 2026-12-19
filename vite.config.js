import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [vue()],
    server: {
      proxy: {
        '/api/asr': {
          target: 'http://127.0.0.1:8765',
          changeOrigin: true,
        },
        '/api/decision': {
          target: 'http://127.0.0.1:8765',
          changeOrigin: true,
        },
        // DeepSeek（OpenAI 兼容）：生成类任务用；Authorization 由代理注入，key 不进前端代码
        '/api/llm': {
          target: 'https://api.deepseek.com',
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/api\/llm/, '/chat/completions'),
          headers: env.DEEPSEEK_API_KEY
            ? { Authorization: `Bearer ${env.DEEPSEEK_API_KEY}` }
            : {},
        },
      },
    },
  }
})
