/**
 * 质量共享数据仓（QmStore）— 质量通知单 / 留样记录 的跨页面共享存储
 *
 * 背景（2026-12-04 决策）：
 * - 新增「质量通知单」简版对象：一处三用（OOS/OOT 调查、留样异常升级、稳定性研究抬头关联）；
 * - 留样记录最小闭环（部分修正 2026-11-16「样品管理整体不立项」决策）：
 *   311 过账成功后自动生成留样记录（一批一条），每月观察任务汇总到期批次，
 *   异常才升级质量通知单，到期在同一条记录上走销毁流程（GMP 2010 版 225 条：成品留样每年至少目检一次）。
 * - 原型阶段用 localStorage 持久化；真系统为 MES 数据库表（cpv 同类）。
 * - 接口口径：通知单/留样销毁过账为 MES 自建对象，暂不回写 SAP（待 SAP 顾问确认接口后调整）。
 */
const QmStore = {
  _KEY: 'mes_qm_store_v2',
  _db: null,

  plantOptions: [
    { code: '1000', name: '原料工厂' },
    { code: '2001', name: '制剂工厂' },
    { code: '2002', name: '注射剂工厂' }
  ],

  // ==================== 通知单类型 / 状态 ====================
  notifyTypeMeta: {
    oos:      { label: 'OOS 调查',    cls: 'badge-red' },
    oot:      { label: 'OOT 调查',    cls: 'badge-yellow' },
    sample:   { label: '留样异常',    cls: 'badge-purple' },
    stability:{ label: '稳定性研究',  cls: 'badge-blue' },
    other:    { label: '其他',        cls: 'badge-gray' }
  },
  notifyStatusMeta: {
    open:   { label: '待处理', cls: 'badge-yellow' },
    proc:   { label: '处理中', cls: 'badge-blue' },
    closed: { label: '已结案', cls: 'badge-green' }
  },
  // 来源对象类型
  sourceTypeOptions: [
    { code: 'IB',   label: '检验批' },
    { code: 'RS',   label: '留样记录' },
    { code: 'STAB', label: '稳定性研究' },
    { code: 'NONE', label: '无' }
  ],

  // ==================== 留样状态 ====================
  retentionStatusMeta: {
    inStore:   { label: '在库',   cls: 'badge-green' },
    destroyed: { label: '已销毁', cls: 'badge-gray' }
  },

  // ==================== 存取 ====================
  load() {
    if (this._db) return this._db;
    try {
      const raw = localStorage.getItem(this._KEY);
      if (raw) { this._db = JSON.parse(raw); return this._db; }
    } catch (e) { /* 忽略损坏数据，重新播种 */ }
    this._db = this._seed();
    this.save();
    return this._db;
  },
  save() {
    try { localStorage.setItem(this._KEY, JSON.stringify(this._db)); } catch (e) { /* 隐私模式等场景忽略 */ }
  },

  _seed() {
    return {
      v: 1,
      retentionSeq: 17,
      notifySeq: 6,
      retention: [
        { id: 'RS-2026-0001', plant: '1000', materialCode: 'MAT-10005', materialName: '布洛芬原料药', sapBatch: 'SAP-BT-20260501', batchNo: '100000012301', retainQty: '0.500', unit: 'KG', sourceLocation: '1000-0001', location: '留样库位 1000-RYL-01', storageCondition: '阴凉干燥处（≤25℃，RH≤60%）', keepRule: '有效期后 1 年', sampleDate: '2026-06-20', doc311: '49001010000001', expiryDate: '2028-06-20', observeFreq: '每 12 个月', observeTimes: 3, observedTimes: 1, nextObserveDate: '2026-12-15', status: 'inStore', destroyDesc: '', destroyDoc: '', destroyTime: '', ruleSnapshot: { origin: { keepRule: '有效期后 1 年', observeFreq: '每 12 个月', observeTimes: 3, storageCondition: '阴凉干燥处（≤25℃，RH≤60%）', sampleQty: '0.500' }, actual: { keepRule: '有效期后 1 年', observeFreq: '每 12 个月', observeTimes: 3, storageCondition: '阴凉干燥处（≤25℃，RH≤60%）', retainQty: 0.5 }, reason: '' } },
        { id: 'RS-2026-0002', plant: '2001', materialCode: 'MAT-20002', materialName: '布洛芬缓释胶囊', sapBatch: 'SAP-BT-20260505', batchNo: '100000012305', retainQty: '2.000', unit: '盒', sourceLocation: '2001-0002', location: '留样库位 2001-RYL-02', storageCondition: '密封、室温（10~30℃）', keepRule: '有效期后 1 年', sampleDate: '2026-06-25', doc311: '49001010000002', expiryDate: '2028-06-25', observeFreq: '每 12 个月', observeTimes: 3, observedTimes: 2, nextObserveDate: '2026-12-08', status: 'inStore', destroyDesc: '', destroyDoc: '', destroyTime: '', ruleSnapshot: { origin: { keepRule: '有效期后 1 年', observeFreq: '每 12 个月', observeTimes: 3, storageCondition: '密封、室温（10~30℃）', sampleQty: '2.000' }, actual: { keepRule: '有效期后 1 年', observeFreq: '每 12 个月', observeTimes: 3, storageCondition: '密封、室温（10~30℃）', retainQty: 2 }, reason: '' } },
        { id: 'RS-2026-0003', plant: '2001', materialCode: 'MAT-10009', materialName: '甘露醇辅料', sapBatch: 'SAP-BT-20260511', batchNo: '100000012306', retainQty: '0.300', unit: 'KG', sourceLocation: '2001-0001', location: '留样库位 2001-RYL-01', storageCondition: '密闭、干燥处', keepRule: '有效期后 6 个月', sampleDate: '2026-07-02', doc311: '49001010000003', expiryDate: '2027-01-02', observeFreq: '每 12 个月', observeTimes: 2, observedTimes: 0, nextObserveDate: '2026-12-03', status: 'inStore', destroyDesc: '', destroyDoc: '', destroyTime: '', ruleSnapshot: { origin: { keepRule: '有效期后 6 个月', observeFreq: '每 12 个月', observeTimes: 2, storageCondition: '密闭、干燥处', sampleQty: '0.300' }, actual: { keepRule: '有效期后 6 个月', observeFreq: '每 12 个月', observeTimes: 2, storageCondition: '密闭、干燥处', retainQty: 0.3 }, reason: '' } },
        { id: 'RS-2026-0004', plant: '2002', materialCode: 'MAT-30002', materialName: '丹红注射液', sapBatch: 'SAP-BT-20260518', batchNo: '100000012308', retainQty: '4.000', unit: '支', sourceLocation: '2002-0003', location: '阴凉留样柜 2002-LY-01', storageCondition: '避光、阴凉处（2~8℃）', keepRule: '有效期后 1 年', sampleDate: '2026-07-10', doc311: '49001010000004', expiryDate: '2027-07-10', observeFreq: '每 6 个月', observeTimes: 6, observedTimes: 1, nextObserveDate: '2027-01-10', status: 'inStore', destroyDesc: '', destroyDoc: '', destroyTime: '', ruleSnapshot: { origin: { keepRule: '有效期后 1 年', observeFreq: '每 6 个月', observeTimes: 6, storageCondition: '避光、阴凉处（2~8℃）', sampleQty: '4.000' }, actual: { keepRule: '有效期后 1 年', observeFreq: '每 6 个月', observeTimes: 6, storageCondition: '避光、阴凉处（2~8℃）', retainQty: 4 }, reason: '' } },
        { id: 'RS-2026-0005', plant: '1000', materialCode: 'MAT-10012', materialName: '阿莫西林原料药', sapBatch: 'SAP-BT-20260602', batchNo: '100000012312', retainQty: '1.500', unit: 'KG', sourceLocation: '1000-0003', location: '留样库位 1000-RYL-03', storageCondition: '阴凉干燥处（≤25℃，RH≤60%）', keepRule: '有效期后 1 年', sampleDate: '2025-06-10', doc311: '49001010000005', expiryDate: '2027-06-10', observeFreq: '每 3 个月', observeTimes: 12, observedTimes: 5, nextObserveDate: '2026-12-20', status: 'inStore', destroyDesc: '', destroyDoc: '', destroyTime: '', observeLogs: [
          { time: '2025-06-10 09:20:00', by: '张慧', result: 'normal', desc: '', remark: '外观性状正常', notificationId: '' },
          { time: '2025-09-10 09:25:00', by: '张慧', result: 'normal', desc: '', remark: '目检正常', notificationId: '' },
          { time: '2025-12-10 09:30:00', by: '张慧', result: 'normal', desc: '', remark: '目检正常', notificationId: '' },
          { time: '2026-03-10 09:35:00', by: '张慧', result: 'normal', desc: '', remark: '目检正常', notificationId: '' },
          { time: '2026-06-10 09:40:00', by: '张慧', result: 'abnormal', desc: '可见轻微色斑', remark: '已升级留样异常通知单，待复测', notificationId: 'QN-2026-0004' }
        ], ruleSnapshot: { origin: { keepRule: '有效期后 1 年', observeFreq: '每 3 个月', observeTimes: 12, storageCondition: '阴凉干燥处（≤25℃，RH≤60%）', sampleQty: '1.500' }, actual: { keepRule: '有效期后 1 年', observeFreq: '每 3 个月', observeTimes: 12, storageCondition: '阴凉干燥处（≤25℃，RH≤60%）', retainQty: 1.5 }, reason: '' } },
        { id: 'RS-2026-0006', plant: '2001', materialCode: 'MAT-20008', materialName: '对乙酰氨基酚片', sapBatch: 'SAP-BT-20250615', batchNo: '100000012201', retainQty: '3.000', unit: '盒', sourceLocation: '2001-0004', location: '留样库位 2001-RYL-06', storageCondition: '密封、室温（10~30℃）', keepRule: '有效期后 1 年', sampleDate: '2024-06-18', doc311: '49001010000006', expiryDate: '2026-06-18', observeFreq: '每 6 个月', observeTimes: 6, observedTimes: 6, nextObserveDate: '2027-06-18', status: 'inStore', destroyDesc: '', destroyDoc: '', destroyTime: '', observeLogs: [
          { time: '2024-06-18 10:00:00', by: '王强', result: 'normal', desc: '', remark: '首次目检正常', notificationId: '' },
          { time: '2024-12-18 10:00:00', by: '王强', result: 'normal', desc: '', remark: '目检正常', notificationId: '' },
          { time: '2025-06-18 10:00:00', by: '王强', result: 'normal', desc: '', remark: '目检正常', notificationId: '' },
          { time: '2025-12-18 10:00:00', by: '李静', result: 'normal', desc: '', remark: '目检正常', notificationId: '' },
          { time: '2026-06-18 10:00:00', by: '李静', result: 'normal', desc: '', remark: '目检正常', notificationId: '' },
          { time: '2027-06-18 10:00:00', by: '李静', result: 'normal', desc: '', remark: '第六次目检正常，观察完成', notificationId: '' }
        ], ruleSnapshot: { origin: { keepRule: '有效期后 1 年', observeFreq: '每 6 个月', observeTimes: 6, storageCondition: '密封、室温（10~30℃）', sampleQty: '3.000' }, actual: { keepRule: '有效期后 1 年', observeFreq: '每 6 个月', observeTimes: 6, storageCondition: '密封、室温（10~30℃）', retainQty: 3 }, reason: '' } },
        { id: 'RS-2026-0007', plant: '2002', materialCode: 'MAT-30005', materialName: '丹参注射液', sapBatch: 'SAP-BT-20250710', batchNo: '100000012207', retainQty: '6.000', unit: '支', sourceLocation: '2002-0002', location: '阴凉留样柜 2002-LY-02', storageCondition: '避光、阴凉处（2~8℃）', keepRule: '有效期后 1 年', sampleDate: '2025-07-10', doc311: '49001010000007', expiryDate: '2027-07-10', observeFreq: '每 12 个月', observeTimes: 3, observedTimes: 2, nextObserveDate: '2026-10-20', status: 'inStore', destroyDesc: '', destroyDoc: '', destroyTime: '', observeLogs: [
          { time: '2025-07-10 09:00:00', by: '王质检', result: 'normal', desc: '', remark: '首次目检正常', notificationId: '' },
          { time: '2026-07-10 15:20:00', by: '王质检', result: 'abnormal', desc: '可见异物', remark: '已升级留样异常通知单', notificationId: 'QN-2026-0005', correctedAt: '2026-07-15 10:00:00', correctedBy: '李经理', correctedDesc: '复测未见异物，判定为观察误差', correctedRemark: '更正结论：正常', correctedReason: '显微复核 + 留样复测' }
        ], ruleSnapshot: { origin: { keepRule: '有效期后 1 年', observeFreq: '每 12 个月', observeTimes: 3, storageCondition: '避光、阴凉处（2~8℃）', sampleQty: '6.000' }, actual: { keepRule: '有效期后 1 年', observeFreq: '每 12 个月', observeTimes: 3, storageCondition: '避光、阴凉处（2~8℃）', retainQty: 6 }, reason: '' } },
        { id: 'RS-2026-0008', plant: '1000', materialCode: 'MAT-10015', materialName: '微晶纤维素辅料', sapBatch: 'SAP-BT-20260315', batchNo: '100000012415', retainQty: '5.000', unit: 'KG', sourceLocation: '1000-0004', location: '留样库位 1000-RYL-08', storageCondition: '密闭、干燥处', keepRule: '有效期后 6 个月', sampleDate: '2026-03-15', doc311: '49001010000008', expiryDate: '2026-09-15', observeFreq: '每 12 个月', observeTimes: 2, observedTimes: 0, nextObserveDate: '2027-03-15', status: 'inStore', destroyDesc: '', destroyDoc: '', destroyTime: '', observeLogs: [], ruleSnapshot: { origin: { keepRule: '有效期后 6 个月', observeFreq: '每 12 个月', observeTimes: 2, storageCondition: '密闭、干燥处', sampleQty: '5.000' }, actual: { keepRule: '有效期后 6 个月', observeFreq: '每 12 个月', observeTimes: 2, storageCondition: '密闭、干燥处', retainQty: 5 }, reason: '' } },
        { id: 'RS-2026-0009', plant: '2001', materialCode: 'MAT-20011', materialName: '盐酸二甲双胍缓释胶囊', sapBatch: 'SAP-BT-20250630', batchNo: '100000012209', retainQty: '2.500', unit: '盒', sourceLocation: '2001-0005', location: '留样库位 2001-RYL-09', storageCondition: '密封、室温（10~30℃）', keepRule: '有效期后 1 年', sampleDate: '2025-06-30', doc311: '49001010000009', expiryDate: '2027-06-30', observeFreq: '每 6 个月', observeTimes: 6, observedTimes: 3, nextObserveDate: '2026-12-30', status: 'inStore', destroyDesc: '', destroyDoc: '', destroyTime: '', observeLogs: [
          { time: '2025-06-30 10:00:00', by: '李静', result: 'normal', desc: '', remark: '首次目检正常', notificationId: '' },
          { time: '2025-12-30 10:00:00', by: '李静', result: 'normal', desc: '', remark: '目检正常', notificationId: '' },
          { time: '2026-06-30 10:00:00', by: '李静', result: 'normal', desc: '', remark: '目检正常', notificationId: '' }
        ], ruleSnapshot: { origin: { keepRule: '有效期后 1 年', observeFreq: '每 12 个月', observeTimes: 3, storageCondition: '密封、室温（10~30℃）', sampleQty: '2.500' }, actual: { keepRule: '有效期后 1 年', observeFreq: '每 6 个月', observeTimes: 6, storageCondition: '密封、室温（10~30℃）', retainQty: 2.5 }, reason: '按年度质量回顾提高观察频次：12 个月 → 6 个月，观察次数 3 → 6' } },
        { id: 'RS-2026-0010', plant: '2002', materialCode: 'MAT-30008', materialName: '冻干人用狂犬病疫苗', sapBatch: 'SAP-BT-20251105', batchNo: '100000012210', retainQty: '8.000', unit: '瓶', sourceLocation: '2002-0004', location: '冷藏留样柜 2002-LC-01', storageCondition: '冷藏（2~8℃，避光）', keepRule: '放行后 3 年', sampleDate: '2025-11-05', doc311: '49001010000010', expiryDate: '2028-11-05', observeFreq: '每 3 个月', observeTimes: 12, observedTimes: 4, nextObserveDate: '2026-11-05', status: 'inStore', destroyDesc: '', destroyDoc: '', destroyTime: '', observeLogs: [
          { time: '2025-11-05 09:30:00', by: '王质检', result: 'normal', desc: '', remark: '首次目检正常', notificationId: '' },
          { time: '2026-02-05 09:30:00', by: '王质检', result: 'normal', desc: '', remark: '目检正常，冷链温度记录合规', notificationId: '' },
          { time: '2026-05-05 09:30:00', by: '王质检', result: 'normal', desc: '', remark: '目检正常', notificationId: '' },
          { time: '2026-08-05 09:30:00', by: '王质检', result: 'normal', desc: '', remark: '目检正常', notificationId: '' }
        ], ruleSnapshot: { origin: { keepRule: '放行后 3 年', observeFreq: '每 3 个月', observeTimes: 12, storageCondition: '冷藏（2~8℃，避光）', sampleQty: '8.000' }, actual: { keepRule: '放行后 3 年', observeFreq: '每 3 个月', observeTimes: 12, storageCondition: '冷藏（2~8℃，避光）', retainQty: 8 }, reason: '' } },
        { id: 'RS-2026-0011', plant: '1000', materialCode: 'MAT-10005', materialName: '布洛芬原料药', sapBatch: 'SAP-BT-20240520', batchNo: '100000011101', retainQty: '0.500', unit: 'KG', sourceLocation: '1000-0001', location: '留样库位 1000-RYL-01', storageCondition: '阴凉干燥处（≤25℃，RH≤60%）', keepRule: '有效期后 1 年', sampleDate: '2024-05-20', doc311: '49001010000011', expiryDate: '2026-05-20', observeFreq: '每 12 个月', observeTimes: 3, observedTimes: 3, nextObserveDate: '', status: 'destroyed', destroyDesc: '有效期届满，按 SOP-QA-023 申请到期销毁', destroyDoc: '551-49001010000011', destroyTime: '2026-06-18 10:30:00', destroyQty: 0.5, postDate: '2026-06-18', observeLogs: [
          { time: '2024-05-20 09:20:00', by: '张慧', result: 'normal', desc: '', remark: '首次目检正常', notificationId: '' },
          { time: '2025-05-20 09:20:00', by: '张慧', result: 'normal', desc: '', remark: '目检正常', notificationId: '' },
          { time: '2026-05-20 09:20:00', by: '张慧', result: 'normal', desc: '', remark: '到期前目检正常', notificationId: '' }
        ], ruleSnapshot: { origin: { keepRule: '有效期后 1 年', observeFreq: '每 12 个月', observeTimes: 3, storageCondition: '阴凉干燥处（≤25℃，RH≤60%）', sampleQty: '0.500' }, actual: { keepRule: '有效期后 1 年', observeFreq: '每 12 个月', observeTimes: 3, storageCondition: '阴凉干燥处（≤25℃，RH≤60%）', retainQty: 0.5 }, reason: '' } },
        { id: 'RS-2026-0012', plant: '2001', materialCode: 'MAT-20003', materialName: '维生素C片', sapBatch: 'SAP-BT-20250115', batchNo: '100000011102', retainQty: '2.000', unit: '瓶', sourceLocation: '2001-0001', location: '留样库位 2001-RYL-02', storageCondition: '密闭、避光、干燥处', keepRule: '有效期后 6 个月', sampleDate: '2025-01-15', doc311: '49001010000012', expiryDate: '2026-01-15', observeFreq: '每 12 个月', observeTimes: 2, observedTimes: 2, nextObserveDate: '', status: 'destroyed', destroyDesc: '留样到期且历次观察合格，例行销毁', destroyDoc: '551-49001010000012', destroyTime: '2026-03-05 14:20:00', destroyQty: 2, postDate: '2026-03-05', observeLogs: [
          { time: '2025-01-15 10:00:00', by: '王强', result: 'normal', desc: '', remark: '首次目检正常', notificationId: '' },
          { time: '2026-01-15 10:00:00', by: '王强', result: 'normal', desc: '', remark: '到期目检正常', notificationId: '' }
        ], ruleSnapshot: { origin: { keepRule: '有效期后 6 个月', observeFreq: '每 12 个月', observeTimes: 2, storageCondition: '密闭、避光、干燥处', sampleQty: '2.000' }, actual: { keepRule: '有效期后 6 个月', observeFreq: '每 12 个月', observeTimes: 2, storageCondition: '密闭、避光、干燥处', retainQty: 2 }, reason: '' } },
        { id: 'RS-2026-0013', plant: '2002', materialCode: 'MAT-30002', materialName: '丹红注射液', sapBatch: 'SAP-BT-20230710', batchNo: '100000010103', retainQty: '4.000', unit: '支', sourceLocation: '2002-0003', location: '阴凉留样柜 2002-LY-01', storageCondition: '避光、阴凉处（2~8℃）', keepRule: '放行后 3 年', sampleDate: '2023-07-10', doc311: '49001010000013', expiryDate: '2026-07-10', observeFreq: '每 6 个月', observeTimes: 6, observedTimes: 6, nextObserveDate: '', status: 'destroyed', destroyDesc: '保存期满，完成全部 6 次观察后销毁', destroyDoc: '551-49001010000013', destroyTime: '2026-08-22 09:10:00', destroyQty: 4, postDate: '2026-08-22', observeLogs: [
          { time: '2023-07-10 09:00:00', by: '王质检', result: 'normal', desc: '', remark: '首次目检正常', notificationId: '' },
          { time: '2024-01-10 09:00:00', by: '王质检', result: 'normal', desc: '', remark: '目检正常', notificationId: '' },
          { time: '2024-07-10 09:00:00', by: '王质检', result: 'normal', desc: '', remark: '目检正常', notificationId: '' },
          { time: '2025-01-10 09:00:00', by: '王质检', result: 'normal', desc: '', remark: '目检正常', notificationId: '' },
          { time: '2025-07-10 09:00:00', by: '王质检', result: 'normal', desc: '', remark: '目检正常', notificationId: '' },
          { time: '2026-01-10 09:00:00', by: '王质检', result: 'normal', desc: '', remark: '第六次目检正常', notificationId: '' }
        ], ruleSnapshot: { origin: { keepRule: '放行后 3 年', observeFreq: '每 6 个月', observeTimes: 6, storageCondition: '避光、阴凉处（2~8℃）', sampleQty: '4.000' }, actual: { keepRule: '放行后 3 年', observeFreq: '每 6 个月', observeTimes: 6, storageCondition: '避光、阴凉处（2~8℃）', retainQty: 4 }, reason: '' } },
        { id: 'RS-2026-0014', plant: '1000', materialCode: 'MAT-10020', materialName: '头孢克肟原料药', sapBatch: 'SAP-BT-20250801', batchNo: '100000012214', retainQty: '0.750', unit: 'KG', sourceLocation: '1000-0005', location: '留样库位 1000-RYL-10', storageCondition: '阴凉干燥处（≤25℃，RH≤60%）', keepRule: '有效期后 1 年', sampleDate: '2025-08-01', doc311: '49001010000014', expiryDate: '2027-08-01', observeFreq: '每 12 个月', observeTimes: 3, observedTimes: 3, nextObserveDate: '2027-08-01', status: 'inStore', destroyDesc: '', destroyDoc: '', destroyTime: '', observeLogs: [
          { time: '2025-08-01 09:20:00', by: '张慧', result: 'normal', desc: '', remark: '首次目检正常', notificationId: '' },
          { time: '2026-08-01 09:20:00', by: '张慧', result: 'normal', desc: '', remark: '目检正常', notificationId: '' },
          { time: '2026-12-01 09:20:00', by: '张慧', result: 'normal', desc: '', remark: '加严目检正常', notificationId: '' }
        ], ruleSnapshot: { origin: { keepRule: '有效期后 1 年', observeFreq: '每 12 个月', observeTimes: 3, storageCondition: '阴凉干燥处（≤25℃，RH≤60%）', sampleQty: '0.750' }, actual: { keepRule: '有效期后 1 年', observeFreq: '每 12 个月', observeTimes: 3, storageCondition: '阴凉干燥处（≤25℃，RH≤60%）', retainQty: 0.75 }, reason: '' } },
        { id: 'RS-2026-0015', plant: '2001', materialCode: 'MAT-20015', materialName: '阿莫西林双氯西林钠胶囊', sapBatch: 'SAP-BT-20251205', batchNo: '100000012215', retainQty: '4.000', unit: '盒', sourceLocation: '2001-0006', location: '留样库位 2001-RYL-12', storageCondition: '密封、室温（10~30℃）', keepRule: '有效期后 1 年', sampleDate: '2025-12-05', doc311: '49001010000015', expiryDate: '2027-12-05', observeFreq: '每 3 个月', observeTimes: 12, observedTimes: 1, nextObserveDate: '2026-12-05', status: 'inStore', destroyDesc: '', destroyDoc: '', destroyTime: '', observeLogs: [
          { time: '2025-12-05 10:00:00', by: '李静', result: 'normal', desc: '', remark: '首次目检正常', notificationId: '' }
        ], ruleSnapshot: { origin: { keepRule: '有效期后 1 年', observeFreq: '每 3 个月', observeTimes: 12, storageCondition: '密封、室温（10~30℃）', sampleQty: '4.000' }, actual: { keepRule: '有效期后 1 年', observeFreq: '每 3 个月', observeTimes: 12, storageCondition: '密封、室温（10~30℃）', retainQty: 4 }, reason: '' } },
        { id: 'RS-2026-0016', plant: '2002', materialCode: 'MAT-30012', materialName: '氯化钠注射液', sapBatch: 'SAP-BT-20260228', batchNo: '100000012216', retainQty: '10.000', unit: '袋', sourceLocation: '2002-0005', location: '留样库位 2002-RYL-05', storageCondition: '室温（10~30℃），避光', keepRule: '有效期后 1 年', sampleDate: '2026-02-28', doc311: '49001010000016', expiryDate: '2028-02-28', observeFreq: '每 6 个月', observeTimes: 6, observedTimes: 2, nextObserveDate: '2027-02-28', status: 'inStore', destroyDesc: '', destroyDoc: '', destroyTime: '', observeLogs: [
          { time: '2026-02-28 09:10:00', by: '王质检', result: 'normal', desc: '', remark: '首次目检正常', notificationId: '' },
          { time: '2026-08-28 09:10:00', by: '王质检', result: 'normal', desc: '', remark: '目检正常', notificationId: '' }
        ], ruleSnapshot: { origin: { keepRule: '有效期后 1 年', observeFreq: '每 6 个月', observeTimes: 6, storageCondition: '室温（10~30℃），避光', sampleQty: '10.000' }, actual: { keepRule: '有效期后 1 年', observeFreq: '每 6 个月', observeTimes: 6, storageCondition: '室温（10~30℃），避光', retainQty: 10 }, reason: '' } }
      ],
      notifications: [
        { id: 'QN-2026-0001', type: 'oos', title: '葡萄糖原料含量测定结果超标（OOS）', plant: '1000', sourceType: 'IB', sourceNo: '100000012303', priority: '高', status: 'proc', desc: 'HPLC 含量测定 93.6%（标准 95.0~105.0%），初测不合格。按 SOP-QC-006 启动 OOS 调查：实验室差错评估进行中，留置对照样品复测待安排。', createdBy: '张工', createTime: '2026-06-16 15:20:00', actions: [
          { time: '2026-06-16 15:20:00', by: '张工', text: '创建 OOS 调查通知单，关联检验批 100000012303' },
          { time: '2026-06-17 09:40:00', by: '李经理', text: '完成第一阶段实验室差错评估：未发现明显计算/仪器差错，进入第二阶段生产调查' }
        ], closedBy: '', closedTime: '', closeDesc: '' },
        { id: 'QN-2026-0002', type: 'stability', title: '布洛芬缓释胶囊 2026 年度长期稳定性考察', plant: '2001', sourceType: 'STAB', sourceNo: 'ST-2026-012', priority: '中', status: 'proc', desc: '作为稳定性研究抬头单据：汇总 0/3/6 月检验批与趋势结论，到点取样由 MES 排程生成 89 型手工检验批，批号回填本通知单凭证流。', createdBy: '王质检', createTime: '2026-06-01 10:00:00', actions: [
          { time: '2026-06-01 10:00:00', by: '王质检', text: '创建稳定性研究通知单，关联稳定性研究 ST-2026-012' },
          { time: '2026-09-05 14:00:00', by: '王质检', text: '6 月加速条件 90%RH 数据已回填，暂无 OOT' }
        ], closedBy: '', closedTime: '', closeDesc: '' },
        { id: 'QN-2026-0003', type: 'other', title: '物料标签打印模糊问题核实', plant: '2001', sourceType: 'NONE', sourceNo: '', priority: '低', status: 'closed', desc: '留样室反映部分留样标签打印模糊，核实为碳粉不足，已更换并重新打印补贴。', createdBy: '李工', createTime: '2026-05-12 08:30:00', actions: [
          { time: '2026-05-12 08:30:00', by: '李工', text: '创建通知单' }
        ], closedBy: '李经理', closedTime: '2026-05-13 16:00:00', closeDesc: '标签已重新打印补贴，无需进一步措施。' },
        { id: 'QN-2026-0004', type: 'sample', title: '阿莫西林原料药留样目检可见色斑', plant: '1000', sourceType: 'RS', sourceNo: 'RS-2026-0005', priority: '中', status: 'proc', desc: '留样记录 RS-2026-0005 第 5 次目检发现可见轻微色斑，按 SOP 升级留样异常通知单，待安排复测确认。', createdBy: '张慧', createTime: '2026-06-10 09:45:00', actions: [
          { time: '2026-06-10 09:45:00', by: '张慧', text: '留样目检异常（可见色斑），自动升级留样异常通知单，关联 RS-2026-0005' },
          { time: '2026-06-12 14:10:00', by: '李经理', text: '已安排复测，取样送理化室，结果待出' }
        ], closedBy: '', closedTime: '', closeDesc: '' },
        { id: 'QN-2026-0005', type: 'sample', title: '丹参注射液留样可见异物（已更正为观察误差）', plant: '2002', sourceType: 'RS', sourceNo: 'RS-2026-0007', priority: '高', status: 'closed', desc: '留样记录 RS-2026-0007 第 2 次观察报告可见异物，升级通知单；经显微复核与留样复测未见异物，判定为观察误差，观察结论更正为正常。', createdBy: '王质检', createTime: '2026-07-10 15:25:00', actions: [
          { time: '2026-07-10 15:25:00', by: '王质检', text: '留样观察异常（可见异物），自动升级留样异常通知单，关联 RS-2026-0007' },
          { time: '2026-07-15 10:05:00', by: '李经理', text: '显微复核 + 留样复测未见异物，判定观察误差，按 GMP 数据完整性更正原观察记录' }
        ], closedBy: '李经理', closedTime: '2026-07-15 10:10:00', closeDesc: '复核确认无质量问题，原记录已留痕更正，通知单结案。' }
      ]
    };
  },

  // ==================== 留样记录 ====================
  getRetentionRecords() {
    const list = this.load().retention;
    // 兼容旧数据：补齐 311 移出地点 / 保存条件 / 期限规则 / 规则快照
    list.forEach(r => {
      if (r.sourceLocation === undefined) r.sourceLocation = (r.plant || '') + '-0001';
      if (r.storageCondition === undefined) r.storageCondition = '阴凉干燥处';
      if (r.keepRule === undefined) r.keepRule = '有效期后 1 年';
      if (r.ruleSnapshot === undefined) r.ruleSnapshot = {
        origin: null,
        actual: {
          keepRule: r.keepRule, observeFreq: r.observeFreq, observeTimes: r.observeTimes,
          storageCondition: r.storageCondition, retainQty: Number(r.retainQty)
        },
        reason: ''
      };
    });
    return list;
  },
  updateRetentionRecord(id, patch) {
    const r = this.getRetentionRecords().find(x => x.id === id);
    if (r) { Object.assign(r, patch); this.save(); }
    return r;
  },

  // 检验批 311 过账成功后自动生成留样记录（每次取样留样一条，GMP 225 条观察链入口）
  // form：取样弹窗里带出并可改的留样规则值；记录上同时留「规则原值 + 本次实际值 + 调整说明」
  createFromSampling(b, retainQty, postDate, doc311, rule, form) {
    const db = this.load();
    const id = 'RS-2026-' + String(db.retentionSeq++).padStart(4, '0');
    const sd = rec_sampleDate(postDate);
    const f = form || {};
    const keep = f.keep || (rule && rule.keepRule) || '有效期后 1 年';
    const freq = f.freq || (rule && rule.observeFreq) || '每 12 个月';
    const times = Number(f.times) || (rule && rule.observeTimes) || 3;
    const cond = f.cond || (rule && rule.storageCondition) || '阴凉干燥处';
    const sourceLoc = f.sourceLoc || ((b.plant || '') + '-0001');
    const targetLoc = f.targetLoc || ('留样库位 ' + b.plant + '-RYL-01');
    // 到期日：期限规则近似按取样日 + 月数（原型口径；真系统按有效期后 N 月）
    const exp = this._addMonths(sd, this._keepMonths(keep));
    const rec = {
      id, plant: b.plant, materialCode: b.materialCode, materialName: b.materialName,
      sapBatch: b.sapBatch || '', batchNo: b.batchNo,
      retainQty: retainQty.toFixed(3), unit: b.unit || '',
      sourceLocation: sourceLoc, location: targetLoc,
      storageCondition: cond, keepRule: keep,
      sampleDate: sd, doc311: doc311 || '', expiryDate: exp,
      observeFreq: freq, observeTimes: times,
      observedTimes: 0, nextObserveDate: this._addMonths(sd, this._freqMonths(freq)),
      status: 'inStore', destroyDesc: '', destroyDoc: '', destroyTime: '',
      ruleSnapshot: {
        origin: rule ? {
          keepRule: rule.keepRule, observeFreq: rule.observeFreq,
          observeTimes: rule.observeTimes || 3, storageCondition: rule.storageCondition,
          sampleQty: rule.sampleQty
        } : null,
        actual: {
          keepRule: keep, observeFreq: freq, observeTimes: times,
          storageCondition: cond, retainQty: Number(retainQty.toFixed(3)),
          sourceLocation: sourceLoc, targetLocation: targetLoc
        },
        reason: f.reason || ''
      }
    };
    db.retention.unshift(rec);
    this.save();
    return rec;
  },
  _keepMonths(rule) {
    if (rule === '有效期后 6 个月') return 6;
    if (rule === '放行后 3 年') return 36;
    return 24; // 有效期后 1 年（原型近似）
  },
  _freqMonths(f) { return f === '每 6 个月' ? 6 : (f === '每 3 个月' ? 3 : 12); },
  _addMonths(dateStr, m) {
    const d = new Date((dateStr || '') + 'T00:00:00');
    if (isNaN(d)) return '—';
    d.setMonth(d.getMonth() + m);
    return d.toISOString().slice(0, 10);
  },

  // ==================== 质量通知单 ====================
  getNotifications() { return this.load().notifications; },
  addNotification(n) {
    const db = this.load();
    const id = 'QN-2026-' + String(db.notifySeq++).padStart(4, '0');
    const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
    const rec = Object.assign({
      id, status: 'open', priority: '中',
      createdBy: (window.currentUser && window.currentUser.name) || '当前用户', createTime: now,
      actions: [{ time: now, by: (window.currentUser && window.currentUser.name) || '当前用户', text: '创建通知单' }],
      closedBy: '', closedTime: '', closeDesc: ''
    }, n);
    db.notifications.unshift(rec);
    this.save();
    return rec;
  },
  updateNotification(id, patch) {
    const n = this.getNotifications().find(x => x.id === id);
    if (n) { Object.assign(n, patch); this.save(); }
    return n;
  },
  // 追加处理记录
  addAction(id, text) {
    const n = this.getNotifications().find(x => x.id === id);
    if (!n) return;
    n.actions = n.actions || [];
    n.actions.push({ time: new Date().toISOString().replace('T', ' ').slice(0, 19), by: (window.currentUser && window.currentUser.name) || '当前用户', text });
    this.save();
  }
};

// helper：取样日（避免对象字面量内自引用）
function rec_sampleDate(d) { return d || new Date().toISOString().slice(0, 10); }
