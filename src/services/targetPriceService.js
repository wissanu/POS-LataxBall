import { http } from './http'

// ราคารับซื้อจริงที่ควรซื้อ (ช่วงราคารายวัน เช่น 40 – 42.5 บาท/กก.) — สิทธิ์ report.view
// GET    /target-prices?from&to        -> { rows: [{ date, low, high, skipped, note, enteredOn, backfilled }] }
// GET    /target-prices/missing        -> { today, from, dates: [YYYY-MM-DD ของ จ–ศ ที่ยังไม่ได้จด], count, todayDone, todayIsWeekday }
// GET    /target-prices/compare?from&to-> { range, rows: [{ date, low, high, skipped, actual, kg, bills, status: above|within|below|null, weekday }],
//                                          summary: { recordedDays, skippedDays, missingDays, avgLow, avgHigh, avgActual, comparedDays, above, within, below } }
// PUT    /target-prices/:date          body { low, high?, note? }  (ย้อนหลังได้ ล่วงหน้าไม่ได้)
// POST   /target-prices/skip           body { dates: [...], note? }  ทำเครื่องหมาย "ไม่ต้องจด"
// DELETE /target-prices/:date
export const targetPriceService = {
  list: (from, to) => http.get('/target-prices', { params: { from, to } }).then((r) => r.data),
  missing: () => http.get('/target-prices/missing').then((r) => r.data),
  compare: (from, to) => http.get('/target-prices/compare', { params: { from, to } }).then((r) => r.data),
  save: (date, body) => http.put(`/target-prices/${date}`, body).then((r) => r.data),
  skip: (dates, note) => http.post('/target-prices/skip', { dates, ...(note ? { note } : {}) }).then((r) => r.data),
  remove: (date) => http.delete(`/target-prices/${date}`).then((r) => r.data),
}
