// ===== 检验批管理页面 =====
// PRD v2.0 - 质量管理 → 质量检验 → 检验批管理
// v2.2 - 2026-07-07: 移除跨工厂检验协同功能（协同按钮/弹窗/生成确认）
// v3.0 - 2026-10-20: 重构检验批生成模式
// v3.1 - 2026-11-16: 检验批创建方向反转——全部由 MES 发起
//    · 所有检验批（01/02/03/04/05/06/08/89）均由 MES 发起创建：
//      MES 调用 SAP「申请检验批」接口 → SAP 校验数据并返回检验批号 → MES 落库
//    · 与 SAP 之间只有这一个创建接口，不存在定时抓取/同步任务（页签已删除）
//    · 检验结果实时回传 SAP；取样 331/311 过账不变
// v3.2 - 2026-12-04:
//    · 终态批（已关闭/已取消）禁止取样，行按钮改为「复测」→ 引导新建 89 手工批（SAP 决策后结果不可改）
//    · 311 过账成功自动生成留样记录（QmStore，留样最小闭环）
//    · 使用决策仅作记录，不与库存挂钩（不触发库存过账、不回写 SAP）；清理文件头重复的 statusFlow 定义
// MES ↔ SAP QM 检验类型对照表（2026-12-05）
// 码值与 SAP Inspection Type 一一对应；lotOrigin 为 SAP 检验批来源；建批/选计划/结果回写均以此为准
const IB_INSPECT_TYPE_MAP = {
  '01': { sapType:'01', lotOrigin:'01', name:'采购收货检验', sourceDocType:'MAT_DOC',    bindObject:'物料+批次',   purpose:'来料检验',       note:'采购订单收货（PO GR）' },
  '02': { sapType:'02', lotOrigin:'02', name:'生产订单检验', sourceDocType:'PROD_ORDER', bindObject:'订单+工序',   purpose:'过程检验',       note:'SAP 02=生产订单检验，与 04 生产收货区分' },
  '03': { sapType:'03', lotOrigin:'03', name:'生产过程检验', sourceDocType:'PROD_ORDER', bindObject:'订单+工序',   purpose:'过程/中间品检验', note:'过程检 In-process inspection' },
  '04': { sapType:'04', lotOrigin:'04', name:'生产收货检验', sourceDocType:'PROD_ORDER', bindObject:'物料+批次',   purpose:'成品检验',       note:'生产订单收货（生产入库）' },
  '05': { sapType:'05', lotOrigin:'05', name:'库存转储检验', sourceDocType:'MAT_DOC',    bindObject:'物料+批次',   purpose:'转储收货检验',   note:'Stock transfer receipt' },
  '06': { sapType:'06', lotOrigin:'06', name:'销售交货检验', sourceDocType:'DELIVERY',   bindObject:'交货单+物料', purpose:'发货检验',       note:'Delivery inspection' },
  '07': { sapType:'07', lotOrigin:'07', name:'其他收货检验', sourceDocType:'MAT_DOC',    bindObject:'物料+批次',   purpose:'其他收货检验',   note:'Other receipts' },
  '08': { sapType:'08', lotOrigin:'08', name:'退货/复检检验', sourceDocType:'NONE',      bindObject:'物料+批次',   purpose:'复检',           note:'退货交货检验，原型用作复检批' },
  '89': { sapType:'89', lotOrigin:'—',  name:'手工检验批',   sourceDocType:'NONE',      bindObject:'物料+批次',   purpose:'无来源手工建批', note:'无来源单据，MES 手工创建' }
};

// 结果记录方式：与 SAP 回写粒度一一对应
const IB_RESULT_MODES = {
  summary: { label:'汇总记录', badge:'badge-blue' },
  single:  { label:'单值记录', badge:'badge-green' },
  point:   { label:'检验点', badge:'badge-purple' }
};

// 检验点维度字段输入控件（按检验标识的 fields 定义生成）
function ibMarkFieldInput(field, pid, key, val, batchId, opNum) {
  const id = `ibMk_${pid}_${key}`;
  const star = field.required ? '<span style="color:#dc2626;">*</span>' : '';
  const evt = `InspectionBatch.onMarkDim('${batchId}','${opNum}','${pid}','${key}',this)`;
  let ctrl;
  if (field.type === 'select') {
    const opts = (field.options||[]).map(o => `<option value="${o}"${o===val?' selected':''}>${o}</option>`).join('');
    ctrl = `<select id="${id}" class="ib-mk-input" style="width:150px;" onchange="${evt}"><option value="">请选择</option>${opts}</select>`;
  } else {
    const t = (field.type === 'date' || field.type === 'time') ? field.type : 'text';
    ctrl = `<input id="${id}" class="ib-mk-input" type="${t}" value="${val||''}" placeholder="${field.ph||''}" style="width:170px;" onchange="${evt}" oninput="${evt}">`;
  }
  return `<div class="ib-mk-field"><label>${star}${field.label}</label>${ctrl}</div>`;
}

const InspectionBatch = {
  _version: '3.4-20261205',
  page: 1, pageSize: 10,
  filtered: [],

  // 是否稳定性来源检验批（用于列表"关联研究"列展示与研究跳转）
  _isStabilityBatch(b) {
    return b.source === 'stability' || b.purposeCode === 'QC-04' || !!b.studyNo;
  },

  // ==================== 检验批状态机 ====================
  // 唯一定义见下方 statusFlow（约 :160 起）——此前此处存在第二套不一致的 statusMeta，已清理（2026-12-04）

  // 是否为终态（终态不出现推进按钮）
  _isFinalStatus(code) {
    const m = this.getStatusMeta(code);
    return !m.next;
  },

  // 检验工序是否全部出结果（2026-12-04：INSP→DONE 前置校验与 submitResult 共用）
  _allInspOpsDone(b) {
    if (b.opResultsMap && Object.keys(b.opResultsMap).length) {
      const plan = this._resolvePlan(b);
      const inspOps = (plan && plan.operations) ? plan.operations.filter(o => o.opType === 'inspection') : [];
      if (inspOps.length > 0) {
        return inspOps.every(o => b.opResultsMap[o.opNum] && b.opResultsMap[o.opNum].length);
      }
    }
    return !!(b.inspectionResults && b.inspectionResults.length > 0);
  },

  // ==================== 检验类型 ====================

  // 检验类型：统一由 IB_INSPECT_TYPE_MAP 派生，码值与 SAP QM 一一对应
  inspectTypeOptions: Object.keys(IB_INSPECT_TYPE_MAP).map(code => {
    const m = IB_INSPECT_TYPE_MAP[code];
    return { code, name:m.name, sapType:m.sapType, lotOrigin:m.lotOrigin,
      sourceDocType:m.sourceDocType, bindObject:m.bindObject };
  }),

  inspectTypeMap: IB_INSPECT_TYPE_MAP,

  sourceDocTypeOptions: [
    { code:'MAT_DOC',    name:'物料凭证' },
    { code:'PROD_ORDER', name:'生产订单' },
    { code:'DELIVERY',   name:'交货单'   },
    { code:'NONE',       name:'无来源'   }
  ],

  getInspectTypeName(code) {
    const t = this.inspectTypeOptions.find(x => x.code === code);
    return t ? `${code} ${t.name}` : code;
  },

  getInspectTypeInfo(code) { return IB_INSPECT_TYPE_MAP[code] || null; },

  // MES ↔ SAP Inspection Type ↔ Lot Origin 对照表（可查看，且与建批/回写共用同一份数据）
  openInspectTypeMap() {
    const rows = Object.keys(IB_INSPECT_TYPE_MAP).map(code => {
      const m = IB_INSPECT_TYPE_MAP[code];
      return `<tr>
        <td><b>${code}</b></td>
        <td style="font-family:monospace;">${m.sapType}</td>
        <td style="font-family:monospace;">${m.lotOrigin}</td>
        <td>${esc(m.name)}</td>
        <td>${esc(m.sourceDocType)}</td>
        <td>${esc(m.bindObject)}</td>
        <td>${esc(m.purpose)}</td>
        <td style="font-size:12px;color:var(--text-secondary);">${esc(m.note)}</td>
      </tr>`;
    }).join('');
    showModal('MES ↔ SAP 检验类型对照表', `
      <div style="padding:4px 0;">
        <div style="background:#f0f9ff;border:1px solid #bae6fd;border-radius:8px;padding:10px 14px;margin-bottom:12px;font-size:12px;">
          MES 码值与 SAP QM Inspection Type 一一对应，Lot Origin 为 SAP 检验批来源。申请建批、选计划、结果回写均以本表为准；演示数据已按本表清洗。
        </div>
        <table class="data-table" style="width:100%;font-size:12px;">
          <thead><tr><th>MES 码</th><th>SAP 检验类型</th><th>Lot Origin</th><th>名称</th><th>来源单据</th><th>绑定对象</th><th>用途</th><th>说明</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`, [{ text:'关闭', cls:'btn-secondary', action: closeModal }], 'modal-xl');
  },

  // ==================== 模拟数据 ====================

  // 检验批主表（全部由 MES 发起创建，批号来自 SAP「申请检验批」接口返回）
  batchData: [
    { id:'B001', batchNo:'100000012301', inspectType:'01', sourceDocType:'MAT_DOC', sourceDocNo:'4900000100', materialCode:'MAT-10005', materialName:'布洛芬原料药', sapBatch:'SAP-BT-20260501', supplierBatch:'BT202606A1', quantity:'200.000', unit:'KG', plant:'1000', plantName:'山东步长制药工厂', planNo:'IP-1000-001', purposeCode:'QC-01', purposeName:'来料检验', status:'CRTD', statusName:'已创建', createTime:'2026-06-14 09:00:00', createBy:'张工', updateTime:'2026-06-14 09:00:00', },
    { id:'B002', batchNo:'100000012302', inspectType:'01', sourceDocType:'MAT_DOC', sourceDocNo:'4900000101', materialCode:'MAT-10006', materialName:'维生素C原料', sapBatch:'SAP-BT-20260502', supplierBatch:'AK2606B02', quantity:'150.000', unit:'KG', plant:'1000', plantName:'山东步长制药工厂', planNo:'IP-1000-002', purposeCode:'QC-01', purposeName:'来料检验', status:'SAMP', statusName:'取样中', createTime:'2026-06-14 10:30:00', createBy:'李工', updateTime:'2026-06-14 14:00:00', },
    { id:'B003', batchNo:'100000012303', inspectType:'01', sourceDocType:'MAT_DOC', sourceDocNo:'4900000102', materialCode:'MAT-10007', materialName:'葡萄糖原料', sapBatch:'SAP-BT-20260510', supplierBatch:'GL2026C05', quantity:'800.000', unit:'KG', plant:'1000', plantName:'山东步长制药工厂', planNo:'IP-1000-001', purposeCode:'QC-01', purposeName:'来料检验', status:'INSP', statusName:'检验中', createTime:'2026-06-15 08:15:00', createBy:'张工', updateTime:'2026-06-16 09:00:00', },
    { id:'B004', batchNo:'100000012304', inspectType:'03', sourceDocType:'PROD_ORDER', sourceDocNo:'6000000121', materialCode:'MAT-10008', materialName:'盐酸克林霉素', sapBatch:'SAP-BT-20260512', supplierBatch:'YK2606D08', quantity:'50.000', unit:'KG', plant:'2001', plantName:'陕西步长制药工厂', planNo:'IP-2001-001', purposeCode:'QC-02', purposeName:'中间品检验', status:'DONE', statusName:'检验完成', createTime:'2026-06-16 11:00:00', createBy:'王工', updateTime:'2026-06-17 08:30:00',
    inspectionVerdict:'passed', inspectionResults:[
      { micCode:'2001-MIC-001', micName:'外观', micType:'qualitative', methodName:'目视检查法', unit:'', lowerSpec:'—', upperSpec:'合格', value:'合格', verdict:'合格' },
      { micCode:'2001-MIC-002', micName:'pH值', micType:'quantitative', methodName:'pH值测定法', unit:'pH', lowerSpec:'3.5', upperSpec:'5.5', value:'4.62', verdict:'合格' },
      { micCode:'2001-MIC-003', micName:'含量测定', micType:'quantitative', methodName:'HPLC法', unit:'%', lowerSpec:'95.0', upperSpec:'105.0', value:'99.1', verdict:'合格' },
      { micCode:'2001-MIC-004', micName:'水分', micType:'quantitative', methodName:'干燥失重法', unit:'%', lowerSpec:'0', upperSpec:'2.0', value:'1.3', verdict:'合格' },
      { micCode:'2001-MIC-005', micName:'有关物质', micType:'quantitative', methodName:'HPLC法', unit:'%', lowerSpec:'0', upperSpec:'1.0', value:'0.82', verdict:'合格' }
    ] },
    { id:'B005', batchNo:'100000012305', inspectType:'04', sourceDocType:'PROD_ORDER', sourceDocNo:'6000000122', materialCode:'MAT-20002', materialName:'注射用水', sapBatch:'SAP-BT-20260515', supplierBatch:'ZS2606E10', quantity:'2000.000', unit:'L', plant:'2002', plantName:'山东丹红制药工厂', planNo:'IP-2002-001', purposeCode:'QC-03', purposeName:'成品检验', status:'DEC', statusName:'已决策', createTime:'2026-06-13 07:00:00', createBy:'赵工', updateTime:'2026-06-14 16:00:00', decision:'release', decisionBy:'QA经理', decisionTime:'2026-06-14 16:00:00', },
    { id:'B006', batchNo:'100000012306', inspectType:'01', sourceDocType:'MAT_DOC', sourceDocNo:'4900000105', materialCode:'MAT-10009', materialName:'甘露醇辅料', sapBatch:'SAP-BT-20260518', supplierBatch:'GL2606F12', quantity:'100.000', unit:'KG', plant:'1000', plantName:'山东步长制药工厂', planNo:'IP-1000-001', purposeCode:'QC-01', purposeName:'来料检验', status:'CLSD', statusName:'已关闭', createTime:'2026-06-12 09:30:00', createBy:'张工', updateTime:'2026-06-13 17:00:00', decision:'release', decisionBy:'QA经理', decisionTime:'2026-06-13 10:00:00', closeTime:'2026-06-13 17:00:00', },
    { id:'B007', batchNo:'100000012307', inspectType:'01', sourceDocType:'MAT_DOC', sourceDocNo:'4900000106', materialCode:'MAT-10010', materialName:'微晶纤维素', sapBatch:'SAP-BT-20260520', supplierBatch:'WX2026G13', quantity:'300.000', unit:'KG', plant:'1000', plantName:'山东步长制药工厂', planNo:'IP-1000-002', purposeCode:'QC-01', purposeName:'来料检验', status:'CANC', statusName:'已取消', createTime:'2026-06-11 10:00:00', createBy:'李工', updateTime:'2026-06-12 08:00:00', cancelReason:'SAP 凭证冲销，自动取消', },
    // 其他工厂检验批数据（演示用）
    { id:'B008', batchNo:'100000012308', inspectType:'03', sourceDocType:'PROD_ORDER', sourceDocNo:'6000000231', materialCode:'MAT-10001', materialName:'阿莫西林原料药', sapBatch:'SAP-BT-20260601', supplierBatch:'AM2026H14', quantity:'500.000', unit:'KG', plant:'2001', plantName:'陕西步长制药工厂', planNo:'2001-IP-00001', purposeCode:'QC-02', purposeName:'过程检验', status:'DONE', statusName:'检验完成', createTime:'2026-06-15 08:00:00', createBy:'刘工', updateTime:'2026-06-17 14:00:00',
      decision:'pending', decisionBy:'', decisionTime:'', inspectionVerdict:'passed', inspectionRemark:'所有项目均合格',
      crossPlantOps: [
        { opNum:'0010', opType:'sampling', opTypeName:'取样', workCenterName:'取样组', description:'手工取样录入', status:'done', sampledBy:'王工', sampleTime:'2026-06-16 09:30', sampleQty:'5.000', consumeQty:4.500, retainQty:0.500, doc331:'4900100000115', doc311:'4900101000115' },
        { opNum:'0020', opType:'inspection', opTypeName:'理化检验', workCenterName:'理化实验室', description:'理化项目检验', status:'done', doneBy:'孙工', doneTime:'2026-06-16 16:00',
          results: [
            { micCode:'2001-MIC-001', micName:'pH值', micType:'quantitative', methodName:'pH值测定法', unit:'pH', lowerSpec:'5.0', upperSpec:'7.0', value:'6.58', verdict:'合格' },
            { micCode:'2001-MIC-002', micName:'水分含量', micType:'quantitative', methodName:'干燥失重法', unit:'%', lowerSpec:'0', upperSpec:'5.0', value:'2.1', verdict:'合格' },
            { micCode:'2001-MIC-003', micName:'外观', micType:'qualitative', methodName:'目视检查法', defaultCode:'合格', value:'合格', verdict:'合格' }
          ]
        },
        { opNum:'0030', opType:'inspection', opTypeName:'含量检测', workCenterName:'仪器分析室', description:'含量及相关物质', status:'done', doneBy:'孙工', doneTime:'2026-06-17 10:00',
          results: [
            { micCode:'2001-MIC-004', micName:'含量测定', micType:'quantitative', methodName:'HPLC法', unit:'%', lowerSpec:'95.0', upperSpec:'105.0', value:'99.3', verdict:'合格' },
            { micCode:'2001-MIC-005', micName:'重金属', micType:'quantitative', methodName:'原子吸收法', unit:'ppm', lowerSpec:'0', upperSpec:'20', value:'8.2', verdict:'合格' }
          ]
        },
        { opNum:'0040', opType:'inspection', opTypeName:'微生物限度', workCenterName:'微生物实验室', description:'微生物限度检查', status:'done', doneBy:'赵工', doneTime:'2026-06-17 14:00',
          results: [
            { micCode:'2001-MIC-006', micName:'需氧菌总数', micType:'quantitative', methodName:'薄膜过滤法', unit:'CFU/g', lowerSpec:'0', upperSpec:'1000', value:'120', verdict:'合格' },
            { micCode:'2001-MIC-007', micName:'霉菌酵母菌总数', micType:'quantitative', methodName:'薄膜过滤法', unit:'CFU/g', lowerSpec:'0', upperSpec:'100', value:'<10', verdict:'合格' },
            { micCode:'2001-MIC-008', micName:'大肠埃希菌', micType:'qualitative', methodName:'薄膜过滤法', defaultCode:'未检出', value:'未检出', verdict:'合格' }
          ]
        }
      ]
    },
    { id:'B009', batchNo:'100000012309', inspectType:'89', sourceDocType:'NONE', sourceDocNo:'', materialCode:'MAT-10002', materialName:'淀粉辅料', sapBatch:'SAP-BT-20260602', supplierBatch:'DF2606I14', quantity:'1000.000', unit:'KG', plant:'2002', plantName:'山东丹红制药工厂', planNo:'2002-IP-00001', purposeCode:'QC-01', purposeName:'来料检验', status:'INSP', statusName:'检验中', createTime:'2026-06-14 09:00:00', createBy:'陈工', updateTime:'2026-06-17 11:00:00',
      crossPlantOps: [
        { opNum:'0010', opType:'sampling', opTypeName:'取样', workCenterName:'取样组', description:'手工取样录入', status:'done', sampledBy:'周工', sampleTime:'2026-06-15 14:00', sampleQty:'3.000', consumeQty:2.500, retainQty:0.500, doc331:'4900100000118', doc311:'4900101000118' },
        { opNum:'S02', opType:'sampling', opTypeName:'取样', workCenterName:'取样组', description:'复测补取', status:'done', sampledBy:'周工', sampleTime:'2026-06-16 10:20', sampleQty:'1.500', consumeQty:1.200, retainQty:0.300, doc331:'4900100000120', doc311:'4900101000120' },
        { opNum:'0020', opType:'inspection', opTypeName:'理化检验', workCenterName:'理化实验室', description:'理化项目检验', status:'done', doneBy:'吴工', doneTime:'2026-06-16 11:00',
          results: [
            { micCode:'2002-MIC-001', micName:'pH值', micType:'quantitative', methodName:'pH值测定法', unit:'pH', lowerSpec:'4.5', upperSpec:'7.0', value:'5.82', verdict:'合格' },
            { micCode:'2002-MIC-002', micName:'干燥失重', micType:'quantitative', methodName:'干燥失重法', unit:'%', lowerSpec:'0', upperSpec:'14.0', value:'11.5', verdict:'合格' }
          ]
        },
        { opNum:'0030', opType:'inspection', opTypeName:'微生物限度', workCenterName:'微生物实验室', description:'微生物限度检查', status:'pending', results: [
          { micCode:'2002-MIC-003', micName:'需氧菌总数', micType:'quantitative', methodName:'薄膜过滤法', unit:'CFU/g', lowerSpec:'0', upperSpec:'1000', value:'', verdict:'' },
          { micCode:'2002-MIC-004', micName:'大肠埃希菌', micType:'qualitative', methodName:'薄膜过滤法', defaultCode:'未检出', value:'', verdict:'' }
        ]}
      ]
    },
    // ============ 以下为新增演示数据：覆盖 08 复检 / 01 采购收货 / 06 销售交货 / 05 库存转储 ============
    { id:'B010', batchNo:'100000012310', inspectType:'08', sourceDocType:'NONE', sourceDocNo:'', materialCode:'MAT-10005', materialName:'布洛芬原料药', sapBatch:'SAP-BT-20261001', supplierBatch:'BT2026J20', quantity:'200.000', unit:'KG', plant:'1000', plantName:'山东步长制药工厂', planNo:'IP-1000-001', purposeCode:'QC-08', purposeName:'复检', status:'CRTD', statusName:'已创建', createTime:'2026-10-19 00:00:00', createBy:'复检JOB', updateTime:'2026-10-19 00:00:00', },
    { id:'B011', batchNo:'100000012311', inspectType:'01', sourceDocType:'MAT_DOC', sourceDocNo:'4900000501', materialCode:'MAT-30001', materialName:'中转辅料-白砂糖', sapBatch:'SAP-BT-20261015', supplierBatch:'', quantity:'500.000', unit:'KG', plant:'1000', plantName:'山东步长制药工厂', planNo:'IP-1000-003', purposeCode:'QC-01', purposeName:'来料检验', status:'CRTD', statusName:'已创建', createTime:'2026-10-18 10:00:00', createBy:'张工', updateTime:'2026-10-18 10:00:00', },
    { id:'B012', batchNo:'100000012312', inspectType:'06', sourceDocType:'DELIVERY', sourceDocNo:'8800000123', materialCode:'MAT-10006', materialName:'维生素C原料', sapBatch:'SAP-BT-20260502', supplierBatch:'', quantity:'150.000', unit:'KG', plant:'1000', plantName:'山东步长制药工厂', planNo:'IP-1000-002', purposeCode:'QC-06', purposeName:'发货检验', status:'CRTD', statusName:'已创建', createTime:'2026-10-17 14:30:00', createBy:'李工', updateTime:'2026-10-17 14:30:00', },
    { id:'B013', batchNo:'100000012313', inspectType:'05', sourceDocType:'MAT_DOC', sourceDocNo:'4900000301', materialCode:'MAT-10009', materialName:'甘露醇辅料', sapBatch:'SAP-BT-20261012', supplierBatch:'', quantity:'100.000', unit:'KG', plant:'1000', plantName:'山东步长制药工厂', planNo:'IP-1000-001', purposeCode:'QC-05', purposeName:'转储收货检验', status:'CRTD', statusName:'已创建', createTime:'2026-10-16 11:00:00', createBy:'王工', updateTime:'2026-10-16 11:00:00', },
    // ============ 稳定性考察批演示数据（2026-12-04）：来源=稳定性研究取样，状态覆盖 CRTD/INSP/DEC/CLSD ============
    { id:'BS01', batchNo:'100000014401', inspectType:'89', sourceDocType:'NONE', sourceDocNo:'', source:'stability',
      studyId:'S01', studyNo:'STB-26001', studyCond:'LT', studyCondName:'长期 25℃/60%RH', studyMonth:18,
      materialCode:'MAT-20002', materialName:'布洛芬缓释胶囊', sapBatch:'SAP-BT-20250520', supplierBatch:'',
      quantity:'6.000', unit:'盒', plant:'2001', plantName:'陕西步长制药工厂', planNo:'', purposeCode:'QC-04', purposeName:'稳定性考察',
      status:'CRTD', statusName:'已创建', createTime:'2026-12-03 09:40:00', createBy:'李工', updateTime:'2026-12-03 09:40:00',
      postDate:'2026-12-03', sampleQty:6, sampleRemark:'长期 18 月点取样出箱' },
    { id:'BS02', batchNo:'100000014402', inspectType:'89', sourceDocType:'NONE', sourceDocNo:'', source:'stability',
      studyId:'S01', studyNo:'STB-26001', studyCond:'AC', studyCondName:'加速 40℃/75%RH', studyMonth:6,
      materialCode:'MAT-20002', materialName:'布洛芬缓释胶囊', sapBatch:'SAP-BT-20250520', supplierBatch:'',
      quantity:'6.000', unit:'盒', plant:'2001', plantName:'陕西步长制药工厂', planNo:'', purposeCode:'QC-04', purposeName:'稳定性考察',
      status:'INSP', statusName:'检验中', createTime:'2026-11-28 14:10:00', createBy:'李工', updateTime:'2026-12-01 16:20:00',
      postDate:'2026-11-28', sampleQty:6,
      crossPlantOps: [
        { opNum:'0010', opType:'inspection', opTypeName:'理化检验', workCenterName:'理化实验室', description:'性状/含量/有关物质/溶出度', status:'done', doneBy:'孙工', doneTime:'2026-11-30 15:00',
          results: [
            { micCode:'STB-MIC-001', micName:'含量测定', micType:'quantitative', methodName:'HPLC法', unit:'%', lowerSpec:'95.0', upperSpec:'105.0', value:'98.3', verdict:'合格', opNum:'0010' },
            { micCode:'STB-MIC-002', micName:'有关物质', micType:'quantitative', methodName:'HPLC法', unit:'%', lowerSpec:'—', upperSpec:'1.0', value:'0.78', verdict:'合格', opNum:'0010' }
          ] }
      ],
      opResultsMap: { '0010': [
        { micCode:'STB-MIC-001', micName:'含量测定', micType:'quantitative', methodName:'HPLC法', unit:'%', lowerSpec:'95.0', upperSpec:'105.0', value:'98.3', verdict:'合格', opNum:'0010' },
        { micCode:'STB-MIC-002', micName:'有关物质', micType:'quantitative', methodName:'HPLC法', unit:'%', lowerSpec:'—', upperSpec:'1.0', value:'0.78', verdict:'合格', opNum:'0010' }
      ] },
      inspectionResults: [
        { micCode:'STB-MIC-001', micName:'含量测定', micType:'quantitative', methodName:'HPLC法', unit:'%', lowerSpec:'95.0', upperSpec:'105.0', value:'98.3', verdict:'合格', opNum:'0010' },
        { micCode:'STB-MIC-002', micName:'有关物质', micType:'quantitative', methodName:'HPLC法', unit:'%', lowerSpec:'—', upperSpec:'1.0', value:'0.78', verdict:'合格', opNum:'0010' }
      ] },
    { id:'BS03', batchNo:'100000014001', inspectType:'89', sourceDocType:'NONE', sourceDocNo:'', source:'stability',
      studyId:'S03', studyNo:'STB-26003', studyCond:'LT', studyCondName:'长期 25℃/60%RH', studyMonth:0,
      materialCode:'MAT-30005', materialName:'冠心宁注射液', sapBatch:'SAP-BT-20260701', supplierBatch:'',
      quantity:'10.000', unit:'支', plant:'2002', plantName:'山东丹红制药工厂', planNo:'', purposeCode:'QC-04', purposeName:'稳定性考察',
      status:'DEC', statusName:'已决策', createTime:'2026-07-18 10:00:00', createBy:'赵工', updateTime:'2026-07-25 11:00:00',
      postDate:'2026-07-18', sampleQty:10,
      inspectionResults: [
        { micCode:'STB-MIC-011', micName:'含量测定', micType:'quantitative', methodName:'HPLC法', unit:'%', lowerSpec:'95.0', upperSpec:'105.0', value:'99.6', verdict:'合格' },
        { micCode:'STB-MIC-012', micName:'有关物质', micType:'quantitative', methodName:'HPLC法', unit:'%', lowerSpec:'—', upperSpec:'1.0', value:'0.25', verdict:'合格' }
      ],
      inspectionVerdict:'passed',
      decision:'A1', decisionDesc:'放行', decisionBy:'QA经理', decisionTime:'2026-07-25 11:00:00', decisionRemarks:'0 月点各项符合规定' },
    { id:'BS04', batchNo:'100000014208', inspectType:'89', sourceDocType:'NONE', sourceDocNo:'', source:'stability',
      studyId:'S04', studyNo:'STB-26004', studyCond:'LT', studyCondName:'长期 25℃/60%RH', studyMonth:6,
      materialCode:'MAT-30002', materialName:'丹红注射液', sapBatch:'SAP-BT-20260301', supplierBatch:'',
      quantity:'10.000', unit:'支', plant:'2002', plantName:'山东丹红制药工厂', planNo:'', purposeCode:'QC-04', purposeName:'稳定性考察',
      status:'CLSD', statusName:'已关闭', createTime:'2026-09-10 09:00:00', createBy:'赵工', updateTime:'2026-09-28 17:00:00',
      postDate:'2026-09-10', sampleQty:10, closeTime:'2026-09-28 17:00:00',
      crossPlantOps: [
        { opNum:'0010', opType:'inspection', opTypeName:'理化检验', workCenterName:'仪器分析室', description:'含量/有关物质', status:'done', doneBy:'孙工', doneTime:'2026-09-12 16:00',
          results: [
            { micCode:'STB-MIC-021', micName:'含量测定', micType:'quantitative', methodName:'HPLC法', unit:'%', lowerSpec:'95.0', upperSpec:'105.0', value:'98.1', verdict:'合格', opNum:'0010' },
            { micCode:'STB-MIC-022', micName:'有关物质', micType:'quantitative', methodName:'HPLC法', unit:'%', lowerSpec:'—', upperSpec:'1.0', value:'1.12', verdict:'不合格', opNum:'0010' }
          ] }
      ],
      inspectionResults: [
        { micCode:'STB-MIC-021', micName:'含量测定', micType:'quantitative', methodName:'HPLC法', unit:'%', lowerSpec:'95.0', upperSpec:'105.0', value:'98.1', verdict:'合格' },
        { micCode:'STB-MIC-022', micName:'有关物质', micType:'quantitative', methodName:'HPLC法', unit:'%', lowerSpec:'—', upperSpec:'1.0', value:'1.12', verdict:'不合格' }
      ],
      inspectionVerdict:'failed', inspectionRemark:'有关物质 1.12% 超出限度 ≤1.0%，关联偏差 DEV-20260915-002',
      decision:'R2', decisionDesc:'隔离待处理', decisionBy:'QA经理', decisionTime:'2026-09-26 10:30:00', decisionRemarks:'有关物质超标，隔离待处理并启动偏差调查' }
  ],

  // 检验计划选项（从 ipData 动态构建）
  getPlanOptions(materialCode) {
    // 优先匹配当前物料，其余排在后面
    const all = (typeof ipData !== 'undefined' ? ipData : []).filter(p => p.status === 'active');
    const matched = all.filter(p => p.materialCode === materialCode);
    const others = all.filter(p => p.materialCode !== materialCode);
    return [...matched, ...others].map(p => ({ no: p.code, name: p.materialName + ' - ' + p.purposeName, plan: p }));
  },

  // 用途代码选项
  purposeOptions: [
    { code:'QC-01', name:'来料检验' },
    { code:'QC-02', name:'中间品检验' },
    { code:'QC-03', name:'成品检验' },
    { code:'QC-04', name:'稳定性考察' }
  ],

  // 工厂选项
  factoryOptions: [
    { code:'1000', name:'山东步长制药工厂' },
    { code:'2001', name:'陕西步长制药工厂' },
    { code:'2002', name:'山东丹红制药工厂' }
  ],

  // ==================== 检验批状态机 ====================
  // 正向流转：CRTD 已创建 → SAMP 取样中 → INSP 检验中 → DONE 检验完成 → DEC 已决策 → CLSD 已关闭
  // 旁路终态：CANC 已取消（任意非终态可取消）
  // next = 允许的下一步；nextLabel = 详情弹窗底部推进按钮文案；desc = 给操作用户看的状态说明
  statusFlow: [
    { code:'CRTD', name:'已创建',   badge:'badge-gray',   desc:'检验批已生成，等待取样', next:'SAMP', nextLabel:'提交检验' },
    { code:'SAMP', name:'取样中',   badge:'badge-blue',   desc:'已下达取样任务，等待现场取样完成', next:'INSP', nextLabel:'开始检验' },
    { code:'INSP', name:'检验中',   badge:'badge-yellow', desc:'样品已送达，检验特性正在逐项检测', next:'DONE', nextLabel:'完成检验' },
    { code:'DONE', name:'检验完成', badge:'badge-purple', desc:'全部检验特性已出结果，等待质量判定', next:'DEC',  nextLabel:'使用决策' },
    { code:'DEC',  name:'已决策',   badge:'badge-green',  desc:'已完成使用决策（放行/让步/退回/报废），待关闭归档', next:'CLSD', nextLabel:'关闭检验批' },
    { code:'CLSD', name:'已关闭',   badge:'badge-gray',   desc:'检验批已关闭，数据归档，不可再修改', next:null,   nextLabel:'' },
    { code:'CANC', name:'已取消',   badge:'badge-red',    desc:'检验批已取消（如 SAP 凭证冲销），流程终止', next:null, nextLabel:'' }
  ],

  // 取状态元数据（容错：未知状态返回灰色兜底）
  getStatusMeta(status) {
    return this.statusFlow.find(s => s.code === status)
      || { code: status, name: status || '未知', badge: 'badge-gray', desc: '—', next: null, nextLabel: '' };
  },

  // 该状态下允许出现的操作（用于列表行按钮的显隐控制）
  getAllowedActions(b) {
    const acts = [];
    if (b.status === 'CRTD') acts.push('sampling');
    if (b.status === 'SAMP') acts.push('sampling', 'result');
    if (b.status === 'INSP') acts.push('result');
    if (b.status === 'DONE') acts.push('decision');
    return acts;
  },

  // ==================== 渲染页面 ====================

  render() {
    this.page = 1;
    return `
      <div class="ib-page" style="display:flex;flex-direction:column;height:calc(100vh - 56px);">
        <!-- 顶部标题栏 -->
        <div style="background:linear-gradient(135deg,var(--primary),var(--primary-light));color:white;padding:16px 24px;display:flex;align-items:center;justify-content:space-between;flex-shrink:0;">
          <div>
            <div style="font-size:18px;font-weight:700;">检验批管理</div>
            <div style="font-size:13px;opacity:0.8;">一批物料的质量检验档案：在这里取样、录入检验结果、做出放行或拒收决定，并跟踪状态直到结案</div>
          </div>
          <div style="display:flex;gap:10px;">
            <button class="btn btn-sm" style="background:#fff;color:var(--primary);border:1px solid #fff;font-weight:600;"
              onclick="InspectionBatch.openManualCreate()" title="MES 发起创建检验批（调用 SAP 申请检验批接口取号）">+ 创建检验批</button>
          </div>
        </div>

        <!-- 筛选栏 -->
        <div id="ibFilterBar" style="flex-shrink:0;"></div>

        <style>
          /* 列表字体统一：表头与数据行同色同字号，去掉蓝色/灰色/等宽的混用 */
          #ibTableWrapper .data-table th,
          #ibTableWrapper .data-table td { color:#000; }
          #ibTableWrapper .data-table td { font-size:13px; }
          #ibTableWrapper .data-table td a { color:#000; }
        </style>

        <!-- 表格区域 -->
        <div class="table-wrapper" style="flex:1;overflow:auto;" id="ibTableWrapper"></div>

        <!-- 底部分页 -->
        <div id="ibPagination" style="flex-shrink:0;"></div>
      </div>`;
  },

  init() {
    // 补全检验类型 → 来源单据的派生字段
    this._normalize();

    // 查询变式：进入页面自动回填（默认变式 > 上次查询条件），不自动执行查询
    if (window.QueryVariant) {
      QueryVariant.mount('inspection-batch');
      QueryVariant.restore('inspection-batch');
      QueryVariant.bindRecent('inspection-batch');
    }

    this.renderFilterBar();
    this.renderTable();
    this.renderPagination();
  },

  refresh() {
    this.init();
    toast('数据已刷新');
  },

  // ==================== 数据归一化 ====================

  // 根据检验类型补全来源单据类型
  _normalize() {
    this.batchData.forEach(b => {
      const t = this.inspectTypeOptions.find(x => x.code === b.inspectType);
      b.inspectTypeName = t ? t.name : '未定义';
      b.sourceDocType = b.sourceDocType || (t ? t.sourceDocType : 'NONE');
      if (b.sourceDocNo === undefined) b.sourceDocNo = '';
    });
  },

  // ==================== 创建检验批（MES 发起，SAP 取号）====================

  openManualCreate() {
    const planOptions = this.getPlanOptions('');
    const planSelectOpts = planOptions.map(p => `<option value="${p.no}">${p.no} — ${p.name}</option>`).join('');

    showModal(
      '创建检验批（类型 89）',
      `<div style="padding:4px 0;">
        <div style="background:#f0f9ff;border:1px solid #bae6fd;border-radius:8px;padding:12px 16px;margin-bottom:16px;font-size:13px;color:#1e293b;">
          <div class="qm-ico-btn" style="font-weight:600;margin-bottom:4px;">${icon('info', 15)}创建说明</div>
          <div style="color:var(--text-secondary);line-height:1.6;">
            检验批由 MES 发起创建。提交后 MES 将<strong>调用 SAP「申请检验批」接口</strong>，
            SAP 校验数据无误后返回检验批号，MES 落库（唯一接口，无定时同步）；
            检验结果保存时<strong>实时回传 SAP</strong>。
          </div>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label>工厂<span class="req">*</span></label>
            <select id="ibMcFactory">
              <option value="">请选择</option>
              ${this.factoryOptions.map(f => `<option value="${f.code}">${f.code} — ${f.name}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>物料编码<span class="req">*</span></label>
            <input type="text" id="ibMcMaterial" placeholder="如 MAT-10001">
          </div>
          <div class="form-group">
            <label>SAP 批次号<span class="req">*</span></label>
            <input type="text" id="ibMcSapBatch" placeholder="如 SAP-BT-20261001">
          </div>
          <div class="form-group">
            <label>供应商批次号</label>
            <input type="text" id="ibMcSuppBatch" placeholder="可选">
          </div>
          <div class="form-group">
            <label>检验数量<span class="req">*</span></label>
            <input type="number" id="ibMcQty" step="0.001" min="0" placeholder="如 500.000">
          </div>
          <div class="form-group">
            <label>单位<span class="req">*</span></label>
            <select id="ibMcUnit">
              <option value="KG">KG</option>
              <option value="G">G</option>
              <option value="L">L</option>
              <option value="EA">EA</option>
            </select>
          </div>
          <div class="form-group">
            <label>用途代码<span class="req">*</span></label>
            <select id="ibMcPurpose">
              ${this.purposeOptions.map(p => `<option value="${p.code}">${p.code} - ${p.name}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>检验计划<span class="req">*</span></label>
            <select id="ibMcPlan" onchange="InspectionBatch.onPlanChange()">
              <option value="">请选择</option>
              ${planSelectOpts}
            </select>
          </div>
        </div>
        <div id="ibMcPlanPreview" style="margin-top:16px;"></div>
        <div class="form-group full" style="margin-top:12px;">
          <label>备注</label>
          <textarea id="ibMcRemark" placeholder="可选填写备注信息" rows="2" style="width:100%;"></textarea>
        </div>
      </div>`,
      [
        { text:'取消', cls:'btn-secondary', action: closeModal },
        { text:'提交并取号', cls:'btn-primary', action: ()=>{ InspectionBatch.submitManualCreate(); } }
      ],
      'modal-xl'
    );

    this._genPlanOptions = planOptions;
  },

  submitManualCreate() {
    const plant = document.getElementById('ibMcFactory')?.value || '';
    const material = (document.getElementById('ibMcMaterial')?.value || '').trim();
    const sapBatch = (document.getElementById('ibMcSapBatch')?.value || '').trim();
    const suppBatch = (document.getElementById('ibMcSuppBatch')?.value || '').trim();
    const qty = document.getElementById('ibMcQty')?.value || '';
    const unit = document.getElementById('ibMcUnit')?.value || '';
    const purpose = document.getElementById('ibMcPurpose')?.value || '';
    const planNo = document.getElementById('ibMcPlan')?.value || '';
    const remark = (document.getElementById('ibMcRemark')?.value || '').trim();

    if (!plant) { toast('请选择工厂'); return; }
    if (!material) { toast('请填写物料编码'); return; }
    if (!sapBatch) { toast('请填写 SAP 批次号'); return; }
    if (!qty || parseFloat(qty) <= 0) { toast('请填写有效的检验数量'); return; }
    if (!planNo) { toast('请选择检验计划'); return; }

    const purposeObj = this.purposeOptions.find(p => p.code === purpose);
    const now = this._now() + ':00';

    // 模拟调用 SAP「申请检验批」接口：SAP 校验数据无误后返回检验批号，MES 落库
    const sapLotNo = String(100000012300 + Math.floor(Math.random() * 900));

    const newBatch = {
      id: 'B' + String(this.batchData.length + 1).padStart(3, '0'),
      batchNo: sapLotNo,
      inspectType: '89',
      inspectTypeName: '手工检验批',
      sourceDocType: 'NONE',
      sourceDocNo: '',
      materialCode: material,
      materialName: material,
      sapBatch,
      supplierBatch: suppBatch,
      quantity: qty,
      unit,
      plant,
      plantName: (this.factoryOptions.find(f => f.code === plant) || {}).name || '',
      planNo,
      purposeCode: purpose,
      purposeName: purposeObj ? purposeObj.name : '',
      status: 'CRTD',
      statusName: '已创建',
      createTime: now,
      createBy: '当前用户',
      updateTime: now,
      remark
    };

    this.batchData.unshift(newBatch);
    closeModal();
    toast(`检验批 ${sapLotNo} 已创建（SAP 申请检验批接口返回批号）`, 'success');
    this.init();
  },

  // 查看创建来源信息
  renderSourceInfo(b) {
    return `<div style="background:#f8fafc;border:1px solid #eef1f4;border-radius:8px;padding:12px 16px;margin-bottom:14px;">
      <div style="font-size:12px;font-weight:600;color:var(--text-secondary);margin-bottom:8px;">创建来源</div>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px 20px;font-size:13px;">
        <div><span style="color:var(--text-muted);">检验类型：</span><strong>${esc(this.getInspectTypeName(b.inspectType)||'')}</strong></div>
        <div><span style="color:var(--text-muted);">创建方式：</span><span class="badge badge-purple badge-sm">MES 发起</span></div>
        <div><span style="color:var(--text-muted);">来源单据：</span>${esc(b.sourceDocNo||'—')}${b.sourceDocType&&b.sourceDocType!=='NONE'?` <span style="font-size:12px;color:var(--text-muted);">(${esc(b.sourceDocType)})</span>`:''}</div>
        <div><span style="color:var(--text-muted);">绑定对象：</span>${esc((this.inspectTypeOptions.find(x=>x.code===b.inspectType)||{}).bindObject||'—')}</div>
        <div><span style="color:var(--text-muted);">批号来源：</span>SAP「申请检验批」接口返回</div>
      </div>
    </div>`;
  },

  // ==================== 筛选栏 ====================

  renderFilterBar() {
    const el = document.getElementById('ibFilterBar');
    if (!el) return;

    {
      el.innerHTML = `<div class="filter-bar" style="display:flex;flex-wrap:wrap;gap:12px 16px;align-items:flex-end;">
        <div class="filter-group"><label>检验批号</label><input type="text" id="ibBatchNo" placeholder="模糊查询"></div>
        <div class="filter-group"><label>工厂</label><select id="ibFactory">
          <option value="">全部</option>
          ${this.factoryOptions.map(f => `<option value="${f.code}">${f.name}</option>`).join('')}
        </select></div>
        <div class="filter-group"><label>检验类型</label><select id="ibInspType">
          <option value="">全部</option>
          ${this.inspectTypeOptions.map(t => `<option value="${t.code}">${t.code} ${t.name}</option>`).join('')}
        </select></div>
        <div class="filter-group"><label>物料编码</label><input type="text" id="ibMaterial" placeholder="模糊查询"></div>
        <div class="filter-group"><label>状态</label><select id="ibStatus">
          <option value="">全部</option>
          <option value="CRTD">已创建</option>
          <option value="SAMP">取样中</option>
          <option value="INSP">检验中</option>
          <option value="DONE">检验完成</option>
          <option value="DEC">已决策</option>
          <option value="CLSD">已关闭</option>
          <option value="CANC">已取消</option>
        </select></div>
        <button class="btn btn-sm" onclick="InspectionBatch.openInspectTypeMap()" title="MES ↔ SAP Inspection Type ↔ Lot Origin 对照表">类型码表</button>
        ${FilterActions.render({ pageId: 'inspection-batch', scope: "InspectionBatch", onExport: "exportData", onMore: "toggleMore", moreBtnId: "ibMoreToggle" })}
        <!-- 更多条件：与上方条件同容器、同底色、无分隔线，独占一整行 -->
        <div id="ibMorePanel" style="display:none;width:100%;flex-wrap:wrap;gap:12px 16px;align-items:flex-end;">
          <div class="filter-group"><label>SAP批次号</label><input type="text" id="ibSapBatch" placeholder="模糊查询"></div>
        </div>
      </div>`;
    }
  },

  toggleMore() {
    const p = document.getElementById('ibMorePanel');
    const b = document.getElementById('ibMoreToggle');
    if (!p) return;
    const show = p.style.display === 'none';
    if (show) {
      p.style.display = 'flex';
      if (b) b.textContent = '更多条件 ▴';
    } else {
      p.style.display = 'none';
      if (b) b.textContent = '更多条件 ▾';
    }
  },

  search(silent, keepPage) {
    const factory = document.getElementById('ibFactory')?.value||'';
    const material = (document.getElementById('ibMaterial')?.value||'').trim();
    const sapBatch = (document.getElementById('ibSapBatch')?.value||'').trim();
    const status = document.getElementById('ibStatus')?.value||'';
    const batchNo = (document.getElementById('ibBatchNo')?.value||'').trim();
    const inspType = document.getElementById('ibInspType')?.value||'';

    this.filtered = this.batchData.filter(b => {
      if (batchNo && !(b.batchNo||'').includes(batchNo)) return false;
      if (inspType && b.inspectType !== inspType) return false;
      if (factory && b.plant !== factory) return false;
      if (material && !b.materialCode.includes(material) && !b.materialName.includes(material)) return false;
      if (sapBatch && !(b.sapBatch||'').toLowerCase().includes(sapBatch.toLowerCase())) return false;
      if (status && b.status !== status) return false;
      return true;
    });
    this.page = keepPage ? this.page : 1;
    this.renderBatchTable();
    this.renderPagination();

    // 查询变式：保存"上次查询条件"并记录手工字段的最近输入（页签切换不记）
    if (!silent && window.QueryVariant) {
      QueryVariant.saveAuto('inspection-batch');
      QueryVariant.recordUsed('inspection-batch');
    }
  },

  resetFilter() {
    ['ibMaterial','ibSapBatch','ibBatchNo'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
    ['ibStatus','ibFactory','ibInspType'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
    this.filtered = [...this.batchData];
    this.page = 1;
    this.renderBatchTable();
    this.renderPagination();

    // 查询变式：重置时解除变式选中并清除"上次查询条件"
    if (window.QueryVariant) QueryVariant.resetSelection('inspection-batch');
  },

  exportData() { toast('导出功能开发中...'); },

  // ==================== 检验批表格 ====================

  renderTable() {
    // 2026-12-04：重绘时保留当前筛选条件（此前直接重置为全量）
    // 2026-12-07：分页翻页走此处重绘，必须保留当前页码（search 默认会回到第 1 页）
    if (document.getElementById('ibFactory')) {
      this.search(true, true);
    } else {
      this.filtered = [...this.batchData];
      this.renderBatchTable();
    }
  },

  renderBatchTable() {
    const pg = Pagination.slice(this.filtered, this.page, this.pageSize);
    this.page = pg.stat.page;
    const start = pg.stat.start;
    const page = pg.rows;
    const el = document.getElementById('ibTableWrapper');
    if (!el) return;

    el.innerHTML = `<table class="data-table qm-list" style="min-width:1700px;">
      <thead><tr>
        <th style="width:50px;">序号</th>
        <th style="width:160px;">检验批号</th>
        <th style="width:110px;">检验类型</th>
        <th style="width:130px;">来源单据</th>
        <th style="width:150px;">关联研究</th>
        <th style="width:120px;">物料编码</th>
        <th style="width:140px;">物料名称</th>
        <th style="width:90px;">数量</th>
        <th style="width:90px;">状态</th>
        <th style="width:140px;">工厂</th>
        <th style="width:90px;">创建人</th>
        <th style="width:140px;">创建时间</th>
        <th style="width:290px;">操作</th>
      </tr></thead>
      <tbody>${page.map((b,i) => this.renderBatchRow(b, start+i+1)).join('')}</tbody>
    </table>`;
  },

  renderBatchRow(b, idx) {
    const statusBadge = this.getStatusBadgeHtml(b.status);
    // 关联研究：稳定性批显示研究号 + 条件 + 月份，点击跳回研究详情
    const studyHtml = this._isStabilityBatch(b)
      ? `<a href="javascript:void(0)" onclick="InspectionBatch._gotoStudy('${esc(b.studyId||'')}','${esc(b.studyNo||'')}')">${esc(b.studyNo||'—')}${b.studyMonth ? ' · ' + esc(b.studyMonth) + '月' : ''}</a>`
      : '—';
    return `<tr>
      <td>${idx}</td>
      <td style="font-weight:600;">${esc(b.batchNo)}</td>
      <td>${esc(b.inspectTypeName || '')}${this._isStabilityBatch(b) ? ' <span class="badge badge-purple badge-sm">稳定性</span>' : ''}</td>
      <td>${esc(b.sourceDocNo||'—')}</td>
      <td>${studyHtml}</td>
      <td>${esc(b.materialCode)}</td>
      <td>${esc(b.materialName)}</td>
      <td>${b.quantity} ${esc(b.unit)}</td>
      <td>${statusBadge}</td>
      <td>${esc(b.plantName)}</td>
      <td>${esc(b.createBy)}</td>
      <td>${b.createTime||'—'}</td>
      <td><div class="table-actions">${this.getBatchActions(b)}</div></td>
    </tr>`;
  },

  // 状态徽章：统一从状态机 statusFlow 取色与名称，保证列表与详情一致
  getStatusBadgeHtml(status) {
    const m = this.getStatusMeta(status);
    return `<span class="badge ${m.badge}">${esc(m.name)}</span>`;
  },

  getBatchActions(b) {
    // 取样：非终态开放、次数不限（2026-11-17 简化决策）；
    // 终态（已关闭/已取消）不可取样——SAP 在使用决策后不允许再修改检验特性结果，
    // 复测走「新建 89 手工检验批」（2026-12-04 修正，与状态机口径对齐）
    if (this._isFinalStatus(b.status)) {
      return `<div class="table-actions">
        <button class="btn btn-sm" style="background:#f59e0b;color:#fff;" onclick="InspectionBatch.openReinspect('${b.id}')" title="终态批不可取样，新建 89 手工检验批复测">复测</button>
        <button class="btn btn-sm" style="background:#6366f1;color:#fff;" onclick="InspectionBatch.notifyBlocked('${b.id}','结果录入')" title="选择工序录入检验结果">结果录入</button>
        <button class="btn btn-success btn-sm" onclick="InspectionBatch.notifyBlocked('${b.id}','使用决策')" title="使用决策">使用决策</button>
        <button class="btn btn-blue btn-sm" onclick="InspectionBatch.openDetail('${b.id}')" title="检验批详情">查看</button>
      </div>`;
    }

    return `<div class="table-actions">
      <button class="btn btn-sm" style="background:#f59e0b;color:#fff;" onclick="InspectionBatch.openSamplingForm('${b.id}')" title="执行取样">取样</button>
      <button class="btn btn-sm" style="background:#6366f1;color:#fff;" onclick="InspectionBatch.selectOpForResult('${b.id}')" title="选择工序录入检验结果">结果录入</button>
      <button class="btn btn-success btn-sm" onclick="InspectionBatch.openDecision('${b.id}')" title="使用决策">使用决策</button>
      <button class="btn btn-blue btn-sm" onclick="InspectionBatch.openDetail('${b.id}')" title="检验批详情">查看</button>
    </div>`;
  },

  // 终态（已关闭 / 已取消）点击业务按钮时的提示：按钮照常显示，点击才告知原因
  notifyBlocked(id, action) {
    const b = this.batchData.find(x => x.id === id);
    const name = b ? this.getStatusMeta(b.status).name : '当前';
    toast(`检验批 ${b ? b.batchNo : ''} 状态为「${name}」，不支持「${action}」操作`, 'block');
  },

  // 跳回来源稳定性研究（2026-12-04：检验批 ↔ 研究双向可达）
  _gotoStudy(studyId, studyNo) {
    if (studyId && window.StabilityPlan && StabilityPlan.find(studyId)) {
      StabilityPlan.openDetail(studyId);
      return;
    }
    if (studyNo && window.StabilityPlan) {
      const s = (StabilityPlan.studies || []).find(x => x.no === studyNo);
      if (s) { StabilityPlan.openDetail(s.id); return; }
    }
    toast('未找到关联的稳定性研究');
  },

  // 终态批复测：SAP 口径——使用决策后不允许修改检验特性结果，复测须新建 89 手工检验批
  openReinspect(id) {
    const b = this.batchData.find(x => x.id === id);
    if (!b) return;
    showModal('复测说明', `
      <div style="padding:4px 0;">
        <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:12px 14px;font-size:13px;line-height:1.8;">
          检验批 <b style="font-family:monospace;">${esc(b.batchNo)}</b> 状态为「${esc(this.getStatusMeta(b.status).name)}」，已不可再取样或修改检验结果。<br>
          如需复测，请<b>新建 89 手工检验批</b>（物料 ${esc(b.materialCode)} ${esc(b.materialName)}，SAP 批次 ${esc(b.sapBatch || '—')}），
          在新批上重新取样、录入结果并决策；原批数据只读留档。
        </div>
      </div>`, [
      { text: '取消', cls: 'btn-secondary', action: closeModal },
      { text: '新建 89 手工批', cls: 'btn-primary', action: () => { closeModal(); InspectionBatch.openManualCreate(); } }
    ], 'modal-md');
  },

  // ==================== 分页 ====================

  renderPagination() {
    if (!document.getElementById('ibPagination')) return;
    Pagination.render('ibPagination', 'InspectionBatch',
      Pagination.stat(this.filtered.length, this.page, this.pageSize),
      { total: this.filtered.length, unit: '条', sizes: [10, 20, 50], sizeSuffix: '条' });
  },

  totalRows() { return this.filtered.length; },
  prevPage() { Pagination.go(this, -1); this.renderPagination(); },
  nextPage() { Pagination.go(this, 1); this.renderPagination(); },
  changePageSize(v) { Pagination.setSize(this, v); this.renderPagination(); },

  // 检验计划选择变更 → 展示计划详情
  onPlanChange() {
    const selVal = document.getElementById('ibMcPlan')?.value;
    const previewEl = document.getElementById('ibMcPlanPreview');
    if (!previewEl) return;

    if (!selVal) {
      previewEl.innerHTML = '';
      return;
    }

    const plan = (typeof ipData !== 'undefined' ? ipData : []).find(p => p.code === selVal);
    if (!plan) {
      previewEl.innerHTML = '<div style="color:var(--text-muted);font-size:13px;padding:12px;background:#f8fafc;border-radius:8px;">未找到该计划的详细数据</div>';
      return;
    }

    previewEl.innerHTML = this.renderPlanPreview(plan);
  },

  // 渲染检验计划详情预览 — 折叠式卡片布局
  renderPlanPreview(plan) {
    // 工序卡片（折叠式）
    const opCards = plan.operations.map((op, i) => {
      const isSampling = op.opType === 'sampling';
      const uid = 'opp' + i + '_' + Date.now();
      const hasChars = !isSampling && op.chars && op.chars.length > 0;

      // MIC 详情（默认折叠）
      let charsPanel = '';
      if (hasChars) {
        const maxCols = Math.min(op.chars.length, 2);
        charsPanel = `<div id="${uid}" style="display:none;margin-top:10px;padding-top:10px;border-top:1px dashed #d1d5db;">
          <div style="display:grid;grid-template-columns:repeat(${maxCols},1fr);gap:8px 16px;">
            ${op.chars.map(c => {
              const specRange = c.micType === 'quantitative'
                ? `${c.lowerSpec||'—'} ~ ${c.upperSpec||'—'} ${c.unit||''}`
                : (c.defaultCode||'—');
              const isQuant = c.micType === 'quantitative';
              return `<div style="background:#fff;border:1px solid #e5e7eb;border-radius:6px;padding:10px 12px;font-size:13px;">
                <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
                  <span style="font-family:monospace;font-size:12px;color:#2563eb;font-weight:600;">${esc(c.micCode)}</span>
                  <span class="badge ${isQuant?'badge-blue':'badge-purple'} badge-sm" style="font-size:10px;">${isQuant?'定量':'定性'}</span>
                </div>
                <div style="font-weight:500;color:var(--text);margin-bottom:4px;">${esc(c.micName)}</div>
                <div style="display:flex;flex-wrap:wrap;gap:4px 12px;font-size:12px;color:var(--text-secondary);">
                  <span>方法：${esc(c.methodName)||'—'}</span>
                  <span style="font-weight:500;color:var(--text);">规格：${specRange}</span>
                </div>
              </div>`;
            }).join('')}
          </div>
        </div>`;
      }

      const typeCls = isSampling ? 'badge-blue' : 'badge-green';
      const typeLabel = isSampling ? '取样' : '检验';
      const stepNum = i + 1;

      return `<div style="border:1px solid #e5e7eb;border-radius:8px;padding:12px 14px;background:#fff;${i > 0 ? 'margin-top:8px;' : ''}">
        <div style="display:flex;align-items:center;gap:10px;min-height:32px;">
          <div style="background:${isSampling?'#dbeafe':'#dcfce7'};color:${isSampling?'#1d4ed8':'#15803d'};width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;flex-shrink:0;">${stepNum}</div>
          <div style="flex:1;min-width:0;">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <span style="font-size:14px;font-weight:600;color:var(--text);">${esc(op.opNum)}</span>
              <span class="badge ${typeCls} badge-sm">${typeLabel}</span>
              <span style="color:var(--text-muted);font-size:13px;">· ${esc(op.workCenterName)}</span>
              ${op.description ? `<span style="color:var(--text-secondary);font-size:13px;max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">— ${esc(op.description)}</span>` : ''}
            </div>
          </div>
          ${hasChars ? `<button onclick="InspectionBatch._toggleOpChars('${uid}',this)" style="background:none;border:1px solid #d1d5db;border-radius:6px;padding:4px 10px;font-size:12px;color:var(--text-secondary);cursor:pointer;white-space:nowrap;flex-shrink:0;" onmouseover="this.style.background='#f3f4f6'" onmouseout="this.style.background='none'">
            <span class="_expandLabel">展开</span> ${op.chars.length} 项特性 ▾
          </button>` : ''}
        </div>
        ${charsPanel}
      </div>`;
    }).join('');

    // 工序间箭头连接
    const flowHtml = `<div style="display:flex;align-items:center;gap:0;font-size:12px;color:#9ca3af;padding:0 14px;margin-bottom:4px;">
      ${plan.operations.map((_,i) => {
        if (i === 0) return `<span style="flex-shrink:0;width:48px;text-align:center;">开始</span>`;
        return `<span style="flex-shrink:0;width:48px;text-align:center;">↓</span>`;
      }).join('')}
    </div>`;

    return `<div style="background:#f0fdf4;border:1px solid #86efac;border-radius:10px;padding:16px 18px;">
      <!-- 计划基本信息（紧凑） -->
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px;flex-wrap:wrap;">
        <span class="qm-ico-btn" style="font-size:15px;font-weight:700;color:var(--text);">${icon('fileText', 15)}${esc(plan.code)}</span>
        <span class="badge badge-green">已启用</span>
        <span style="color:#d1d5db;">|</span>
        <span style="font-size:13px;color:var(--text-secondary);"><strong>${esc(plan.materialCode)}</strong> ${esc(plan.materialName)}</span>
        <span style="font-size:13px;color:var(--text-muted);">· ${esc(plan.purposeName)}</span>
        <span style="font-size:13px;color:var(--text-muted);">· ${esc(plan.factoryName)}</span>
        <span style="font-size:13px;color:var(--text-muted);">· ${plan.operations.length} 道工序</span>
      </div>
      <!-- 工序卡片列表 -->
      ${opCards}
    </div>`;
  },

  // ==================== 检验批详情（弹窗模式） ====================

  // 根据 planNo 解析计划数据（含 fallback）
  _resolvePlan(b) {
    const plans = (typeof ipData !== 'undefined' ? ipData : []);
    let plan = plans.find(p => p.code === b.planNo);
    if (!plan) plan = plans.find(p => p.materialCode === b.materialCode);
    if (!plan) plan = plans[0]; // 最后的 fallback
    return plan || null;
  },

  openDetail(batchId) {
    const b = this.batchData.find(x => x.id === batchId);
    if (!b) return toast('检验批未找到', 'block');

    const plan = this._resolvePlan(b);
    const ops = (plan && plan.operations) ? plan.operations : [
      { opNum:'0010', opType:'inspection', opTypeName:'检验', workCenterName:'QC实验室', description:'外观、含量、pH值等', chars:[] }
    ];

    const statusBadge = this.getStatusBadgeHtml(b.status);




    const bodyHtml = `<div style="padding:4px 0;">
      <!-- 摘要行：一眼抓住批号、状态、物料、数量 -->
      <div style="display:flex;align-items:baseline;gap:14px;flex-wrap:wrap;padding-bottom:12px;border-bottom:1px solid var(--border);margin-bottom:12px;">
        <span style="font-size:17px;font-weight:700;">${esc(b.batchNo)}</span>
        ${statusBadge}
        <span style="font-size:13px;color:var(--text-secondary);">${esc(b.materialCode)} ${esc(b.materialName)}</span>
        <span style="font-size:13px;color:var(--text-secondary);">${b.quantity} ${esc(b.unit)}</span>
        <span style="margin-left:auto;font-size:12px;color:var(--text-muted);">${esc(b.plantName)} · ${esc(b.purposeName)}</span>
      </div>

      ${this._isStabilityBatch(b) ? `
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:8px 12px;margin-bottom:12px;background:#f8fafc;border:1px solid #eef1f4;border-radius:6px;font-size:12.5px;color:var(--text-secondary);">
        <span class="badge badge-gray badge-sm">稳定性考察批</span>
        <span>研究 <a href="javascript:void(0)" style="color:var(--primary);font-family:monospace;" onclick="InspectionBatch._gotoStudy('${esc(b.studyId||'')}','${esc(b.studyNo||'')}')">${esc(b.studyNo||'—')}</a> · ${esc(b.studyCondName || (b.studyCond === 'LT' ? '长期 25℃/60%RH' : b.studyCond === 'AC' ? '加速 40℃/75%RH' : b.studyCond || '—'))} · ${esc(b.studyMonth != null ? b.studyMonth + ' 个月' : '—')}</span>
        <a href="javascript:void(0)" style="margin-left:auto;color:var(--primary);" onclick="InspectionBatch._gotoStudy('${esc(b.studyId||'')}','${esc(b.studyNo||'')}')">跳回研究 →</a>
      </div>` : ''}

      ${this.renderStatusTrack(b)}

      <!-- 顶部标签页（方案A：基本信息 / 取样记录 / 结果录入 / 使用决策 / 操作流水） -->
      <div style="display:flex;gap:4px;border-bottom:2px solid var(--border);margin-bottom:16px;">
        <div class="form-tab active" data-ibtab="base" onclick="InspectionBatch._switchIbTab(this)">基本信息</div>
        <div class="form-tab" data-ibtab="sample" onclick="InspectionBatch._switchIbTab(this)">取样记录</div>
        <div class="form-tab" data-ibtab="result" onclick="InspectionBatch._switchIbTab(this)">结果录入</div>
        <div class="form-tab" data-ibtab="decision" onclick="InspectionBatch._switchIbTab(this)">使用决策</div>
        <div class="form-tab" data-ibtab="flow" onclick="InspectionBatch._switchIbTab(this)">操作流水</div>
      </div>

      <div class="ib-tab-panel active" data-ibpanel="base">${this._renderBaseTab(b, ops)}</div>
      <div class="ib-tab-panel" data-ibpanel="sample">${this._renderSamplingTab(b)}</div>
      <div class="ib-tab-panel" data-ibpanel="result">${this._renderResultTab(b)}</div>
      <div class="ib-tab-panel" data-ibpanel="decision">${this._renderDecisionTab(b)}</div>
      <div class="ib-tab-panel" data-ibpanel="flow">${this._renderFlowTab(b)}</div>
    </div>`;

    // 底部操作按钮：按当前状态决定该出现哪些
    // CRTD 已创建 → 暂存 + 提交检验；其余非终态 → 该状态对应的推进动作；CLSD/CANC 终态 → 仅关闭
    const footerBtns = [];
    const statusMeta = this.getStatusMeta(b.status);
    if (b.status === 'CRTD') {
      footerBtns.push({ text:'暂存', cls:'btn-secondary', action: () => { InspectionBatch.saveDraft(batchId); } });
    }
    if (statusMeta.next) {
      footerBtns.push({
        text: (b.status === 'CRTD' ? '提交检验' : statusMeta.nextLabel),
        cls: 'btn-primary',
        action: () => { InspectionBatch.advanceStatus(batchId); }
      });
    }
    footerBtns.push({ text:'关闭', cls:'btn-secondary', action: closeModal });

    showModal(`检验批详情 — ${b.batchNo}`, bodyHtml, footerBtns, 'modal-xl');
  },

  // ==================== 状态追踪与状态推进 ====================

  // 状态追踪：当前状态徽章 + 流转进度条 + 状态说明与下一步
  renderStatusTrack(b) {
    const meta = this.getStatusMeta(b.status);
    const cancelled = b.status === 'CANC';
    const steps = this.statusFlow.filter(s => s.code !== 'CANC');
    const curIdx = steps.findIndex(s => s.code === b.status);

    const nodes = steps.map((s, i) => {
      const done = !cancelled && i < curIdx;
      const cur  = !cancelled && i === curIdx;
      const dotBg = done ? '#f0fdf4' : cur ? '#eff6ff' : '#f8fafc';
      const dotBd = done ? '#16a34a' : cur ? 'var(--primary)' : '#e5e7eb';
      const dotFg = done ? '#15803d' : cur ? 'var(--primary)' : '#9ca3af';
      const lineL = i === 0 ? 'transparent' : ((!cancelled && i <= curIdx) ? '#16a34a' : '#e5e7eb');
      const lineR = i === steps.length - 1 ? 'transparent' : ((!cancelled && i < curIdx) ? '#16a34a' : '#e5e7eb');
      return `<div style="flex:1;min-width:0;">
        <div style="display:flex;align-items:center;">
          <div style="flex:1;height:2px;background:${lineL};"></div>
          <div style="width:26px;height:26px;border-radius:50%;background:${dotBg};border:2px solid ${dotBd};color:${dotFg};font-size:12px;font-weight:600;display:flex;align-items:center;justify-content:center;flex-shrink:0;">${done ? '✓' : (i + 1)}</div>
          <div style="flex:1;height:2px;background:${lineR};"></div>
        </div>
        <div style="margin-top:6px;text-align:center;font-size:12px;color:${dotFg};font-weight:${cur ? 600 : 400};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(s.name)}</div>
      </div>`;
    }).join('');

    const nextText = meta.next
      ? `下一步：<strong style="color:var(--text);">${esc(meta.nextLabel)}</strong>（${esc(this.getStatusMeta(meta.next).name)}）`
      : (cancelled ? '该检验批已取消' : '已处于终态，数据只读');

    return `<div style="border:1px solid var(--border);border-radius:8px;padding:10px 14px;margin-bottom:14px;">
      <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;font-size:12.5px;color:var(--text-secondary);">
        <span>状态：<strong style="color:var(--text);">${esc(b.statusName || meta.name)}</strong></span>
        <span style="color:#e5e7eb;">|</span>
        <span>${nextText}</span>
        <span style="color:#e5e7eb;">|</span>
        <span>最近更新：${esc(b.updateTime || '—')}</span>
        <a href="javascript:void(0)" style="margin-left:auto;color:var(--primary);font-size:12px;" onclick="InspectionBatch._toggleStatusTrack(this)">展开流转进度 ▾</a>
      </div>
      <div id="ibStatusTrackDetail" style="display:none;margin-top:10px;padding-top:10px;border-top:1px solid #eef1f4;">
        ${cancelled ? '<div style="font-size:12px;color:var(--text-muted);">该检验批已取消，无流转进度。</div>' : `<div style="display:flex;align-items:flex-start;">${nodes}</div>`}
        <div style="margin-top:10px;padding:8px 12px;background:#f8fafc;border-radius:6px;font-size:12px;color:var(--text-secondary);line-height:1.6;">${esc(meta.desc)}</div>
      </div>
    </div>`;
  },

  _toggleStatusTrack(el) {
    const detail = document.getElementById('ibStatusTrackDetail');
    if (!detail) return;
    const open = detail.style.display === 'none';
    detail.style.display = open ? 'block' : 'none';
    el.textContent = open ? '收起流转进度 ▴' : '展开流转进度 ▾';
  },

  // 按状态机推进到下一状态
  advanceStatus(batchId) {
    const b = this.batchData.find(x => x.id === batchId);
    if (!b) return;
    const meta = this.getStatusMeta(b.status);
    if (!meta.next) { toast('该检验批已处于终态，无法继续推进'); return; }

    // 使用决策与关闭走各自的既有流程（都会再开弹窗，需先关闭当前详情）
    if (meta.next === 'DEC')  { closeModal(); this.openDecision(batchId); return; }
    if (meta.next === 'CLSD') { closeModal(); this.closeBatch(batchId);   return; }

    // 2026-12-04 修复：检验中 → 检验完成 前置校验，不允许零结果直接完成检验
    if (meta.code === 'INSP' && meta.next === 'DONE') {
      if (!this._allInspOpsDone(b)) {
        toast('尚有检验工序未录入结果，不能完成检验；请先完成结果录入', 'block');
        return;
      }
    }

    const nextMeta = this.getStatusMeta(meta.next);
    const now = this._now() + ':00';
    b.statusLog = b.statusLog || [];
    b.statusLog.push({ from: meta.name, to: nextMeta.name, by: '当前用户', time: now });
    b.status = nextMeta.code;
    b.statusName = nextMeta.name;
    b.updateTime = now;

    closeModal();
    toast(`检验批 ${b.batchNo} 已推进，状态更新为「${nextMeta.name}」`);
    this.init();
  },

  // 暂存草稿：状态保持不变（仍为「已创建」），仅记录时间戳
  saveDraft(batchId) {
    const b = this.batchData.find(x => x.id === batchId);
    if (!b) return;
    b.updateTime = this._now() + ':00';
    closeModal();
    toast(`检验批 ${b.batchNo} 已暂存，状态仍为「${this.getStatusMeta(b.status).name}」，可继续编辑`);
    this.init();
  },

  // ==================== 方案A：查看弹窗标签页内容 ====================

  _switchIbTab(el) {
    const wrap = el.closest('.modal-body') || document;
    const tabs = wrap.querySelectorAll('.form-tab');
    const panels = wrap.querySelectorAll('.ib-tab-panel');
    tabs.forEach(t => t.classList.remove('active'));
    panels.forEach(p => p.classList.remove('active'));
    el.classList.add('active');
    const panel = wrap.querySelector('.ib-tab-panel[data-ibpanel="' + el.dataset.ibtab + '"]');
    if (panel) panel.classList.add('active');
  },

  _now() {
    const d = new Date();
    const p = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  },

  // 提取取样记录（统一从 crossPlantOps 或状态推导）
  _getSamplingRecords(b) {
    const recs = [];
    (b.crossPlantOps || []).filter(o => o.opType === 'sampling').forEach((o, i) => {
      recs.push({
        id: 'samp_' + i, qty: o.sampleQty, by: o.sampledBy, time: o.sampleTime,
        consumeQty: o.consumeQty != null ? Number(o.consumeQty) : null,
        retainQty: o.retainQty != null ? Number(o.retainQty) : null,
        doc331: o.doc331 || '', doc311: o.doc311 || '',
        pointLabels: o.pointLabels || [],
        status: o.status === 'done' ? 'valid' : 'pending'
      });
    });
    if (recs.length === 0 && ['SAMP', 'INSP', 'DONE', 'DEC', 'CLSD'].includes(b.status)) {
      const qty = b.sampleQty != null ? String(b.sampleQty) : (parseFloat(b.quantity || '0') * 0.01).toFixed(3);
      recs.push({
        id: 'samp_0', qty: qty,
        consumeQty: b.sampleQty != null ? Math.max(0, Number(b.sampleQty) - Number(b.retainQty || 0)) : null,
        retainQty: b.sampleQty != null ? Number(b.retainQty || 0) : null,
        doc331: b.sapDoc331 || '', doc311: b.sapDoc311 || '',
        by: b.createBy || '质检员', time: b.createTime, status: 'valid'
      });
    }
    return recs;
  },

  // 提取结果录入（检验特性逐行）
  _getResultRecords(b) {
    const recs = [];
    const push = (r, suffix, value, key) => {
      const isQuant = r.micType === 'quantitative';
      const spec = isQuant ? (r.lowerSpec + ' ~ ' + r.upperSpec + ' ' + (r.unit || '')) : (r.defaultCode || '—');
      const mode = r.recordMode === 'single' ? '单值' : r.recordMode === 'point' ? '检验点' : '汇总';
      const modeText = r.markCode ? (r.markCode + ' ' + (r.markName||'') + ' / 检验点 / ' + mode) : mode;
      recs.push({ id: 'res_' + key, name: r.micName + (suffix ? ' · ' + suffix : ''), spec, value,
        mode: modeText, verdict: r.verdict || '—', by: r.by || b.createBy || '质检员',
        time: r.time || b.updateTime, status: 'valid' });
    };
    (b.inspectionResults || []).forEach((r, i) => {
      if (Array.isArray(r.samples) && r.samples.length) {
        r.samples.forEach((s, si) => push(r, (r.point ? r.point + ' · ' : '') + '样本 ' + s.no, s.value, i + '_' + si));
        return;
      }
      push(r, r.point || '', r.value, i);
    });
    (b.crossPlantOps || []).filter(o => o.opType === 'inspection').forEach((o, oi) => {
      (o.results || []).forEach((r, ri) => {
        const isQuant = r.micType === 'quantitative';
        const spec = isQuant ? (r.lowerSpec + ' ~ ' + r.upperSpec + ' ' + (r.unit || '')) : (r.defaultCode || '—');
        recs.push({ id: 'res_c' + oi + '_' + ri, name: r.micName, spec: spec, value: r.value || '待录入', by: o.doneBy || '—', time: o.doneTime || '—', status: r.value ? 'valid' : 'pending' });
      });
    });
    return recs;
  },

  _getDecision(b) {
    return { decision: b.decision, by: b.decisionBy, time: b.decisionTime, remarks: b.decisionRemarks };
  },

  _renderBaseTab(b, ops) {
    ops = ops || [];

    // 工序清单：商务层级表（风格2）—— 工序主行可展开，检验类展开特性子行
    const opRows = ops.map((op, i) => {
      const isSamp = op.opType === 'sampling';
      const typeName = esc(op.opTypeName || (isSamp ? '取样' : '检验'));
      const chars = op.chars || [];
      const key = isSamp
        ? `取样量：${esc(op.sampleQty || '—')} ${esc(b.unit || '')}`
        : `检测项：${chars.length}（定量 ${chars.filter(c => c.micType === 'quantitative').length} / 定性 ${chars.filter(c => c.micType === 'qualitative').length}）`;
      const grp = 'chgrp_' + i;
      let detail;
      if (isSamp) {
        detail = `<tr class="ch-row hide ${grp}"><td colspan="4" class="muted">工序描述：${esc(op.description || '—')}</td></tr>`;
      } else {
        detail = chars.map(c => {
          const isQ = c.micType === 'quantitative';
          const spec = isQ
            ? `规格 <span class="accent">${esc(c.lowerSpec || '—')} ~ ${esc(c.upperSpec || '—')}</span> ${esc(c.unit || '')}`
            : `判定 <span class="accent">${esc(c.defaultCode || '—')}</span>${c.codeGroup ? ` · ${esc(c.codeGroup)}` : ''}`;
          return `<tr class="ch-row hide ${grp}">
            <td colspan="2"><span class="code">${esc(c.micCode)}</span>${esc(c.micName)}</td>
            <td class="muted">${esc(c.methodName || '—')}</td>
            <td>${spec}</td>
          </tr>`;
        }).join('');
      }
      return `<tr class="op-row" onclick="this.classList.toggle('open');document.querySelectorAll('.${grp}').forEach(r=>r.classList.toggle('hide'))">
        <td><span class="caret">▸</span><span class="opn">${esc(op.opNum)}</span></td>
        <td><span class="tw">${typeName}</span></td>
        <td>${esc(op.workCenterName || '—')}</td>
        <td>${key}</td>
      </tr>${detail}`;
    }).join('');

    return `
      <div style="border:1px solid var(--border);border-radius:8px;padding:14px 16px;margin-bottom:16px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;">
          <span style="font-size:13px;font-weight:600;">批次信息</span>
          <span style="font-size:12px;color:var(--text-muted);">检验计划 ${esc(b.planNo || '—')}</span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px 24px;font-size:12.5px;">
          <div><span style="color:var(--text-muted);">物料编码：</span><span style="font-family:monospace;">${esc(b.materialCode)}</span></div>
          <div><span style="color:var(--text-muted);">物料名称：</span><strong>${esc(b.materialName)}</strong></div>
          <div><span style="color:var(--text-muted);">数量：</span>${b.quantity} ${esc(b.unit)}</div>
          <div><span style="color:var(--text-muted);">检验类型：</span>${esc(this.getInspectTypeName(b.inspectType) || '—')}</div>
          <div><span style="color:var(--text-muted);">供应商批次：</span>${esc(b.supplierBatch || '—')}</div>
          <div><span style="color:var(--text-muted);">SAP 批次：</span><span style="font-family:monospace;">${esc(b.sapBatch || '—')}</span></div>
          <div><span style="color:var(--text-muted);">来源单据：</span>${esc(b.sourceDocNo || '—')}</div>
          <div><span style="color:var(--text-muted);">来源方式：</span>SAP 申请检验批接口</div>
          <div><span style="color:var(--text-muted);">绑定对象：</span>${esc((this.inspectTypeOptions.find(x => x.code === b.inspectType) || {}).bindObject || '—')}</div>
        </div>
      </div>

      <div style="display:flex;align-items:baseline;gap:10px;margin-bottom:8px;">
        <span style="font-size:13px;font-weight:600;">检验工序清单</span>
        <span style="font-size:12px;color:var(--text-muted);">共 ${ops.length} 道工序 · 点击工序展开特性</span>
      </div>
      ${ops.length ? `<table class="ib-ops-table"><thead><tr><th style="width:230px;">工序</th><th style="width:160px;">类型</th><th>工作中心</th><th>关键信息</th></tr></thead><tbody>${opRows}</tbody></table>` : '<div style="color:var(--text-muted);font-size:13px;">暂无工序数据</div>'}

      <div style="margin-top:14px;padding-top:10px;border-top:1px dashed var(--border);display:flex;align-items:center;gap:10px;font-size:12px;color:var(--text-muted);">
        <label style="display:flex;align-items:center;gap:6px;">
          <input type="checkbox" id="ibDelFlag_${b.id}" ${b._deleteFlag ? 'checked' : ''} disabled onchange="InspectionBatch._toggleDeleteFlag('${b.id}', this.checked)" />
          删除标记
        </label>
        <button class="btn btn-ghost btn-sm" id="ibEditDel_${b.id}" onclick="InspectionBatch._toggleDelFlagEdit('${b.id}')">编辑</button>
      </div>
    `;
  },

  _toggleDeleteFlag(batchId, checked) {
    const b = this.batchData.find(x => x.id === batchId);
    if (!b) return;
    b._deleteFlag = checked;
    toast(checked ? '已勾选删除标记' : '已取消删除标记');
  },

  // 基本信息页签：删除标记需先点「编辑」才能勾选，再点「完成」锁回
  _toggleDelFlagEdit(batchId) {
    const cb = document.getElementById('ibDelFlag_' + batchId);
    const btn = document.getElementById('ibEditDel_' + batchId);
    if (!cb || !btn) return;
    if (cb.disabled) {
      cb.disabled = false;
      btn.textContent = '完成';
      cb.focus();
      toast('已开启编辑，可修改删除标记');
    } else {
      cb.disabled = true;
      btn.textContent = '编辑';
      toast('已锁定删除标记');
    }
  },


  _renderSamplingTab(b) {
    const recs = this._getSamplingRecords(b);
    const rev = (b._reversed && b._reversed.sampling) || [];
    const rows = recs.map((r, i) => {
      const isRev = rev.includes(r.id);
      const btn = isRev
        ? `<button class="btn btn-danger btn-sm" disabled>冲销</button>`
        : `<button class="btn btn-danger btn-sm" onclick="InspectionBatch._reverseRecord('${b.id}','sampling','${r.id}',this)">冲销</button>`;
      const split = r.consumeQty != null
        ? `${esc(r.consumeQty.toFixed ? r.consumeQty.toFixed(3) : r.consumeQty)} / ${esc(r.retainQty.toFixed ? r.retainQty.toFixed(3) : r.retainQty)}`
        : '—';
      const docs = [r.doc331 ? '331 ' + r.doc331 : '', r.doc311 ? '311 ' + r.doc311 : ''].filter(Boolean).join(' · ') || '—';
      const pts = (r.pointLabels || []).join('、') || '—';
      return `<tr class="${isRev ? 'reversed' : ''}">
        <td>${i + 1}</td>
        <td>${esc(r.qty)} ${esc(b.unit || '')}</td>
        <td style="font-size:12px;">${split}</td>
        <td style="font-size:12px;font-family:monospace;">${esc(docs)}</td>
        <td style="font-size:12px;">${esc(pts)}</td>
        <td>${esc(r.by)}</td>
        <td>${esc(r.time) || '—'}</td>
        <td class="table-actions">${btn}</td>
      </tr>`;
    }).join('');
    return `<div style="font-size:12px;color:var(--text-muted);margin-bottom:8px;">共 ${recs.length} 袋取样记录 · 每袋一组 SAP 凭证（仅留痕，不触发库存过账）· 启用检验点的批按袋生成检验点</div>
      <table class="data-table"><thead><tr><th>序号</th><th>取样量</th><th>消耗(331) / 留样(311)</th><th>SAP 凭证</th><th>检验点</th><th>取样人</th><th>取样时间</th><th>操作</th></tr></thead><tbody>${rows}</tbody></table>`;
  },

  _renderResultTab(b) {
    const recs = this._getResultRecords(b);
    const rev = (b._reversed && b._reversed.result) || [];
    const rows = recs.map(r => {
      const isRev = rev.includes(r.id);
      const btn = isRev
        ? `<button class="btn btn-danger btn-sm" disabled>冲销</button>`
        : `<button class="btn btn-danger btn-sm" onclick="InspectionBatch._reverseRecord('${b.id}','result','${r.id}',this)">冲销</button>`;
      return `<tr class="${isRev ? 'reversed' : ''}">
        <td>${esc(r.name)}</td>
        <td>${esc(r.mode || '汇总')}</td>
        <td>${esc(r.spec)}</td>
        <td>${esc(r.value)}</td>
        <td><span class="badge ${r.verdict === '不合格' ? 'badge-red' : r.verdict === '合格' ? 'badge-green' : 'badge-gray'} badge-sm">${esc(r.verdict || '—')}</span></td>
        <td>${esc(r.by)}</td>
        <td>${esc(r.time) || '—'}</td>
        <td class="table-actions">${btn}</td>
      </tr>`;
    }).join('');
    return `<div style="font-size:12px;color:var(--text-muted);margin-bottom:8px;">共 ${recs.length} 条检验结果 · 判定在录入时已保存</div>
      <table class="data-table"><thead><tr><th>检验特性</th><th>记录方式</th><th>标准值</th><th>录入值</th><th>判定</th><th>录入人</th><th>录入时间</th><th>操作</th></tr></thead><tbody>${rows}</tbody></table>`;
  },

  _renderDecisionTab(b) {
    const d = this._getDecision(b);
    const decRev = b._decisionReversed;
    const statusBadge = decRev ? '<span class="badge badge-gray">已冲销</span>' : (d.time ? '<span class="badge badge-green">已决策</span>' : '<span class="badge badge-gray">尚未决策</span>');
    let html = `<div class="clean-info-card card-active"><h5>使用决策 ${statusBadge}</h5>
      <div class="ro-info-grid">
        <div class="ro-info-field"><span class="ro-info-label">决策结果</span><span class="ro-info-value">${d.decision ? esc(d.decision) : '<span class="empty">— 待录入 —</span>'}</span></div>
        <div class="ro-info-field"><span class="ro-info-label">决策人</span><span class="ro-info-value">${d.by ? esc(d.by) : '—'}</span></div>
        <div class="ro-info-field"><span class="ro-info-label">决策时间</span><span class="ro-info-value">${d.time ? esc(d.time) : '—'}</span></div>
        <div class="ro-info-field"><span class="ro-info-label">说明</span><span class="ro-info-value">${d.remarks ? esc(d.remarks) : '—'}</span></div>
      </div></div>`;
    if (d.time && !decRev) {
      html += `<button class="btn btn-danger btn-sm" onclick="InspectionBatch._reverseRecord('${b.id}','decision',null,this)">冲销决策</button>`;
    }
    return html;
  },

  _renderFlowTab(b) {
    let html = `<div style="border:1px solid var(--border);border-radius:8px;padding:14px 16px;">
      <div style="font-size:13px;font-weight:600;color:var(--text);margin-bottom:8px;">操作流水</div>
      <div style="font-size:13px;">`;
    html += `<div style="display:flex;gap:12px;padding:6px 0;"><div style="width:8px;height:8px;border-radius:50%;background:#22c55e;margin-top:6px;flex-shrink:0;"></div><div><span style="color:var(--text-muted);">${esc(b.createTime)}</span> — 创建检验批（${esc(b.createBy)}）</div></div>`;
    if ((b.statusLog || []).length) {
      b.statusLog.forEach(l => {
        html += `<div style="display:flex;gap:12px;padding:6px 0;"><div style="width:8px;height:8px;border-radius:50%;background:#2563eb;margin-top:6px;flex-shrink:0;"></div><div><span style="color:var(--text-muted);">${esc(l.time)}</span> — 状态流转：<strong>${esc(l.from)} → ${esc(l.to)}</strong>（${esc(l.by || '当前用户')}）</div></div>`;
      });
    } else if (b.status !== 'CRTD') {
      html += `<div style="display:flex;gap:12px;padding:6px 0;"><div style="width:8px;height:8px;border-radius:50%;background:#eab308;margin-top:6px;flex-shrink:0;"></div><div><span style="color:var(--text-muted);">${esc(b.updateTime)}</span> — 状态更新为"${esc(b.statusName)}"</div></div>`;
    }
    if (b.decisionTime) html += `<div style="display:flex;gap:12px;padding:6px 0;"><div style="width:8px;height:8px;border-radius:50%;background:${(b.decision || '').startsWith('A') ? '#22c55e' : '#dc2626'};margin-top:6px;flex-shrink:0;"></div><div><span style="color:var(--text-muted);">${esc(b.decisionTime)}</span> — 决策：<strong>${esc(b.decision || '')} ${esc(b.decisionDesc || '')}</strong>（${esc(b.decisionBy || '')}）</div></div>`;
    if (b.closeTime) html += `<div style="display:flex;gap:12px;padding:6px 0;"><div style="width:8px;height:8px;border-radius:50%;background:#6b7280;margin-top:6px;flex-shrink:0;"></div><div><span style="color:var(--text-muted);">${esc(b.closeTime)}</span> — 已关闭归档</div></div>`;
    if (b.cancelReason) html += `<div style="display:flex;gap:12px;padding:6px 0;"><div style="width:8px;height:8px;border-radius:50%;background:#dc2626;margin-top:6px;flex-shrink:0;"></div><div><span style="color:var(--text-muted);">${esc(b.updateTime)}</span> — ${esc(b.cancelReason)}</div></div>`;
    (b._auditLog || []).forEach(l => {
      const label = l.kind === 'sampling' ? '取样' : l.kind === 'result' ? '检验特性' : l.kind === 'decision' ? '使用决策' : '记录';
      html += `<div style="display:flex;gap:12px;padding:6px 0;"><div style="width:8px;height:8px;border-radius:50%;background:#dc2626;margin-top:6px;flex-shrink:0;"></div><div><span style="color:var(--text-muted);">${esc(l.time)}</span> — <span style="color:#dc2626;">冲销${label}（原因：${esc(l.reason)}）</span></div></div>`;
    });
    html += `</div></div>`;
    return html;
  },

  // 单行/单条冲销：弹原因确认框 → 标记已冲销 + 生成反向流水 → 重绘弹窗
  _reverseRecord(batchId, kind, recId) {
    const b = this.batchData.find(x => x.id === batchId);
    if (!b) return;
    const kindLabel = kind === 'sampling' ? '本次取样记录' : kind === 'result' ? '该检验特性' : '使用决策';
    showModal('冲销确认',
      `<div style="padding:4px 0;">
        <p style="font-size:13px;color:var(--text-secondary);margin-bottom:12px;">确认冲销${kindLabel}？冲销后将保留原记录并标记「已冲销」，同时生成反向流水。</p>
        <div class="form-group"><label>冲销原因 <span class="req">*</span></label>
          <select id="ibRevReason"><option>录入错误</option><option>取样器具污染</option><option>重复录入</option><option>其他原因</option></select>
        </div>
        <div class="form-group"><label>备注说明</label><textarea id="ibRevRemark" placeholder="可选，补充说明冲销背景"></textarea></div>
      </div>`,
      [
        { text: '取消', cls: 'btn-secondary', action: closeModal },
        { text: '确认冲销', cls: 'btn-danger', action: () => {
            const reason = (document.getElementById('ibRevReason') && document.getElementById('ibRevReason').value) || '录入错误';
            b._reversed = b._reversed || { sampling: [], result: [] };
            b._auditLog = b._auditLog || [];
            if (kind === 'sampling') b._reversed.sampling.push(recId);
            else if (kind === 'result') b._reversed.result.push(recId);
            else if (kind === 'decision') b._decisionReversed = true;
            b._auditLog.push({ time: this._now(), kind: kind, recId: recId, reason: reason });
            closeModal();
            this.openDetail(batchId);
            toast('已冲销并生成反向流水');
          }
        }
      ]
    );
  },

  // ==================== 取样表单弹窗 ====================

  openSamplingForm(batchId) {
    const b = this.batchData.find(x => x.id === batchId);
    if (!b) return toast('检验批未找到', 'block');
    // 终态批不可取样（2026-12-04 修正）：复测走新建 89 手工批
    if (this._isFinalStatus(b.status)) {
      const m = this.getStatusMeta(b.status);
      toast(`检验批 ${b.batchNo} 状态为「${m.name}」，不可取样；如需复测请新建 89 手工检验批`, 'block');
      return;
    }

    // 留样规则：给默认值 + 决定是否「必须留样」（规则管这一类，弹窗管这一次）
    const rule = (window.RetentionRule && b.materialCode) ? RetentionRule.findRule(b.materialCode, b.plant) : null;
    const need = !!(rule && rule.needSample);
    const defQty = need ? rule.sampleQty : '';
    const defCond = rule ? rule.storageCondition : '阴凉干燥处';
    const defKeep = rule ? rule.keepRule : '有效期后 1 年';
    const defFreq = rule ? rule.observeFreq : '每 12 个月';
    const defTimes = rule ? rule.observeTimes : 3;
    const selOpt = (v, cur) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${v}</option>`;

    // 库存地点码值：演示占位，待用户提供正式码值后只改此处
    const LOC_OPTIONS = [
      ['1000-0001', '原料库'], ['1000-0002', '辅料库'], ['1000-RYL-01', '留样库'],
      ['2001-0001', '原料库'], ['2001-0002', '胶囊包装库'], ['2001-RYL-01', '留样库'],
      ['2002-0003', '针剂库'], ['2002-LY-01', '阴凉留样柜']
    ];
    const plant = b.plant || '';
    const defSourceLoc = b.storageLocation || ((LOC_OPTIONS.find(o => o[0].startsWith(plant + '-') && !o[1].includes('留样')) || [plant + '-0001'])[0]);
    const defTargetLoc = (LOC_OPTIONS.find(o => o[0].startsWith(plant + '-') && o[1].includes('留样')) || [plant + '-RYL-01'])[0];
    [defSourceLoc, defTargetLoc].forEach(v => { if (v && !LOC_OPTIONS.some(o => o[0] === v)) LOC_OPTIONS.push([v, '当前库位']); });
    const locSel = (id, cur) => `<select id="${id}">${LOC_OPTIONS.map(([v, n]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${v} ${n}</option>`).join('')}</select>`;

    showModal(
      `取样 — ${b.batchNo}`,
      `<div style="padding:4px 0;">
        <div class="form-grid">
          <div class="form-group">
            <label>过账日期<span class="req">*</span></label>
            <input type="date" id="ibPostDate" value="${new Date().toISOString().slice(0,10)}">
          </div>
        </div>

        <div style="background:#f8fafc;border:1px solid #e5e7eb;border-left:3px solid #1E3A5F;border-radius:6px;padding:12px 14px;margin-top:12px;">
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px;">
            <span style="display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;background:#1E3A5F;color:#fff;border-radius:4px;font-size:12px;font-weight:700;">1</span>
            <span style="font-size:13px;font-weight:600;color:#1f2937;">消耗性取样</span>
          </div>
          <div class="form-group" style="margin:0;">
            <label>消耗量（${esc(b.unit)}）</label>
            <input type="number" id="ibConsumeQty" step="0.001" min="0" placeholder="0.000" oninput="InspectionBatch._calcSplit()">
          </div>
        </div>

        <div style="display:flex;align-items:center;gap:10px;margin:14px 2px 12px;">
          <div style="flex:1;height:1px;background:#e5e7eb;"></div>
          <div style="font-size:12px;color:#6b7280;">另一笔独立过账</div>
          <div style="flex:1;height:1px;background:#e5e7eb;"></div>
        </div>

        <div style="background:#f8fafc;border:1px solid #e5e7eb;border-left:3px solid #1E3A5F;border-radius:6px;padding:12px 14px;">
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px;">
            <span style="display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;background:#1E3A5F;color:#fff;border-radius:4px;font-size:12px;font-weight:700;">2</span>
            <span style="font-size:13px;font-weight:600;color:#1f2937;">作为留样</span>
          </div>
          <div class="form-grid">
            <div class="form-group">
              <label>留样量（${esc(b.unit)}）<span class="req">*</span></label>
              <input type="number" id="ibRetainQty" step="0.001" min="0" value="${esc(defQty)}" placeholder="0.000" oninput="InspectionBatch._calcSplit()">
            </div>
            <div class="form-group">
              <label>保存条件</label>
              <input type="text" id="ibRetainCond" value="${esc(defCond)}">
            </div>
            <div class="form-group">
              <label>移出库存地点（311 发出）<span class="req">*</span></label>
              ${locSel('ibSourceLoc', defSourceLoc)}
            </div>
            <div class="form-group">
              <label>移入库存地点（留样库位）<span class="req">*</span></label>
              ${locSel('ibTargetLoc', defTargetLoc)}
            </div>
            <div class="form-group">
              <label>保存期限规则</label>
              <select id="ibRetainKeep">${['有效期后 1 年', '有效期后 6 个月', '放行后 3 年'].map(v => selOpt(v, defKeep)).join('')}</select>
            </div>
            <div class="form-group">
              <label>观察频次</label>
              <select id="ibRetainFreq">${['每 12 个月', '每 6 个月', '每 3 个月'].map(v => selOpt(v, defFreq)).join('')}</select>
            </div>
            <div class="form-group">
              <label>观察次数</label>
              <input type="number" id="ibRetainTimes" min="1" max="12" value="${esc(String(defTimes))}">
            </div>
          </div>
          ${need ? `<div class="form-group" style="margin-top:4px;">
            <label>本批不留样豁免理由</label>
            <input type="text" id="ibExempt" placeholder="该物料规则要求留样，留样量为 0 时必填">
            <span style="font-size:12px;color:#6b7280;">规则要求留样 ${esc(rule.sampleQty)} ${esc(b.unit)}，留样量不可低于此值；确不留样须填理由</span>
          </div>` : ''}
        </div>

        <div style="display:flex;align-items:center;justify-content:flex-end;gap:8px;background:#f1f5f9;border:1px solid #e5e7eb;border-radius:8px;padding:10px 14px;margin-top:12px;">
          <div style="font-size:13px;font-weight:600;color:#1f2937;">取样总量</div>
          <input id="ibSampleQty" type="text" readonly tabindex="-1" style="width:120px;text-align:right;border:none;background:transparent;color:#1E3A5F;font-size:20px;font-weight:700;outline:none;" value="0.000">
          <div style="font-size:12px;color:#6b7280;">${esc(b.unit)}</div>
        </div>
      </div>`,
      [
        { text:'取消', cls:'btn-secondary', action: ()=>{ InspectionBatch.openDetail(batchId); } },
        { text:'确认取样', cls:'btn-primary', action: ()=>{ InspectionBatch.submitSampling(batchId); } }
      ],
      'modal-lg'
    );
    setTimeout(() => InspectionBatch._calcSplit(), 0);
  },

  // 取样总量 = 331 消耗量 + 311 留样量，自动计算、只读展示
  // 样品件数字段已移除：按单次取样（1 组凭证）计算
  _calcSplit() {
    const num = id => parseFloat((document.getElementById(id) || {}).value) || 0;
    const total = Math.max(0, num('ibConsumeQty')) + Math.max(0, num('ibRetainQty'));
    const f = document.getElementById('ibSampleQty');
    if (f) f.value = total.toFixed(3);
  },

  // 检验批用途 → 样品类别代码（台账 14 类口径）
  _mapSampleType(b) {
    const p = b.purposeName || '';
    if (p.indexOf('中间') > -1) return 'ZJ';
    if (p.indexOf('成品') > -1) return 'CP';
    if (p.indexOf('水') > -1 || p.indexOf('环境') > -1) return 'GS';
    return 'YF';
  },

  // 本批累计取样信息（弹窗上下文条用，已冲销的不计）
  _sampCumuText(b) {
    const rev = (b._reversed && b._reversed.sampling) || [];
    const recs = this._getSamplingRecords(b).filter(r => !rev.includes(r.id));
    if (!recs.length) return '本批尚未取样 · 取样次数不限，可分多次执行';
    let c = 0, r = 0;
    recs.forEach(x => {
      if (x.consumeQty != null) c += Number(x.consumeQty) || 0;
      if (x.retainQty != null) r += Number(x.retainQty) || 0;
    });
    return `已取样 ${recs.length} 次` + ((c || r) ? ` · 累计消耗 ${c.toFixed(3)} / 累计留样 ${r.toFixed(3)} ${esc(b.unit||'')}` : '');
  },

  submitSampling(batchId) {
    const b = this.batchData.find(x => x.id === batchId);
    if (!b) return toast('检验批未找到', 'block');

    // PRD 4.1: 实时校验冲销
    if (Math.random() < 0.03) {
      closeModal();
      this.doCancelBatch(batchId, 'SAP 收货凭证已被冲销，无法执行取样');
      return;
    }

    const val = id => ((document.getElementById(id) || {}).value || '').trim();
    // 样品件数字段已移除：按单次取样（1 组 331/311）处理
    const consumePer = parseFloat(val('ibConsumeQty')) || 0;
    const retainPer = parseFloat(val('ibRetainQty')) || 0;
    const count = 1;
    const perBag = consumePer + retainPer;
    const qty = perBag * count; // 本批合计取样量
    const postDate = val('ibPostDate');
    const exempt = val('ibExempt');
    const sourceLoc = val('ibSourceLoc');
    const targetLoc = val('ibTargetLoc');

    if (consumePer < 0 || retainPer < 0) { toast('数量不能为负', 'block'); return; }
    if (perBag <= 0) { toast('请填写消耗量或留样量', 'block'); return; }
    if (!postDate) { toast('请选择过账日期', 'block'); return; }
    if (retainPer > 0 && !sourceLoc) { toast('请选择移出库存地点（311 发出库位）', 'block'); return; }
    if (retainPer > 0 && !targetLoc) { toast('请选择移入库存地点（留样库位）', 'block'); return; }

    // 留样规则强校验：必须留样的物料不能悄悄清零，也不能低于规则留样量
    const rule = (window.RetentionRule && b.materialCode) ? RetentionRule.findRule(b.materialCode, b.plant) : null;
    const need = !!(rule && rule.needSample);
    if (need && retainPer === 0 && !exempt) {
      toast(`该物料（${b.materialCode}）按留样规则必须留样：请填写留样量，或填写豁免理由`, 'block');
      return;
    }
    if (need && retainPer > 0 && Number(retainPer) < Number(rule.sampleQty)) {
      toast(`留样量不得低于规则要求 ${rule.sampleQty} ${b.unit}`, 'block');
      return;
    }

    // 本次实际采用的留样规则值（弹窗带出、允许改），原值来自留样主数据
    const actual = {
      keep: val('ibRetainKeep') || (rule ? rule.keepRule : '有效期后 1 年'),
      freq: val('ibRetainFreq') || (rule ? rule.observeFreq : '每 12 个月'),
      times: parseInt(val('ibRetainTimes'), 10) || (rule ? rule.observeTimes : 3),
      cond: val('ibRetainCond') || (rule ? rule.storageCondition : '阴凉干燥处'),
      sourceLoc: sourceLoc, targetLoc: targetLoc
    };

    // 双凭证：一组独立的 331/311（两张独立物料凭证、可单独冲销）
    const docs = [];
    const pointLabels = [];
    const stamp = Date.now();
    for (let i = 0; i < count; i++) {
      const seq = String(stamp + i).slice(-7);
      docs.push({
        v331: consumePer > 0 ? '4900100' + seq : '',
        v311: retainPer > 0 ? '4900101' + seq : ''
      });
      // 内部批号 + 样品序号（用户口径：样品独立标签）
      pointLabels.push((b.sapBatch || b.batchNo || 'SAMPLE') + '-' + String(i + 1).padStart(2, '0'));
    }
    const v331 = docs[0].v331, v311 = docs[0].v311;

    b.updateTime = new Date().toISOString().replace('T',' ').slice(0,19);
    b.sampleQty = qty;
    b.retainQty = retainPer * count;
    b.postDate = postDate;
    b.sapDoc331 = docs.map(d => d.v331).filter(Boolean).join('、');
    b.sapDoc311 = docs.map(d => d.v311).filter(Boolean).join('、');
    b.sampleCount = count;
    // 弹窗里带出并可改的留样规则值，连同两个库存地点一并保存
    b.retainRule = {
      keep: actual.keep, freq: actual.freq, times: actual.times,
      cond: actual.cond, sourceLoc: actual.sourceLoc, targetLoc: actual.targetLoc,
      exempt: exempt
    };

    // 取样记录追加为台账行：每次取样一条（一组凭证），检验批取样次数不限
    b.crossPlantOps = b.crossPlantOps || [];
    const sampleTime = (postDate || '') + ' ' + new Date().toTimeString().slice(0,5);
    docs.forEach((d, i) => {
      b.crossPlantOps.push({
        opNum: 'S' + String(b.crossPlantOps.filter(o => o.opType === 'sampling').length + 1).padStart(2,'0'),
        opType: 'sampling', opTypeName: '取样',
        workCenterName: '取样组', description: count > 1 ? `第 ${i+1}/${count} 袋` : '弹窗录入取样',
        status: 'done',
        sampledBy: (window.currentUser && window.currentUser.name) || b.createBy || '质检员',
        sampleTime: sampleTime,
        sampleQty: perBag.toFixed(3), consumeQty: consumePer, retainQty: retainPer,
        doc331: d.v331, doc311: d.v311,
        pointLabels: count > 1 ? [pointLabels[i]] : []  // 常规批量 1，不启用检验点
      });
    });

    const parts = [];
    parts.push(count + ' 组凭证');
    if (v331) parts.push('331×' + count + '（消耗 ' + (consumePer*count).toFixed(3) + ' ' + b.unit + '）');
    if (v311) parts.push('311×' + count + '（留样 ' + (retainPer*count).toFixed(3) + ' ' + b.unit + '）');
    if (count > 1) parts.push('检验点 ' + pointLabels.length + ' 个：' + pointLabels.join('、'));

    // 留样记录最小闭环（2026-12-04）：311 过账成功后生成一条留样记录，
    // 规则原值 + 本次实际值落在记录上，供观察任务/销毁流程使用（GMP 225 条）
    if (retainPer > 0 && window.QmStore) {
      docs.forEach((d, i) => {
        if (!d.v311) return;
        const rr = QmStore.createFromSampling(b, retainPer, postDate, d.v311, rule, actual);
        if (rr && i === 0) parts.push('留样记录 ' + rr.id + ' 已生成');
      });
    }

    toast('取样完成 · ' + parts.join(' · ') + ' · 可继续录入下一次', 'success');

    // 弹窗不关闭：清空两个业务量并重算合计，支持连续取样
    const consumeEl = document.getElementById('ibConsumeQty');
    if (consumeEl) consumeEl.value = '';
    const retainEl = document.getElementById('ibRetainQty');
    if (retainEl) retainEl.value = '';
    this._calcSplit();
    this.init();
  },

  // ==================== 检验结果录入弹窗 ====================

  // 用户选择要录入结果的检验工序
  selectOpForResult(batchId) {
    const b = this.batchData.find(x => x.id === batchId);
    if (!b) return toast('检验批未找到', 'block');
    if (['CANC','CLSD','DEC'].includes(b.status)) return toast('当前状态不允许录入结果', 'block');

    const plan = this._resolvePlan(b);
    const allOps = (plan && plan.operations) ? plan.operations : [
      { opNum:'0010', opType:'inspection', opTypeName:'检验', workCenterName:'QC实验室', description:'外观、含量、pH值等' }
    ];

    // 只筛选检验类型的工序
    const inspectionOps = allOps.filter(o => o.opType !== 'sampling');

    if (inspectionOps.length === 0) {
      toast('该检验计划暂无检验工序，请检查检验计划配置');
      return;
    }

    // 直接进入第一个有检验特性的工序录入弹窗，不再弹「选择检验工序」中间步骤；
    // 其余检验工序在录入弹窗左侧层级树中点击切换（switchResultOp）。
    const first = inspectionOps.find(o => o.chars && o.chars.length) || inspectionOps[0];
    this.openResultEntry(batchId, first.opNum);
  },

  // ==================== 结果录入辅助（三种记录方式） ====================
  _modeOf(c) { return (c && IB_RESULT_MODES[c.recordMode]) ? c.recordMode : 'summary'; },

  _sampleSizeOf(c) { return Math.max(1, Math.min(50, parseInt((c && c.sampleSize), 10) || 5)); },

  // ---- 检验标识 ----
  // 检验点在抬头由检验标识统一启用；返回该批对应计划启用的检验标识定义。
  _markOf(b) {
    const plan = this._resolvePlan(b);
    if (!plan || !plan.inspMark) return null;
    return (typeof ipGetMark === 'function') ? ipGetMark(plan.inspMark) : null;
  },

  // 现场检验点草稿：按 batchId::opNum 存，切换工序/重开弹窗不丢（提交后写入批次）
  _draftPoints: {},
  _dpKey(batchId, opNum) { return batchId + '::' + opNum; },
  _getDraftPoints(batchId, opNum) {
    const key = this._dpKey(batchId, opNum);
    if (!this._draftPoints[key]) this._draftPoints[key] = [];
    return this._draftPoints[key];
  },

  // 用一个检验点的维度字段值拼出点名称（如 12-14 / 08:00 / 白班）
  _pointLabel(mark, dims) {
    if (!mark) return '检验点';
    const parts = mark.fields.map(f => (dims && dims[f.key] || '').trim()).filter(Boolean);
    return parts.length ? parts.join(' / ') : '未命名检验点';
  },

  // 检验点来源（2026-12-07 改造）：由取样记录中的样品序号生成，标签 = 内部批号 + 样品序号；
  // 检验计划里不再写死点名，旧计划的 pointNames 仅作兼容回退。
  _pointNamesOf(b, chars) {
    const names = [];
    const recs = (b && b.crossPlantOps || []).filter(o => o.opType === 'sampling');
    recs.forEach(o => {
      (o.pointLabels || []).forEach(p => { if (p && names.indexOf(p) === -1) names.push(p); });
    });
    if (names.length) return names;
    (chars || []).forEach(c => {
      if (this._modeOf(c) !== 'point') return;
      String(c.pointNames || '').split(/[,，\n]/).map(s => s.trim()).filter(Boolean).forEach(p => {
        if (names.indexOf(p) === -1) names.push(p);
      });
    });
    return names.length ? names : ['检验点1'];
  },

  _specText(c) {
    if (!c) return '—';
    if (c.micType === 'quantitative') return `${c.lowerSpec || '—'} ~ ${c.upperSpec || '—'} ${c.unit || ''}`;
    if (c.micType === 'qualitative') return c.defaultCode || '合格 / 不合格';
    if (c.micType === 'description') return '文本描述';
    return '—';
  },

  // 2026-12-05：SAP 不设独立「评估」事务——判定在结果录入时生成并随结果保存。
  // 定性按目录代码判：defaultCode 为合格代码，其余代码为不合格；仅在推翻系统结论时才人工改判。
  _qualCodesOf(c) {
    const ok = (c && c.defaultCode) || '合格';
    const map = (typeof micDefaultCodeOptions !== 'undefined') ? micDefaultCodeOptions : {};
    const codes = (map[(c && c.codeGroup) || ''] || []).filter(x => x && x !== '（无默认）');
    if (!codes.length) codes.push(ok, '不合格');
    if (codes.indexOf(ok) < 0) codes.unshift(ok);
    if (codes.indexOf('不合格') < 0) codes.push('不合格');
    return Array.from(new Set(codes));
  },

  _qualVerdict(c, code) {
    if (!code) return '';
    return String(code).trim() === ((c && c.defaultCode) || '合格') ? '合格' : '不合格';
  },

  _qualResultOf(c, id) {
    const el = document.getElementById(id);
    const code = ((el && el.value) || '').trim();
    const cb = document.getElementById(id + 'O');
    const ov = document.getElementById(id + 'X');
    const auto = this._qualVerdict(c, code);
    const manual = (cb && cb.checked && ov && ov.value) ? ov.value : '';
    return { code, value:code, autoVerdict:auto, verdict:manual || auto,
      overridden:!!manual, codeGroup:c.codeGroup || '' };
  },

  _qualInputHtml(c, id, savedCode) {
    const ok = c.defaultCode || '合格';
    const picked = savedCode || ok;
    const initVd = this._qualVerdict(c, picked);
    const opts = this._qualCodesOf(c).map(x =>
      `<option value="${esc(x)}"${x===picked?' selected':''}>${esc(x)}</option>`).join('');
    return `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
      <select id="${id}" style="width:132px;" data-qok="${esc(ok)}" onchange="InspectionBatch.previewVerdict(this)">
        <option value="">请选择代码</option>${opts}
      </select>
      <span id="${id}V" class="ib-result-verdict" style="color:${initVd==='合格'?'#16a34a':'#dc2626'};" title="系统判定：${initVd}">${initVd}</span>
      <label style="font-size:12px;color:var(--text-secondary);white-space:nowrap;display:flex;align-items:center;gap:3px;">
        <input type="checkbox" id="${id}O" style="margin:0;" onchange="InspectionBatch.toggleOverride(this)">推翻判定
      </label>
      <select id="${id}X" data-base="${id}" style="width:86px;display:none;font-size:12px;padding:3px;" onchange="InspectionBatch.previewVerdict(this)">
        <option value="">改判为</option><option value="合格">合格</option><option value="不合格">不合格</option>
      </select>
    </div>`;
  },

  _verdictOf(c, val) {
    if (!c || !String(val).trim()) return '';
    const v = String(val).trim();
    if (c.micType === 'quantitative') {
      const n = parseFloat(v), lo = parseFloat(c.lowerSpec), hi = parseFloat(c.upperSpec);
      if (isNaN(n)) return '不合格';
      if (!isNaN(lo) && n < lo) return '不合格';
      if (!isNaN(hi) && n > hi) return '不合格';
      return '合格';
    }
    if (c.micType === 'qualitative') return this._qualVerdict(c, v);
    return '合格';
  },

  previewVerdict(el) {
    const base = el.dataset.base || el.id || '';
    const span = base ? document.getElementById(base + 'V') : null;
    if (!span) return;
    if (el.dataset.qok !== undefined) {
      const auto = this._qualVerdict({ defaultCode:el.dataset.qok }, el.value);
      const cb = document.getElementById(base + 'O');
      const ov = document.getElementById(base + 'X');
      const manual = (cb && cb.checked && ov && ov.value) ? ov.value : '';
      const vd = manual || auto;
      span.textContent = vd || '—';
      span.style.color = vd === '合格' ? '#16a34a' : vd === '不合格' ? '#dc2626' : 'var(--text-muted)';
      span.title = manual ? `系统判定：${auto || '—'}；人工改判：${manual}` : `系统判定：${auto || '—'}`;
      return;
    }
    const c = { micType:el.dataset.ctype, lowerSpec:el.dataset.lo, upperSpec:el.dataset.hi, defaultCode:el.dataset.ok };
    const vd = this._verdictOf(c, el.value);
    span.textContent = vd || '—';
    span.style.color = vd === '合格' ? '#16a34a' : vd === '不合格' ? '#dc2626' : 'var(--text-muted)';
  },

  toggleOverride(cb) {
    const base = (cb.id || '').replace(/O$/, '');
    const ov = document.getElementById(base + 'X');
    if (ov) {
      ov.style.display = cb.checked ? 'inline-block' : 'none';
      if (!cb.checked) ov.value = '';
    }
    const src = document.getElementById(base);
    if (src) this.previewVerdict(src);
  },

  selectPoint(btn) {
    const tabs = btn.parentElement;
    tabs.querySelectorAll('.ib-point-tab').forEach(b => b.classList.remove('on'));
    btn.classList.add('on');
    const box = tabs.parentElement;
    const idx = Array.from(tabs.querySelectorAll('.ib-point-tab')).indexOf(btn);
    box.querySelectorAll('.ib-point-panel').forEach((p, i) => { p.style.display = (i === idx ? 'block' : 'none'); });
  },

  // ==================== 检验点模式（抬头启用检验标识） ====================
  // 概念：抬头选定检验标识后，整份计划全部检验工序按检验点方式录入。
  // 每道工序现场创建 N 个检验点（数量不限），每个点按标识定义的维度字段定位，
  // 每个点下录入本工序全部特性的一整组结果。检验点不属于某个特性。
  _activePoint: {},

  _resultEntryBodyMark(batchId, opNum, b, plan, op, chars, mark) {
    const inspOps = (plan && plan.operations) ? plan.operations.filter(o => o.opType !== 'sampling') : [];
    const dpKey = this._dpKey(batchId, opNum);
    const points = this._getDraftPoints(batchId, opNum);
    if (!points.length) points.push(this._newDraftPoint());
    const activeId = this._activePoint[dpKey] || points[0].id;
    const active = points.find(p => p.id === activeId) || points[0];
    this._activePoint[dpKey] = active.id;

    const fieldsDesc = mark.fields.map(f => `${f.required ? '★' : ''}${f.label}`).join(' / ');

    // 左侧层级树：检验批 → 各工序 → 当前工序的检验点列表
    const opTreeHtml = inspOps.map(o => {
      const isCur = o.opNum === opNum;
      const cnt = this._getDraftPoints(batchId, o.opNum).length;
      const click = isCur ? '' : `onclick="InspectionBatch.switchResultOp('${batchId}','${o.opNum}')"`;
      const node = `<div class="ib-tree-op ${isCur?'cur':''}" ${click} title="${esc(o.opNum)} ${esc(o.opTypeName||'检验')}">
        <span class="ib-tree-caret">${isCur?'▾':'▸'}</span>
        <span class="ib-tree-op-name">${esc(o.opNum)} ${esc(o.opTypeName||'检验')}</span>
        <span class="ib-tree-op-cnt">${cnt}点</span></div>`;
      if (!isCur) return node;
      const ptNodes = points.map((p, pi) => {
        const label = this._pointLabel(mark, p.dims);
        return `<div class="ib-tree-char ${p.id===active.id?'on':''}" data-pid="${p.id}" onclick="InspectionBatch.selectDraftPoint('${batchId}','${opNum}','${p.id}')">
          <span class="ib-tree-char-name" title="${esc(label)}">${esc(label)}</span>
          <span class="ib-tree-mode">点${pi+1}</span><span class="ib-tree-dot"></span></div>`;
      }).join('');
      return node + `<div class="ib-tree-op-chars">${ptNodes}
        <div class="ib-tree-add" onclick="InspectionBatch.addDraftPoint('${batchId}','${opNum}')">+ 新建检验点</div>
      </div>`;
    }).join('');

    // 右侧：当前检验点的维度字段 + 本工序全部特性整套结果
    const dimFields = mark.fields.map(f => ibMarkFieldInput(f, active.id, f.key, active.dims[f.key], batchId, opNum))
      .join('');
    const charRows = chars.map((c, ci) => {
      const isQuant = c.micType === 'quantitative';
      // 记录方式仍由各特性的 单值/汇总 决定（检验点只决定记录几次，二者正交）
      const isSingle = this._modeOf(c) === 'single';
      const n = isSingle ? this._sampleSizeOf(c) : 1;
      const saved = active.vals[ci] || {};
      const span = isSingle ? ` rowspan="${n}"` : '';
      const vtop = isSingle ? ' style="vertical-align:top;"' : '';
      const badge = isSingle ? `单值 · ${n} 样本` : '汇总';
      const headCells = `<td${span}${vtop}><span class="ib-result-code">${esc(c.micCode)}</span></td>`
        + `<td${span}${vtop}>${esc(c.micName)}</td>`
        + `<td${span}${vtop}><span class="ib-result-spec">${esc(this._specText(c))}</span></td>`
        + `<td${span} style="white-space:nowrap;vertical-align:top;"><span class="ib-mode-badge">${badge}</span></td>`;
      if (!isSingle) {
        const vid = `ibMkV_${active.id}_${ci}`;
        let input;
        if (isQuant) {
          input = `<input type="number" id="${vid}" class="ib-mk-val" step="any" placeholder="实测值" style="width:150px;"
            data-ctype="quantitative" data-lo="${esc(c.lowerSpec||'')}" data-hi="${esc(c.upperSpec||'')}" value="${esc(saved.value||'')}"
            oninput="InspectionBatch.previewVerdict(this);InspectionBatch.saveDraftVal('${batchId}','${opNum}','${active.id}',${ci})">`;
        } else {
          input = this._qualInputHtml(c, vid, saved.code);
        }
        const vdHtml = isQuant ? `<span id="${vid}V" class="ib-result-verdict">${saved.verdict||'—'}</span>` : '';
        return `<tr>${headCells}<td>${input}</td><td style="width:80px;">${vdHtml}</td></tr>`;
      }
      // 单值：每个检验点下按样本量逐条录入样本值
      const savedSamples = Array.isArray(saved.samples) ? saved.samples : [];
      return Array.from({length:n}, (_, k) => {
        const vid = `ibMkV_${active.id}_${ci}_${k}`;
        const ss = savedSamples[k] || {};
        let input;
        if (isQuant) {
          input = `<input type="number" id="${vid}" class="ib-mk-val" step="any" placeholder="实测值" style="width:130px;"
            data-ctype="quantitative" data-lo="${esc(c.lowerSpec||'')}" data-hi="${esc(c.upperSpec||'')}" value="${esc(ss.value||'')}"
            oninput="InspectionBatch.previewVerdict(this);InspectionBatch.saveDraftVal('${batchId}','${opNum}','${active.id}',${ci})">`;
        } else {
          input = this._qualInputHtml(c, vid, ss.code);
        }
        const vdHtml = isQuant ? `<span id="${vid}V" class="ib-result-verdict">${ss.verdict||'—'}</span>` : '';
        const lead = k === 0 ? headCells : '';
        return `<tr>${lead}<td><div class="ib-entry-sno" style="margin-bottom:2px;">样本 ${k+1}</div>${input}</td><td style="width:80px;">${vdHtml}</td></tr>`;
      }).join('');
    }).join('');

    return `
      <div class="ib-entry-crumb">
        <span class="seg">检验批 ${esc(b.batchNo)}</span><span class="arr">›</span>
        <span class="seg">工序 ${esc(opNum)} ${esc(op?op.opTypeName:'检验')}</span><span class="arr">›</span>
        <span class="seg cur">检验点结果录入</span>
      </div>
      <div class="ib-mark-banner">
        <div class="ib-mark-banner-t"><span class="ib-mode-badge">检验标识 ${esc(mark.code)} ${esc(mark.name)}</span><span>${esc(mark.scene)}</span></div>
        <div class="ib-mark-banner-d">抬头已启用检验点方式：按「${esc(fieldsDesc)}」建立检验点，检验点数量不限（决定记录几次）；每个检验点下录入本工序全部 ${chars.length} 项特性，单值/汇总决定每个检验点内的记录方式。</div>
      </div>
      <div class="ib-entry-split">
        <aside class="ib-tree">
          <div class="ib-tree-cap">层级导航</div>
          <div class="ib-tree-root">检验批 ${esc(b.batchNo)}</div>
          ${opTreeHtml}
        </aside>
        <section class="ib-entry-detail">
          <div class="ib-entry-panel-head">
            <span class="ib-entry-name">检验点 · ${esc(this._pointLabel(mark, active.dims))}</span>
            <button class="btn btn-danger btn-xs" style="margin-left:auto;" onclick="InspectionBatch.removeDraftPoint('${batchId}','${opNum}','${active.id}')">删除此检验点</button>
          </div>
          <div class="ib-mk-section-t">① 检验点维度字段</div>
          <div class="ib-mk-dims">${dimFields}</div>
          <div class="ib-mk-section-t">② 本工序检验结果（全部 ${chars.length} 项特性）</div>
          <table class="ib-entry-table"><thead><tr><th>MIC编码</th><th>特性</th><th>规格</th><th>记录方式</th><th>实测 / 判定代码</th><th style="width:80px;">判定</th></tr></thead><tbody>${charRows}</tbody></table>
        </section>
      </div>`;
  },

  _newDraftPoint() {
    return { id: 'P' + Date.now().toString(36) + Math.floor(Math.random()*1000).toString(36), dims:{}, vals:{} };
  },

  // 现场新建一个检验点并切到它
  addDraftPoint(batchId, opNum) {
    const pts = this._getDraftPoints(batchId, opNum);
    const p = this._newDraftPoint();
    pts.push(p);
    this._activePoint[this._dpKey(batchId, opNum)] = p.id;
    this._rerenderEntry(batchId, opNum);
  },

  removeDraftPoint(batchId, opNum, pid) {
    const key = this._dpKey(batchId, opNum);
    const pts = this._getDraftPoints(batchId, opNum);
    if (pts.length <= 1) { toast('至少保留一个检验点'); return; }
    const idx = pts.findIndex(p => p.id === pid);
    if (idx >= 0) pts.splice(idx, 1);
    if (this._activePoint[key] === pid) this._activePoint[key] = pts[0].id;
    this._rerenderEntry(batchId, opNum);
  },

  selectDraftPoint(batchId, opNum, pid) {
    this._activePoint[this._dpKey(batchId, opNum)] = pid;
    this._rerenderEntry(batchId, opNum);
  },

  // 维度字段变更：更新草稿并刷新左侧点名（不重绘整窗，避免丢失输入焦点）
  onMarkDim(batchId, opNum, pid, key, el) {
    const pts = this._getDraftPoints(batchId, opNum);
    const p = pts.find(x => x.id === pid);
    if (!p) return;
    p.dims[key] = el.value || '';
    const wrap = document.querySelector('#modalBackdrop .ib-entry');
    if (!wrap) return;
    const mark = this._markOf(this.batchData.find(x => x.id === batchId));
    const node = wrap.querySelector(`.ib-tree-char[data-pid="${pid}"] .ib-tree-char-name`);
    if (node) node.textContent = this._pointLabel(mark, p.dims);
    const name = wrap.querySelector('.ib-entry-panel-head .ib-entry-name');
    if (name) name.textContent = '检验点 · ' + this._pointLabel(mark, p.dims);
  },

  // 从 DOM 读取某检验点下一项特性的录入结果（汇总=一格；单值=按样本量逐条）
  // 当前检验点的控件不在 DOM 中（其他检验点）时返回 null
  _readMarkCharFromDom(pid, ci, c) {
    const isSingle = this._modeOf(c) === 'single';
    if (!isSingle) {
      const vid = `ibMkV_${pid}_${ci}`;
      if (!document.getElementById(vid)) return null;
      if (c.micType === 'qualitative') {
        const q = this._qualResultOf(c, vid);
        return { recordMode:'summary', value:q.code, code:q.code, verdict:q.verdict,
          autoVerdict:q.autoVerdict, overridden:q.overridden };
      }
      const el = document.getElementById(vid);
      const raw = el ? (el.value || '') : '';
      return { recordMode:'summary', value:raw.trim(), verdict:this._verdictOf(c, raw.trim()) };
    }
    const n = this._sampleSizeOf(c);
    const samples = [];
    for (let k = 0; k < n; k++) {
      const vid = `ibMkV_${pid}_${ci}_${k}`;
      if (!document.getElementById(vid)) return null;
      if (c.micType === 'qualitative') {
        const q = this._qualResultOf(c, vid);
        samples.push({ no:k+1, value:q.code, code:q.code, verdict:q.verdict,
          autoVerdict:q.autoVerdict, overridden:q.overridden });
      } else {
        const el = document.getElementById(vid);
        const raw = el ? (el.value || '') : '';
        samples.push({ no:k+1, value:raw.trim(), verdict:this._verdictOf(c, raw.trim()) });
      }
    }
    const pass = samples.filter(s => s.verdict === '合格').length;
    const fail = samples.filter(s => s.verdict === '不合格').length;
    return { recordMode:'single', sampleSize:n, samples,
      value:`n=${n} · 合格 ${pass} / 不合格 ${fail}`,
      verdict: fail > 0 ? '不合格' : (pass === n ? '合格' : '') };
  },

  // 特性实测值变更：存入草稿（汇总/单值均按当前 DOM 重新读取该项特性）
  saveDraftVal(batchId, opNum, pid, ci) {
    const pts = this._getDraftPoints(batchId, opNum);
    const p = pts.find(x => x.id === pid);
    if (!p) return;
    const b = this.batchData.find(x => x.id === batchId);
    const plan = this._resolvePlan(b);
    const op = (plan && plan.operations) ? plan.operations.find(o => o.opNum === opNum) : null;
    const c = ((op && op.chars) || [])[ci];
    if (!c) return;
    const patch = this._readMarkCharFromDom(pid, ci, c);
    if (patch) p.vals[ci] = patch;
  },

  // 重绘前把当前 DOM 中每个检验点、每项特性的值同步进草稿，避免切点丢失
  _syncMarkDraftFromDom(batchId, opNum) {
    const b = this.batchData.find(x => x.id === batchId);
    const plan = this._resolvePlan(b);
    const op = (plan && plan.operations) ? plan.operations.find(o => o.opNum === opNum) : null;
    const chars = (op && op.chars) ? op.chars : [];
    const pts = this._getDraftPoints(batchId, opNum);
    pts.forEach(pt => {
      chars.forEach((c, ci) => {
        const patch = this._readMarkCharFromDom(pt.id, ci, c);
        if (patch) pt.vals[ci] = patch;
      });
    });
  },

  // 仅替换录入区内容（保留弹窗外壳）
  _rerenderEntry(batchId, opNum) {
    const root = document.querySelector('#modalBackdrop .ib-entry');
    if (!root) return;
    const b = this.batchData.find(x => x.id === batchId);
    if (this._markOf(b)) this._syncMarkDraftFromDom(batchId, opNum);
    const body = this._resultEntryBody(batchId, opNum);
    if (!body) return;
    root.innerHTML = body;
    root.dataset.opNum = opNum;
  },

  // 构建「结果录入」弹窗主体（左侧层级树 + 右侧录入面板）。
  // 单独抽出：切换工序时只替换 .ib-entry 内容，不重建弹窗外壳，消除「整窗重开」闪烁。
  _resultEntryBody(batchId, opNum) {
    const b = this.batchData.find(x => x.id === batchId);
    const plan = this._resolvePlan(b);
    const op = (plan && plan.operations) ? plan.operations.find(o => o.opNum === opNum) : null;
    const chars = (op && op.chars && op.chars.length > 0) ? op.chars : [];
    if (!chars.length) return '';

    // 抬头启用检验标识：整份计划所有工序按检验点方式录入（现场建点，每点下成套特性）
    const mark = this._markOf(b);
    if (mark) return this._resultEntryBodyMark(batchId, opNum, b, plan, op, chars, mark);

    // 全部检验工序：供左侧层级树展示「检验批 → 多工序 → 特性」三层，点击可切换工序
    const inspOps = (plan && plan.operations) ? plan.operations.filter(o => o.opType !== 'sampling') : [];

    const groups = {
      summary: chars.filter(c => this._modeOf(c) === 'summary'),
      single:  chars.filter(c => this._modeOf(c) === 'single'),
      point:   chars.filter(c => this._modeOf(c) === 'point')
    };

    // ===== 方案B：左侧层级树（检验批 → 工序 → 特性）+ 右侧单特性录入 =====
    // 录入控件 id 保持与 submitResult 完全一致（ibCharVal_i / ibSamp_si_k / ibPt_pi_ci），
    // 全部保留在 DOM 中，仅用 display 切换右侧面板，提交逻辑无需改动。
    const modeLabel = m => m === 'summary' ? '汇总记录' : m === 'single' ? '单值记录' : '检验点/按件成套';
    const modeShort = m => m === 'summary' ? '汇总' : m === 'single' ? '单值' : '按件';

    // 以「特性」为单元构建面板；检验点的多个特性归到同一个单元（共用一套检验点）
    const units = [];
    groups.summary.forEach((c, i) => units.push({ c, mode:'summary', gi:i, key:'char_'+i }));
    groups.single.forEach((c, si) => units.push({ c, mode:'single', gi:si, key:'samp_'+si }));
    if (groups.point.length) units.push({ cs:groups.point, mode:'point', key:'point' });

    const unitPanel = (u, ui) => {
      const head = u.mode === 'point'
        ? `<div class="ib-entry-panel-head"><span class="ib-entry-name">检验点 / 按件成套</span><span class="ib-mode-badge">${u.cs.length} 项特性</span></div>
           <div class="ib-entry-meta">一个检验点下录入整套特性 · 标签取内部批号 + 样品序号</div>`
        : `<div class="ib-entry-panel-head"><span class="ib-result-code">${esc(u.c.micCode)}</span><span class="ib-entry-name">${esc(u.c.micName)}</span><span class="ib-mode-badge">${modeLabel(u.mode)}</span></div>
           <div class="ib-entry-meta">检验方法：${esc(u.c.methodName)||'—'} · 规格：<span class="ib-result-spec">${esc(this._specText(u.c))}</span></div>`;

      if (u.mode === 'summary') {
        const c = u.c, i = u.gi, isQuant = c.micType === 'quantitative';
        const inp = isQuant
          ? `<input type="number" id="ibCharVal_${i}" step="any" placeholder="请输入实测值" style="width:180px;"
               data-ctype="quantitative" data-lo="${esc(c.lowerSpec||'')}" data-hi="${esc(c.upperSpec||'')}" oninput="InspectionBatch.previewVerdict(this)">
             <span class="ib-result-unit">${c.unit||''}</span>
             <span id="ibCharVal_${i}V" class="ib-result-verdict">—</span>`
          : this._qualInputHtml(c, 'ibCharVal_' + i);
        return head + `<div class="ib-entry-form"><div class="ib-entry-field"><label class="ib-entry-label">实测值 / 判定代码</label><div class="ib-field-row">${inp}</div></div></div>`;
      }
      if (u.mode === 'single') {
        const c = u.c, si = u.gi, n = this._sampleSizeOf(c), isQuant = c.micType === 'quantitative';
        const rows = Array.from({length:n}, (_, k) => {
          const inp = isQuant
            ? `<input type="number" id="ibSamp_${si}_${k}" step="any" placeholder="样本 ${k+1}" style="width:150px;"
                 data-ctype="quantitative" data-lo="${esc(c.lowerSpec||'')}" data-hi="${esc(c.upperSpec||'')}" oninput="InspectionBatch.previewVerdict(this)">`
            : this._qualInputHtml(c, `ibSamp_${si}_${k}`);
          const vd = isQuant ? `<span id="ibSamp_${si}_${k}V" class="ib-result-verdict">—</span>` : '';
          return `<tr><td class="ib-entry-sno">样本 ${k+1}</td><td>${inp}</td><td style="width:70px;">${vd}</td></tr>`;
        }).join('');
        return head + `<div class="ib-entry-form"><table class="ib-entry-table"><thead><tr><th style="width:90px;">样本</th><th>实测值 / 判定代码</th><th style="width:80px;">自动判定</th></tr></thead><tbody>${rows}</tbody></table></div>`;
      }
      // point
      const pcs = u.cs;
      const points = this._pointNamesOf(b, pcs);
      const tabs = points.map((p, pi) => `<button class="ib-point-tab ${pi===0?'on':''}" onclick="InspectionBatch.selectPoint(this)">${esc(p)}</button>`).join('');
      const panels = points.map((p, pi) => {
        const rows = pcs.map((c, ci) => {
          const isQuant = c.micType === 'quantitative';
          const inp = isQuant
            ? `<input type="number" id="ibPt_${pi}_${ci}" step="any" placeholder="实测值" style="width:150px;" data-ctype="quantitative" data-lo="${esc(c.lowerSpec||'')}" data-hi="${esc(c.upperSpec||'')}" oninput="InspectionBatch.previewVerdict(this)">`
            : this._qualInputHtml(c, `ibPt_${pi}_${ci}`);
          const vd = isQuant ? `<span id="ibPt_${pi}_${ci}V" class="ib-result-verdict">—</span>` : '';
          return `<tr><td><span class="ib-result-code">${esc(c.micCode)}</span></td><td>${esc(c.micName)}</td><td><span class="ib-result-spec">${esc(this._specText(c))}</span></td><td>${inp}</td><td style="width:70px;">${vd}</td></tr>`;
        }).join('');
        return `<div class="ib-point-panel" style="display:${pi===0?'block':'none'};margin-top:10px;">
          <table class="ib-entry-table"><thead><tr><th>MIC编码</th><th>特性</th><th>规格</th><th>实测 / 判定</th><th>自动判定</th></tr></thead><tbody>${rows}</tbody></table>
        </div>`;
      }).join('');
      return head + `<div class="ib-entry-form"><div class="ib-point-tabs">${tabs}</div>${panels}</div>`;
    };

    // 左侧层级树节点
    const treeNodes = units.map((u, ui) => {
      const name = u.mode === 'point' ? `检验点 / 按件成套` : `${esc(u.c.micName)}`;
      const code = u.mode === 'point' ? `${u.cs.length} 项特性` : esc(u.c.micCode);
      return `<div class="ib-tree-char ${ui===0?'on':''}" data-ibunit="${ui}" onclick="InspectionBatch.selectEntryUnit(this)">
        <span class="ib-tree-char-name" title="${name}">${name}</span>
        <span class="ib-tree-mode">${modeShort(u.mode)}</span>
        <span class="ib-tree-dot"></span>
      </div>`;
    }).join('');

    // 右侧面板
    const panels = units.map((u, ui) => `<div class="ib-entry-panel" data-ibunit="${ui}" style="display:${ui===0?'block':'none'};">${unitPanel(u, ui)}</div>`).join('');

    // 左侧层级树的「工序」层：列出全部检验工序，当前工序展开特性，点其他工序切换
    const opTreeHtml = inspOps.map(o => {
      const isCur = o.opNum === opNum;
      const oc = (o.chars || []).length;
      const click = isCur ? '' : `onclick="InspectionBatch.switchResultOp('${batchId}','${o.opNum}')"`;
      const node = `<div class="ib-tree-op ${isCur?'cur':''}" ${click} title="${esc(o.opNum)} ${esc(o.opTypeName||'检验')}${isCur?'（当前工序）':'（点击切换）'}">
        <span class="ib-tree-caret">${isCur?'▾':'▸'}</span>
        <span class="ib-tree-op-name">${esc(o.opNum)} ${esc(o.opTypeName||'检验')}</span>
        <span class="ib-tree-op-cnt">${oc}项</span></div>`;
      const sub = isCur ? `<div class="ib-tree-op-chars">${treeNodes}</div>` : '';
      return node + sub;
    }).join('');

    return `
      <div class="ib-entry-crumb">
        <span class="seg">检验批 ${esc(b.batchNo)}</span><span class="arr">›</span>
        <span class="seg">工序 ${esc(opNum)} ${esc(op?op.opTypeName:'检验')}</span><span class="arr">›</span>
        <span class="seg cur">特性录入</span>
      </div>
      <div class="ib-entry-split">
        <aside class="ib-tree">
          <div class="ib-tree-cap">层级导航</div>
          <div class="ib-tree-root">检验批 ${esc(b.batchNo)}</div>
          ${opTreeHtml}
        </aside>
        <section class="ib-entry-detail">
          ${panels}
        </section>
      </div>`;
  },

  openResultEntry(batchId, opNum) {
    const b = this.batchData.find(x => x.id === batchId);
    if (!b) return toast('检验批未找到', 'block');
    if (['CANC','CLSD','DEC'].includes(b.status)) return toast('当前状态不允许录入结果', 'block');

    const body = this._resultEntryBody(batchId, opNum);
    if (!body) return toast('该检验工序暂无检验特性，请检查检验计划配置');

    showModal(
      `录入检验结果 — ${b.batchNo}`,
      `<div class="ib-entry" data-batch-id="${batchId}" data-op-num="${esc(opNum)}">${body}</div>`,
      [
        { text:'取消', cls:'btn-secondary', action: ()=>{ InspectionBatch.openDetail(batchId); } },
        // 提交时从 DOM 读取当前工序，切换工序后无需重绑底部按钮
        { text:'提交结果', cls:'btn-primary', action: ()=>{
            const root = document.querySelector('#modalBackdrop .ib-entry');
            InspectionBatch.submitResult(batchId, root ? root.dataset.opNum : null);
          } }
      ],
      'modal-xl'
    );
    this.refreshEntryDots();
  },

  // 左侧树点选其他工序：仅替换 .ib-entry 内容、保留弹窗外壳，避免整窗重开闪烁。
  switchResultOp(batchId, opNum) {
    const root = document.querySelector('#modalBackdrop .ib-entry');
    if (!root) { this.openResultEntry(batchId, opNum); return; }
    if (root.dataset.opNum === opNum) return;
    const body = this._resultEntryBody(batchId, opNum);
    if (!body) return toast('该检验工序暂无检验特性，请检查检验计划配置');
    root.innerHTML = body;
    root.dataset.opNum = opNum;
    this.refreshEntryDots();
  },

  // 左侧树点选：用 display 切换右侧面板（DOM 保留，submitResult 可统一收集全部录入）
  selectEntryUnit(node) {
    const idx = node.dataset.ibunit;
    const wrap = node.closest('.ib-entry');
    if (!wrap) return;
    wrap.querySelectorAll('.ib-tree-char').forEach(n => n.classList.toggle('on', n === node));
    wrap.querySelectorAll('.ib-entry-panel').forEach(p => { p.style.display = (p.dataset.ibunit === idx ? 'block' : 'none'); });
  },

  stepEntryUnit(delta) {
    const wrap = document.querySelector('.ib-entry');
    if (!wrap) return;
    const nodes = Array.from(wrap.querySelectorAll('.ib-tree-char'));
    const cur = nodes.findIndex(n => n.classList.contains('on'));
    const next = Math.max(0, Math.min(nodes.length - 1, cur + delta));
    if (next === cur) return;
    this.selectEntryUnit(nodes[next]);
  },

  _updateEntryNav(wrap, idx) {
    const total = wrap.querySelectorAll('.ib-tree-char').length;
    const prev = wrap.querySelector('#ibEntryPrev'), next = wrap.querySelector('#ibEntryNext'), pos = wrap.querySelector('#ibEntryPos');
    if (prev) prev.disabled = (idx === 0);
    if (next) next.disabled = (idx === total - 1);
    if (pos) pos.textContent = (idx + 1) + ' / ' + total;
  },

  // 刷新左侧树状态点：面板内存在已填值即点亮
  refreshEntryDots() {
    const wrap = document.querySelector('.ib-entry');
    if (!wrap) return;
    wrap.querySelectorAll('.ib-tree-char').forEach(node => {
      const panel = wrap.querySelector('.ib-entry-panel[data-ibunit="' + node.dataset.ibunit + '"]');
      const dot = node.querySelector('.ib-tree-dot');
      if (!panel || !dot) return;
      let filled = false;
      panel.querySelectorAll('input[type=number], select').forEach(el => {
        if (el.type === 'checkbox' || (el.id || '').endsWith('X')) return; // 改判下拉不计入
        if ((el.value || '').trim()) filled = true;
      });
      dot.classList.toggle('done', filled);
    });
  },

  submitResult(batchId, opNum) {
    const b = this.batchData.find(x => x.id === batchId);
    if (!b) return;
    if (['CANC','CLSD','DEC'].includes(b.status)) return toast('当前状态不允许提交结果', 'block');

    // PRD: 校验冲销
    if (Math.random() < 0.03) {
      closeModal();
      this.doCancelBatch(batchId, 'SAP 凭证冲销，自动取消');
      return;
    }

    const plan = this._resolvePlan(b);
    const op = (plan && plan.operations)
      ? plan.operations.find(o => o.opNum === opNum)
      : null;
    const chars = (op && op.chars) ? op.chars : [];
    const remark = (document.getElementById('ibResultRemark')?.value||'').trim();
    const mark = this._markOf(b);

    const groups = {
      summary: chars.filter(c => this._modeOf(c) === 'summary'),
      single:  chars.filter(c => this._modeOf(c) === 'single'),
      point:   chars.filter(c => this._modeOf(c) === 'point')
    };
    const now = this._now();
    const by = (window.currentUser && window.currentUser.name) || b.createBy || '质检员';
    const baseOf = c => ({ micCode:c.micCode, micName:c.micName, micType:c.micType, methodName:c.methodName,
      unit:c.unit, lowerSpec:c.lowerSpec, upperSpec:c.upperSpec, opNum, by, time:now });

    // 按记录方式收集，保留规格上下文供详情展示与趋势回写
    let allValid = true;
    const results = [];

    if (mark) {
      // ===== 检验点模式：检验点决定记录几次（点数不限）；每个点内各特性仍按 单值/汇总 记录 =====
      // 先把当前渲染点的 DOM 值同步进草稿（其他点只存草稿、不在 DOM 中）
      this._syncMarkDraftFromDom(batchId, opNum);
      const points = this._getDraftPoints(batchId, opNum);
      points.forEach(pt => {
        // 校验必输维度字段
        let dimOk = true;
        mark.fields.forEach(f => {
          if (f.required && !(pt.dims[f.key] || '').trim()) dimOk = false;
        });
        if (!dimOk) allValid = false;
        const pointLabel = this._pointLabel(mark, pt.dims);
        const pointDims = Object.assign({}, pt.dims);
        const pointFields = { point:pointLabel, pointDims, markCode:mark.code, markName:mark.name };
        chars.forEach((c, ci) => {
          const savedV = (pt.vals[ci] || {});
          if (this._modeOf(c) === 'single') {
            // 单值：本检验点下按样本量逐条样本结果
            const n = this._sampleSizeOf(c);
            const savedSamples = Array.isArray(savedV.samples) ? savedV.samples : [];
            const samples = [];
            for (let k = 0; k < n; k++) {
              const s = savedSamples[k] || {};
              const val = String(s.value || '').trim();
              if (!val) allValid = false;
              const smp = { no:k+1, value:val, verdict: s.verdict || this._verdictOf(c, val) };
              if (c.micType === 'qualitative') {
                smp.code = s.code || val; smp.autoVerdict = s.autoVerdict; smp.overridden = !!s.overridden;
              }
              samples.push(smp);
            }
            const pass = samples.filter(s => s.verdict === '合格').length;
            const fail = samples.filter(s => s.verdict === '不合格').length;
            const rec = Object.assign(baseOf(c), pointFields, {
              recordMode:'single', sampleSize:n, samples,
              value:`n=${n} · 合格 ${pass} / 不合格 ${fail}`,
              verdict: fail > 0 ? '不合格' : '合格'
            });
            if (c.micType === 'qualitative') rec.codeGroup = c.codeGroup || '';
            results.push(rec);
            return;
          }
          // 汇总：本检验点下一格汇总值
          const q = c.micType === 'qualitative'
            ? { code:savedV.code || c.defaultCode || '合格', verdict:savedV.verdict || this._qualVerdict(c, savedV.code || c.defaultCode || '合格'), autoVerdict:savedV.autoVerdict, overridden:savedV.overridden, codeGroup:c.codeGroup }
            : null;
          const val = q ? q.code : String(savedV.value || '').trim();
          if (!val) allValid = false;
          const rec = Object.assign(baseOf(c), pointFields, { recordMode:'summary', value:val,
            verdict: q ? q.verdict : this._verdictOf(c, val) });
          if (q) Object.assign(rec, { code:q.code, codeGroup:q.codeGroup, autoVerdict:q.autoVerdict, overridden:q.overridden });
          results.push(rec);
        });
      });
      // 提交成功后清空该工序草稿
      if (allValid) {
        this._draftPoints[this._dpKey(batchId, opNum)] = [];
        delete this._activePoint[this._dpKey(batchId, opNum)];
      }
    } else {
      // ① 汇总：每个特性 1 条
      groups.summary.forEach((c, i) => {
        const id = 'ibCharVal_' + i;
        const q = c.micType === 'qualitative' ? this._qualResultOf(c, id) : null;
        const el = document.getElementById(id);
        const val = q ? q.code : ((el && el.value || '').trim());
        if (!val) allValid = false;
        const rec = Object.assign(baseOf(c), { recordMode:'summary', value:val,
          verdict: q ? q.verdict : this._verdictOf(c, val) });
        if (q) Object.assign(rec, { code:q.code, codeGroup:q.codeGroup, autoVerdict:q.autoVerdict, overridden:q.overridden });
        results.push(rec);
      });

      // ② 单值：每个样本 1 条，特性结果附带样本明细
      groups.single.forEach((c, si) => {
        const n = this._sampleSizeOf(c);
        const isQuant = c.micType === 'quantitative';
        const samples = [];
        for (let k = 0; k < n; k++) {
          const id = `ibSamp_${si}_${k}`;
          const q = !isQuant ? this._qualResultOf(c, id) : null;
          const el = document.getElementById(id);
          const val = q ? q.code : ((el && el.value || '').trim());
          if (!val) allValid = false;
          const sample = { no:k+1, value:val, verdict: q ? q.verdict : this._verdictOf(c, val) };
          if (q) Object.assign(sample, { code:q.code, autoVerdict:q.autoVerdict, overridden:q.overridden });
          samples.push(sample);
        }
        const pass = samples.filter(s => s.verdict === '合格').length;
        results.push(Object.assign(baseOf(c), {
          recordMode:'single', sampleSize:n, samples,
          value:`n=${n} · 合格 ${pass} / 不合格 ${n-pass}`,
          verdict: samples.some(s => s.verdict === '不合格') ? '不合格' : '合格'
        }));
      });

      // ③ 兼容旧数据：特性级 point（仅历史计划，新概念已移到抬头）
      if (groups.point.length) {
        const points = this._pointNamesOf(b, groups.point);
        points.forEach((p, pi) => {
          groups.point.forEach((c, ci) => {
            const id = `ibPt_${pi}_${ci}`;
            const q = c.micType === 'qualitative' ? this._qualResultOf(c, id) : null;
            const el = document.getElementById(id);
            const val = q ? q.code : ((el && el.value || '').trim());
            if (!val) allValid = false;
            const rec = Object.assign(baseOf(c), { recordMode:'point', point:p, value:val,
              verdict: q ? q.verdict : this._verdictOf(c, val) });
            if (q) Object.assign(rec, { code:q.code, codeGroup:q.codeGroup, autoVerdict:q.autoVerdict, overridden:q.overridden });
            results.push(rec);
          });
        });
      }
    }

    if (!allValid) { toast(mark ? '请填写所有检验点的必填维度字段及实测值' : '请填写所有检验特性 / 样本 / 检验点的实测值'); return; }

    // SAP QM 回写映射（原型生成，接口字段确认后可直接按此结构回写）
    b.sapResultWriteBack = {
      inspectionLot: b.batchNo,
      opNum,
      generatedAt: now,
      records: results.reduce((arr, r) => {
        if (r.recordMode === 'single' && Array.isArray(r.samples)) {
          r.samples.forEach(s => arr.push({ micCode:r.micCode, resultType:'SINGLE_VALUE',
            point:r.point || '', pointDims:r.pointDims || null, markCode:r.markCode || '',
            sampleNo:s.no, value:s.value, verdict:s.verdict,
            code:s.code || '', codeGroup:r.codeGroup || '', overridden:!!s.overridden }));
        } else {
          arr.push({ micCode:r.micCode,
            resultType: r.recordMode === 'point' ? 'POINT_RESULT' : 'SUMMARY',
            point: r.point || '', sampleNo: 0, value:r.value, verdict:r.verdict,
            pointDims: r.pointDims || null, markCode: r.markCode || '',
            code:r.code || '', codeGroup:r.codeGroup || '', overridden:!!r.overridden });
        }
        return arr;
      }, []),
      note: '原型生成，待 SAP QM 接口字段确认后回写'
    };

    // 2026-12-04 修复：结果按工序累积保存，不再被当前工序覆盖；
    // 全部必检工序出结果后才置为「检验完成」，否则停在「检验中」
    b.opResultsMap = b.opResultsMap || {};
    b.opResultsMap[opNum] = results;
    b.inspectionResults = Object.keys(b.opResultsMap).sort()
      .reduce((arr, k) => arr.concat(b.opResultsMap[k]), []);

    // 同步 crossPlantOps 中对应工序的状态（供详情时间线展示）
    b.crossPlantOps = b.crossPlantOps || [];
    const opRow = b.crossPlantOps.find(o => o.opNum === opNum && o.opType === 'inspection');
    if (opRow) {
      opRow.status = 'done';
      opRow.doneBy = (window.currentUser && window.currentUser.name) || b.createBy || '质检员';
      opRow.doneTime = this._now();
      opRow.results = results;
    }

    // 判定是否有不合格项（按累积后全量结果）
    const hasFail = b.inspectionResults.some(r => r.verdict === '不合格');

    // 状态推进：有检验计划的批须全部检验工序完成才 DONE（plan 已在函数上方解析）
    const inspOps = (plan && plan.operations) ? plan.operations.filter(o => o.opType === 'inspection') : [];
    const allOpsDone = inspOps.length > 0
      ? inspOps.every(o => b.opResultsMap[o.opNum] && b.opResultsMap[o.opNum].length)
      : b.inspectionResults.length > 0;
    if (allOpsDone) {
      b.status = 'DONE'; b.statusName = '检验完成';
    } else if (b.status === 'CRTD' || b.status === 'SAMP') {
      b.status = 'INSP'; b.statusName = '检验中';
    }
    b.updateTime = new Date().toISOString().replace('T',' ').slice(0,19);
    b.inspectionVerdict = hasFail ? 'failed' : 'passed';
    b.inspectionRemark = remark;

    const failNote = hasFail ? ' 发现不合格项，请关注决策！' : '';
    toast(`「${esc(op ? (op.opTypeName || opNum) : opNum)}」检验结果已提交 · ${results.length} 条结果 / SAP 回写 ${b.sapResultWriteBack.records.length} 条！${allOpsDone ? '全部工序完成，判定：' : '工序判定：'}${hasFail ? '不合格' : '合格'}${failNote}`, 'success');
    this.init();
    InspectionBatch.openDetail(batchId);
  },

  // ==================== 使用决策 ====================

  // 2026-12-04 修复：决策代码统一从「目录类型管理」（SAP QM Catalog 类型 3 使用决策）读取，
  // 不再本地硬编码——此前 R2 在检验批里是「报废」、在目录里是「隔离待处理」，两处冲突。
  // decisionCodeHints 仅补充界面建议动作与去向（目录里没有的字段），含义以目录为准。
  decisionCodeHints: {
    A1: { suggestedAction: '放行至可用库存',               targetStock: '可用库存' },
    A2: { suggestedAction: '放行至可用库存，并记录偏差',   targetStock: '可用库存' },
    A3: { suggestedAction: '返回车间返工，返工后重新检验', targetStock: '' },
    A5: { suggestedAction: '转移至冻结库存，触发报废流程', targetStock: '冻结库存' },
    A6: { suggestedAction: '降级放行至指定用途',           targetStock: '可用库存' },
    A7: { suggestedAction: '重新加工后重新检验',           targetStock: '冻结库存' },
    R1: { suggestedAction: '转移至冻结库存，触发退货流程', targetStock: '冻结库存' },
    R2: { suggestedAction: '转移至冻结库存，触发隔离处理流程', targetStock: '冻结库存' },
    R3: { suggestedAction: '隔离留置，待复检',             targetStock: '冻结库存' }
  },

  getDecisionCodes() {
    const out = [];
    (window.DC_GROUPS || [])
      .filter(g => g.type === '3')
      .sort((a, b) => (a.group > b.group ? 1 : -1))
      .forEach(g => {
        (g.codes || []).forEach(pair => {
          const code = pair[0], text = pair[1];
          const hint = this.decisionCodeHints[code] || {};
          out.push({
            code, description: text, groupText: g.text,
            suggestedAction: hint.suggestedAction || ('按目录「' + g.text + '」执行处置'),
            targetStock: hint.targetStock || ''
          });
        });
      });
    return out.length ? out : (this.decisionCodes || []);
  },

  // 提取检验结果（统一处理 inspectionResults 和 crossPlantOps）
  _getInspectionResults(b) {
    if (b.inspectionResults && b.inspectionResults.length > 0) {
      return b.inspectionResults;
    }
    // 从工序数据中提取
    if (b.crossPlantOps) {
      const results = [];
      b.crossPlantOps.forEach(op => {
        if (op.opType === 'inspection' && op.status === 'done' && op.results) {
          op.results.forEach(r => results.push(r));
        }
      });
      if (results.length > 0) return results;
    }
    return [];
  },

  openDecision(batchId) {
    const b = this.batchData.find(x => x.id === batchId);
    if (!b || b.status !== 'DONE') return toast('只有检验完成的批次才能执行决策');

    const results = this._getInspectionResults(b);
    const failCount = results.filter(r => r.verdict === '不合格').length;
    const passCount = results.length - failCount;
    const verdictText = failCount > 0 ? '不合格' : '合格';

    // ============ 决策依据：默认只列不合格，全合格一行带过（判定已在结果录入时保存） ============
    let resultsTableHtml = '';
    if (results.length > 0) {
      const failResults = results.filter(r => r.verdict === '不合格');
      if (failResults.length) {
        const rows = failResults.map((r, i) => {
          const isQuant = r.micType === 'quantitative';
          const specRange = isQuant
            ? `${r.lowerSpec||'—'} ~ ${r.upperSpec||'—'} ${r.unit||''}`
            : (r.upperSpec || r.defaultCode || '—');
          return `<tr style="background:#f8fafc;">
            <td style="font-size:12px;">${i + 1}</td>
            <td style="font-weight:500;font-size:13px;">${esc(r.micName)}</td>
            <td style="font-family:monospace;font-size:12px;color:var(--text-secondary);">${specRange}</td>
            <td style="font-family:monospace;font-weight:600;font-size:13px;color:#1e293b;">${esc(r.value || '—')} ${isQuant?esc(r.unit||''):''}</td>
            <td><span class="badge badge-red badge-sm">不合格</span>${r.overridden?'<span class="badge badge-gray badge-sm" style="margin-left:4px;">人工改判</span>':''}</td>
          </tr>`;
        }).join('');
        resultsTableHtml = `<table class="data-table" style="width:100%;font-size:13px;">
          <thead><tr>
            <th style="width:40px;">#</th><th>特性描述</th><th style="width:140px;">规格范围</th><th style="width:130px;">实测值</th><th style="width:110px;">判定</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>`;
      } else {
        resultsTableHtml = `<div style="padding:12px 14px;background:#f8fafc;border:1px solid #eef1f4;border-radius:6px;font-size:13px;color:var(--text-secondary);">
          <span class="badge badge-green">${passCount}/${results.length} 合格</span><span style="margin-left:8px;">全部检验特性判定合格，未发现不合格项。</span></div>`;
      }
    } else {
      resultsTableHtml = `<div style="text-align:center;padding:20px;color:var(--text-muted);">暂无检验结果数据</div>`;
    }

    // ============ 决策代码选项 ============
    const codeOptions = this.getDecisionCodes().map(dc =>
      `<option value="${dc.code}">${dc.code} — ${esc(dc.description)}</option>`
    ).join('');

    // ============ 完整弹窗 HTML ============
    const bodyHtml = `<div style="font-size:13px;color:var(--text);">
      <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;padding:12px 16px;background:#f8fafc;border:1px solid #eef1f4;border-radius:8px;margin-bottom:18px;">
        <span style="font-family:monospace;font-weight:600;">${esc(b.batchNo)}</span>
        <span style="color:#e5e7eb;">|</span>
        <span>${esc(b.materialCode)} ${esc(b.materialName)}</span>
        <span style="color:#e5e7eb;">|</span>
        <span>${b.quantity} ${esc(b.unit)}</span>
        <span style="color:#e5e7eb;">|</span>
        <span class="badge ${failCount>0?'badge-red':'badge-green'}">综合判定：${verdictText}</span>
      </div>

      <div style="padding-bottom:16px;margin-bottom:16px;border-bottom:1px solid #eef1f4;">
        <div style="font-size:13px;font-weight:700;color:#1f2937;padding-left:10px;border-left:3px solid #1E3A5F;line-height:1.3;margin-bottom:10px;">检验结果判定 <span style="font-size:12px;color:var(--text-muted);font-weight:400;">（录入时已自动判定并保存，此处不再重评）</span></div>
        ${resultsTableHtml}
      </div>

      <div style="padding-bottom:16px;margin-bottom:16px;border-bottom:1px solid #eef1f4;">
        <div style="font-size:13px;font-weight:700;color:#1f2937;padding-left:10px;border-left:3px solid #1E3A5F;line-height:1.3;margin-bottom:14px;">决策录入</div>

        <div style="margin-bottom:14px;">
          <label style="display:block;font-weight:600;font-size:12.5px;">决策代码 <span style="color:#dc2626;">*</span></label>
          <select id="dcCode" onchange="InspectionBatch._onDecisionCodeChange('${batchId}')" style="width:100%;font-size:14px;padding:9px;margin-top:6px;border:1px solid #d1d5db;border-radius:6px;background:#fff;">
            <option value="">— 请选择决策代码 —</option>
            ${codeOptions}
          </select>
          <div id="dcSuggestedAction" style="font-size:12px;color:var(--text-muted);margin-top:5px;min-height:16px;"></div>
        </div>

        <div style="margin-bottom:14px;background:#f8fafc;border-radius:6px;padding:10px 12px;font-size:12.5px;color:var(--text-secondary);">
          使用决策仅作记录，不涉及库存过账与数量分配。${this._isStabilityBatch(b) ? '稳定性批结论将同步回写研究时间点。' : ''}
        </div>

        <details style="border-top:1px solid #eef1f4;padding-top:10px;">
          <summary style="cursor:pointer;font-size:12.5px;font-weight:600;color:var(--text-secondary);">备注 / 决策原因（可选）</summary>
          <textarea id="dcRemarks" rows="3" style="width:100%;resize:vertical;margin-top:8px;border:1px solid #d1d5db;border-radius:6px;padding:8px;font-family:inherit;font-size:13px;" placeholder="请输入决策原因或补充说明..."></textarea>
        </details>
      </div>

      <div style="display:flex;gap:10px;justify-content:flex-end;">
        <button class="btn btn-secondary" onclick="closeModal()" style="padding:9px 24px;">取消</button>
        <button class="btn btn-primary" onclick="InspectionBatch._doDecisionSave('${batchId}')" style="padding:9px 24px;font-size:14px;">
          保存决策
        </button>
      </div>
    </div>`;

    showModal(
      `使用决策 — ${esc(b.batchNo)}`,
      bodyHtml,
      [],  // 底部按钮内置在 body 中
      'modal-decision'
    );
  },

  // 决策代码变更 → 仅带出建议处置（不做数量分配、不过账）
  _onDecisionCodeChange(batchId) {
    const code = document.getElementById('dcCode')?.value || '';
    const dc = this.getDecisionCodes().find(d => d.code === code);
    const actionEl = document.getElementById('dcSuggestedAction');
    if (!actionEl) return;
    actionEl.innerHTML = dc
      ? `<span style="color:#1E3A5F;">建议处置：<strong>${esc(dc.suggestedAction)}</strong>${dc.targetStock ? `（去向：${esc(dc.targetStock)}，仅记录不做过账）` : ''}</span>`
      : '';
  },

  // 保存决策（含二次确认对话框）
  _doDecisionSave(batchId) {
    const b = this.batchData.find(x => x.id === batchId);
    if (!b || b.status !== 'DONE') return;

    // ========== 必填项校验 ==========
    const code = document.getElementById('dcCode')?.value || '';
    if (!code) { toast('请选择决策代码'); return; }

    const dc = this.getDecisionCodes().find(d => d.code === code);
    const remarks = (document.getElementById('dcRemarks')?.value || '').trim();

    // ========== 二次确认对话框 ==========
    const actionText = code.startsWith('A') ? '接收' : '拒绝';
    const confirmHtml = `<div style="padding:8px 0;">
        <div style="background:#f8fafc;border:1px solid #e5e7eb;border-radius:8px;padding:14px;margin-bottom:14px;text-align:center;">
          <div style="font-size:15px;font-weight:700;color:#1f2937;">确认执行使用决策</div>
          <div style="font-size:13px;color:var(--text-muted);margin-top:6px;">此操作将完成检验批并触发后续动作，是否确认？</div>
        </div>
      <table style="width:100%;font-size:13px;border-collapse:collapse;">
        <tr><td style="padding:6px 12px;color:var(--text-muted);width:90px;">检验批号</td><td style="padding:6px 12px;font-weight:600;font-family:monospace;color:#1e293b;">${esc(b.batchNo)}</td></tr>
        <tr><td style="padding:6px 12px;color:var(--text-muted);">决策代码</td><td style="padding:6px 12px;"><span class="badge ${code.startsWith('A')?'badge-green':'badge-red'}">${esc(code)} — ${esc(dc?.description||'')}</span></td></tr>
        <tr><td style="padding:6px 12px;color:var(--text-muted);">跟进动作</td><td style="padding:6px 12px;color:#1e293b;font-weight:500;">${esc(dc?.suggestedAction||'')}</td></tr>
        ${remarks ? `<tr><td style="padding:6px 12px;color:var(--text-muted);">备注</td><td style="padding:6px 12px;">${esc(remarks)}</td></tr>` : ''}
        <tr><td style="padding:6px 12px;color:var(--text-muted);">决策人</td><td style="padding:6px 12px;">质量工程师（当前用户）</td></tr>
      </table>
    </div>`;

    showModal(
      '二次确认 — 使用决策',
      confirmHtml,
      [
        { text:'取消', cls:'btn-secondary', action: closeModal },
        { text:'确认执行', cls:'btn-primary', action: function() {
          closeModal();
          InspectionBatch._doDecisionConfirm(batchId, code, dc, remarks);
        }}
      ],
      'modal-md'
    );
  },

  // 最终执行决策
  _doDecisionConfirm(batchId, code, dc, remarks) {
    // PRD 4.1: 决策前实时校验冲销
    if (Math.random() < 0.03) {
      toast('该检验批对应的 SAP 收货凭证已被冲销，无法执行决策');
      this.doCancelBatch(batchId, 'SAP 凭证冲销，自动取消');
      return;
    }

    const b = this.batchData.find(x => x.id === batchId);
    if (!b || b.status !== 'DONE') return;

    const now = new Date().toISOString().replace('T',' ').slice(0,19);
    b.status = 'DEC';
    b.statusName = '已决策';
    b.decision = code;
    b.decisionDesc = dc.description;
    b.decisionBy = '质量工程师';
    b.decisionTime = now;
    b.updateTime = now;
    b.decisionRemarks = remarks;
    b.decisionAction = dc.suggestedAction;
    b.targetStock = dc.targetStock;

    // 2026-12-04 决策：使用决策仅作记录，不与库存挂钩、不触发库存过账、不回写 SAP
    // 稳定性来源批：决策结论自动回写研究时间点（Claude 评审意见：结论不再手工录入）
    if (this._isStabilityBatch(b) && window.StabilityPlan && StabilityPlan.writeBackFromBatch) {
      StabilityPlan.writeBackFromBatch(b);
    }
    toast(`使用决策「${code} — ${dc.description}」已记录！检验批 ${b.batchNo} 状态已更新为"已决策"${this._isStabilityBatch(b) ? '，结论已回写稳定性研究时间点' : ''}${remarks ? '，备注已记录' : ''}`, 'success');
    this.init();
  },

  // ==================== 关闭/取消 ====================

  closeBatch(batchId) {
    const b = this.batchData.find(x => x.id === batchId);
    if (!b || b.status !== 'DEC') return toast('只有已决策的批次才能关闭');

    if (!confirm(`确认关闭检验批 ${b.batchNo}？关闭后将归档，不可修改。`)) return;

    const now = new Date().toISOString().replace('T',' ').slice(0,19);
    b.status = 'CLSD';
    b.statusName = '已关闭';
    b.closeTime = now;
    b.updateTime = now;

    toast(`检验批 ${b.batchNo} 已关闭归档`);
    this.init();
  },

  cancelBatch(batchId) {
    if (!confirm('确认取消该检验批？取消后将标记为已取消状态。')) return;
    this.doCancelBatch(batchId, '手动取消');
  },

  doCancelBatch(batchId, reason) {
    const b = this.batchData.find(x => x.id === batchId);
    if (!b) return;

    const now = new Date().toISOString().replace('T',' ').slice(0,19);
    b.status = 'CANC';
    b.statusName = '已取消';
    b.cancelReason = reason;
    b.updateTime = now;

    toast(`检验批 ${b.batchNo} 已取消：${reason}`);
    this.init();
  },

  // 折叠/展开工序的 MIC 特性
  _toggleOpChars(uid, btn) {
    const panel = document.getElementById(uid);
    const label = btn.querySelector('._expandLabel');
    if (!panel) return;
    if (panel.style.display === 'none') {
      panel.style.display = 'block';
      if (label) label.textContent = '收起';
      btn.innerHTML = btn.innerHTML.replace('▾', '▴');
    } else {
      panel.style.display = 'none';
      if (label) label.textContent = '展开';
      btn.innerHTML = btn.innerHTML.replace('▴', '▾');
    }
  }

};

// ===== 查询变式注册（通用模块 V3/js/core/query-variant.js）=====
if (window.QueryVariant) {
  QueryVariant.register({
    pageId: 'inspection-batch',
    fields: ['ibFactory', 'ibMaterial', 'ibSapBatch', 'ibStatus'],
    textFields: ['ibMaterial', 'ibSapBatch'],
    labels: { ibFactory: '工厂', ibMaterial: '物料编码', ibSapBatch: 'SAP批次号', ibStatus: '状态' },
    onApply: function () { InspectionBatch.search(); }
  });
}
