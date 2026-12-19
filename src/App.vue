<script setup>
import { ref } from 'vue'
import AgentPanel from './components/AgentPanel.vue'
import CampusMap from './components/CampusMap.vue'
import TicketPanel from './components/TicketPanel.vue'
import RoutePanel from './components/RoutePanel.vue'
import EscortPanel from './components/EscortPanel.vue'
import { resetDemo } from './store.js'

const tab = ref('agent')
const prefill = ref(null)
const routePrefill = ref(null)

const tabs = [
  { id: 'agent', label: '语音助手' },
  { id: 'map', label: '无障碍地图' },
  { id: 'tickets', label: '报障工单' },
  { id: 'route', label: '路线建议' },
  { id: 'escort', label: '志愿者陪行' },
]

function go(id, opts) {
  if (id === 'route' && opts) routePrefill.value = { ...opts, ts: Date.now() }
  tab.value = id
}

function goTicket(facilityId) {
  prefill.value = { facilityId: facilityId || null, ts: Date.now() }
  tab.value = 'tickets'
}

function onReset() {
  if (confirm('重置为初始演示数据？')) {
    resetDemo()
    prefill.value = null
  }
}
</script>

<template>
  <header class="app-header">
    <div class="header-inner">
      <div class="brand">
        <div class="brand-mark">无碍</div>
        <div>
          <div class="brand-title">无碍校园</div>
          <div class="brand-sub">校园无障碍服务 · 报障 · 出行 · 帮扶</div>
        </div>
      </div>
      <nav class="tabs">
        <button
          v-for="t in tabs"
          :key="t.id"
          class="tab"
          :class="{ active: tab === t.id }"
          @click="go(t.id)"
        >
          {{ t.label }}
        </button>
      </nav>
      <button class="btn btn-ghost btn-sm" @click="onReset">重置演示</button>
    </div>
  </header>

  <main class="container">
    <AgentPanel v-show="tab === 'agent'" @navigate="go" />
    <template v-if="tab === 'map'">
      <h2 class="panel-title">校园无障碍地图</h2>
      <p class="panel-sub">设施点位实时状态；点击点位查看详情并可直接报告问题</p>
      <CampusMap @report="goTicket" />
    </template>
    <TicketPanel v-show="tab === 'tickets'" :prefill="prefill" />
    <RoutePanel v-show="tab === 'route'" :prefill="routePrefill" @navigate="go" />
    <EscortPanel v-show="tab === 'escort'" />
  </main>
</template>
