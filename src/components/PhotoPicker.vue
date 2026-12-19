<script setup>
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps({
  modelValue: { type: String, default: null },
})
const emit = defineEmits(['update:modelValue'])

const fileInput = ref(null)
const cameraOpen = ref(false)
const cameraReady = ref(false)
const cameraErr = ref('')
const videoEl = ref(null)
let cameraStream = null

function setPhoto(dataUrl) {
  emit('update:modelValue', dataUrl)
}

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
  setPhoto(canvas.toDataURL('image/jpeg', 0.72))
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
      setPhoto(canvas.toDataURL('image/jpeg', 0.72))
    }
    img.src = reader.result
  }
  reader.readAsDataURL(file)
}

function clearPhoto() {
  setPhoto(null)
  if (fileInput.value) fileInput.value.value = ''
}

watch(
  () => props.modelValue,
  (v) => {
    if (!v && fileInput.value) fileInput.value.value = ''
  }
)
</script>

<template>
  <div class="photo-picker">
    <div class="photo-actions">
      <button type="button" class="btn btn-ghost btn-sm" @click="openCamera">拍照</button>
      <label class="btn btn-ghost btn-sm file-btn">
        选择图片
        <input ref="fileInput" type="file" accept="image/*" @change="onPhoto" />
      </label>
    </div>
    <div v-if="cameraErr" class="cam-err">{{ cameraErr }}</div>
    <div v-if="modelValue" class="photo-prev">
      <img :src="modelValue" alt="照片预览" />
      <button type="button" class="btn btn-ghost btn-sm" @click="clearPhoto">移除照片</button>
    </div>

    <div v-if="cameraOpen" class="cam-overlay" @click.self="closeCamera">
      <div class="cam-modal card">
        <h3 class="section-title" style="margin-bottom: 10px">拍摄照片</h3>
        <video ref="videoEl" class="cam-video" autoplay playsinline muted></video>
        <div class="row" style="margin-top: 12px">
          <button type="button" class="btn btn-primary" :disabled="!cameraReady" @click="capturePhoto">
            拍摄
          </button>
          <button type="button" class="btn btn-ghost" @click="closeCamera">关闭</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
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
  margin-top: 6px;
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
  margin-top: 6px;
}

.photo-prev img {
  max-width: 150px;
  max-height: 110px;
  border-radius: 10px;
  border: 1px solid var(--line);
}
</style>
