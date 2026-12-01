<script setup>
// ความแม่นของโมเดล DRC + ค่าที่โมเดลปรับตัวเองด้วย cross-validation (ย้อนเวลา) — ข้อมูลจาก customer-stats ตอบ tuning
import { computed } from 'vue'
import { formatNumber } from '@/utils/format'

const props = defineProps({ tuning: { type: Object, default: null } })
const t = computed(() => props.tuning)
// ใช้ผล "ตรวจนอกกอง" ถ้ามี (ซื่อตรงที่สุด) ไม่งั้นใช้ผล cross-validation
const board = computed(() => (t.value?.validation ?? t.value?.cv ?? null))
const boardLabel = computed(() => (t.value?.validation ? `ตรวจนอกกอง ${t.value.validation.folds} ล็อตล่าสุดที่ไม่เคยใช้ปรับค่า` : `cross-validation ${t.value?.folds ?? 0} ล็อตล่าสุด`))
const rows = computed(() => {
  const b = board.value
  if (!b) return []
  return [
    { k: 'tuned', label: 'โมเดลนี้ (ปรับค่าเอง)', ...b.tuned, strong: true },
    { k: 'defaults', label: 'โมเดลค่าตั้งต้น (ไม่ปรับ)', ...b.defaults },
    { k: 'simple', label: 'ถัวเฉลี่ยตรง ๆ รายลูกค้า', ...b.simple },
    { k: 'shop', label: 'ใช้ค่าเฉลี่ยร้านทุกคน', ...b.shop },
  ]
})
const f = (v) => (Number.isFinite(v) ? formatNumber(v) : '–')
const changed = (a, b) => a !== b
const holdTxt = computed(() => {
  const h = t.value?.hold
  if (!h?.tested) return 'ยังไม่ได้ทดสอบ'
  return h.used ? `ช่วยจริง (ลดความคลาดเคลื่อนได้ ${formatNumber(h.gainPct ?? 0)}%) — ใส่ในโมเดลแล้ว` : 'ไม่ช่วยอย่างมีนัยสำคัญ — ไม่ใส่ในโมเดล'
})
</script>

<template>
  <details v-if="t" class="card ma">
    <summary>ความแม่นของโมเดล · ปรับค่าตัวเอง (cross-validation)
      <span v-if="t.pending" class="chip chip--wait">กำลังคำนวณใหม่…</span>
      <span v-else-if="t.status === 'tuned'" class="chip chip--ok">ปรับแล้ว</span>
      <span v-else class="chip">ข้อมูลน้อย ใช้ค่าตั้งต้น</span>
    </summary>

    <p v-if="t.status === 'too_few'" class="ma__p">มีล็อตที่ใช้ได้ {{ t.lotCount }} ล็อต — ต้องมีอย่างน้อย {{ t.minLots }} ล็อตจึงจะปรับค่าเองได้อย่างน่าเชื่อถือ ตอนนี้ใช้ค่าตั้งต้น (ครึ่งชีวิต {{ t.options.halfLifeDays }} วัน · หด {{ t.options.priorKg }} กก.)</p>
    <p v-else-if="t.status === 'pending'" class="ma__p">กำลังปรับค่าครั้งแรก — ระหว่างนี้ใช้ค่าตั้งต้น</p>

    <template v-if="t.status === 'tuned'">
      <p class="ma__p">ระบบลองทำนายล็อตล่าสุดทีละล็อต โดยฝึกจากเฉพาะล็อตก่อนหน้า (ไม่แอบดูอนาคต) แล้วเทียบกับค่าที่โรงงานวัดจริง จากนั้นเลือกค่าที่ทำนายแม่นที่สุด — เมื่อมีบิลโรงงานใหม่ ระบบคำนวณซ้ำให้เอง</p>
      <table class="ma__tb">
        <thead><tr><th>ค่าที่โมเดลใช้</th><th>ที่ปรับได้</th><th>ค่าตั้งต้น</th></tr></thead>
        <tbody>
          <tr><td>ครึ่งชีวิตของข้อมูล (วัน)</td><td :class="{ ch: changed(t.options.halfLifeDays, t.defaults.halfLifeDays) }">{{ t.options.halfLifeDays }}</td><td>{{ t.defaults.halfLifeDays }}</td></tr>
          <tr><td>น้ำหนักหดลูกค้าเข้าหาค่าเฉลี่ยร้าน (กก.)</td><td :class="{ ch: changed(t.options.priorKg, t.defaults.priorKg) }">{{ t.options.priorKg }}</td><td>{{ t.defaults.priorKg }}</td></tr>
          <tr><td>น้ำหนักหดผลลักษณะยาง</td><td :class="{ ch: changed(t.options.priorKgEffect, t.defaults.priorKgEffect) }">{{ t.options.priorKgEffect }}</td><td>{{ t.defaults.priorKgEffect }}</td></tr>
          <tr><td>ชั่วโมงตั้งแต่ซื้อถึงบิลโรงงาน</td><td colspan="2">{{ holdTxt }}<template v-if="t.holdEffect"> · ทุก +6 ชม. DRC {{ t.holdEffect.pctPer6h > 0 ? '+' : '' }}{{ formatNumber(t.holdEffect.pctPer6h) }} จุด %</template></td></tr>
        </tbody>
      </table>

      <p v-if="board" class="ma__h">ความคลาดเคลื่อนในการทำนายล็อตใหม่ (จุด %, ยิ่งต่ำยิ่งแม่น) — {{ boardLabel }}</p>
      <table v-if="board" class="ma__tb">
        <thead><tr><th>วิธี</th><th class="r">คลาดเคลื่อนเฉลี่ย (RMSE)</th><th class="r">คลาดเฉลี่ยสัมบูรณ์ (MAE)</th></tr></thead>
        <tbody><tr v-for="r in rows" :key="r.k" :class="{ strong: r.strong }"><td>{{ r.label }}</td><td class="r">{{ f(r.rmsePct) }}</td><td class="r">{{ f(r.maePct) }}</td></tr></tbody>
      </table>
      <p class="ma__n">ใช้ {{ t.lotCount }} ล็อต · ลอง {{ t.searched }} ชุดค่า · คำนวณ {{ formatNumber(t.ms / 1000) }} วินาที · ถ้าหลายชุดค่าให้ผลใกล้กันภายในความคลาดเคลื่อนของการวัด ระบบจะอยู่ใกล้ค่าตั้งต้นไว้ ไม่ตามเสียงรบกวนของข้อมูล</p>
    </template>
  </details>
</template>

<style scoped>
.ma summary { cursor: pointer; font-weight: 700; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.chip { font-size: 11px; font-weight: 700; padding: 1px 10px; border-radius: 9999px; background: var(--slate-100); color: var(--slate-600); } .chip--ok { background: #f0fdf4; color: #15803d; } .chip--wait { background: var(--amber-50); color: #b45309; }
.ma__p { margin: 10px 0 6px; font-size: 12.5px; color: var(--slate-600); line-height: 1.6; } .ma__h { margin: 12px 0 4px; font-size: 12px; font-weight: 700; color: var(--slate-700); }
.ma__tb { width: 100%; border-collapse: collapse; font-size: 12.5px; font-variant-numeric: tabular-nums; margin-top: 6px; }
.ma__tb th { text-align: left; font-size: 11px; color: var(--slate-500); padding: 5px 8px; border-bottom: 1px solid var(--slate-200); } .ma__tb td { padding: 6px 8px; border-bottom: 1px solid var(--slate-100); }
.r { text-align: right !important; } .strong td { font-weight: 800; color: var(--slate-900); } .ch { font-weight: 800; color: var(--blue-700); }
.ma__n { margin-top: 8px; font-size: 11px; color: var(--slate-400); line-height: 1.5; }
</style>
