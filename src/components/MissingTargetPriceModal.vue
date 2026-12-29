<script setup>
// เตือน (warning) ตอนเปิดโปรแกรมในวันที่เปิดร้าน: มีวันธรรมดา (จ–ศ) ที่ผ่านมาแล้วแต่ยังไม่ได้จด "ราคารับซื้อจริงที่ควรซื้อ"
// ผู้ใช้ตัดสินใจเอง: ไปกรอกย้อนหลัง · ทำเครื่องหมาย "ไม่ต้องจด" (ร้านหยุด) · หรือไว้ทีหลัง (ไม่เด้งซ้ำอีกในวันนี้)
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import BaseModal from './BaseModal.vue'
import BaseButton from './BaseButton.vue'
import AppIcon from './AppIcon.vue'
import { useTargetPriceStore } from '@/stores/targetPrice'
import { useToast } from '@/composables/useToast'
import { getErrorMessage } from '@/services/http'
import { formatThaiDate } from '@/utils/dates'
import { weekdayName } from '@/utils/targetPrice'

const store = useTargetPriceStore()
const router = useRouter()
const toast = useToast()
const busy = ref(false)
const err = ref('')

function onToggle(v) { if (!v) store.snoozeToday(); else store.popupOpen = true } // ปิดด้วย Esc/คลิกพื้นหลัง/ปุ่มแดง = ไว้ทีหลัง
function backfill() {
  store.popupOpen = false
  router.push({ name: 'estimate', query: { backfill: '1', t: Date.now() } })
}
async function skipOne(d) {
  err.value = ''; busy.value = true
  try { await store.skipDates([d]) } catch (e) { err.value = getErrorMessage(e, 'ทำเครื่องหมายไม่สำเร็จ') } finally { busy.value = false }
}
async function skipAll() {
  err.value = ''; busy.value = true
  try { const n = store.missing.dates.length; await store.skipDates([...store.missing.dates]); toast.info(`ทำเครื่องหมาย "ไม่ต้องจด" ${n} วันแล้ว`) } catch (e) { err.value = getErrorMessage(e, 'ทำเครื่องหมายไม่สำเร็จ') } finally { busy.value = false }
}
</script>

<template>
  <BaseModal :model-value="store.popupOpen" title="เตือน: ยังไม่ได้จดราคารับซื้อที่ควรซื้อ" subtitle="วันธรรมดาที่ผ่านมาแล้วแต่ยังไม่มีบันทึก" width="520px" @update:model-value="onToggle">
    <div class="mt">
      <p class="warn"><AppIcon name="clock" :size="16" /> มีวันธรรมดา <b>{{ store.missing.count }} วัน</b> ที่ยังไม่ได้จดช่วงราคาที่ควรซื้อ — ถ้าวันไหนร้านหยุดไม่ต้องจดก็ได้ จะกรอกย้อนหลังหรือไม่ก็แล้วแต่คุณ</p>
      <ul class="list">
        <li v-for="d in store.missing.dates" :key="d">
          <span><b>{{ weekdayName(d) }}</b> {{ formatThaiDate(d) }}</span>
          <button type="button" class="lnk" :disabled="busy" @click="skipOne(d)">ร้านหยุด (ไม่ต้องจด)</button>
        </li>
      </ul>
      <p v-if="err" class="err" role="alert">{{ err }}</p>
      <div class="acts">
        <BaseButton size="sm" @click="backfill">ไปกรอกย้อนหลัง</BaseButton>
        <BaseButton variant="soft" size="sm" :loading="busy" @click="skipAll">ทุกวันนี้ไม่ต้องจด (ร้านหยุด)</BaseButton>
        <BaseButton variant="outline" size="sm" @click="store.snoozeToday()">ไว้ทีหลัง</BaseButton>
      </div>
      <small class="foot">เสาร์–อาทิตย์ไม่ต้องจดก็ได้ จึงไม่เตือน · "ไว้ทีหลัง" = ไม่เด้งเตือนอีกในวันนี้ (กลับไปจัดการได้ที่หน้า ประเมินราคา)</small>
    </div>
  </BaseModal>
</template>

<style scoped>
.mt { display: flex; flex-direction: column; gap: 12px; }
.warn { display: flex; gap: 8px; align-items: flex-start; padding: 10px 12px; border: 1px solid #fcd34d; background: #fffbeb; border-radius: var(--radius-md); font-size: 13px; line-height: 1.6; color: #92400e; }
.warn :deep(svg) { flex: none; margin-top: 3px; }
.list { list-style: none; margin: 0; padding: 0; max-height: 240px; overflow: auto; display: flex; flex-direction: column; gap: 4px; }
.list li { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 7px 10px; border: 1px solid var(--slate-100); border-radius: var(--radius-md); font-size: 13px; color: var(--slate-800); }
.lnk { font-size: 12px; font-weight: 600; color: var(--blue-700); } .lnk:hover { text-decoration: underline; } .lnk:disabled { opacity: .5; }
.err { font-size: 13px; color: var(--red-700); }
.acts { display: flex; flex-wrap: wrap; gap: 8px; }
.foot { font-size: 11.5px; color: var(--slate-500); line-height: 1.5; }
</style>
