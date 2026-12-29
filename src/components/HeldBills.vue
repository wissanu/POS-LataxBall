<script setup>
// รายการบิลที่ชะลอไว้ (บนสุดของแผงขวา) — กดชิป = ทำต่อ · ✕ = ลบ · ตัว A = บิลที่ล็อกว่าใช้ arc
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import BaseButton from './BaseButton.vue'
import BaseModal from './BaseModal.vue'
import { useCartStore } from '@/stores/cart'
import { useHoldsStore } from '@/stores/holds'
import { useArcStore } from '@/stores/arc'
import { usePriceBoardStore } from '@/stores/priceBoard'
import { formatKg } from '@/utils/format'
import { bangkokDate } from '@/utils/dates'

const cart = useCartStore(), holds = useHoldsStore(), arc = useArcStore(), board = usePriceBoardStore()

const time = new Intl.DateTimeFormat('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' })
const day = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', timeZone: 'Asia/Bangkok' })
const TYPE = { member: 'ลูกค้าประจำ', general: 'ลูกค้าทั่วไป', garden: 'สวน' }
const chips = computed(() => holds.items.map((h) => {
  const s = h.summary ?? {}, at = new Date(h.createdAt)
  const past = (h.billDate || bangkokDate(at)) < board.todayStr
  return {
    id: h.id, arc: h.arc && arc.owner, past,
    name: s.name || TYPE[s.type] || 'ลูกค้า',
    info: `${s.rows ? `${formatKg(s.net ?? 0)} · ${s.rows} แถว` : `รูป ${s.photos ?? 0}`} · ${past ? `${day.format(at)} ` : ''}${time.format(at)}`,
    by: h.by,
  }
}))

const asking = ref(null) // บิลที่กำลังถามยืนยันลบ
const askOpen = computed({ get: () => !!asking.value, set: (v) => { if (!v) asking.value = null } })
async function confirmRemove() { const id = asking.value.id; asking.value = null; await holds.remove(id) }

let timer
const refresh = () => { if (document.visibilityState === 'visible' && !holds.working) holds.load() }
onMounted(() => { holds.load(); timer = setInterval(refresh, 10000); document.addEventListener('visibilitychange', refresh) })
onBeforeUnmount(() => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh) })
</script>

<template>
  <section v-if="chips.length" class="held" aria-label="บิลที่ชะลอไว้">
    <h3>บิลที่ชะลอไว้ <span>{{ chips.length }}</span><small>กดเพื่อทำต่อ</small></h3>
    <ul class="held__list scroll-y">
      <li v-for="c in chips" :key="c.id" class="hchip" :class="{ 'hchip--on': c.id === cart.holdId, 'hchip--past': c.past }">
        <button type="button" class="hchip__open" :aria-current="c.id === cart.holdId ? 'true' : undefined" :disabled="holds.working" :title="c.by ? `ชะลอโดย ${c.by}` : undefined" @click="holds.resume(c.id)">
          <i v-if="c.arc" class="hchip__a" role="img" aria-label="ใช้ arc">A</i>
          <span class="hchip__text">
            <b>{{ c.name }}</b>
            <small>{{ c.id === cart.holdId ? 'กำลังทำอยู่' : c.info }}</small>
          </span>
        </button>
        <button type="button" class="hchip__x" :aria-label="`ลบบิลที่ชะลอของ ${c.name}`" title="ลบบิลที่ชะลอ" :disabled="holds.working" @click="asking = c"><AppIcon name="x" :size="13" /></button>
      </li>
    </ul>

    <BaseModal v-model="askOpen" title="ลบบิลที่ชะลอไว้" width="400px">
      <p v-if="asking" class="held__ask">ลบบิลของ <b>{{ asking.name }}</b> ({{ asking.info }}) ใช่ไหม? ข้อมูลที่กรอกไว้จะหายและกู้คืนไม่ได้<template v-if="asking.id === cart.holdId"> — ใบนี้กำลังเปิดอยู่ รายการบนแผงจะถูกล้างด้วย</template></p>
      <template #footer>
        <BaseButton variant="soft" @click="asking = null">ไม่ลบ</BaseButton>
        <BaseButton variant="dark" @click="confirmRemove">ลบบิลนี้</BaseButton>
      </template>
    </BaseModal>
  </section>
</template>

<style scoped>
.held { flex: none; padding: 9px 0 8px; border-bottom: 1px solid rgba(226, 232, 240, .6); }
h3 { display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 700; color: var(--amber-700); margin-bottom: 6px; }
h3 span { min-width: 18px; padding: 0 5px; border-radius: 9px; background: #fde68a; text-align: center; font-size: 11px; }
h3 small { margin-left: auto; font-weight: 500; color: var(--slate-400); font-size: 11px; }
.held__list { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; max-height: 102px; list-style: none; margin: 0; padding: 1px; }
.hchip { display: flex; min-width: 0; border: 1px solid #fcd34d; background: var(--amber-50); border-radius: 12px; overflow: hidden; }
.hchip--on { border-color: var(--blue-600); background: var(--blue-50); box-shadow: 0 0 0 1px var(--blue-600); }
.hchip__open { flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; padding: 5px 2px 5px 8px; text-align: left; min-height: 44px; }
.hchip__open:hover:not(:disabled) { background: rgba(251, 191, 36, .16); }
.hchip__a { flex: none; width: 20px; height: 20px; border-radius: 6px; display: grid; place-items: center; font-style: normal; font-weight: 800; font-size: 14px; line-height: 1; color: #fff; background: #7c3aed; }
.hchip__text { display: flex; flex-direction: column; min-width: 0; line-height: 1.35; }
.hchip__text b { font-size: 12px; color: var(--slate-900); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.hchip__text small { font-size: 10px; color: var(--slate-500); }
.hchip--past .hchip__text small { color: #c2410c; font-weight: 600; }
.hchip--on .hchip__text small { color: var(--blue-700); font-weight: 700; }
.hchip__x { flex: none; width: 24px; display: grid; place-items: center; color: var(--slate-400); }
.hchip__x:hover:not(:disabled) { background: #fee2e2; color: #dc2626; }
.held__ask { font-size: 13px; line-height: 1.7; color: var(--slate-700); }
</style>
