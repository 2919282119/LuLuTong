<script setup>
import { computed, nextTick, ref } from 'vue'
import { buildings, ticketStatusLabel } from '../data/seed.js'
import {
  store,
  createTicket,
  createEscort,
  facilityById,
  buildingMap,
} from '../store.js'
import { parseText, resolveFacility, facilityTypeLabel } from '../lib/agent.js'
import { startListening } from '../lib/speech.js'
import { suggestRoute } from '../lib/route.js'

const emit = defineEmits(['navigate'])

const examples = [
  '图书教育中心的无障碍卫生间门锁坏了',
  '我需要有人陪我去师生活动中心',
  '从图书教育中心到信智大楼怎么走',
  '查询我的报修进度',
]

const messages = ref([])
const input = ref('')
const phase = ref('idle') // idle | listening | recognizing | thinking
const errMsg = ref('')
const hint = ref('')
const listEl = ref(null)
const inputEl = ref(null)

let listener = null
let autoStopTimer = null
let pendingVoice = false
let msgSeq = 1

const ticketBadge = { pending: 'badge-fault', repairing: 'badge-warn', done: 'badge-ok' }

const busy = computed(() => phase.value === 'recognizing' || phase.value === 'thinking')

const phaseText = computed(() => {
  if (phase.value === 'listening') return '正在聆听… 说完再点一次结束（最长 15 秒）'
  if (phase.value === 'recognizing') return '识别中…'
  if (phase.value === 'thinking') return '理解中…'
  return ''
})

const micLabel = computed(() => {
  if (phase.value === 'listening') return '停止'
  if (phase.value === 'recognizing') return '识别中'
  if (phase.value === 'thinking') return '请稍候'
  return '点我说话'
})

function pushMessage(msg) {
  messages.value.push({ id: msgSeq++, ...msg })
  nextTick(() => {
    if (listEl.value) listEl.value.scrollTop = listEl.value.scrollHeight
  })
  return messages.value[messages.value.length - 1]
}

async function onMic() {
  errMsg.value = ''
  if (phase.value === 'listening') {
    const l = listener
    listener = null
    clearTimeout(autoStopTimer)
    phase.value = 'recognizing'
    try {
      const text = await l.stop()
      if (!text) {
        errMsg.value = '没有识别到内容，请靠近麦克风再试一次，或直接输入文字'
        phase.value = 'idle'
        return
      }
      // 识别文字先回填输入框，允许修改后再发送，不直接解析发布
      input.value = text
      pendingVoice = true
      hint.value = '识别完成：可在输入框里修改，确认后点「发送」'
      phase.value = 'idle'
      nextTick(() => inputEl.value?.focus())
    } catch (e) {
      errMsg.value = e.message || '识别失败，请重试或直接输入文字'
      phase.value = 'idle'
    }
    return
  }
  if (phase.value !== 'idle') return
  try {
    listener = await startListening()
    phase.value = 'listening'
    autoStopTimer = setTimeout(() => {
      if (phase.value === 'listening') onMic()
    }, 15000)
  } catch (e) {
    errMsg.value =
      '无法访问麦克风（' + (e.name || e.message || '未知错误') + '），请检查浏览器麦克风权限，或直接输入文字'
  }
}

async function sendText(preset) {
  const text = (typeof preset === 'string' ? preset : input.value).trim()
  if (!text || busy.value || phase.value === 'listening') return
  const viaVoice = pendingVoice && typeof preset !== 'string'
  pendingVoice = false
  hint.value = ''
  input.value = ''
  await processText(text, viaVoice)
}

async function processText(text, viaVoice) {
  const userMsg = pushMessage({ role: 'user', text, viaVoice })
  phase.value = 'thinking'
  errMsg.value = ''
  try {
    const parsed = await parseText(text, { voice: !!viaVoice, facilityList: store.facilities })
    if (parsed.correction) userMsg.correction = parsed.correction
    handleParsed(parsed, parsed.correction ? parsed.correction.text : text)
  } catch (e) {
    pushMessage({ role: 'agent', text: '解析时出了点问题，请再试一次。' })
  } finally {
    phase.value = 'idle'
  }
}

function handleParsed(parsed, rawText) {
  const source = parsed.source
  if (parsed.intent === 'create_ticket') {
    const facility = resolveFacility(parsed, store.facilities)
    if (facility) {
      pushMessage({
        role: 'agent',
        source,
        text: parsed.reply || '请确认报障信息：',
        card: {
          type: 'ticket',
          facilityId: facility.id,
          locationText: null,
          facilityLabel: null,
          issue: parsed.issue || '设施异常',
          done: false,
          dismissed: false,
          ticketId: null,
        },
      })
      return
    }
    // 示意地图之外的地点：仍可提交工单（自由文本地点，不联动地图与路线）
    if (parsed.locationText || parsed.facilityType) {
      pushMessage({
        role: 'agent',
        source,
        text: parsed.reply || '好的，我来帮你上报这个设施问题，请确认后提交工单。',
        card: {
          type: 'ticket',
          facilityId: null,
          locationText: parsed.locationText || '未指明地点',
          facilityLabel: facilityTypeLabel(parsed.facilityType) || '无障碍设施',
          issue: parsed.issue || '设施异常',
          done: false,
          dismissed: false,
          ticketId: null,
        },
      })
      return
    }
    pushMessage({
      role: 'agent',
      source,
      text: '我猜你想报修，但没能确定具体点位。请说清楚地点和设施（如「图书馆的无障碍卫生间门锁坏了」），或到「无障碍地图」上直接选点报障。',
    })
    return
  }

  if (parsed.intent === 'query_ticket') {
    let list = store.tickets
    const facility = resolveFacility(parsed, store.facilities)
    if (facility) list = list.filter((t) => t.facilityId === facility.id)
    else if (parsed.locationId)
      list = list.filter((t) => facilityById(t.facilityId)?.buildingId === parsed.locationId)
    else if (parsed.locationText)
      list = list.filter(
        (t) =>
          (t.locationText || '').includes(parsed.locationText) ||
          (buildingMap[facilityById(t.facilityId)?.buildingId]?.name || '').includes(parsed.locationText)
      )
    const ids = list.slice(0, 5).map((t) => t.id)
    if (!ids.length) {
      pushMessage({ role: 'agent', source, text: '没有查到相关的工单记录。' })
      return
    }
    pushMessage({
      role: 'agent',
      source,
      text: parsed.reply || '这是相关工单进度：',
      card: { type: 'query', ticketIds: ids },
    })
    return
  }

  if (parsed.intent === 'escort_request') {
    if (!parsed.destinationId) {
      pushMessage({
        role: 'agent',
        source,
        text: '好的，你想去哪里？请告诉我目的地，比如「我需要有人陪我去食堂」。',
      })
      return
    }
    pushMessage({
      role: 'agent',
      source,
      text: parsed.reply || '请确认陪行信息：',
      card: {
        type: 'escort',
        fromId: parsed.fromId || 'dorm',
        toId: parsed.destinationId,
        time: parsed.time || '尽快',
        note: rawText,
        done: false,
        dismissed: false,
        escortId: null,
      },
    })
    return
  }

  if (parsed.intent === 'plan_route') {
    if (!parsed.fromId || !parsed.destinationId) {
      pushMessage({
        role: 'agent',
        source,
        text: '规划路线需要告诉我起点和终点，比如「从学生公寓到图书馆怎么走」。',
      })
      return
    }
    pushMessage({
      role: 'agent',
      source,
      text: parsed.reply || '已为你规划无障碍路线：',
      card: { type: 'route', fromId: parsed.fromId, toId: parsed.destinationId },
    })
    return
  }

  pushMessage({
    role: 'agent',
    source,
    text:
      parsed.reply ||
      '没太听懂你的意思。可以试试说：「图书馆的无障碍卫生间门锁坏了」「我需要有人陪我去食堂」「从学生公寓到图书馆怎么走」。',
  })
}

function confirmTicket(m) {
  const card = m.card
  if (card.done) return
  const issue = (card.issue || '').trim()
  if (!issue) {
    pushMessage({ role: 'agent', text: '问题描述不能为空，请填写后再提交。' })
    return
  }
  if (!card.facilityId && !(card.locationText || '').trim()) {
    pushMessage({ role: 'agent', text: '地点不能为空，请填写后再提交。' })
    return
  }
  const t = createTicket({
    facilityId: card.facilityId,
    description: issue,
    locationText: card.facilityId ? null : card.locationText.trim(),
    facilityLabel: card.facilityLabel,
  })
  card.done = true
  card.ticketId = t.id
  if (card.facilityId) {
    pushMessage({
      role: 'agent',
      text: `工单 ${t.id} 已创建，状态「待处理」。该点位在地图上已标记为故障，路线建议会自动绕行。`,
      action: { label: '查看工单', tab: 'tickets' },
    })
  } else {
    pushMessage({
      role: 'agent',
      text: `工单 ${t.id} 已创建（地点：${card.locationText} · ${card.facilityLabel}）。该地点暂未纳入示意地图，后勤会按文字描述处理。`,
      action: { label: '查看工单', tab: 'tickets' },
    })
  }
}

function confirmEscort(m) {
  const card = m.card
  if (card.done) return
  if (card.fromId === card.toId) {
    pushMessage({ role: 'agent', text: '起点和终点不能相同，请修改后再发布。' })
    return
  }
  const r = createEscort({
    from: card.fromId,
    to: card.toId,
    time: (card.time || '').trim(),
    note: card.note,
  })
  card.done = true
  card.escortId = r.id
  pushMessage({
    role: 'agent',
    text: `陪行求助 ${r.id} 已发布，志愿者接单后可在「志愿者陪行」页查看进度。`,
    action: { label: '查看陪行', tab: 'escort' },
  })
}

function cancelCard(m) {
  m.card.dismissed = true
}

function bName(id) {
  return buildingMap[id]?.name || id
}

function facilityName(id) {
  return facilityById(id)?.name || id
}

function facilityLoc(fid) {
  const f = facilityById(fid)
  return f ? buildingMap[f.buildingId]?.name || '' : ''
}

function queryTickets(card) {
  return card.ticketIds.map((id) => store.tickets.find((t) => t.id === id)).filter(Boolean)
}

function cardPlace(card) {
  return card.facilityId
    ? facilityName(card.facilityId)
    : card.locationText + ' · ' + card.facilityLabel
}

function ticketPlace(t) {
  const f = t.facilityId ? facilityById(t.facilityId) : null
  return f ? f.name : (t.locationText || '未指明地点') + ' · ' + (t.facilityLabel || '无障碍设施')
}

function routeOf(card) {
  return suggestRoute(card.fromId, card.toId, store.facilities)
}
</script>

<template>
  <div>
    <h2 class="panel-title">语音助手</h2>
    <p class="panel-sub">说一句话：报修设施、查询进度、发起陪行求助——自动帮你办</p>

    <div class="card hero">
      <button class="mic" :class="phase" :disabled="busy" :aria-label="micLabel" @click="onMic">
        {{ micLabel }}
      </button>
      <div class="hero-right">
        <div class="row">
          <input
            ref="inputEl"
            v-model="input"
            class="input grow"
            placeholder="也可以打字，例如：图书教育中心的无障碍卫生间门锁坏了"
            @keydown.enter="sendText()"
          />
          <button
            class="btn btn-primary btn-lg"
            :disabled="busy || phase === 'listening' || !input.trim()"
            @click="sendText()"
          >
            发送
          </button>
        </div>
        <div class="chips">
          <button
            v-for="ex in examples"
            :key="ex"
            class="chip"
            :disabled="busy"
            @click="sendText(ex)"
          >
            {{ ex }}
          </button>
        </div>
        <div v-if="phaseText || hint" class="status">{{ phaseText || hint }}</div>
        <div v-if="errMsg" class="err">{{ errMsg }}</div>
      </div>
    </div>

    <div v-if="messages.length" ref="listEl" class="chat">
      <div v-for="m in messages" :key="m.id" class="msg" :class="m.role">
        <div class="bubble">
          <div v-if="m.role === 'agent' && m.source" class="meta">
            <span class="badge" :class="m.source === 'decision' ? 'badge-primary' : 'badge-muted'">
              {{ m.source === 'decision' ? '决策模型' : '规则解析' }}
            </span>
          </div>
          <div class="text">
            <span v-if="m.viaVoice" class="badge badge-primary voice-tag">语音</span>
            {{ m.text }}
          </div>
          <div v-if="m.correction" class="correction">
            已按校园词库纠正：{{ m.correction.text }}
          </div>

          <template v-if="m.card && m.card.type === 'ticket'">
            <div v-if="m.card.done" class="rcard">
              <div class="rcard-title">
                已创建工单 {{ m.card.ticketId }}
                <span class="badge badge-fault">待处理</span>
              </div>
              <div class="rcard-row muted">{{ cardPlace(m.card) }} · {{ m.card.issue }}</div>
            </div>
            <div v-else-if="m.card.dismissed" class="rcard muted">已取消</div>
            <div v-else class="rcard">
              <div class="rcard-title">
                {{ m.card.facilityId ? facilityName(m.card.facilityId) : m.card.facilityLabel }}
              </div>
              <div class="rcard-row muted">
                {{
                  m.card.facilityId ? facilityLoc(m.card.facilityId) : '地图外地点（不联动地图与路线）'
                }}
              </div>
              <div v-if="!m.card.facilityId" class="field">
                <label>地点（可修改）</label>
                <input v-model="m.card.locationText" class="input input-sm" />
              </div>
              <div class="field">
                <label>问题描述（可修改）</label>
                <input v-model="m.card.issue" class="input input-sm" />
              </div>
              <div class="row">
                <button class="btn btn-primary btn-sm" @click="confirmTicket(m)">确认提交工单</button>
                <button class="btn btn-ghost btn-sm" @click="cancelCard(m)">取消</button>
              </div>
            </div>
          </template>

          <template v-else-if="m.card && m.card.type === 'query'">
            <div class="rcard">
              <div v-for="t in queryTickets(m.card)" :key="t.id" class="qrow">
                <div class="row" style="justify-content: space-between">
                  <strong>{{ t.id }}</strong>
                  <span class="badge" :class="ticketBadge[t.status]">
                    {{ ticketStatusLabel[t.status] }}
                  </span>
                </div>
                <div class="muted qdesc">{{ ticketPlace(t) }} · {{ t.description }}</div>
              </div>
            </div>
          </template>

          <template v-else-if="m.card && m.card.type === 'escort'">
            <div v-if="m.card.done" class="rcard">
              <div class="rcard-title">
                已发布 {{ m.card.escortId }}
                <span class="badge badge-warn">待接单</span>
              </div>
              <div class="rcard-row muted">{{ bName(m.card.fromId) }} → {{ bName(m.card.toId) }}</div>
            </div>
            <div v-else-if="m.card.dismissed" class="rcard muted">已取消</div>
            <div v-else class="rcard">
              <div class="rcard-title">{{ bName(m.card.fromId) }} → {{ bName(m.card.toId) }}</div>
              <div class="edit-grid">
                <div class="field">
                  <label>起点（可修改）</label>
                  <select v-model="m.card.fromId" class="select input-sm">
                    <option v-for="b in buildings" :key="b.id" :value="b.id">{{ b.name }}</option>
                  </select>
                </div>
                <div class="field">
                  <label>目的地（可修改）</label>
                  <select v-model="m.card.toId" class="select input-sm">
                    <option v-for="b in buildings" :key="b.id" :value="b.id">{{ b.name }}</option>
                  </select>
                </div>
              </div>
              <div class="field">
                <label>时间（可修改）</label>
                <input v-model="m.card.time" class="input input-sm" />
              </div>
              <div class="row">
                <button class="btn btn-primary btn-sm" @click="confirmEscort(m)">发布陪行求助</button>
                <button class="btn btn-ghost btn-sm" @click="cancelCard(m)">取消</button>
              </div>
            </div>
          </template>

          <template v-else-if="m.card && m.card.type === 'route'">
            <div class="rcard">
              <template v-if="routeOf(m.card).reachable">
                <div class="rcard-title">
                  {{ bName(m.card.fromId) }} → {{ bName(m.card.toId) }}
                  <span class="badge badge-primary">约 {{ routeOf(m.card).length }} 米</span>
                </div>
                <div class="rcard-row">
                  {{ routeOf(m.card).path.map((id) => bName(id)).join(' → ') }}
                </div>
                <div v-for="(d, i) in routeOf(m.card).detours" :key="i" class="rcard-row detour-line">
                  常规路线经「{{ d.road }}」，因「{{ d.facility }}」（{{ d.reason }}）已绕行
                </div>
                <div class="row">
                  <button
                    class="btn btn-ghost btn-sm"
                    @click="emit('navigate', 'route', { fromId: m.card.fromId, toId: m.card.toId })"
                  >
                    查看路线页
                  </button>
                </div>
              </template>
              <template v-else>
                <div class="rcard-title">{{ bName(m.card.fromId) }} → {{ bName(m.card.toId) }}</div>
                <div class="rcard-row" style="color: var(--fault)">
                  当前没有可用的无障碍路线（相关设施故障/占用），可发布陪行求助
                </div>
                <div class="row">
                  <button class="btn btn-ghost btn-sm" @click="emit('navigate', 'escort')">
                    去发布陪行求助
                  </button>
                  <button
                    class="btn btn-ghost btn-sm"
                    @click="emit('navigate', 'route', { fromId: m.card.fromId, toId: m.card.toId })"
                  >
                    查看路线页
                  </button>
                </div>
              </template>
            </div>
          </template>

          <div v-if="m.action" class="row">
            <button class="btn btn-ghost btn-sm" @click="emit('navigate', m.action.tab)">
              {{ m.action.label }}
            </button>
          </div>
        </div>
      </div>
    </div>
    <div v-else class="empty">还没有对话。点击上方大按钮说一句话，或点一个示例句子试试。</div>
  </div>
</template>

<style scoped>
.hero {
  display: flex;
  gap: 24px;
  align-items: center;
  padding: 24px;
}

.mic {
  width: 116px;
  height: 116px;
  border-radius: 50%;
  border: none;
  flex-shrink: 0;
  background: linear-gradient(135deg, #d9814f, var(--primary));
  color: #fff;
  font-size: 17px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 10px 26px rgba(201, 111, 74, 0.35);
  transition: transform 0.15s ease;
}

.mic:hover:not(:disabled) {
  transform: scale(1.05);
}

.mic:disabled {
  opacity: 0.65;
  cursor: wait;
}

.mic.listening {
  background: linear-gradient(135deg, #d6543e, #c94f3d);
  animation: pulse 1.3s ease-out infinite;
}

@keyframes pulse {
  0% {
    box-shadow: 0 0 0 0 rgba(201, 79, 61, 0.45);
  }
  100% {
    box-shadow: 0 0 0 28px rgba(201, 79, 61, 0);
  }
}

.hero-right {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.chips {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.chip {
  border: 1px solid var(--line);
  background: var(--card);
  padding: 6px 14px;
  border-radius: 999px;
  cursor: pointer;
  font-size: 14px;
  color: var(--muted);
  transition: all 0.15s ease;
}

.chip:hover:not(:disabled) {
  border-color: var(--primary);
  color: var(--primary-dark);
}

.status {
  font-size: 14px;
  color: var(--primary-dark);
  font-weight: 600;
}

.err {
  font-size: 14px;
  color: var(--fault);
  background: var(--fault-soft);
  border-radius: 10px;
  padding: 8px 12px;
}

.chat {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin-top: 18px;
  max-height: 560px;
  overflow-y: auto;
  padding: 4px 2px;
}

.msg {
  display: flex;
}

.msg.user {
  justify-content: flex-end;
}

.bubble {
  max-width: 80%;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 16px;
  border-radius: 16px;
}

.msg.agent .bubble {
  background: var(--card);
  border: 1px solid var(--line);
  border-top-left-radius: 6px;
}

.msg.user .bubble {
  background: var(--primary-soft);
  border-top-right-radius: 6px;
}

.text {
  white-space: pre-wrap;
}

.voice-tag {
  margin-right: 6px;
}

.correction {
  font-size: 12.5px;
  color: var(--muted);
  background: rgba(255, 255, 255, 0.65);
  border-radius: 8px;
  padding: 4px 9px;
}

.meta {
  display: flex;
  gap: 6px;
}

.rcard {
  background: #fffdf9;
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.rcard-title {
  font-weight: 700;
  font-size: 15.5px;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.rcard-row {
  font-size: 14.5px;
}

.rcard .field {
  gap: 4px;
}

.rcard .field > label {
  font-size: 12.5px;
}

.edit-grid {
  display: flex;
  gap: 10px;
}

.edit-grid .field {
  flex: 1;
  min-width: 0;
}

.qrow {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.qrow + .qrow {
  border-top: 1px dashed var(--line);
  padding-top: 8px;
}

.qdesc {
  font-size: 13.5px;
}

.detour-line {
  color: #96690f;
  font-size: 13.5px;
}

@media (max-width: 700px) {
  .hero {
    flex-direction: column;
    align-items: stretch;
    text-align: center;
  }
  .mic {
    align-self: center;
  }
}
</style>
