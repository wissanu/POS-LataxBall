import { http } from './http'

// arc — ฟังก์ชันเฉพาะผู้ดูแลระบบหนึ่งคน (ผู้ใช้อื่นเรียกได้ 404) · ไม่ผูกกับสิทธิ์ใด ๆ
// GET  /arc/state            -> { available, enabled, config, profiles }
// PUT  /arc/enabled {enabled}-> state
// PUT  /arc/config {config}  -> state
// POST /arc/estimate         -> { billDate, factoryPrice, extras:{parts,total,multiplier}, customerDrcPct, customerLots, shopDrcPct, assumedBasketKg, estimate:{ rows[], needed, limit, ceiling, ... } }
// GET  /arc/report?from&to   -> { total, days[] }
export const arcService = {
  state: () => http.get('/arc/state').then((r) => r.data),
  setEnabled: (enabled) => http.put('/arc/enabled', { enabled }).then((r) => r.data),
  saveConfig: (config) => http.put('/arc/config', { config }).then((r) => r.data),
  estimate: (body) => http.post('/arc/estimate', body).then((r) => r.data),
  report: (from, to) => http.get('/arc/report', { params: { from, to } }).then((r) => r.data),
}
