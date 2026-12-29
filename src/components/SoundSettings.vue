<script setup>
// จัดแต่งระบบ › เสียง — เลือกเสียงแจ้ง "ชั่งเสร็จแล้ว" (เครื่องชั่งอ่านค่านิ่ง → กรอกน้ำหนักและ Tab ให้อัตโนมัติ) + ความดัง · เก็บเฉพาะเครื่องนี้
import { computed } from 'vue'
import { SOUNDS } from '@/utils/sound'
import { useSoundStore } from '@/stores/sound'

const sound = useSoundStore()
const groups = computed(() => {
  const by = new Map()
  for (const s of SOUNDS) { if (!by.has(s.group)) by.set(s.group, []); by.get(s.group).push(s) }
  return [...by.entries()].map(([name, items]) => ({ name, items }))
})
const muted = computed(() => sound.choice === 'off')
function pick(id) { sound.choice = id; sound.preview(id) } // เลือกแล้วเล่นให้ฟังทันที
</script>

<template>
  <div class="ss">
    <p class="ss__intro">เสียงนี้จะดัง <b>หนึ่งครั้ง</b> เมื่อเครื่องชั่งอ่านค่านิ่งและระบบกรอกน้ำหนัก + กด Tab เพิ่มแถวให้เอง — ให้คนชั่งที่อยู่คนละจุดรู้ว่าชั่งเสร็จแล้ว</p>

    <fieldset v-for="g in groups" :key="g.name" class="ss__grp">
      <legend>{{ g.name === 'คริสต์มาส' ? '🎄 ' : '' }}{{ g.name === 'ปิด' ? '' : `เสียง${g.name}` }}</legend>
      <label v-for="s in g.items" :key="s.id" class="ss__opt" :class="{ on: sound.choice === s.id }">
        <input type="radio" name="sound" :value="s.id" :checked="sound.choice === s.id" @change="pick(s.id)" />
        <span class="ss__txt"><b>{{ s.label }}</b><small>{{ s.desc }}</small></span>
        <button v-if="s.id !== 'off'" type="button" class="ss__play" :aria-label="`ลองฟัง ${s.label}`" @click.prevent="sound.preview(s.id)">▶ ลองฟัง</button>
      </label>
    </fieldset>

    <div class="ss__vol" :class="{ off: muted }">
      <label for="ss-vol">ความดัง</label>
      <input id="ss-vol" v-model.number="sound.volume" type="range" min="0" max="100" step="5" :disabled="muted" @change="sound.preview()" />
      <output for="ss-vol">{{ sound.volume }}%</output>
    </div>

    <p class="ss__note">ตั้งค่านี้เก็บไว้ในเบราว์เซอร์ของ<b>เครื่องนี้</b>เท่านั้น (ใช้ลำโพงของเครื่องนี้) — เครื่องอื่นตั้งแยกกันได้ · ถ้าเปิดหน้าเว็บใหม่แล้วไม่ได้ยินเสียง ให้คลิกที่หน้าเว็บหนึ่งครั้งก่อนเริ่มชั่ง (เบราว์เซอร์จะไม่ให้เล่นเสียงจนกว่าจะมีการแตะหน้าเว็บ)</p>
  </div>
</template>

<style scoped>
.ss { display: flex; flex-direction: column; gap: 14px; padding-top: 6px; max-width: 640px; }
.ss__intro { font-size: 13px; color: var(--slate-600); line-height: 1.6; }
.ss__grp { border: 0; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 8px; }
.ss__grp legend { font-size: 12px; font-weight: 700; color: var(--slate-500); padding: 0; margin-bottom: 6px; }
.ss__opt { display: flex; align-items: center; gap: 12px; padding: 10px 14px; border-radius: var(--radius-md); background: rgba(255, 255, 255, .8); border: 1px solid var(--slate-200); cursor: pointer; transition: border-color .15s, box-shadow .15s; }
.ss__opt:hover { border-color: var(--blue-600); }
.ss__opt.on { border-color: var(--blue-600); box-shadow: 0 0 0 3px rgba(37, 99, 235, .12); }
.ss__opt:focus-within { box-shadow: 0 0 0 3px rgba(37, 99, 235, .25); }
.ss__txt { display: flex; flex-direction: column; flex: 1; min-width: 0; } .ss__txt b { font-size: 14px; color: var(--slate-800); } .ss__txt small { font-size: 12px; color: var(--slate-500); }
.ss__play { padding: 5px 14px; border-radius: 9999px; border: 1px solid var(--slate-200); background: #fff; font-size: 12.5px; font-weight: 600; color: var(--blue-600); }
.ss__play:hover { background: var(--blue-600); color: #fff; border-color: var(--blue-600); }
.ss__vol { display: flex; align-items: center; gap: 12px; font-size: 13px; font-weight: 600; color: var(--slate-700); } .ss__vol.off { opacity: .5; }
.ss__vol input { flex: 1; max-width: 320px; } .ss__vol output { min-width: 44px; text-align: right; font-variant-numeric: tabular-nums; color: var(--slate-600); }
.ss__note { font-size: 12px; color: var(--slate-500); line-height: 1.6; }
</style>
