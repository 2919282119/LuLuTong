<script setup>
import { computed, ref } from 'vue'
import { buildings, ticketStatusLabel } from '../data/seed.js'
import {
  store,
  createTicket,
  advanceTicket,
  facilityById,
  buildingMap,
  formatTime,
} from '../store.js'
import PhotoPicker from './PhotoPicker.vue'

const isAdmin = computed(() => store.role === 'admin')
const panelSub = computed(() =>
  isAdmin.value
    ? '维修管理员：查看报障工单并更新处理状态（待处理 → 维修中 → 已完成）'
    : '提交设施故障，管理员处理后会更新状态，路线建议自动绕行'
)

const facilityId = ref('')
const description = ref('')
const photo = ref(null)
const filter = ref('all')
const toast = ref('')
let toastTimer = null

const groupedFacilities = computed(() =>
  buildings
    .map((b) => ({
      building: b,
      items: store.facilities.filter((f) => f.buildingId === b.id),
    }))
    .filter((g) => g.items.length)
)

const filteredTickets = computed(() =>
  filter.value === 'all' ? store.tickets : store.tickets.filter((t) => t.status === filter.value)
)

const ticketBadge = { pending: 'badge-fault', repairing: 'badge-warn', done: 'badge-ok' }
const filters = [
  { id: 'all', label: '全部' },
  { id: 'pending', label: '待处理' },
  { id: 'repairing', label: '维修中' },
  { id: 'done', label: '已完成' },
]

function showToast(msg) {
  toast.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.value = ''), 2600)
}

function submit() {
  if (!facilityId.value) {
    showToast('请先选择故障点位')
    return
  }
  if (!description.value.trim()) {
    showToast('请填写问题描述')
    return
  }
  const t = createTicket({
    facilityId: facilityId.value,
    description: description.value.trim(),
    photo: photo.value,
  })
  showToast(`工单 ${t.id} 已提交，设施状态已更新为「不可用」`)
  description.value = ''
  photo.value = null
}

function facilityName(id) {
  return facilityById(id)?.name || id
}

function buildingName(id) {
  return buildingMap[id]?.name || id
}

function ticketFacility(t) {
  const f = t.facilityId ? facilityById(t.facilityId) : null
  return f
    ? `${f.name} · ${buildingName(f.buildingId)}`
    : `${t.locationText || '未指明地点'} · ${t.facilityLabel || '无障碍设施'}（地图外）`
}
</script>

<template>
  <div>
    <h2 class="panel-title">报障工单</h2>
    <p class="panel-sub">{{ panelSub }}</p>

    <div class="layout">
      <section v-if="!isAdmin" class="card form-card">
        <h3 class="section-title">提交报障</h3>
        <div class="field">
          <label>故障点位</label>
          <select v-model="facilityId" class="select">
            <option value="" disabled>请选择设施点位</option>
            <optgroup v-for="g in groupedFacilities" :key="g.building.id" :label="g.building.name">
              <option v-for="f in g.items" :key="f.id" :value="f.id">{{ f.name }}</option>
            </optgroup>
          </select>
        </div>
        <div class="field" style="margin-top: 12px">
          <label>问题描述</label>
          <textarea
            v-model="description"
            class="textarea"
            placeholder="例如：无障碍卫生间门锁损坏，无法从内部打开"
          ></textarea>
        </div>
        <div class="field" style="margin-top: 12px">
          <label>现场照片（可选）</label>
          <PhotoPicker v-model="photo" />
        </div>
        <button class="btn btn-primary btn-lg" style="width: 100%; margin-top: 16px" @click="submit">
          提交工单
        </button>
      </section>

      <section class="list-col">
        <div class="row-wrap" style="margin-bottom: 12px">
          <div class="seg">
            <button
              v-for="f in filters"
              :key="f.id"
              :class="{ active: filter === f.id }"
              @click="filter = f.id"
            >
              {{ f.label }}
            </button>
          </div>
        </div>
        <p v-if="isAdmin" class="hint">
          点击「开始维修 / 完成维修」更新工单状态，完成后设施自动恢复可用；录入或更新校内无障碍设施，请到「无障碍地图」页使用「添加设施 / 设施管理」，报障和残章导航会同步使用最新状态。
        </p>

        <div v-if="!filteredTickets.length" class="card empty">暂无工单</div>
        <div v-for="t in filteredTickets" :key="t.id" class="card ticket">
          <div class="row" style="justify-content: space-between">
            <div class="row" style="gap: 8px">
              <strong>{{ t.id }}</strong>
              <span class="badge" :class="ticketBadge[t.status]">{{ ticketStatusLabel[t.status] }}</span>
            </div>
            <template v-if="isAdmin && t.status !== 'done'">
              <button class="btn btn-primary btn-sm" @click="advanceTicket(t.id)">
                {{ t.status === 'pending' ? '开始维修' : '完成维修' }}
              </button>
            </template>
          </div>
          <div class="t-fac">{{ ticketFacility(t) }}</div>
          <div class="t-desc">{{ t.description }}</div>
          <img v-if="t.photo" :src="t.photo" class="t-photo" alt="报障照片" />
          <div class="t-meta muted">{{ t.reporter }} · {{ formatTime(t.createdAt) }}</div>
        </div>
      </section>
    </div>

    <div v-if="toast" class="toast">{{ toast }}</div>
  </div>
</template>

<style scoped>
.layout {
  display: flex;
  gap: 20px;
  align-items: flex-start;
}

.form-card {
  width: 330px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
}

.list-col {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.hint {
  font-size: 13.5px;
  color: #96690f;
  background: var(--warn-soft);
  border-radius: 10px;
  padding: 8px 12px;
}

.ticket {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 16px 18px;
}

.t-fac {
  font-size: 14.5px;
  color: var(--primary-dark);
  font-weight: 600;
}

.t-desc {
  font-size: 15px;
}

.t-photo {
  max-width: 180px;
  max-height: 120px;
  border-radius: 10px;
  border: 1px solid var(--line);
  align-self: flex-start;
  object-fit: cover;
}

.t-meta {
  font-size: 13px;
}

@media (max-width: 860px) {
  .layout {
    flex-direction: column;
  }
  .form-card {
    width: 100%;
  }
  .list-col {
    width: 100%;
  }
}
</style>
