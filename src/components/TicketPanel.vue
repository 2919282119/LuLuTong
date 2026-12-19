<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { buildings, ticketStatusLabel } from '../data/seed.js'
import {
  store,
  createTicket,
  advanceTicket,
  facilityById,
  buildingMap,
  formatTime,
} from '../store.js'

const props = defineProps({
  prefill: { type: Object, default: null },
})

const facilityId = ref('')
const description = ref('')
const photo = ref(null)
const filter = ref('all')
const toast = ref('')
const fileInput = ref(null)
let toastTimer = null

const cameraOpen = ref(false)
const cameraReady = ref(false)
const cameraErr = ref('')
const videoEl = ref(null)
let cameraStream = null

async function openCamera() {
  cameraErr.value = ''
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' },
      audio: false,
    })
    cameraReady.value = false
    cameraOpen.value = true
    await nextTick()
    videoEl.value.srcObject = cameraStream
    await new Promise((resolve) => {
      const v = videoEl.value
      if (v.readyState >= 1) return resolve()
      v.onloadedmetadata = () => resolve()
    })
    await videoEl.value.play().catch(() => {})
    cameraReady.value = true
  } catch (e) {
    closeCamera()
    cameraErr.value = '无法打开相机（' + (e.name || e.message || '未知错误') + '），可改用「选择图片」'
  }
}

function capturePhoto() {
  const v = videoEl.value
  if (!v || !v.videoWidth) return
  const max = 480
  const scale = Math.min(1, max / Math.max(v.videoWidth, v.videoHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(v.videoWidth * scale)
  canvas.height = Math.round(v.videoHeight * scale)
  canvas.getContext('2d').drawImage(v, 0, 0, canvas.width, canvas.height)
  photo.value = canvas.toDataURL('image/jpeg', 0.72)
  if (fileInput.value) fileInput.value.value = ''
  closeCamera()
}

function closeCamera() {
  cameraOpen.value = false
  cameraReady.value = false
  if (cameraStream) {
    cameraStream.getTracks().forEach((t) => t.stop())
    cameraStream = null
  }
  if (videoEl.value) videoEl.value.srcObject = null
}

onBeforeUnmount(closeCamera)

watch(
  () => props.prefill,
  (p) => {
    if (p && p.facilityId) facilityId.value = p.facilityId
  }
)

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

function onPhoto(e) {
  const file = e.target.files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => {
    const img = new Image()
    img.onload = () => {
      const max = 480
      const scale = Math.min(1, max / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(img.width * scale)
      canvas.height = Math.round(img.height * scale)
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
      photo.value = canvas.toDataURL('image/jpeg', 0.72)
    }
    img.src = reader.result
  }
  reader.readAsDataURL(file)
}

function clearPhoto() {
  photo.value = null
  if (fileInput.value) fileInput.value.value = ''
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
  showToast(`工单 ${t.id} 已提交，地图点位已标记为故障`)
  description.value = ''
  clearPhoto()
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
    <p class="panel-sub">提交设施故障，后勤人员推进处理，状态实时同步到地图与路线</p>

    <div class="layout">
      <section class="card form-card">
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
          <div class="photo-actions">
            <button class="btn btn-ghost btn-sm" @click="openCamera">拍照</button>
            <label class="btn btn-ghost btn-sm file-btn">
              选择图片
              <input ref="fileInput" type="file" accept="image/*" @change="onPhoto" />
            </label>
          </div>
          <div v-if="cameraErr" class="cam-err">{{ cameraErr }}</div>
          <div v-if="photo" class="photo-prev">
            <img :src="photo" alt="照片预览" />
            <button class="btn btn-ghost btn-sm" @click="clearPhoto">移除照片</button>
          </div>
        </div>
        <button class="btn btn-primary btn-lg" style="width: 100%; margin-top: 16px" @click="submit">
          提交工单
        </button>
      </section>

      <section class="list-col">
        <div class="row-wrap" style="margin-bottom: 12px">
          <div class="seg">
            <button :class="{ active: store.role === 'user' }" @click="store.role = 'user'">
              提交人视角
            </button>
            <button :class="{ active: store.role === 'logistics' }" @click="store.role = 'logistics'">
              后勤视角
            </button>
          </div>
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
        <p v-if="store.role === 'logistics'" class="hint">
          后勤视角：可推进工单状态（待处理 → 维修中 → 已完成），完成后设施自动恢复「正常」
        </p>

        <div v-if="!filteredTickets.length" class="card empty">暂无工单</div>
        <div v-for="t in filteredTickets" :key="t.id" class="card ticket">
          <div class="row" style="justify-content: space-between">
            <div class="row" style="gap: 8px">
              <strong>{{ t.id }}</strong>
              <span class="badge" :class="ticketBadge[t.status]">{{ ticketStatusLabel[t.status] }}</span>
            </div>
            <template v-if="store.role === 'logistics' && t.status !== 'done'">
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

    <div v-if="cameraOpen" class="cam-overlay" @click.self="closeCamera">
      <div class="cam-modal card">
        <h3 class="section-title" style="margin-bottom: 10px">拍摄现场照片</h3>
        <video ref="videoEl" class="cam-video" autoplay playsinline muted></video>
        <div class="row" style="margin-top: 12px">
          <button class="btn btn-primary" :disabled="!cameraReady" @click="capturePhoto">拍摄</button>
          <button class="btn btn-ghost" @click="closeCamera">关闭</button>
        </div>
      </div>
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

.photo-actions {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}

.file-btn {
  position: relative;
  overflow: hidden;
}

.file-btn input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}

.cam-err {
  font-size: 13px;
  color: var(--fault);
  background: var(--fault-soft);
  border-radius: 8px;
  padding: 6px 10px;
}

.cam-overlay {
  position: fixed;
  inset: 0;
  background: rgba(59, 47, 38, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 50;
  padding: 20px;
}

.cam-modal {
  width: min(520px, 92vw);
}

.cam-video {
  width: 100%;
  aspect-ratio: 4 / 3;
  object-fit: cover;
  border-radius: 12px;
  background: #1c1814;
  display: block;
}

.photo-prev {
  display: flex;
  align-items: flex-end;
  gap: 10px;
}

.photo-prev img {
  max-width: 150px;
  max-height: 110px;
  border-radius: 10px;
  border: 1px solid var(--line);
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
