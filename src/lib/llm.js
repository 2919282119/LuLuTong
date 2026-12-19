// DeepSeek（OpenAI 兼容）通用调用助手：经 Vite 代理 /api/llm 转发
// 用于生成类任务（路线讲解、语音导航播报等自由文本）；意图分类/枚举槽位走 decision model，不走这里
export async function askLLM(messages, { json = false, timeout = 10000, temperature = 0.2 } = {}) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeout)
  try {
    const resp = await fetch('/api/llm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ctrl.signal,
      body: JSON.stringify({
        model: 'deepseek-chat',
        temperature,
        ...(json ? { response_format: { type: 'json_object' } } : {}),
        messages,
      }),
    })
    if (!resp.ok) throw new Error('llm http ' + resp.status)
    const data = await resp.json()
    const content = data?.choices?.[0]?.message?.content || ''
    return json ? JSON.parse(content) : content
  } finally {
    clearTimeout(timer)
  }
}
