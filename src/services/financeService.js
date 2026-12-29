import { http } from './http'

// รายรับ-รายจ่าย-กำไร — สิทธิ์: transport.read (ดู) / transport.create (บันทึกค่าใช้จ่าย) = MANAGER และ ADMIN
//
// GET /finance/daily?date=YYYY-MM-DD   (แผง "สรุปกำไร" › แท็บ "สรุปยอดวันนี้" ในหน้าบิล)
//   -> { date,
//        purchaseTotal, purchaseKg, bills,                       // ซื้อยางจากลูกค้า: ใบรับซื้อสถานะ complete ของวันนั้น
//        trips, billTrips, shippedKg, factoryNetKg, revenue,     // เที่ยวขนส่งของวันนั้น · billTrips = เที่ยวที่กรอกยอดบิลโรงงานแล้ว · revenue = ผลรวม factoryAmount
//        laborCost, transportCost, otherCost, note }              // ค่าใช้จ่ายที่กรอกเอง (ไม่มีแถว = 0)
// PUT /finance/expenses/:date   { laborCost, transportCost, otherCost, note? }  -> ค่าเดียวกับ GET /finance/daily (upsert ต่อวัน)
//
// GET /finance/report?from=YYYY-MM-DD&to=YYYY-MM-DD&groupBy=day|week|month   (กราฟ "รายรับ-รายจ่าย-กำไร" ใน รายงานภาพรวม)
//   -> { range: { from, to, groupBy, days },
//        summary: { revenue, purchase, labor, transport, other, shippedKg, factoryNetKg, trips, billTrips },
//        series:  [{ key, from, revenue, purchase, labor, transport, other }] }   // ช่วงที่ไม่มีข้อมูลเป็น 0 · กำไร/รวมรายจ่ายคำนวณที่ front-end (utils/finance.js)
// GET /finance/range?from&to   (แท็บ "สรุปยอดงบดุล" ของแผงสรุปกำไร) — ต้นทุนยางที่ขายคิดแบบเข้าก่อนออกก่อน (FIFO)
//   -> { range: { from, to, days },
//        summary: { purchaseKg, purchaseTotal, bills, trips, billTrips, unbilledTrips, shippedKg, factoryNetKg,
//                   revenue, cogs, labor, transport, other, profit, cashProfit, uncoveredKg },
//        trips: [{ id, date, tripNo, productType, shippedKg, stockKg, factoryNetKg, factoryAmount, cost, profit, avgNights, maxNights, uncoveredKg,
//                  sources: [{ date, kg, nights, cost }] }],           // sources = ยางที่ส่งรอบนี้มาจากการซื้อวันไหนบ้าง
//        stock: { kg, value, oldestDate, oldestNights, lots: [{ date, productType, kg, costPerKg, value, nights }] } }   // ยางคงเหลือ ณ สิ้นสุดช่วง
export const financeService = {
  // page / pageSize = แบ่งหน้า "รอบขายในช่วงนี้" (trips) ที่ server · ตอบ tripsPage: { page, pageSize, total, totalPages } และ summary.lossPct (สูญเสียน้ำรวมทุกเที่ยวในช่วง)
  range: (from, to, page = 1, pageSize = 10) => http.get('/finance/range', { params: { from, to, page, pageSize } }).then((r) => r.data),
  // GET /finance/capital?unit=day|month|year&page&pageSize — "ยอดต้นทุน/กำไร ร้าน" แบ่งหน้าที่ server (ใหม่สุดก่อน)
  //   -> { unit, page, pageSize, total, totalPages, totals: { cost, revenue, profit },
  //        rows: [{ key (YYYY-MM-DD | YYYY-MM | YYYY), purchase, expenses, cost, cumCost, revenue, profit, cumRevenue, cumProfit }] }
  capital: (unit, page = 1, pageSize = 10) => http.get('/finance/capital', { params: { unit, page, pageSize } }).then((r) => r.data),
  // GET /finance/garden -> { days: [{ date (วันที่ขาย), amount, kg }], awaiting, unsold }  (เงินส่วนของสวนพลอย)
  garden: () => http.get('/finance/garden').then((r) => r.data),
  daily: (date) => http.get('/finance/daily', { params: { date } }).then((r) => r.data),
  saveExpenses: (date, payload) => http.put(`/finance/expenses/${date}`, payload).then((r) => r.data),
  report: (params) => http.get('/finance/report', { params }).then((r) => r.data),
}
