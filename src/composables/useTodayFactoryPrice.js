import { ref } from 'vue'
import { factoryPriceService } from '@/services/factoryPriceService'

// ราคาโรงงานที่กำหนดไว้ของ "วันนี้" (ไว้แสดงตัวช่วยในหน้าข้อมูลลูกค้า) — ดึงครั้งเดียวต่อรอบการใช้งาน
const price = ref(null)
let loading = null
const bangkokToday = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10)
export function useTodayFactoryPrice() {
  if (!loading) loading = factoryPriceService.day(bangkokToday()).then((r) => { price.value = r.price }).catch(() => { loading = null })
  return price
}
