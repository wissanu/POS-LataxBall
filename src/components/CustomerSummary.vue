<script setup>
// สรุปลูกค้าที่เลือกแบบสั้น 2 บรรทัด (น้ำหาย + การ์ดเกรดที่แนะนำ) — ตั้งใจให้เตี้ยคงที่ ไม่ดันแผง arc ตกขอบจอ
import { computed } from 'vue'
import { useProfitFilterStore } from '@/stores/profitFilter'
import { usePriceBoardStore } from '@/stores/priceBoard'
import { buyAdvice, lossLabel } from '@/utils/buyAdvice'
import { formatNumber } from '@/utils/format'

const pf = useProfitFilterStore()
const board = usePriceBoardStore()

const loss = computed(() => pf.est?.waterLoss ?? null)
const tag = computed(() => lossLabel(loss.value?.lossPct))
// มีเกณฑ์ราคารายคน → ไม่แนะนำการ์ดที่ราคาเกินเกณฑ์นั้น
const card = computed(() => {
  const cap = pf.maxBuyPrice
  const products = cap == null ? board.products : board.products.filter((p) => Number(p.price) <= cap)
  return buyAdvice({ factoryPrice: pf.price, drcPct: pf.drc, minProfit: pf.MIN, products })?.card ?? null
})
</script>

<template>
  <div v-if="pf.customerReady" class="cs" role="status">
    <p :class="tag && `cs--${tag.code}`">น้ำหาย <template v-if="loss">{{ tag.text.replace(/[()]/g, '') }} <b>{{ formatNumber(loss.lossPct) }}%</b> จากบิลรวม</template><template v-else>—</template></p>
    <p class="cs__card">แนะนำ <b v-if="card">{{ card.name }} - {{ formatNumber(card.price) }}</b><template v-else>—</template></p>
  </div>
</template>

<style scoped>
.cs { display: flex; flex-direction: column; justify-content: center; gap: 2px; padding: 8px 14px; border-radius: var(--radius-md); background: #fff; border: 1px solid var(--slate-200); font-size: 13.5px; line-height: 1.6; color: var(--slate-700); flex: 0 1 auto; min-width: 172px; }
.cs p { margin: 0; }
.cs b { font-weight: 800; font-variant-numeric: tabular-nums; }
.cs--dry { color: #15803d; }
.cs--wet { color: #b91c1c; }
.cs__card { color: #14532d; }
@media (min-width: 1101px) and (max-width: 1250px) {
  .cs { font-size: 12.5px; padding-left: 8px; padding-right: 8px; min-width: 0; }
}
</style>
