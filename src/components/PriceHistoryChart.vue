<script setup>
// กราฟเส้นเทียบราคายางหลายชนิด (SVG ล้วน): แกน X = ช่วงเวลา (วัน/สัปดาห์/เดือน/ไตรมาส/ฤดู/ปี) · แถบสีพื้น = ฤดู · ช่วงที่ไม่มีข้อมูลเส้นจะขาด (ไม่ลากเป็น 0)
//   แตะ/เอาเมาส์ชี้เพื่อดูค่า · เส้นแต่ละชนิดเปิด/ปิดได้ที่พาเรนต์ผ่าน visible
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { formatNumber } from '@/utils/format'
import { formatThaiDate } from '@/utils/dates'

const props = defineProps({
  buckets: { type: Array, required: true },
  series: { type: Array, required: true }, // [{ id: 'shop', label, color, dash? }]
  visible: { type: Object, required: true },
  group: { type: String, default: 'day' },
})
const root = ref(null)
const width = ref(680)
const active = ref(-1)
let ro
onMounted(() => { ro = new ResizeObserver(([e]) => { width.value = Math.max(300, Math.floor(e.contentRect.width)) }); ro.observe(root.value) })
onBeforeUnmount(() => ro?.disconnect())

const H = 280, M = { l: 46, r: 12, t: 12, b: 34 }
const SEASON_FILL = { SUMMER: '#fef3c7', RAINY: '#dbeafe', WINTER: '#e0f2fe' }
const SEASON_NAME = { SUMMER: 'ร้อน', RAINY: 'ฝน', WINTER: 'หนาว' }
const shown = computed(() => props.series.filter((s) => props.visible[s.id]))
const vals = (b, id) => b.stats[id]
const domain = computed(() => {
  const v = []
  for (const b of props.buckets) for (const s of shown.value) { const st = vals(b, s.id); if (st) v.push(st.min, st.max) }
  if (!v.length) return { lo: 0, hi: 1 }
  let lo = Math.min(...v), hi = Math.max(...v)
  const pad = Math.max((hi - lo) * 0.12, 0.5)
  lo = Math.floor((lo - pad) * 2) / 2; hi = Math.ceil((hi + pad) * 2) / 2
  return { lo, hi }
})
const iw = computed(() => width.value - M.l - M.r), ih = H - M.t - M.b
const x = (i) => M.l + (props.buckets.length <= 1 ? iw.value / 2 : (i / (props.buckets.length - 1)) * iw.value)
const y = (v) => M.t + ih - ((v - domain.value.lo) / (domain.value.hi - domain.value.lo)) * ih
const ticks = computed(() => { const { lo, hi } = domain.value; const n = 5; return Array.from({ length: n + 1 }, (_, i) => lo + ((hi - lo) * i) / n) })
const step = computed(() => (props.buckets.length <= 1 ? iw.value : iw.value / (props.buckets.length - 1)))

const path = (id) => {
  let d = '', pen = false
  props.buckets.forEach((b, i) => { const st = vals(b, id); if (!st) { pen = false; return } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(st.avg).toFixed(1)}`; pen = true })
  return d
}
const bands = computed(() => {
  const out = []
  props.buckets.forEach((b, i) => {
    const last = out[out.length - 1]
    if (last && last.season === b.season) last.to = i; else out.push({ season: b.season, from: i, to: i, label: b.seasonLabel })
  })
  return out.map((s) => ({ ...s, x0: Math.max(M.l, x(s.from) - step.value / 2), x1: Math.min(M.l + iw.value, x(s.to) + step.value / 2) }))
})
const label = (b) => {
  if (props.group === 'day') return formatThaiDate(b.key).replace(/ \d{4}$/, '')
  if (props.group === 'week') return formatThaiDate(b.start).replace(/ \d{4}$/, '')
  if (props.group === 'month') return formatThaiDate(`${b.key}-01`).replace(/^\d+ /, '')
  if (props.group === 'year') return String(Number(b.key) + 543)
  return b.key
}
const xLabels = computed(() => {
  const n = props.buckets.length, every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw.value / 74))))
  return props.buckets.map((b, i) => ({ i, t: label(b) })).filter((l) => l.i % every === 0 || l.i === n - 1)
})
function onMove(e) {
  const r = root.value.getBoundingClientRect()
  const px = (e.touches ? e.touches[0].clientX : e.clientX) - r.left
  const i = Math.round(((px - M.l) / iw.value) * (props.buckets.length - 1))
  active.value = props.buckets.length ? Math.min(props.buckets.length - 1, Math.max(0, i)) : -1
}
const tip = computed(() => {
  const b = props.buckets[active.value]
  if (!b) return null
  const left = x(active.value)
  return { b, left: Math.min(Math.max(left, 110), width.value - 110) }
})
const fmt = (v) => (v == null ? '–' : formatNumber(v))
const range = (b) => (props.group === 'day' ? formatThaiDate(b.key) : `${formatThaiDate(b.start)} – ${formatThaiDate(b.end)}`)
</script>

<template>
  <div ref="root" class="phc" @mousemove="onMove" @touchmove.passive="onMove" @mouseleave="active = -1">
    <svg :width="width" :height="H" role="img" aria-label="กราฟเทียบราคายาง">
      <g v-for="(s, i) in bands" :key="i">
        <rect :x="s.x0" :y="M.t" :width="Math.max(0, s.x1 - s.x0)" :height="ih" :fill="SEASON_FILL[s.season]" opacity=".55" />
        <text v-if="s.x1 - s.x0 > 44" :x="(s.x0 + s.x1) / 2" :y="M.t + 11" text-anchor="middle" class="phc__band">{{ SEASON_NAME[s.season] }}</text>
      </g>
      <g v-for="t in ticks" :key="t">
        <line :x1="M.l" :x2="M.l + iw" :y1="y(t)" :y2="y(t)" stroke="#e2e8f0" stroke-width="1" />
        <text :x="M.l - 6" :y="y(t) + 4" text-anchor="end" class="phc__ax">{{ formatNumber(t) }}</text>
      </g>
      <text v-for="l in xLabels" :key="l.i" :x="x(l.i)" :y="H - 12" text-anchor="middle" class="phc__ax">{{ l.t }}</text>
      <template v-for="s in shown" :key="s.id">
        <path :d="path(s.id)" fill="none" :stroke="s.color" stroke-width="2" :stroke-dasharray="s.dash || ''" stroke-linejoin="round" stroke-linecap="round" />
        <template v-if="buckets.length <= 60">
          <circle v-for="(b, i) in buckets" :key="`${s.id}${i}`" v-show="b.stats[s.id]" :cx="x(i)" :cy="b.stats[s.id] ? y(b.stats[s.id].avg) : 0" r="2.6" :fill="s.color" />
        </template>
      </template>
      <line v-if="tip" :x1="x(active)" :x2="x(active)" :y1="M.t" :y2="M.t + ih" stroke="#64748b" stroke-dasharray="3 3" />
    </svg>
    <div v-if="tip" class="phc__tip" :style="{ left: `${tip.left}px` }">
      <b>{{ range(tip.b) }}</b>
      <small>{{ tip.b.quarter }} · ฤดู{{ SEASON_NAME[tip.b.season] }}</small>
      <div v-for="s in shown" :key="s.id" class="phc__row"><i :style="{ background: s.color }" />{{ s.label }}<b>{{ tip.b.stats[s.id] ? fmt(tip.b.stats[s.id].avg) : '–' }}</b><small v-if="tip.b.stats[s.id] && tip.b.stats[s.id].n > 1">{{ fmt(tip.b.stats[s.id].min) }}–{{ fmt(tip.b.stats[s.id].max) }}</small></div>
    </div>
  </div>
</template>

<style scoped>
.phc { position: relative; width: 100%; touch-action: pan-y; } .phc svg { display: block; }
.phc__ax { font-size: 10.5px; fill: #64748b; font-variant-numeric: tabular-nums; } .phc__band { font-size: 10px; fill: #475569; font-weight: 700; }
.phc__tip { position: absolute; top: 6px; transform: translateX(-50%); pointer-events: none; min-width: 190px; padding: 8px 10px; border-radius: 10px; background: #fff; border: 1px solid var(--slate-200); box-shadow: 0 6px 18px rgba(15, 23, 42, .14); font-size: 12px; display: flex; flex-direction: column; gap: 3px; z-index: 2; }
.phc__tip > small { color: var(--slate-500); font-size: 10.5px; } .phc__row { display: flex; align-items: center; gap: 6px; } .phc__row i { width: 9px; height: 9px; border-radius: 3px; flex: none; } .phc__row b { margin-left: auto; font-variant-numeric: tabular-nums; } .phc__row small { color: var(--slate-400); font-size: 10px; }
</style>
