<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { buildings } from '../data/seed.js'
import { store, addFacilityReview, facilityById, formatTime } from '../store.js'
import PhotoPicker from './PhotoPicker.vue'

const canReview = computed(() => store.role === 'disabled' || store.role === 'volunteer')

const facilityId = ref('')
const score = ref(4)
const comment = ref('')
const photo = ref(null)
const msg = ref('')
let msgTimer = null

const groupedFacilities = computed(() =>
  buildings
    .map((b) => ({
      building: b,
      items: store.facilities.filter((f) => f.buildingId === b.id),
    }))
    .filter((g) => g.items.length)
)

const selectedName = computed(() => (facilityId.value ? facilityById(facilityId.value)?.name || '' : ''))

const reviews = computed(() =>
  facilityId.value ? store.facilityReviews.filter((r) => r.facilityId === facilityId.value) : []
)

function submit() {
  if (!canReview.value) return
  if (!facilityId.value) {
    msg.value = '请先选择无障碍点位'
    return
  }
  if (!comment.value.trim() && !photo.value) {
    msg.value = '请填写评价或上传照片'
    return
  }
  addFacilityReview({
    facilityId: facilityId.value,
    score: score.value,
    comment: comment.value,
    photo: photo.value,
  })
  comment.value = ''
  photo.value = null
  clearTimeout(msgTimer)
  msg.value = '已提交评价，感谢反馈'
  msgTimer = setTimeout(() => (msg.value = ''), 3000)
}

onBeforeUnmount(() => clearTimeout(msgTimer))
</script>

<template>
  <div class="review-panel">
    <div class="review-head">
      <strong>设施评价</strong>
      <span>选点位打分、评价、传照片</span>
    </div>
    <select v-model="facilityId" class="review-select" aria-label="选择评价的无障碍点位">
      <option value="" disabled>选择无障碍点位</option>
      <optgroup v-for="g in groupedFacilities" :key="g.building.id" :label="g.building.name">
        <option v-for="f in g.items" :key="f.id" :value="f.id">{{ f.name }}</option>
      </optgroup>
    </select>

    <template v-if="canReview && facilityId">
      <div class="review-row" role="group" aria-label="打分">
        <button
          v-for="n in 5"
          :key="n"
          type="button"
          class="review-score"
          :class="{ active: score === n }"
          @click="score = n"
        >
          {{ n }}
        </button>
        <span class="review-score-label">分</span>
      </div>
      <textarea
        v-model="comment"
        class="review-textarea"
        rows="2"
        placeholder="评价（可选），如：坡道平缓、电梯响应快"
      ></textarea>
      <PhotoPicker v-model="photo" />
      <button type="button" class="btn btn-primary btn-sm review-submit" @click="submit">
        提交评价
      </button>
    </template>

    <p v-if="msg" class="review-msg">{{ msg }}</p>

    <div v-if="facilityId" class="review-list">
      <div v-if="!reviews.length" class="review-empty">{{ selectedName }} 暂无评价</div>
      <div v-for="r in reviews" :key="r.id" class="review-item">
        <div class="review-item-head">
          <span class="review-item-score">{{ r.score }} 分</span>
          <span class="review-item-time">{{ formatTime(r.createdAt) }}</span>
        </div>
        <p v-if="r.comment" class="review-item-comment">{{ r.comment }}</p>
        <img v-if="r.photo" :src="r.photo" class="review-item-photo" alt="评价照片" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.review-panel {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px dashed var(--line);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.review-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  font-size: 13.5px;
}

.review-head span {
  color: var(--muted);
  font-size: 12px;
}

.review-select,
.review-textarea {
  width: 100%;
  border: 1.5px solid var(--line);
  border-radius: 10px;
  padding: 7px 10px;
  font-size: 13.5px;
  background: #fffdfb;
  outline: none;
}

.review-textarea {
  resize: vertical;
  min-height: 48px;
  font-family: inherit;
}

.review-row {
  display: flex;
  gap: 6px;
  align-items: center;
}

.review-score {
  width: 34px;
  height: 30px;
  border: 1.5px solid var(--line);
  background: #fffdfb;
  border-radius: 8px;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--muted);
  cursor: pointer;
}

.review-score.active {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
}

.review-score-label {
  font-size: 12.5px;
  color: var(--muted);
}

.review-submit {
  width: 100%;
}

.review-msg {
  font-size: 12.5px;
  color: var(--primary-dark);
  background: var(--primary-soft);
  border-radius: 8px;
  padding: 5px 9px;
}

.review-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.review-empty {
  font-size: 12.5px;
  color: var(--muted);
}

.review-item {
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  background: #fffdfb;
}

.review-item-head {
  display: flex;
  justify-content: space-between;
  font-size: 12.5px;
}

.review-item-score {
  font-weight: 700;
  color: var(--primary-dark);
}

.review-item-time {
  color: var(--muted);
}

.review-item-comment {
  font-size: 13.5px;
  margin: 0;
}

.review-item-photo {
  max-width: 150px;
  border-radius: 8px;
  border: 1px solid var(--line);
}
</style>
