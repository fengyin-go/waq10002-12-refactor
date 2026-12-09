<template>
  <div class="app-shell">
    <aside class="app-side">
      <h1 class="app-title">管线巡检台</h1>
      <nav class="nav-list">
        <a
          v-for="item in navItems"
          :key="item.path"
          :href="item.path"
          class="nav-item"
          :class="{ active: currentPath === item.path }"
          @click="onNavClick($event, item.path)"
        >
          {{ item.label }}
        </a>
      </nav>
    </aside>
    <main class="app-main">
      <header class="app-head">
        <span class="head-desc">巡检班组沿管线路线记录隐患点，按区段核对巡检完成状态。</span>
      </header>
      <component :is="currentView" :key="currentPath" v-bind="currentProps" />
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import { MODULE_BY_KEY } from '@/data/modules'
import Overview from '@/views/Overview.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'

const navItems = [{ label: "运营概览", path: "/" }, { label: "管线区段", path: "/segment" }, { label: "巡检路线", path: "/patrol" }, { label: "隐患记录", path: "/finding" }, { label: "泄漏检测", path: "/leak" }, { label: "压力记录", path: "/pressure" }, { label: "腐蚀评估", path: "/corrosion" }, { label: "维修登记", path: "/repair" }, { label: "阴极保护", path: "/cathodic" }, { label: "阀门台账", path: "/valve" }, { label: "标志桩", path: "/marker" }, { label: "穿越记录", path: "/crossing" }, { label: "廊道巡查", path: "/rightofway" }, { label: "涂层检测", path: "/coating" }, { label: "清管记录", path: "/pigging" }, { label: "应急演练", path: "/drill" }, { label: "作业许可", path: "/permit" }, { label: "承包商日志", path: "/contractor" }, { label: "班组交接", path: "/turnover" }]

// 轻量路由：地址栏路径即模块 key，前进后退与直达链接行为和原来一致。
const currentPath = ref(window.location.pathname)
const moduleKey = computed(() => {
  const key = currentPath.value.replace(/^\/+/, '')
  return MODULE_BY_KEY.has(key) ? key : null
})
const currentView = computed(() => (moduleKey.value ? WorkbenchView : Overview))
const currentProps = computed(() => (moduleKey.value ? { moduleKey: moduleKey.value } : {}))

function navigate(path: string) {
  window.history.pushState({}, '', path)
  currentPath.value = path
}

function onNavClick(event: MouseEvent, path: string) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
  event.preventDefault()
  navigate(path)
}

function onPopState() {
  currentPath.value = window.location.pathname
}

onMounted(() => window.addEventListener('popstate', onPopState))
onBeforeUnmount(() => window.removeEventListener('popstate', onPopState))
</script>
