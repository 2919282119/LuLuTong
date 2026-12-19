<script setup>
import { ref } from 'vue'
import { buildings } from '../data/seed.js'
import {
  store,
  buildingMap,
  createEscort,
  acceptEscort,
  completeEscort,
} from '../store.js'

const fromId = ref('dorm')
const toId = ref('lib')
const time = ref('')
const note = ref('')
const toast = ref('')
let toastTimer = null

const statusBadge = { open: 'badge-warn', accepted: 'badge-primary', done: 'badge-ok' }
const statusLabel = { open: '待接单', accepted: '已接单', done: '已完成' }

function showToast(msg) {
  toast.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.value = ''), 2600)
}

function submit() {
  if (fromId.value === toId.value) {
    showToast('起点和终点不能相同')
    return
  }
  const r = createEscort({
    from: fromId.value,
    to: toId.value,
    time: time.value.trim(),
    note: note.value.trim(),
  })
  showToast(`陪行求助 ${r.id} 已发布，等待志愿者接单`)
  time.value = ''
  note.value = ''
}

function bName(id) {
  return buildingMap[id]?.name || id
}

function onAccept(r) {
  acceptEscort(r.id)
  showToast(`${r.volunteer} 已接单，请按约定时间地点会合`)
}

function onComplete(r) {
  completeEscort(r.id)
  showToast('陪行已完成，感谢每一位热心同学')
}
</script>

<template>
  <div>
    <h2 class="panel-title">志愿者陪行</h2>
    <p class="panel-sub">有需要的同学发布目的地，志愿者接单提供陪同与引导</p>

    <div class="card form-card">
      <h3 class="section-title">发布陪行求助</h3>
      <div class="form-grid">
        <div class="field">
          <label>我的位置</label>
          <select v-model="fromId" class="select">
            <option v-for="b in buildings" :key="b.id" :value="b.id">{{ b.name }}</option>
          </select>
        </div>
        <div class="field">
          <label>目的地</label>
          <select v-model="toId" class="select">
            <option v-for="b in buildings" :key="b.id" :value="b.id">{{ b.name }}</option>
          </select>
        </div>
        <div class="field">
          <label>时间（可选）</label>
          <input v-model="time" class="input" placeholder="如：今天 14:30 / 尽快" />
        </div>
        <div class="field">
          <label>备注（可选）</label>
          <input v-model="note" class="input" placeholder="如：轮椅出行、需协助" />
        </div>
      </div>
      <button class="btn btn-primary btn-lg" style="margin-top: 14px" @click="submit">
        发布求助
      </button>
    </div>

    <div class="list">
      <div v-if="!store.escorts.length" class="card empty">暂无陪行求助</div>
      <div v-for="r in store.escorts" :key="r.id" class="card escort">
        <div class="row" style="justify-content: space-between">
          <strong class="e-route">{{ bName(r.from) }} → {{ bName(r.to) }}</strong>
          <span class="badge" :class="statusBadge[r.status]">{{ statusLabel[r.status] }}</span>
        </div>
        <div class="e-row">
          <span class="e-label">时间</span>
          <span>{{ r.time }}</span>
        </div>
        <div v-if="r.note" class="e-row">
          <span class="e-label">备注</span>
          <span>{{ r.note }}</span>
        </div>
        <div class="e-row">
          <span class="e-label">求助人</span>
          <span>{{ r.requester }}</span>
          <template v-if="r.volunteer">
            <span class="e-label" style="margin-left: 14px">志愿者</span>
            <span>{{ r.volunteer }}</span>
          </template>
        </div>
        <div class="row">
          <button v-if="r.status === 'open'" class="btn btn-primary btn-sm" @click="onAccept(r)">
            我来接单
          </button>
          <button
            v-if="r.status === 'accepted'"
            class="btn btn-primary btn-sm"
            @click="onComplete(r)"
          >
            完成陪行
          </button>
          <span class="muted" style="font-size: 13px">{{ r.id }}</span>
        </div>
      </div>
    </div>

    <div v-if="toast" class="toast">{{ toast }}</div>
  </div>
</template>

<style scoped>
.form-card {
  margin-bottom: 18px;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12px;
}

.list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.escort {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 18px 20px;
}

.e-route {
  font-family: var(--serif);
  font-size: 18px;
}

.e-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 14.5px;
}

.e-label {
  color: var(--muted);
  font-size: 13px;
  flex-shrink: 0;
}

@media (max-width: 860px) {
  .form-grid {
    grid-template-columns: 1fr 1fr;
  }
}
</style>
