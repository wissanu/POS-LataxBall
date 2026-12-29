<script setup>
// รายงานภาพรวม: ราคารับซื้อจริงที่ควรซื้อ (ที่จดไว้ในหน้า ประเมินราคา) เทียบกับราคาที่ซื้อจริง — ใช้ช่วงวันที่เดียวกับรายงานด้านบน
import { computed, ref, watch } from 'vue'
import ChartLabel from './ChartLabel.vue'
import TargetPriceChart from './TargetPriceChart.vue'
import { targetPriceService } from '@/services/targetPriceService'
import { getErrorMessage } from '@/services/http'
import { formatNumber } from '@/utils/format'
import { rangeText } from '@/utils/targetPrice'
import { useArcStore } from '@/stores/arc'

const props = defineProps({ from: { type: String, default: '' }, to: { type: String, default: '' } })
const data = ref(null)
const loading = ref(false)
const error = ref('')
let req = 0

async function load() {
  if (!props.from || !props.to || props.from > props.to) return
  const id = ++req
  loading.value = true; error.value = ''
  try { const res = await targetPriceService.compare(props.from, props.to); if (id === req) data.value = res }
  catch (e) { if (id === req) error.value = getErrorMessage(e, 'โหลดราคาที่ควรซื้อไม่สำเร็จ') }
  finally { if (id === req) loading.value = false }
}
watch(() => [props.from, props.to], load, { immediate: true })
watch(() => useArcStore().revision, load) // arc เปิด/ปิด → ราคาซื้อจริงในกราฟเปลี่ยนฐานน้ำหนัก ต้องโหลดใหม่

const s = computed(() => data.value?.summary)
const tiles = computed(() => {
  const x = s.value
  if (!x) return []
  const diff = x.avgActual != null && x.avgHigh != null ? Math.round((x.avgActual - x.avgHigh) * 100) / 100 : null
  return [
    { k: 'tgt', label: 'ช่วงที่ควรซื้อ (เฉลี่ย)', value: x.avgLow == null ? '–' : rangeText(x.avgLow, x.avgHigh), unit: 'บาท/กก.', sub: `จดไว้ ${x.recordedDays} วัน${x.skippedDays ? ` · ไม่ต้องจด ${x.skippedDays} วัน` : ''}` },
    { k: 'act', label: 'ราคาที่ซื้อจริง (เฉลี่ยถ่วงน้ำหนัก)', value: x.avgActual == null ? '–' : formatNumber(x.avgActual), unit: 'บาท/กก.', sub: diff == null ? 'เทียบเฉพาะวันที่มีทั้งสองค่า' : diff > 0 ? `สูงกว่าเพดานช่วง ${formatNumber(diff)} บาท/กก.` : `ไม่เกินเพดานช่วง (ต่ำกว่า ${formatNumber(-diff)} บาท/กก.)` },
    { k: 'cmp', label: 'เทียบรายวัน', value: x.comparedDays ? `${x.within}/${x.comparedDays}` : '–', unit: 'วันอยู่ในช่วง', sub: `สูงกว่า ${x.above} · ต่ำกว่า ${x.below} วัน` },
    { k: 'miss', label: 'วันธรรมดาที่ไม่ได้จด', value: String(x.missingDays), unit: 'วัน', sub: x.missingDays ? 'กรอกย้อนหลังได้ที่หน้า ประเมินราคา' : 'ครบทุกวันทำการ' },
  ]
})
const hasAny = computed(() => data.value?.rows.some((r) => r.low != null))
</script>

<template>
  <div>
    <div class="head">
      <ChartLabel
        tag="ควรซื้อ" tone="green" title="ราคารับซื้อจริงที่ควรซื้อ เทียบราคาที่ซื้อจริง"
        desc="แถบเขียว = ช่วงราคาที่ควรซื้อซึ่งจดไว้ในแต่ละวัน · เส้นน้ำเงิน = ราคาที่ซื้อจริงของวันนั้น (ยอดเงิน ÷ น้ำหนัก) — จุดแดงคือซื้อสูงกว่าช่วงที่ควรซื้อ"
        x="วันที่" y="ราคา (บาท/กก.)"
      />
    </div>
    <p v-if="error" class="state state--error" role="alert">{{ error }} <button type="button" @click="load">ลองใหม่</button></p>
    <div class="tp-tiles" :class="{ busy: loading }">
      <div v-for="t in tiles" :key="t.k" class="tp-tile" :class="`tp-tile--${t.k}`">
        <span class="tp-tile__l">{{ t.label }}</span>
        <b>{{ t.value }} <small>{{ t.unit }}</small></b>
        <span class="tp-tile__s">{{ t.sub }}</span>
      </div>
    </div>
    <p v-if="data && !hasAny" class="state">ยังไม่มีราคาที่จดไว้ในช่วงที่เลือก — จดได้ที่หน้า "ประเมินราคา" › ราคารับซื้อจริงที่ควรซื้อ</p>
    <TargetPriceChart v-if="data && hasAny" :rows="data.rows" :class="{ busy: loading }" />
    <p v-else-if="loading && !data" class="state">กำลังโหลด…</p>
    <ul v-if="data && hasAny" class="legend" aria-hidden="true">
      <li><i class="lg lg--band" /> ช่วงที่ควรซื้อ</li><li><i class="lg lg--act" /> ราคาซื้อจริง</li>
      <li><i class="dot dot--above" /> สูงกว่าช่วง</li><li><i class="dot dot--within" /> ในช่วง</li><li><i class="dot dot--below" /> ต่ำกว่าช่วง</li>
    </ul>
  </div>
</template>

<style scoped>
.head { margin-bottom: 12px; }
.state { text-align: center; color: var(--slate-500); font-size: 13px; padding: 28px 0; }
.state--error { color: #dc2626; padding: 12px 0; } .state button { color: var(--blue-600); font-weight: 600; margin-left: 8px; }
.tp-tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 10px; margin: 4px 0 12px; }
.tp-tiles.busy { opacity: .6; }
.tp-tile { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border: 1px solid var(--slate-100); border-radius: var(--radius-md); background: #fff; }
.tp-tile__l { font-size: 11.5px; font-weight: 700; color: var(--slate-500); }
.tp-tile b { font-size: 20px; font-weight: 800; color: var(--slate-900); font-variant-numeric: tabular-nums; } .tp-tile b small { font-size: 11px; font-weight: 600; color: var(--slate-500); }
.tp-tile__s { font-size: 11.5px; color: var(--slate-500); }
.tp-tile--tgt { border-color: #bbf7d0; background: #f0fdf4; } .tp-tile--act { border-color: #bfdbfe; background: #eff6ff; }
.tp-tile--miss b { color: #b45309; }
.legend { display: flex; flex-wrap: wrap; gap: 6px 16px; list-style: none; margin: 8px 0 0; padding: 0; font-size: 11.5px; color: var(--slate-600); }
.legend li { display: inline-flex; align-items: center; gap: 6px; }
.lg { display: inline-block; width: 18px; height: 8px; border-radius: 3px; } .lg--band { background: rgba(34, 197, 94, .35); border: 1px dashed #16a34a; } .lg--act { background: #2563eb; height: 3px; }
.dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; } .dot--above { background: #dc2626; } .dot--within { background: #16a34a; } .dot--below { background: #0284c7; }
.busy { opacity: .6; }
</style>
