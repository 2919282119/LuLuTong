export function isSpeechSupported() {
  return !!(navigator.mediaDevices?.getUserMedia && (window.AudioContext || window.webkitAudioContext))
}

function mergeChunks(chunks) {
  const len = chunks.reduce((s, c) => s + c.length, 0)
  const out = new Float32Array(len)
  let off = 0
  for (const c of chunks) {
    out.set(c, off)
    off += c.length
  }
  return out
}

function resample(data, fromRate, toRate) {
  if (fromRate === toRate) return data
  const ratio = fromRate / toRate
  const outLen = Math.floor(data.length / ratio)
  const out = new Float32Array(outLen)
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio
    const i0 = Math.floor(pos)
    const i1 = Math.min(i0 + 1, data.length - 1)
    out[i] = data[i0] + (data[i1] - data[i0]) * (pos - i0)
  }
  return out
}

function encodeWav(samples, sampleRate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2)
  const view = new DataView(buffer)
  const writeStr = (off, s) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i))
  }
  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + samples.length * 2, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeStr(36, 'data')
  view.setUint32(40, samples.length * 2, true)
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true)
  }
  return new Blob([view], { type: 'audio/wav' })
}

// 开始录音，返回 { stop(): Promise<string> }，stop 后上传本地 ASR 服务并返回识别文本
export async function startListening() {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
  })
  const ctx = new (window.AudioContext || window.webkitAudioContext)()
  const source = ctx.createMediaStreamSource(stream)
  const processor = ctx.createScriptProcessor(4096, 1, 1)
  const chunks = []
  processor.onaudioprocess = (e) => {
    chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)))
  }
  source.connect(processor)
  processor.connect(ctx.destination)
  const sampleRate = ctx.sampleRate
  let closed = false

  const cleanup = async () => {
    if (closed) return
    closed = true
    processor.disconnect()
    source.disconnect()
    stream.getTracks().forEach((t) => t.stop())
    try {
      await ctx.close()
    } catch {}
  }

  return {
    async stop() {
      await cleanup()
      const merged = mergeChunks(chunks)
      const mono16k = resample(merged, sampleRate, 16000)
      const wav = encodeWav(mono16k, 16000)
      const resp = await fetch('/api/asr', {
        method: 'POST',
        headers: { 'Content-Type': 'audio/wav' },
        body: wav,
      })
      if (!resp.ok) throw new Error('本地识别服务异常，请确认已运行 asr_server.py')
      const data = await resp.json()
      return (data.text || '').trim()
    },
    cancel: cleanup,
  }
}
