<script setup>
import { computed, ref, watch } from 'vue'
import { buildings, edges } from '../data/seed.js'
import { store, buildingMap } from '../store.js'
import { suggestRoute, edgeLength } from '../lib/route.js'
import CampusMap from './CampusMap.vue'

const emit = defineEmits(['navigate'])

const props = defineProps({
  prefill: { type: Object, default: null },
})

const fromId = ref('dorm')
const toId = ref('lib')

watch(
  () => props.prefill,
  (p) => {
    if (p && p.fromId && p.toId) {
      fromId.value = p.fromId
      toId.value = p.toId
    }
  }
)

const route = computed(() => suggestRoute(fromId.value, toId.value, store.facilities))

const samePlace = computed(() => fromId.value === toId.value)

const steps = computed(() => {
  const r = route.value
  if (!r.reachable || r.edgeIds.length === 0) return []
  return r.edgeIds.map((eid, i) => {
    const e = edges.find((x) => x.id === eid)
    return {
      road: e.name,
      length: edgeLength(e),
      from: buildingMap[r.path[i]].name,
      to: buildingMap[r.path[i + 1]].name,
    }
  })
})

function swap() {
  const t = fromId.value
  fromId.value = toId.value
  toId.value = t
}
</script>

<template>
  <div>
    <h2 class="panel-title">无障碍路线建议</h2>
    <p class="panel-sub">自动避开故障、占用中的无障碍通道；工单状态一变，路线实时更新</p>

    <div class="card controls">
      <div class="field">
        <label>起点</label>
        <select v-model="fromId" class="select">
          <option v-for="b in buildings" :key="b.id" :value="b.id">{{ b.name }}</option>
        </select>
      </div>
      <button class="btn btn-ghost swap" title="交换起终点" @click="swap">⇄</button>
      <div class="field">
        <label>终点</label>
        <select v-model="toId" class="select">
          <option v-for="b in buildings" :key="b.id" :value="b.id">{{ b.name }}</option>
        </select>
      </div>
    </div>

    <div class="body">
      <div class="result card">
        <template v-if="samePlace">
          <p class="muted">起点与终点相同，换一个目的地试试。</p>
        </template>
        <template v-else-if="!route.reachable">
          <div class="no-route">
            当前没有可用的无障碍路线：途经路段的无障碍设施均处于故障或占用状态。
          </div>
          <button class="btn btn-primary" @click="emit('navigate', 'escort')">
            发布陪行求助
          </button>
        </template>
        <template v-else>
          <div class="route-head">
            <span class="route-names">
              {{ route.path.map((id) => buildingMap[id].name).join(' → ') }}
            </span>
            <span class="badge badge-primary">全程约 {{ route.length }} 米</span>
          </div>

          <div v-for="(d, i) in route.detours" :key="i" class="detour">
            常规路线经「{{ d.road }}」，因「{{ d.facility }}」（{{ d.reason }}）已自动绕行
          </div>

          <ol class="steps">
            <li v-for="(s, i) in steps" :key="i">
              <span class="step-road">{{ s.road }}</span>
              <span class="muted">{{ s.from }} → {{ s.to }} · 约 {{ s.length }} 米</span>
            </li>
          </ol>
          <p v-if="!route.detours.length" class="muted ok-tip">
            当前路线全程无障碍设施正常，可直接通行。
          </p>
        </template>
      </div>

      <div class="map-col">
        <CampusMap :route-path="route.reachable ? route.path : null" :interactive="false" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.controls {
  display: flex;
  gap: 14px;
  align-items: flex-end;
  margin-bottom: 16px;
  padding: 16px 20px;
}

.swap {
  flex-shrink: 0;
  font-size: 20px;
  padding: 10px 16px;
}

.body {
  display: flex;
  gap: 18px;
  align-items: flex-start;
}

.result {
  width: 340px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.map-col {
  flex: 1;
  min-width: 0;
}

.route-head {
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: flex-start;
}

.route-names {
  font-family: var(--serif);
  font-size: 20px;
  font-weight: 700;
}

.detour {
  background: var(--warn-soft);
  color: #96690f;
  border-radius: 10px;
  padding: 9px 12px;
  font-size: 14px;
}

.steps {
  margin: 0;
  padding-left: 20px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.steps li {
  font-size: 14.5px;
  display: flex;
  flex-direction: column;
}

.step-road {
  font-weight: 700;
}

.ok-tip {
  font-size: 13.5px;
}

.no-route {
  color: var(--fault);
  background: var(--fault-soft);
  border-radius: 10px;
  padding: 10px 12px;
  font-size: 14.5px;
}

@media (max-width: 860px) {
  .body {
    flex-direction: column;
  }
  .result {
    width: 100%;
  }
  .map-col {
    width: 100%;
  }
}
</style>
