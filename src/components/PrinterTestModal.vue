<script setup>
import { computed, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import BaseButton from './BaseButton.vue'
import BaseModal from './BaseModal.vue'
import { RECEIPT } from '@/config/receipt'
import { orderService } from '@/services/orderService'
import { printReceipt } from '@/services/printService'
import { getErrorMessage } from '@/services/http'
import { useToast } from '@/composables/useToast'
import { useOrderStore } from '@/stores/orders'
import { choosePrinter, getSavedPrinter, printerName, usbSupported } from '@/utils/printer/webusb'
import { renderReceipt } from '@/utils/receipt/renderReceipt'

/**
 * ทดสอบเครื่องพิมพ์ USB: ใช้ข้อมูลใบรับซื้อล่าสุด (ไม่มีก็ใช้ข้อมูลตัวอย่าง)
 * ไม่ยืนยันใบและไม่แก้ข้อมูลใด ๆ — หัวใบเสร็จระบุว่า "ทดสอบพิมพ์"
 */
const props = defineProps({ modelValue: Boolean })
const emit = defineEmits(['update:modelValue'])

const toast = useToast()
const orders = useOrderStore()
const open = computed({ get: () => props.modelValue, set: (v) => emit('update:modelValue', v) })

const supported = usbSupported()
const device = ref(null)
const previewUrl = ref('')
const source = ref('')
const rendering = ref(false)
const printing = ref(false)
let canvas = null

const SAMPLE = {
  no: 'TEST-001',
  customer: { name: 'ลูกค้าตัวอย่าง', type: 'general' },
  items: [{ name: 'ยางก้อนถ้วย', grossWeight: 63, tare: 3, netWeight: 60, pricePerKg: 45, price: 2700 }],
  adjustments: [],
  subtotal: 2700,
  total: 2700,
}

async function latestOrder() {
  if (orders.list[0]) return orders.list[0]
  try {
    const res = await orderService.list({ range: 'month', page: 1, pageSize: 1 })
    return res.data?.[0] || null
  } catch { return null }
}

async function prepare() {
  rendering.value = true
  previewUrl.value = ''
  canvas = null
  try {
    device.value = await getSavedPrinter()
    const order = await latestOrder()
    source.value = order ? `ใบ #${order.no}` : 'ข้อมูลตัวอย่าง'
    canvas = await renderReceipt(order || { ...SAMPLE, createdAt: new Date() }, { test: true })
    previewUrl.value = canvas.toDataURL('image/png')
  } catch (e) {
    toast.error(getErrorMessage(e, 'สร้างตัวอย่างใบเสร็จไม่สำเร็จ'))
  } finally {
    rendering.value = false
  }
}
watch(() => props.modelValue, (v) => { if (v) prepare() }, { immediate: true })

async function pick() {
  try { device.value = await choosePrinter() } catch (e) { toast.error(e.message) }
}

async function testPrint() {
  if (!canvas || printing.value) return
  printing.value = true
  try {
    await printReceipt(canvas, 'usb')
    device.value = await getSavedPrinter()
    toast.success('ส่งข้อมูลเข้าเครื่องพิมพ์แล้ว')
  } catch (e) {
    toast.error(getErrorMessage(e, e.message || 'พิมพ์ไม่สำเร็จ'))
  } finally {
    printing.value = false
  }
}
</script>

<template>
  <BaseModal v-model="open" title="ทดสอบเครื่องพิมพ์" :subtitle="`กระดาษ ${RECEIPT.paperMm} มม. · ${source}`" width="440px">
    <p v-if="!supported" class="warn">เบราว์เซอร์นี้พิมพ์ USB ตรงไม่ได้ กรุณาใช้ Google Chrome หรือ Edge และเปิดผ่าน localhost หรือ https</p>
    <div v-else class="device">
      <span>เครื่องพิมพ์: <b>{{ device ? printerName(device) : 'ยังไม่ได้เชื่อมต่อ' }}</b></span>
      <BaseButton variant="soft" :disabled="printing" @click="pick">{{ device ? 'เปลี่ยนเครื่อง' : 'เชื่อมต่อเครื่องพิมพ์' }}</BaseButton>
    </div>

    <div class="paper-wrap" :aria-busy="rendering">
      <p v-if="rendering" class="state">กำลังสร้างตัวอย่างใบเสร็จ…</p>
      <img v-else-if="previewUrl" class="paper" :src="previewUrl" alt="ตัวอย่างใบเสร็จทดสอบ" />
      <p v-else class="state">แสดงตัวอย่างไม่ได้</p>
    </div>

    <template #footer>
      <BaseButton variant="primary" :loading="printing" :disabled="!supported || rendering || !previewUrl || printing" @click="testPrint">
        <AppIcon name="printer" :size="15" /> พิมพ์ทดสอบ
      </BaseButton>
    </template>
  </BaseModal>
</template>

<style scoped>
.warn { font-size: 13px; color: #b45309; margin-bottom: 12px; }
.device { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; font-size: 13px; color: var(--slate-600); }
.paper-wrap { max-height: min(50dvh, 500px); overflow: auto; padding: 14px; border-radius: var(--radius-md); background: var(--slate-100); border: 1px solid var(--slate-200); display: flex; justify-content: center; }
.paper { display: block; width: 100%; max-width: 260px; height: auto; background: #fff; box-shadow: 0 2px 10px rgba(15, 23, 42, .18); align-self: flex-start; }
.state { font-size: 13px; color: var(--slate-500); padding: 48px 0; }
</style>
