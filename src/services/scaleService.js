import { http } from './http'

export const scaleService = {
  /**
   * GET /scale — น้ำหนักล่าสุดจากเครื่องชั่ง (API ต้องรันบนเครื่องที่เสียบสายเครื่องชั่ง · เปิดใช้ด้วย SCALE_ENABLED=true ใน .env ของ API)
   * -> { enabled, connected, port, kg|null, stable, ageMs|null, settled: { id, kg, at }|null, error }
   *    settled = การชั่งที่ "นิ่งแล้ว" ครั้งล่าสุด · id เพิ่มทีละ 1 ต่อการชั่ง 1 ครั้ง (ของวางค้างอยู่ไม่ออก id ใหม่จนกว่าจะยกออก)
   */
  state: () => http.get('/scale', { timeout: 3000 }).then((r) => r.data),
}
