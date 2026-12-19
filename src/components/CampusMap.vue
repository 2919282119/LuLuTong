<script setup>
import { computed, ref } from 'vue'
import {
  buildings,
  edges,
  landmarks,
  facilityTypes,
  facilityStatusLabel,
  ticketStatusLabel,
} from '../data/seed.js'
import { blockedFacilities, buildingCenter } from '../lib/route.js'
import { store, facilityById, buildingMap } from '../store.js'

const props = defineProps({
  routePath: { type: Array, default: null },
  interactive: { type: Boolean, default: true },
})
const emit = defineEmits(['report'])

const GLYPH = { ramp: '坡', elevator: '梯', restroom: '卫', lowWindow: '窗' }
const STATUS_COLOR = { ok: '#4e9a6b', fault: '#c94f3d', occupied: '#c98f1e' }
const ticketBadge = { pending: 'badge-fault', repairing: 'badge-warn', done: 'badge-ok' }

const selectedId = ref(null)

// 管理员新录入的点位没有地图坐标（无 x/y），不在地图上标注
const markerFacilities = computed(() =>
  store.facilities.filter((f) => typeof f.x === 'number' && typeof f.y === 'number')
)

const edgeLines = computed(() =>
  edges.map((e) => {
    const a = buildingCenter(e.from)
    const b = buildingCenter(e.to)
    return {
      id: e.id,
      name: e.name,
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      mx: (a.x + b.x) / 2,
      my: (a.y + b.y) / 2,
      blocked: blockedFacilities(e, store.facilities),
    }
  })
)

const routePoints = computed(() => {
  if (!props.routePath || props.routePath.length < 2) return ''
  return props.routePath
    .map((id) => {
      const c = buildingCenter(id)
      return c.x + ',' + c.y
    })
    .join(' ')
})

const routeStart = computed(() =>
  props.routePath && props.routePath.length >= 2 ? buildingCenter(props.routePath[0]) : null
)
const routeEnd = computed(() =>
  props.routePath && props.routePath.length >= 2
    ? buildingCenter(props.routePath[props.routePath.length - 1])
    : null
)

const selected = computed(() => {
  if (!selectedId.value) return null
  const f = facilityById(selectedId.value)
  if (!f) return null
  return {
    f,
    buildingName: buildingMap[f.buildingId]?.name || '',
    typeLabel: facilityTypes[f.type] || '',
    statusLabel: facilityStatusLabel[f.status],
    tickets: store.tickets.filter((t) => t.facilityId === f.id),
  }
})

function pick(f) {
  if (!props.interactive) return
  selectedId.value = selectedId.value === f.id ? null : f.id
}

function report() {
  if (selected.value) emit('report', selected.value.f.id)
}
</script>

<template>
  <div class="map-layout">
    <div class="map-box">
      <svg viewBox="0 0 800 500" role="img" aria-label="校园无障碍地图">
        <rect x="0" y="0" width="800" height="500" rx="26" fill="#f3ebde" />
        <circle cx="70" cy="90" r="30" fill="#e7eeda" />
        <circle cx="735" cy="450" r="36" fill="#e7eeda" />
        <g v-for="l in landmarks" :key="l.name">
          <template v-if="l.type === 'lake'">
            <ellipse :cx="l.x" :cy="l.y" rx="26" ry="11" fill="#d8e6e2" stroke="#c3d6d1" />
            <text :x="l.x" :y="l.y + 4" text-anchor="middle" class="landmark lake">{{ l.name }}</text>
          </template>
          <template v-else>
            <text :x="l.x" :y="l.y" text-anchor="middle" class="landmark gate">{{ l.name }}</text>
          </template>
        </g>

        <g v-for="e in edgeLines" :key="e.id">
          <line
            :x1="e.x1"
            :y1="e.y1"
            :x2="e.x2"
            :y2="e.y2"
            stroke="#e6d8c4"
            stroke-width="16"
            stroke-linecap="round"
          />
          <template v-if="e.blocked.length">
            <line
              :x1="e.x1"
              :y1="e.y1"
              :x2="e.x2"
              :y2="e.y2"
              stroke="#c94f3d"
              stroke-width="5"
              stroke-dasharray="10 9"
              stroke-linecap="round"
            />
            <rect
              :x="e.mx - 22"
              :y="e.my - 11"
              width="44"
              height="22"
              rx="11"
              fill="#fff"
              stroke="#c94f3d"
              stroke-width="1.5"
            />
            <text :x="e.mx" :y="e.my + 4" text-anchor="middle" class="road-tag">阻断</text>
          </template>
        </g>

        <g v-if="routePoints">
          <polyline
            :points="routePoints"
            fill="none"
            stroke="#c96f4a"
            stroke-width="9"
            stroke-linecap="round"
            stroke-linejoin="round"
            opacity="0.85"
          />
          <circle
            v-if="routeStart"
            :cx="routeStart.x"
            :cy="routeStart.y"
            r="11"
            fill="#fff"
            stroke="#c96f4a"
            stroke-width="5"
          />
          <circle
            v-if="routeEnd"
            :cx="routeEnd.x"
            :cy="routeEnd.y"
            r="11"
            fill="#c96f4a"
            stroke="#fff"
            stroke-width="4"
          />
        </g>

        <g v-for="b in buildings" :key="b.id">
          <rect
            :x="b.x"
            :y="b.y"
            :width="b.w"
            :height="b.h"
            rx="18"
            fill="#fffdf8"
            stroke="#e2d3c0"
            stroke-width="1.5"
          />
          <text :x="b.x + b.w / 2" :y="b.y + b.h - 10" text-anchor="middle" class="b-name">
            {{ b.name }}
          </text>
        </g>

        <g
          v-for="f in markerFacilities"
          :key="f.id"
          class="marker"
          :class="{ clickable: interactive }"
          @click="pick(f)"
        >
          <circle
            v-if="selectedId === f.id"
            :cx="f.x"
            :cy="f.y"
            r="21"
            fill="none"
            stroke="#3b2f26"
            stroke-width="2"
            stroke-dasharray="4 4"
          />
          <circle :cx="f.x" :cy="f.y" r="15" :fill="STATUS_COLOR[f.status]" stroke="#fff" stroke-width="3" />
          <text :x="f.x" :y="f.y + 5" text-anchor="middle" class="glyph">{{ GLYPH[f.type] }}</text>
          <title>{{ f.name }} · {{ facilityStatusLabel[f.status] }}</title>
        </g>
      </svg>

      <div class="legend">
        <span class="lg"><i style="background: #4e9a6b"></i>正常</span>
        <span class="lg"><i style="background: #c94f3d"></i>故障</span>
        <span class="lg"><i style="background: #c98f1e"></i>占用/维护</span>
        <span class="lg"><i class="dash"></i>阻断路段</span>
        <span class="lg"><i style="background: #c96f4a"></i>推荐路线</span>
      </div>
    </div>

    <aside v-if="interactive" class="side card">
      <template v-if="selected">
        <div class="row" style="justify-content: space-between">
          <span
            class="badge"
            :class="{
              'badge-ok': selected.f.status === 'ok',
              'badge-fault': selected.f.status === 'fault',
              'badge-warn': selected.f.status === 'occupied',
            }"
          >
            {{ selected.statusLabel }}
          </span>
          <button class="btn btn-ghost btn-sm" @click="selectedId = null">关闭</button>
        </div>
        <h3 class="side-name">{{ selected.f.name }}</h3>
        <div class="muted">{{ selected.buildingName }} · {{ selected.typeLabel }}</div>
        <div v-if="selected.f.note" class="side-note">{{ selected.f.note }}</div>
        <div class="side-tickets">
          <div class="side-label">关联工单</div>
          <div v-if="!selected.tickets.length" class="muted" style="font-size: 14px">
            暂无报障记录
          </div>
          <div
            v-for="t in selected.tickets"
            :key="t.id"
            class="row"
            style="justify-content: space-between"
          >
            <span>{{ t.id }}</span>
            <span class="badge" :class="ticketBadge[t.status]">{{ ticketStatusLabel[t.status] }}</span>
          </div>
        </div>
        <button class="btn btn-primary" style="width: 100%" @click="report">报告这里的问题</button>
      </template>
      <template v-else>
        <h3 class="side-name">设施详情</h3>
        <p class="muted" style="font-size: 14px">
          点击地图上的设施点位查看详情与关联工单，并可直接报告问题。
        </p>
      </template>
    </aside>
  </div>
</template>

<style scoped>
.map-layout {
  display: flex;
  gap: 18px;
  align-items: flex-start;
}

.map-box {
  flex: 1;
  min-width: 0;
}

svg {
  width: 100%;
  height: auto;
  display: block;
}

.b-name {
  font-family: var(--serif);
  font-size: 15px;
  font-weight: 700;
  fill: #3b2f26;
}

.glyph {
  fill: #fff;
  font-size: 14px;
  font-weight: 700;
  pointer-events: none;
}

.road-tag {
  fill: #c94f3d;
  font-size: 12px;
  font-weight: 700;
}

.landmark {
  font-size: 12px;
  fill: #8a978e;
  pointer-events: none;
}

.landmark.lake {
  fill: #5d7f77;
}

.landmark.gate {
  fill: #8c7b6b;
  font-weight: 600;
}

.marker.clickable {
  cursor: pointer;
}

.legend {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
  margin-top: 10px;
  color: var(--muted);
  font-size: 13.5px;
}

.lg {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.lg i {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  display: inline-block;
}

.lg i.dash {
  background: repeating-linear-gradient(90deg, #c94f3d 0 4px, transparent 4px 7px);
  height: 3px;
  border-radius: 0;
  width: 18px;
}

.side {
  width: 264px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.side-name {
  font-size: 19px;
}

.side-note {
  background: var(--warn-soft);
  color: #96690f;
  border-radius: 10px;
  padding: 8px 12px;
  font-size: 14px;
}

.side-tickets {
  border-top: 1px solid var(--line);
  padding-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.side-label {
  font-size: 13px;
  font-weight: 700;
  color: var(--muted);
}

@media (max-width: 760px) {
  .map-layout {
    flex-direction: column;
  }
  .side {
    width: 100%;
  }
}
</style>
