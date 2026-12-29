<script setup>
// กราฟเทียบ "ช่วงราคาที่ควรซื้อ" (แถบเขียว ต่ำสุด–สูงสุดรายวัน) กับ "ราคาที่ซื้อจริง" (เส้นน้ำเงิน) — SVG ล้วน
//  จุดสี: แดง = ซื้อสูงกว่าช่วง · เขียว = อยู่ในช่วง · ฟ้า = ต่ำกว่าช่วง · วันที่ไม่มีข้อมูลเป็นช่องว่าง (เส้นขาด) ไม่ลากเป็น 0
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { formatThaiDate } from '@/utils/dates'
import { rangeText, weekdayName } from '@/utils/targetPrice'
import { formatNumber } from '@/utils/format'

const props = defineProps({ rows: { type: Array, required: true } }) // [{ date, low, high, skipped, actual, kg, bills, status, weekday }]

const root = ref(null)
const width = ref(640)
const active = ref(-1)
let ro
onMounted(() => {
  ro = new ResizeObserver(([e]) => { width.value = Math.max(280, Math.floor(e.contentRect.width)) })
  ro.observe(root.value)
})
onBeforeUnmount(() => ro?.disconnect())

const COLOR = { above: '#dc2626', within: '#16a34a', below: '#0284c7' }
const height = computed(() => (width.value < 480 ? 240 : 300))
const m = { top: 14, right: 14, bottom: 30, left: 46 }
const innerW = computed(() => width.value - m.left - m.right)
const innerH = computed(() => height.value - m.top - m.bottom)
const n = computed(() => props.rows.length)
const step = computed(() => innerW.value / Math.max(n.value - 1, 1))
const xOf = (i) => (n.value === 1 ? m.left + innerW.value / 2 : m.left + step.value * i)

const vals = computed(() => props.rows.flatMap((r) => [r.low, r.high, r.actual].filter((v) => v != null)))
const lo = computed(() => (vals.value.length ? Math.min(...vals.value) : 0))
const hi = computed(() => (vals.value.length ? Math.max(...vals.value) : 1))
const yMin = computed(() => Math.floor(Math.max(0, lo.value - (hi.value - lo.value || 1) * 0.15)))
const yMax = computed(() => Math.ceil(hi.value + (hi.value - lo.value || 1) * 0.15))
const yOf = (v) => m.top + innerH.value * (1 - (v - yMin.value) / (yMax.value - yMin.value || 1))
const ticks = computed(() => [0, 1, 2, 3, 4].map((i) => yMin.value + ((yMax.value - yMin.value) * i) / 4))
const labelEvery = computed(() => Math.max(1, Math.ceil(64 / Math.max(step.value, 1))))

// แบ่งเป็นช่วงต่อเนื่อง (วันที่ไม่มีค่า = ตัดเส้น)
function runs(pick) {
  const out = []; let cur = []
  props.rows.forEach((r, i) => {
    const v = pick(r)
    if (v == null) { if (cur.length) out.push(cur); cur = []; return }
    cur.push([xOf(i), v])
  })
  if (cur.length) out.push(cur)
  return out
}
const bandPaths = computed(() => {
  const out = []; let cur = []
  const flush = () => {
    if (!cur.length) return
    const up = cur.map(([x, r]) => `${x.toFixed(1)},${yOf(r.high).toFixed(1)}`)
    const down = [...cur].reverse().map(([x, r]) => `${x.toFixed(1)},${yOf(r.low).toFixed(1)}`)
    // วันเดียวโดด ๆ วาดเป็นแท่งแคบ ๆ
    if (cur.length === 1) { const [x, r] = cur[0]; const w = Math.max(3, step.value * 0.5); out.push(`M${(x - w / 2).toFixed(1)},${yOf(r.high).toFixed(1)} L${(x + w / 2).toFixed(1)},${yOf(r.high).toFixed(1)} L${(x + w / 2).toFixed(1)},${yOf(r.low).toFixed(1)} L${(x - w / 2).toFixed(1)},${yOf(r.low).toFixed(1)} Z`) }
    else out.push(`M${up.join(' L')} L${down.join(' L')} Z`)
    cur = []
  }
  props.rows.forEach((r, i) => { if (r.low == null) flush(); else cur.push([xOf(i), r]) })
  flush()
  return out
})
const line = (run) => run.map(([x, v], k) => `${k ? 'L' : 'M'}${x.toFixed(1)},${yOf(v).toFixed(1)}`).join(' ')
const actualRuns = computed(() => runs((r) => r.actual))
const dots = computed(() => props.rows.map((r, i) => (r.actual == null ? null : { i, x: xOf(i), y: yOf(r.actual), c: COLOR[r.status] ?? '#2563eb' })).filter(Boolean))

const dayLabel = (d) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`
function onMove(e) {
  const box = root.value.getBoundingClientRect()
  const i = Math.round((e.clientX - box.left - m.left) / (step.value || 1))
  active.value = i >= 0 && i < n.value ? i : -1
}
const tip = computed(() => {
  const r = props.rows[active.value]
  if (!r) return null
  const st = r.status === 'above' ? 'ซื้อสูงกว่าช่วงที่ควรซื้อ' : r.status === 'below' ? 'ซื้อต่ำกว่าช่วงที่ควรซื้อ' : r.status === 'within' ? 'อยู่ในช่วงที่ควรซื้อ' : ''
  return {
    x: xOf(active.value), title: `${weekdayName(r.date, true)} ${formatThaiDate(r.date)}`,
    target: r.skipped ? 'ไม่ต้องจด (ร้านหยุด)' : r.low != null ? `${rangeText(r.low, r.high)} บาท/กก.` : r.weekday ? 'ยังไม่ได้จด' : 'ไม่ได้จด (เสาร์/อาทิตย์)',
    actual: r.actual != null ? `${formatNumber(r.actual)} บาท/กก. (${formatNumber(r.kg)} กก.)` : 'ไม่มีการรับซื้อ', st,
  }
})
</script>

<template>
  <div ref="root" class="tpc" @pointermove="onMove" @pointerleave="active = -1">
    <svg :width="width" :height="height" role="img" aria-label="กราฟเทียบราคาที่ควรซื้อกับราคาที่ซื้อจริงรายวัน">
      <g class="grid">
        <template v-for="t in ticks" :key="t">
          <line :x1="m.left" :x2="width - m.right" :y1="yOf(t)" :y2="yOf(t)" />
          <text :x="m.left - 6" :y="yOf(t) + 4" text-anchor="end">{{ formatNumber(t) }}</text>
        </template>
      </g>
      <path v-for="(d, k) in bandPaths" :key="`b${k}`" :d="d" class="band" />
      <path v-for="(r, k) in actualRuns" :key="`a${k}`" :d="line(r)" class="act" />
      <circle v-for="d in dots" :key="d.i" :cx="d.x" :cy="d.y" r="3.4" :fill="d.c" stroke="#fff" stroke-width="1" />
      <g class="xl">
        <template v-for="(r, i) in rows" :key="r.date">
          <text v-if="i % labelEvery === 0" :x="xOf(i)" :y="height - 10" text-anchor="middle">{{ dayLabel(r.date) }}</text>
        </template>
      </g>
      <line v-if="tip" :x1="tip.x" :x2="tip.x" :y1="m.top" :y2="height - m.bottom" class="cursor" />
    </svg>
    <div v-if="tip" class="tip" :style="{ left: `${Math.min(Math.max(tip.x, 90), width - 90)}px` }" role="status">
      <b>{{ tip.title }}</b>
      <span>ควรซื้อ: {{ tip.target }}</span>
      <span>ซื้อจริง: {{ tip.actual }}</span>
      <em v-if="tip.st">{{ tip.st }}</em>
    </div>
  </div>
</template>

<style scoped>
.tpc { position: relative; width: 100%; }
svg { display: block; }
.grid line { stroke: var(--slate-100); } .grid text, .xl text { font-size: 10.5px; fill: var(--slate-500); }
.band { fill: rgba(34, 197, 94, .22); stroke: #16a34a; stroke-width: 1; stroke-dasharray: 3 3; }
.act { fill: none; stroke: #2563eb; stroke-width: 2; stroke-linejoin: round; }
.cursor { stroke: var(--slate-300); stroke-dasharray: 3 3; }
.tip { position: absolute; top: 6px; transform: translateX(-50%); display: flex; flex-direction: column; gap: 2px; padding: 8px 10px; border-radius: 10px; background: var(--slate-900); color: #fff; font-size: 12px; pointer-events: none; white-space: nowrap; box-shadow: var(--shadow-panel); }
.tip em { font-style: normal; color: #fcd34d; font-weight: 700; }
</style>
