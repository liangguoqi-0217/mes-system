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
  _KEY: 'mes_qm_store_v1',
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
      retentionSeq: 5,
      notifySeq: 4,
      retention: [
        { id: 'RS-2026-0001', plant: '1000', materialCode: 'MAT-10005', materialName: '布洛芬原料药', sapBatch: 'SAP-BT-20260501', batchNo: '100000012301', retainQty: '0.500', unit: 'KG', sourceLocation: '1000-0001', location: '留样库位 1000-RYL-01', storageCondition: '阴凉干燥处（≤25℃，RH≤60%）', keepRule: '有效期后 1 年', sampleDate: '2026-06-20', doc311: '49001010000001', expiryDate: '2028-06-20', observeFreq: '每 12 个月', observeTimes: 3, observedTimes: 1, nextObserveDate: '2026-12-15', status: 'inStore', destroyDesc: '', destroyDoc: '', destroyTime: '', ruleSnapshot: { origin: { keepRule: '有效期后 1 年', observeFreq: '每 12 个月', observeTimes: 3, storageCondition: '阴凉干燥处（≤25℃，RH≤60%）', sampleQty: '0.500' }, actual: { keepRule: '有效期后 1 年', observeFreq: '每 12 个月', observeTimes: 3, storageCondition: '阴凉干燥处（≤25℃，RH≤60%）', retainQty: 0.5 }, reason: '' } },
        { id: 'RS-2026-0002', plant: '2001', materialCode: 'MAT-20002', materialName: '布洛芬缓释胶囊', sapBatch: 'SAP-BT-20260505', batchNo: '100000012305', retainQty: '2.000', unit: '盒', sourceLocation: '2001-0002', location: '留样库位 2001-RYL-02', storageCondition: '密封、室温（10~30℃）', keepRule: '有效期后 1 年', sampleDate: '2026-06-25', doc311: '49001010000002', expiryDate: '2028-06-25', observeFreq: '每 12 个月', observeTimes: 3, observedTimes: 2, nextObserveDate: '2026-12-08', status: 'inStore', destroyDesc: '', destroyDoc: '', destroyTime: '', ruleSnapshot: { origin: { keepRule: '有效期后 1 年', observeFreq: '每 12 个月', observeTimes: 3, storageCondition: '密封、室温（10~30℃）', sampleQty: '2.000' }, actual: { keepRule: '有效期后 1 年', observeFreq: '每 12 个月', observeTimes: 3, storageCondition: '密封、室温（10~30℃）', retainQty: 2 }, reason: '' } },
        { id: 'RS-2026-0003', plant: '2001', materialCode: 'MAT-10009', materialName: '甘露醇辅料', sapBatch: 'SAP-BT-20260511', batchNo: '100000012306', retainQty: '0.300', unit: 'KG', sourceLocation: '2001-0001', location: '留样库位 2001-RYL-01', storageCondition: '密闭、干燥处', keepRule: '有效期后 6 个月', sampleDate: '2026-07-02', doc311: '49001010000003', expiryDate: '2027-01-02', observeFreq: '每 12 个月', observeTimes: 2, observedTimes: 0, nextObserveDate: '2026-12-03', status: 'inStore', destroyDesc: '', destroyDoc: '', destroyTime: '', ruleSnapshot: { origin: { keepRule: '有效期后 6 个月', observeFreq: '每 12 个月', observeTimes: 2, storageCondition: '密闭、干燥处', sampleQty: '0.300' }, actual: { keepRule: '有效期后 6 个月', observeFreq: '每 12 个月', observeTimes: 2, storageCondition: '密闭、干燥处', retainQty: 0.3 }, reason: '' } },
        { id: 'RS-2026-0004', plant: '2002', materialCode: 'MAT-30002', materialName: '丹红注射液', sapBatch: 'SAP-BT-20260518', batchNo: '100000012308', retainQty: '4.000', unit: '支', sourceLocation: '2002-0003', location: '阴凉留样柜 2002-LY-01', storageCondition: '避光、阴凉处（2~8℃）', keepRule: '有效期后 1 年', sampleDate: '2026-07-10', doc311: '49001010000004', expiryDate: '2027-07-10', observeFreq: '每 6 个月', observeTimes: 6, observedTimes: 1, nextObserveDate: '2027-01-10', status: 'inStore', destroyDesc: '', destroyDoc: '', destroyTime: '', ruleSnapshot: { origin: { keepRule: '有效期后 1 年', observeFreq: '每 6 个月', observeTimes: 6, storageCondition: '避光、阴凉处（2~8℃）', sampleQty: '4.000' }, actual: { keepRule: '有效期后 1 年', observeFreq: '每 6 个月', observeTimes: 6, storageCondition: '避光、阴凉处（2~8℃）', retainQty: 4 }, reason: '' } }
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
        ], closedBy: '李经理', closedTime: '2026-05-13 16:00:00', closeDesc: '标签已重新打印补贴，无需进一步措施。' }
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
