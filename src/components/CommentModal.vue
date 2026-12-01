<script setup>
// pop up แสดง comment เฝ้าระวังของลูกค้า: ข้อความที่ใส่ตอนรับซื้อ (รายใบ) + note ของลูกค้า — ไว้เช็คย้อนหลังเมื่อส่งโรงงานแล้ว
import BaseModal from './BaseModal.vue'
import { formatThaiDate } from '@/utils/dates'

defineProps({ modelValue: Boolean, name: { type: String, default: '' }, comments: { type: Array, default: () => [] }, note: { type: String, default: null } })
defineEmits(['update:modelValue'])
const dateOf = (c) => (c.date ? formatThaiDate(c.date) : c.at ? formatThaiDate(String(c.at).slice(0, 10)) : '')
</script>

<template>
  <BaseModal :model-value="modelValue" :title="`comment · ${name}`" width="460px" @update:model-value="$emit('update:modelValue', $event)">
    <section v-if="note" class="cm">
      <h4>note ของลูกค้า</h4>
      <p class="cm__note">{{ note }}</p>
    </section>
    <section class="cm">
      <h4>ที่ใส่ตอนรับซื้อ</h4>
      <ul v-if="comments.length" class="cm__list">
        <li v-for="(c, i) in comments" :key="i"><small>{{ dateOf(c) }}{{ c.no ? ` · ${c.no}` : '' }}</small><p>{{ c.text }}</p></li>
      </ul>
      <p v-else class="cm__none">ไม่มี comment ตอนรับซื้อ</p>
    </section>
  </BaseModal>
</template>

<style scoped>
.cm { margin-bottom: 12px; } .cm h4 { font-size: 12px; font-weight: 800; color: var(--slate-700); margin-bottom: 6px; }
.cm__note { padding: 8px 12px; border-radius: 10px; background: var(--amber-50); border: 1px solid #fcd34d; color: #92400e; font-size: 13px; line-height: 1.6; white-space: pre-wrap; }
.cm__list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.cm__list li { padding: 8px 12px; border-radius: 10px; background: var(--slate-50); } .cm__list small { font-size: 11px; color: var(--slate-500); } .cm__list p { font-size: 13px; line-height: 1.6; color: var(--slate-800); white-space: pre-wrap; margin-top: 2px; }
.cm__none { font-size: 12px; color: var(--slate-400); }
</style>
