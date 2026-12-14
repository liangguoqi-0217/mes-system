// ===== 检验计划 Page =====
// 质量主数据三级目录 · 连接物料、MIC、检验方法的桥梁 · PRD V1.0

// ---- 工厂选项（全局共用）----
const ipFactoryOptions = [
  { value:'1000', label:'1000（山东步长）' },
  { value:'2001', label:'2001（陕西步长）' },
  { value:'2002', label:'2002（山东丹红）' },
  { value:'2003', label:'2003（神州步长）' }
];

// ---- 用途代码主数据（SAP 任务清单用途 Task List Usage，QP01 抬头字段）----
// 值域与描述严格以《SAP检验类型与检验计划用途的对照关系》为准（2026-12-14 用户提供）。
// 用途不再手填：由物料的检验类型经下方对照表自动派生，界面置灰只读。
const ipPurposeOptions = [
  { code:'1',  name:'生产' },
  { code:'3',  name:'万能' },
  { code:'5',  name:'货物接收' },
  { code:'6',  name:'发货' },
  { code:'9',  name:'物料检查' },
  { code:'51', name:'收货模型检验' },
  { code:'53', name:'收货外部处理' }
];

// ---- SAP 检验类型 → 检验计划用途 对照表（2026-12-14 引入，SAP QM 后台配置）----
// 一个检验类型唯一对应一个用途；检验计划抬头不再手填用途，改由「物料的检验类型」自动带入并置灰。
// 用途为空（0800、14）表示该检验类型在 SAP 中不派生检验计划用途。
const ipInspectTypeOptions = [
  { code:'01',   desc:'采购订单的收货检验',   purpose:'5'  },
  { code:'0101', desc:'采购订单收货的模型检验', purpose:'51' },
  { code:'0130', desc:'来自外部处理的收货检验', purpose:'53' },
  { code:'02',   desc:'货物发放检验',       purpose:'6'  },
  { code:'03',   desc:'生产订单的过程检验',   purpose:'1'  },
  { code:'04',   desc:'来自生产的收货检验',   purpose:'5'  },
  { code:'05',   desc:'其它货物收据的检验',   purpose:'5'  },
  { code:'06',   desc:'从用户返回检验',     purpose:'6'  },
  { code:'07',   desc:'供应商的审计检验',     purpose:'5'  },
  { code:'08',   desc:'库存转储检验',       purpose:'9'  },
  { code:'0800', desc:'QM 激活时的检验库存的检验批', purpose:'' },
  { code:'09',   desc:'批量的常规检验',     purpose:'9'  },
  { code:'10',   desc:'交货到客户(含订单)的检验', purpose:'6' },
  { code:'11',   desc:'交货到客户(无订单)的检验', purpose:'6' },
  { code:'12',   desc:'一般交货检验',       purpose:'6'  },
  { code:'13',   desc:'重复制造的过程检验',   purpose:'1'  },
  { code:'14',   desc:'在工厂维护中的检验',   purpose:''   },
  { code:'15',   desc:'物理采样的检验',     purpose:'9'  },
  { code:'16',   desc:'存储条件的检验(稳定性)', purpose:'9' },
  { code:'1601', desc:'初始测试(稳定性研究)', purpose:'9' },
  { code:'1602', desc:'为存储条件手工检验批(稳定性)', purpose:'9' },
  { code:'17',   desc:'扩展的仓库检验',     purpose:'9'  },
  { code:'1701', desc:'EWM：采购订单的收货检验', purpose:'9' },
  { code:'1704', desc:'EWM：生产收货检验',   purpose:'9'  },
  { code:'1708', desc:'EWM：库存转储检验',   purpose:'9'  },
  { code:'1709', desc:'EWM：批次的经常性检验', purpose:'9' },
  { code:'89',   desc:'其它检验',           purpose:'3'  }
];
// 按检验类型查用途代码（查不到返回空串）
function ipPurposeOfType(type) {
  const t = ipInspectTypeOptions.find(x => x.code === String(type || '').trim());
  return t ? t.purpose : '';
}
function ipInspectTypeDesc(type) {
  const t = ipInspectTypeOptions.find(x => x.code === String(type || '').trim());
  return t ? t.desc : '';
}
function ipPurposeName(code) {
  const p = ipPurposeOptions.find(x => x.code === String(code || ''));
  return p ? p.name : '';
}

// ---- 检验标识主数据（SAP QM 后台配置，SAP 提供码表给 MES；2026-12-14 引入）----
// 一个检验标识 = 一套「检验点维度字段」模板。检验计划在抬头选定标识即启用检验点方式，
// 整份计划的所有检验工序都按该维度建点；适用范围覆盖收货 / 过程 / 成品 / 稳定性等全部检验类型。
// fields 中 required:true 对应 SAP 码表的 ★必输；示例值用于界面提示。
const ipInspectionMarks = [
  { code:'Z01', name:'时间巡检', scene:'过程定时抽检',
    fields:[
      { key:'date',  label:'日期',  required:true,  type:'date',  ph:'如 2026-12-14' },
      { key:'time',  label:'时间',  required:true,  type:'time',  ph:'如 08:00' },
      { key:'shift', label:'班次',  required:false, type:'select', options:['白班','中班','夜班'] }
    ],
    example:'12-14 / 08:00 / 白班' },
  { code:'Z02', name:'模具班次', scene:'注塑、冲压',
    fields:[
      { key:'shift', label:'班次',  required:true, type:'select', options:['白班','中班','夜班'] },
      { key:'mold',  label:'模具号', required:true, type:'text', ph:'如 M-02' },
      { key:'time',  label:'时间',  required:true, type:'time', ph:'如 10:00' }
    ],
    example:'白班 / M-02 / 10:00' },
  { code:'Z03', name:'包装箱', scene:'按数量间隔抽检',
    fields:[
      { key:'box',    label:'箱号', required:true,  type:'text', ph:'如 BOX-005' },
      { key:'remark', label:'备注', required:false, type:'text', ph:'如 换批后' }
    ],
    example:'BOX-005 / 换批后' },
  { code:'Z04', name:'物理样品', scene:'收货取样',
    fields:[
      { key:'sample',  label:'样品号',   required:true,  type:'text', ph:'如 S-0001' },
      { key:'location',label:'取样位置', required:false, type:'text', ph:'如 上层' }
    ],
    example:'S-0001 / 上层' },
  { code:'Z05', name:'设备点检', scene:'按设备逐台检',
    fields:[
      { key:'equip', label:'设备编号', required:true, type:'text', ph:'如 EQ-1003' },
      { key:'date',  label:'日期',    required:true, type:'date', ph:'如 2026-12-14' }
    ],
    example:'EQ-1003 / 12-14' }
];
function ipGetMark(code) { return ipInspectionMarks.find(m => m.code === code) || null; }

// ---- 工作中心主数据 ----
const ipWorkCenterOptions = [
  { value:'WC-SAMP-01', label:'取样组' },
  { value:'WC-LAB-01', label:'理化实验室' },
  { value:'WC-LAB-02', label:'仪器分析室' },
  { value:'WC-LAB-03', label:'微生物实验室' },
  { value:'WC-LAB-04', label:'无菌检查室' }
];

// ---- Mock 物料数据 ----
// inspectTypes = 物料在 SAP 物料主数据 QM 视图上配置的检验类型，一个物料可配多个；
// 检验计划抬头据此列出可选用途，由用户在下拉框中选择（不再写死单一用途）。
const ipMaterialOptions = [
  { code:'MAT-10001', name:'阿莫西林胶囊（0.25g）', inspectTypes:['04','09'] },
  { code:'MAT-10002', name:'布洛芬片（0.2g）',     inspectTypes:['04','01'] },
  { code:'MAT-10003', name:'维生素C片（0.1g）',    inspectTypes:['04'] },
  { code:'MAT-10004', name:'头孢拉定胶囊（0.25g）', inspectTypes:['04'] },
  { code:'MAT-10005', name:'对乙酰氨基酚片（0.5g）', inspectTypes:['04'] },
  { code:'MAT-10006', name:'盐酸二甲双胍片（0.5g）', inspectTypes:['04'] },
  { code:'MAT-10007', name:'阿托伐他汀钙片（10mg）', inspectTypes:['01'] },
  // 以下两个物料用于演示：同一物料多种检验类型 → 用途下拉出现多个候选
  { code:'MAT-10008', name:'维生素C片（半成品）',   inspectTypes:['03'] },
  { code:'MAT-10009', name:'布洛芬片（成品）',     inspectTypes:['09','02'] }
];
function ipMaterialOf(code) { return ipMaterialOptions.find(m => m.code === code) || null; }
// 物料的全部检验类型
function ipMaterialInspectTypes(code) {
  const m = ipMaterialOf(code);
  return m && m.inspectTypes ? m.inspectTypes.slice() : [];
}
// 该物料可选的用途：由其各检验类型映射后去重、保持顺序
function ipPurposesOfMaterial(code) {
  const codes = [];
  ipMaterialInspectTypes(code).forEach(t => {
    const p = ipPurposeOfType(t);
    if (p && codes.indexOf(p) === -1) codes.push(p);
  });
  return codes.map(c => ({ code: c, name: ipPurposeName(c) }));
}

// ---- 工具函数 ----
function ipGenPlanCode(factory) {
  const existing = ipData.filter(p => p.factory === factory);
  const maxNum = existing.reduce((max, p) => {
    const m = p.code.match(/IP-(\d{5})$/);
    return m ? Math.max(max, parseInt(m[1])) : max;
  }, 0);
  return `${factory}-IP-${String(maxNum + 1).padStart(5, '0')}`;
}

function ipGenOpNum(ops) {
  const maxNum = ops.reduce((max, o) => Math.max(max, parseInt(o.opNum) || 0), 0);
  return String(maxNum + 10).padStart(4, '0');
}

function esc(str) { return String(str||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

// ---- Mock 检验计划数据 ----
const ipData = [
  // 演示：抬头启用检验标识 Z01（时间巡检）——整份计划所有工序按检验点方式录入，
  // 每个检验点在结果录入时现场创建（日期/时间/班次），一个点下录入本工序全部特性。
  // 检验点不再写死在特性上（旧 recordMode:'point'/pointNames 已废弃，仅保留字段兼容回退）。
  {
    id:'IP900', code:'IP-1000-001', factory:'1000', factoryName:'1000（山东步长）',
    materialCode:'MAT-10007', materialName:'阿托伐他汀钙片（10mg）',
    purposeCode:'5', purposeName:'收货检验',
    inspMark:'Z01',  // 启用检验标识：整份计划按检验点方式录入
    status:'active', createdBy:'张工', createdDate:'2026-05-10',
    operations: [
      {
        opNum:'0010', opType:'inspection', opTypeName:'理化与外观检验',
        workCenter:'WC-LAB-01', workCenterName:'理化实验室',
        description:'过程定时抽检，按时间巡检建检验点',
        chars: [
          { micId:'MIC9001', micCode:'1000-MIC-001', micName:'pH值', micType:'quantitative',
            methodId:'IM002', methodCode:'2001-METHOD-0002', methodName:'pH值测定法',
            unit:'pH', decimal:2,
            upperSpec:'7.0', lowerSpec:'5.0', codeGroup:'', defaultCode:'',
            recordMode:'summary', sampleSize:0, pointNames:'' },
          { micId:'MIC9002', micCode:'1000-MIC-002', micName:'干燥失重', micType:'quantitative',
            methodId:'IM003', methodCode:'2002-METHOD-0001', methodName:'干燥失重法',
            unit:'%', decimal:2,
            upperSpec:'5.0', lowerSpec:'0', codeGroup:'', defaultCode:'',
            recordMode:'single', sampleSize:5, pointNames:'' },
          { micId:'MIC9003', micCode:'1000-MIC-003', micName:'外观', micType:'qualitative',
            methodId:'IM004', methodCode:'2001-METHOD-0003', methodName:'目视检查法',
            unit:'', decimal:0,
            upperSpec:'', lowerSpec:'', codeGroup:'CG001-外观缺陷', defaultCode:'合格',
            recordMode:'summary', sampleSize:0, pointNames:'' },
          { micId:'MIC9004', micCode:'1000-MIC-004', micName:'颜色', micType:'qualitative',
            methodId:'IM004', methodCode:'2001-METHOD-0003', methodName:'目视比色法',
            unit:'', decimal:0,
            upperSpec:'', lowerSpec:'', codeGroup:'CG001-外观缺陷', defaultCode:'合格',
            recordMode:'summary', sampleSize:0, pointNames:'' }
        ]
      },
      {
        opNum:'0020', opType:'inspection', opTypeName:'含量测定',
        workCenter:'WC-LAB-02', workCenterName:'仪器分析室',
        description:'高效液相色谱法测定主成分含量与有关物质',
        chars: [
          { micId:'MIC9005', micCode:'1000-MIC-005', micName:'含量（主成分）', micType:'quantitative',
            methodId:'IM001', methodCode:'2001-METHOD-0001', methodName:'高效液相色谱法',
            unit:'%', decimal:1,
            upperSpec:'110.0', lowerSpec:'90.0', codeGroup:'', defaultCode:'',
            recordMode:'summary', sampleSize:0, pointNames:'' },
          { micId:'MIC9006', micCode:'1000-MIC-006', micName:'有关物质', micType:'quantitative',
            methodId:'IM005', methodCode:'2001-METHOD-0005', methodName:'HPLC 面积归一法',
            unit:'%', decimal:2,
            upperSpec:'2.0', lowerSpec:'0', codeGroup:'', defaultCode:'',
            recordMode:'single', sampleSize:3, pointNames:'' }
        ]
      },
      {
        opNum:'0030', opType:'inspection', opTypeName:'微生物限度',
        workCenter:'WC-LAB-03', workCenterName:'微生物实验室',
        description:'微生物限度检查：需氧菌总数与控制菌',
        chars: [
          { micId:'MIC9007', micCode:'1000-MIC-007', micName:'需氧菌总数', micType:'quantitative',
            methodId:'IM006', methodCode:'2001-METHOD-0006', methodName:'平皿计数法',
            unit:'cfu/g', decimal:0,
            upperSpec:'100', lowerSpec:'0', codeGroup:'', defaultCode:'',
            recordMode:'summary', sampleSize:0, pointNames:'' },
          { micId:'MIC9008', micCode:'1000-MIC-008', micName:'控制菌', micType:'qualitative',
            methodId:'IM007', methodCode:'2001-METHOD-0007', methodName:'薄膜过滤法',
            unit:'', decimal:0,
            upperSpec:'', lowerSpec:'', codeGroup:'CG002-微生物', defaultCode:'未检出',
            recordMode:'summary', sampleSize:0, pointNames:'' }
        ]
      }
    ]
  },
  {
    id:'IP001', code:'2001-IP-00001', factory:'2001', factoryName:'2001（陕西步长）',
    materialCode:'MAT-10001', materialName:'阿莫西林胶囊（0.25g）',
    purposeCode:'5', purposeName:'收货检验',
    status:'active',
    createdBy:'张工', createdDate:'2025-02-01',
    operations: [
      {
        opNum:'0010', opType:'inspection', opTypeName:'检验',
        workCenter:'WC-LAB-01', workCenterName:'理化实验室',
        description:'理化项目检验',
        chars: [
          {
            micId:'MIC001', micCode:'2001-MIC-001', micName:'pH值', micType:'quantitative',
            samplingProcedure:'2001-SPC-01',
            methodId:'IM002', methodCode:'2001-METHOD-0002', methodName:'pH值测定法',
                  unit:'pH', decimal:2,
            upperSpec:'7.0', lowerSpec:'5.0',
            codeGroup:'', defaultCode:''
          },
          {
            micId:'MIC002', micCode:'2001-MIC-002', micName:'水分含量', micType:'quantitative',
            samplingProcedure:'2001-SPC-01',
            methodId:'IM003', methodCode:'2002-METHOD-0001', methodName:'水分测定法（卡尔费休法）',
                  unit:'%', decimal:2,
            upperSpec:'3.0', lowerSpec:'0',
            codeGroup:'', defaultCode:''
          },
          {
            micId:'MIC003', micCode:'2001-MIC-003', micName:'外观', micType:'qualitative',
            samplingProcedure:'2001-SPC-02',
            methodId:'IM004', methodCode:'2001-METHOD-0003', methodName:'目视检查法',
                  unit:'', decimal:0,
            upperSpec:'', lowerSpec:'',
            codeGroup:'CG001-外观缺陷', defaultCode:'合格'
          }
        ]
      },
      {
        opNum:'0020', opType:'inspection', opTypeName:'检验',
        workCenter:'WC-LAB-02', workCenterName:'仪器分析室',
        description:'含量测定',
        chars: [
          {
            micId:'MIC004', micCode:'2001-MIC-004', micName:'含量（主成分）', micType:'quantitative',
            samplingProcedure:'2001-SPC-01',
            methodId:'IM001', methodCode:'2001-METHOD-0001', methodName:'高效液相色谱法测定含量',
                  unit:'%', decimal:1,
            upperSpec:'110.0', lowerSpec:'90.0',
            codeGroup:'', defaultCode:''
          }
        ]
      }
    ]
  },
  {
    id:'IP002', code:'2001-IP-00002', factory:'2001', factoryName:'2001（陕西步长）',
    materialCode:'MAT-10002', materialName:'布洛芬片（0.2g）',
    purposeCode:'5', purposeName:'收货检验',
    status:'active',
    createdBy:'张工', createdDate:'2025-02-15',
    operations: [
      {
        opNum:'0010', opType:'inspection', opTypeName:'检验',
        workCenter:'WC-LAB-01', workCenterName:'理化实验室',
        description:'理化项目检验',
        chars: [
          {
            micId:'MIC001', micCode:'2001-MIC-001', micName:'pH值', micType:'quantitative',
            samplingProcedure:'2001-SPC-01',
            methodId:'IM002', methodCode:'2001-METHOD-0002', methodName:'pH值测定法',
                  unit:'pH', decimal:2,
            upperSpec:'6.5', lowerSpec:'5.5',
            codeGroup:'', defaultCode:''
          },
          {
            micId:'MIC002', micCode:'2001-MIC-002', micName:'水分含量', micType:'quantitative',
            samplingProcedure:'2001-SPC-01',
            methodId:'IM003', methodCode:'2002-METHOD-0001', methodName:'水分测定法（卡尔费休法）',
                  unit:'%', decimal:2,
            upperSpec:'2.0', lowerSpec:'0',
            codeGroup:'', defaultCode:''
          }
        ]
      }
    ]
  },
  {
    id:'IP003', code:'2001-IP-00003', factory:'2001', factoryName:'2001（陕西步长）',
    materialCode:'MAT-10006', materialName:'盐酸二甲双胍片（0.5g）',
    purposeCode:'5', purposeName:'收货检验',
    status:'active',
    createdBy:'李经理', createdDate:'2025-03-01',
    operations: [
      {
        opNum:'0010', opType:'inspection', opTypeName:'检验',
        workCenter:'WC-LAB-01', workCenterName:'理化实验室',
        description:'理化检验',
        chars: [
          {
            micId:'MIC001', micCode:'2001-MIC-001', micName:'pH值', micType:'quantitative',
            samplingProcedure:'2001-SPC-01',
            methodId:'IM002', methodCode:'2001-METHOD-0002', methodName:'pH值测定法',
                  unit:'pH', decimal:2,
            upperSpec:'7.0', lowerSpec:'6.0',
            codeGroup:'', defaultCode:''
          },
          {
            micId:'MIC003', micCode:'2001-MIC-003', micName:'外观', micType:'qualitative',
            samplingProcedure:'2001-SPC-02',
            methodId:'IM004', methodCode:'2001-METHOD-0003', methodName:'目视检查法',
                  unit:'', decimal:0,
            upperSpec:'', lowerSpec:'',
            codeGroup:'CG001-外观缺陷', defaultCode:'合格'
          }
        ]
      }
    ]
  },
  {
    id:'IP004', code:'2002-IP-00001', factory:'2002', factoryName:'2002（山东丹红）',
    materialCode:'MAT-10003', materialName:'维生素C片（0.1g）',
    purposeCode:'5', purposeName:'收货检验',
    status:'active',
    createdBy:'王质检', createdDate:'2025-03-10',
    operations: [
      {
        opNum:'0010', opType:'inspection', opTypeName:'检验',
        workCenter:'WC-LAB-01', workCenterName:'理化实验室',
        description:'理化检验',
        chars: [
          {
            micId:'MIC006', micCode:'2002-MIC-001', micName:'崩解时限', micType:'quantitative',
            methodId:'IM006', methodCode:'2002-METHOD-0002', methodName:'崩解时限检查法',
                  unit:'min', decimal:0,
            upperSpec:'15', lowerSpec:'0',
            codeGroup:'', defaultCode:''
          },
          {
            micId:'MIC007', micCode:'2002-MIC-002', micName:'硬度', micType:'quantitative',
            methodId:'', methodCode:'', methodName:'',
                  unit:'N', decimal:1,
            upperSpec:'80', lowerSpec:'30',
            codeGroup:'', defaultCode:''
          }
        ]
      }
    ]
  },
  {
    id:'IP005', code:'2001-IP-00004', factory:'2001', factoryName:'2001（陕西步长）',
    materialCode:'MAT-10004', materialName:'头孢拉定胶囊（0.25g）',
    purposeCode:'5', purposeName:'收货检验',
    status:'disabled',
    createdBy:'张工', createdDate:'2025-04-01',
    operations: [
      {
        opNum:'0010', opType:'inspection', opTypeName:'检验',
        workCenter:'WC-LAB-03', workCenterName:'微生物实验室',
        description:'微生物限度',
        chars: [
          {
            micId:'MIC004', micCode:'2001-MIC-004', micName:'含量（主成分）', micType:'quantitative',
            samplingProcedure:'2001-SPC-01',
            methodId:'IM001', methodCode:'2001-METHOD-0001', methodName:'高效液相色谱法测定含量',
                  unit:'%', decimal:1,
            upperSpec:'110.0', lowerSpec:'90.0',
            codeGroup:'', defaultCode:''
          }
        ]
      }
    ]
  },
  {
    id:'IP006', code:'2003-IP-00001', factory:'2003', factoryName:'2003（神州步长）',
    materialCode:'MAT-10005', materialName:'对乙酰氨基酚片（0.5g）',
    purposeCode:'5', purposeName:'收货检验',
    status:'deleted',
    createdBy:'赵经理', createdDate:'2025-05-01',
    operations: [
      {
        opNum:'0010', opType:'inspection', opTypeName:'检验',
        workCenter:'WC-LAB-01', workCenterName:'理化实验室',
        description:'理化检验',
        chars: [
          {
            micId:'MIC008', micCode:'2003-MIC-001', micName:'微生物限度', micType:'quantitative',
            methodId:'IM005', methodCode:'2003-METHOD-0001', methodName:'微生物限度检查法',
                  unit:'cfu/g', decimal:0,
            upperSpec:'1000', lowerSpec:'0',
            codeGroup:'', defaultCode:''
          }
        ]
      }
    ]
  },
  {
    id:'IP007', code:'1000-IP-00001', factory:'1000', factoryName:'1000（山东步长）',
    materialCode:'MAT-10007', materialName:'阿托伐他汀钙片（10mg）',
    purposeCode:'5', purposeName:'收货检验',
    status:'active',
    createdBy:'陈主管', createdDate:'2025-06-01',
    operations: [
      {
        opNum:'0010', opType:'inspection', opTypeName:'检验',
        workCenter:'WC-LAB-01', workCenterName:'理化实验室',
        description:'理化检验',
        chars: [
          {
            micId:'MIC010', micCode:'2001-MIC-006', micName:'粒度分布', micType:'quantitative',
            methodId:'', methodCode:'', methodName:'',
                  unit:'μm', decimal:1,
            upperSpec:'100', lowerSpec:'',
            codeGroup:'', defaultCode:''
          }
        ]
      }
    ]
  }
];

const InspectionPlan = {
  page: 1, pageSize: 10, filtered: [],
  editId: null, // 当前编辑/新建的临时数据
  formOps: [],   // 表单中的工序列表
  activeChar: {}, // 每个工序当前展开的检验特性下标（左列表+右详情布局）
  currentFactory: '2001',

  // ---- 权限 ----
  isQAManager() { return window.currentUserRole === 'admin'; },

  // ---- 渲染主页面 ----
  render() {
    this.currentFactory = (window.currentUser && window.currentUser.factory) || '2001';
    this.initFilters();
    return `
      <div style="display:flex;flex-direction:column;height:calc(100vh - 56px);">
        <!-- 顶部标题栏 -->
        <div style="background:linear-gradient(135deg,var(--primary),var(--primary-light));color:white;padding:16px 24px;display:flex;align-items:center;justify-content:space-between;flex-shrink:0;">
          <div><div style="font-size:18px;font-weight:700;">检验计划</div><div style="font-size:13px;opacity:0.8;">连接物料、MIC与检验标准的桥梁 · 只含检验工序，取样在检验批上不限次执行</div></div>
          ${this.isQAManager() ? `<button class="btn btn-blue" onclick="InspectionPlan.openCreate()">+ 新建检验计划</button>` : ''}
        </div>
        <!-- 筛选栏 -->
        <div class="filter-bar" style="flex-shrink:0;">
          <div class="filter-group"><label>物料编码/名称</label><input type="text" id="ipMaterial" placeholder="搜索物料"></div>
          <div class="filter-group"><label>用途代码</label><select id="ipPurpose"><option value="">全部</option>${ipPurposeOptions.map(p=>`<option value="${p.code}">${p.code}（${p.name}）</option>`).join('')}</select></div>
          <div class="filter-group"><label>状态</label><select id="ipStatus"><option value="">全部</option><option value="active">启用</option><option value="disabled">停用</option></select></div>
          ${FilterActions.render({ pageId: 'inspection-plan', scope: "InspectionPlan" })}
        </div>
        <!-- 表格区域 -->
        <div style="flex:1;overflow:auto;padding:0 16px 16px;">
          <div style="background:white;border-radius:0 0 12px 12px;box-shadow:0 2px 8px rgba(0,0,0,.08);">
            <table class="data-table qm-list" style="width:100%;border-collapse:collapse;">
              <thead><tr>
                <th style="width:50px;">序号</th>
                <th>检验计划编号</th>
                <th>物料编码</th>
                <th>物料名称</th>
                <th>用途代码</th>
                <th>用途名称</th>
                <th>检验标识</th>
                <th>工序数</th>
                <th>状态</th>
                <th>创建人</th>
                <th>创建日期</th>
                <th style="width:140px;">操作</th>
              </tr></thead>
              <tbody id="ipTbody"></tbody>
            </table>
            <div id="ipEmpty" style="display:none;"></div>
            <div id="ipPagination"></div>
          </div>
        </div>
      </div>
    `;
  },

  init() {
    // 查询变式：进入页面自动回填（默认变式 > 上次查询条件），不自动执行查询
    if (window.QueryVariant) {
      QueryVariant.mount('inspection-plan');
      QueryVariant.restore('inspection-plan');
      QueryVariant.bindRecent('inspection-plan');
    }
    this.renderTable();
    this.renderPagination();
  },

  // ---- 筛选 ----
  initFilters() {
    this.filtered = ipData.filter(m => m.status !== 'deleted');
    this.page = 1;
  },

  search() {
    const material = (document.getElementById('ipMaterial').value||'').trim().toLowerCase();
    const purpose = document.getElementById('ipPurpose').value;
    const status = document.getElementById('ipStatus').value;
    this.filtered = ipData.filter(m => {
      if (m.status === 'deleted') return false;
      if (material && !m.materialCode.toLowerCase().includes(material) && !m.materialName.toLowerCase().includes(material)) return false;
      if (purpose && m.purposeCode !== purpose) return false;
      if (status && m.status !== status) return false;
      return true;
    });
    this.page = 1;
    this.renderTable();
    this.renderPagination();
  
    // 查询变式：保存"上次查询条件"并记录手工字段的最近输入
    if (window.QueryVariant) {
      QueryVariant.saveAuto('inspection-plan');
      QueryVariant.recordUsed('inspection-plan');
    }
  },

  reset() {
    const els = ['ipMaterial','ipPurpose','ipStatus'];
    els.forEach(id => { const el = document.getElementById(id); if(el) el.value=''; });
    this.initFilters();
    this.renderTable();
    this.renderPagination();
  
    // 查询变式：重置时解除变式选中并清除"上次查询条件"
    if (window.QueryVariant) QueryVariant.resetSelection('inspection-plan');
  },

  // ---- 表格渲染 ----
  renderTable() {
    const tb = document.getElementById('ipTbody');
    const empty = document.getElementById('ipEmpty');
    if (!tb) return;
    const start = (this.page - 1) * this.pageSize;
    const page = this.filtered.slice(start, start + this.pageSize);

    if (page.length === 0) {
      tb.innerHTML = '';
      if (empty) { empty.style.display = 'block'; empty.innerHTML = this.renderEmptyState(); }
      return;
    }
    if (empty) empty.style.display = 'none';

    const statusBadge = (s) => {
      if (s==='active') return '<span class="badge badge-green">启用</span>';
      if (s==='disabled') return '<span class="badge badge-yellow">停用</span>';
      return '<span class="badge badge-red">已删除</span>';
    };

    tb.innerHTML = page.map((m, i) => {
      const opCount = (m.operations || []).length;
      const viewBtn = m.status !== 'deleted'
        ? `<button class="btn btn-blue btn-sm" onclick="InspectionPlan.openView('${m.id}')">查看</button>`
        : '<span class="badge badge-gray">—</span>';
      return `<tr>
        <td>${start+i+1}</td>
        <td><span style="color:#2563eb;font-weight:600;">${esc(m.code)}</span></td>
        <td>${esc(m.materialCode)}</td>
        <td>${esc(m.materialName)}</td>
        <td>${esc(m.purposeCode)}</td>
        <td>${esc(ipPurposeName(m.purposeCode) || m.purposeName)}</td>
        <td>${m.inspMark ? `<span class="badge badge-blue badge-sm">${esc(m.inspMark)} ${esc(ipGetMark(m.inspMark)?.name||'')}</span>` : '<span style="color:#9ca3af;">—</span>'}</td>
        <td>${opCount}</td>
        <td>${statusBadge(m.status)}</td>
        <td>${esc(m.createdBy)}</td>
        <td>${m.createdDate}</td>
        <td>${viewBtn}</td>
      </tr>`;
    }).join('');
  },

  renderEmptyState() {
    return `<div style="text-align:center;padding:48px 24px;color:#94a3b8;">
      <div style="margin-bottom:12px;color:#cbd5e1;">${icon('inbox', 48)}</div>
      <div style="font-size:16px;font-weight:600;margin-bottom:4px;">暂无检验计划</div>
      <div style="font-size:13px;">${this.isQAManager() ? '点击上方按钮创建第一个检验计划' : '暂无数据'}</div>
    </div>`;
  },

  renderPagination() {
    const pg = document.getElementById('ipPagination');
    if (!pg) return;
    const total = Math.ceil(this.filtered.length / this.pageSize);
    if (total <= 1) { pg.innerHTML = ''; return; }
    let html = '<div style="display:flex;gap:6px;justify-content:flex-end;padding:12px 16px;align-items:center;">';
    html += `<span style="font-size:13px;color:#64748b;margin-right:8px;">共 ${this.filtered.length} 条</span>`;
    html += `<button class="btn btn-gray btn-sm" ${this.page<=1?'disabled':''} onclick="InspectionPlan.goPage(${this.page-1})">上一页</button>`;
    for (let i = 1; i <= total; i++) {
      html += `<button class="btn btn-sm ${i===this.page?'btn-blue':'btn-gray'}" onclick="InspectionPlan.goPage(${i})">${i}</button>`;
    }
    html += `<button class="btn btn-gray btn-sm" ${this.page>=total?'disabled':''} onclick="InspectionPlan.goPage(${this.page+1})">下一页</button>`;
    html += '</div>';
    pg.innerHTML = html;
  },

  goPage(p) {
    this.page = p;
    this.renderTable();
    this.renderPagination();
  },

  // ---- 打开新建 ----
  openCreate() {
    this.editId = '';
    this.activeChar = {};
    this.formOps = [
      { opNum:'0010', opType:'inspection', opTypeName:'检验', workCenter:'WC-LAB-01', workCenterName:'理化实验室', description:'', chars:[] }
    ];
    showModal('新建检验计划', this.buildForm(), [
      { text:'取消', cls:'btn-secondary', action: ()=>{ InspectionPlan.closeModal(); } },
      { text:'保存', cls:'btn-primary', action: ()=>{ InspectionPlan.save(); } }
    ], 'modal-xl');
    this.bindModalEvents();
  },

  // ---- 打开编辑 ----
  openEdit(id) {
    const p = ipData.find(m => m.id === id);
    if (!p) return;
    this.editId = id;
    this.activeChar = {};
    this.formOps = JSON.parse(JSON.stringify(p.operations));
    showModal('编辑检验计划', this.buildForm(p), [
      { text:'取消', cls:'btn-secondary', action: ()=>{ InspectionPlan.closeModal(); } },
      { text:'保存修改', cls:'btn-primary', action: ()=>{ InspectionPlan.save(); } }
    ], 'modal-xl');
    this.bindModalEvents();
  },

  // ---- 打开查看（与新建/编辑同一套界面，仅字段只读）----
  openView(id) {
    const p = ipData.find(m => m.id === id);
    if (!p) return;
    this.editId = '';
    this.activeChar = {};
    this.formOps = JSON.parse(JSON.stringify(p.operations));
    const canEdit = this.isQAManager();

    showModal('查看检验计划 · ' + esc(p.code), this.buildForm(p, true), [
      ...(canEdit ? [
        { text:'编辑', cls:'btn-primary', action: ()=>{ InspectionPlan.openEdit(id); } }
      ] : []),
      { text:'关闭', cls:'btn-secondary', action: ()=>{ InspectionPlan.closeModal(); } }
    ], 'modal-xl');
  },

  // ---- 绑定弹窗内事件（DOM 渲染后执行）----
  bindModalEvents() {
    setTimeout(() => {
      const bc = document.getElementById('modalBackdrop');
      if (!bc) return;
      bc.querySelectorAll('.ip-mic-select').forEach(sel => {
        sel.addEventListener('change', (e) => this.onMicChange(e.target));
      });
      this.bindCharNav();
    }, 50);
  },

  // ---- 检验特性：左列表 + 右详情 ----
  bindCharNav() {
    const bc = document.getElementById('modalBackdrop');
    if (!bc) return;
    bc.querySelectorAll('.ip-char-nav-item').forEach(item => {
      item.addEventListener('click', () => this.selectChar(parseInt(item.dataset.op), parseInt(item.dataset.ci)));
    });
    bc.querySelectorAll('.ip-char-sp-proc, .ip-char-recordmode').forEach(el => {
      el.addEventListener('change', () => {
        const card = el.closest('.ip-char-item');
        if (card) this.refreshCharNav(parseInt(card.dataset.opIdx), parseInt(card.dataset.charIdx));
      });
    });
  },

  selectChar(opIdx, charIdx) {
    this.activeChar[opIdx] = charIdx;
    const bc = document.getElementById('modalBackdrop');
    if (!bc) return;
    bc.querySelectorAll(`.ip-char-nav-item[data-op="${opIdx}"]`).forEach(el => {
      el.classList.toggle('on', parseInt(el.dataset.ci) === charIdx);
    });
    bc.querySelectorAll(`.split-panel[data-split="op-${opIdx}"] .ip-char-slot`).forEach(el => {
      const card = el.querySelector('.ip-char-item');
      el.style.display = (card && parseInt(card.dataset.charIdx) === charIdx) ? '' : 'none';
    });
  },

  refreshCharNav(opIdx, charIdx) {
    const bc = document.getElementById('modalBackdrop');
    if (!bc) return;
    const nav = bc.querySelector(`.ip-char-nav-item[data-op="${opIdx}"][data-ci="${charIdx}"]`);
    const card = bc.querySelector(`.split-panel[data-split="op-${opIdx}"] .ip-char-item[data-char-idx="${charIdx}"]`);
    if (!nav || !card) return;
    const micSel = card.querySelector('.ip-mic-select');
    const micName = (micSel && micSel.selectedOptions[0]) ? micSel.selectedOptions[0].textContent : '新特性';
    const isQual = micSel && micSel.selectedOptions[0] && micSel.selectedOptions[0].dataset.micType === 'qualitative';
    nav.querySelector('.cn-name').innerHTML = esc(micName) + ` <span class="badge badge-${isQual?'gray':'blue'} badge-sm">${isQual?'定性':'定量'}</span>`;
  },

  // ---- 侧栏导航切换 ----
  switchSplitNav(splitId) {
    const bc = document.getElementById('modalBackdrop');
    if (!bc) return;
    // 切换导航项激活状态
    bc.querySelectorAll('.split-nav-item').forEach(item => {
      item.classList.toggle('active', item.getAttribute('onclick') &&
        item.getAttribute('onclick').indexOf(`'${splitId}'`) !== -1);
    });
    // 切换面板显示
    bc.querySelectorAll('.split-panel').forEach(p => {
      p.classList.toggle('active', p.dataset.split === splitId);
    });
  },

  closeModal() {
    closeModal();
    this.editId = null;
    this.formOps = [];
  },

  // ---- 构建表单（新建/编辑/查看共用同一套侧栏导航布局；查看=控件只读）----
  buildForm(data, readonly) {
    const p = data || {};
    const ro = !!readonly;
    const fac = p.factory || this.currentFactory;
    const planCode = p.code || ipGenPlanCode(fac);

    // 给 option 串中当前值加 selected（供查看模式直接内联显示）
    const sel = (opts, val) => val ? opts.replace(`value="${val}"`, `value="${val}" selected`) : opts;

    // 选项数据
    const availMic = (typeof micData !== 'undefined' ? micData : []).filter(m => m.factory === fac && m.status === 'active');
    const availMethod = (typeof imData !== 'undefined' ? imData : []).filter(m => m.status === 'active');
    const matOpts = sel(ipMaterialOptions.map(m => `<option value="${m.code}">${m.code}（${m.name}）</option>`).join(''), p.materialCode);
    const markOpts = sel('<option value="">— 不启用（普通结果录入） —</option>' +
      ipInspectionMarks.map(m => `<option value="${m.code}">${m.code} ${m.name}（${m.scene}）</option>`).join(''), p.inspMark);
    const wcOpts = ipWorkCenterOptions.map(w => `<option value="${w.value}">${w.label}</option>`).join('');
    const micOpts = availMic.map(m => `<option value="${m.id}" data-mic-type="${m.micType}" data-mic-unit="${m.unit||''}" data-mic-decimal="${m.decimal||0}" data-mic-method="${m.defaultMethod||''}" data-mic-codegroup="${m.codeGroup||''}" data-mic-defaultcode="${m.defaultCode||''}">${m.code}（${m.shortText}）</option>`).join('');
    const methodOpts = availMethod.map(m => `<option value="${m.id}">${m.code}（${m.name}）</option>`).join('');

    return this.buildSplitLayout(p, fac, planCode, matOpts, markOpts, wcOpts, micOpts, methodOpts, ro);
  },

  // ---- 构建侧栏导航布局（新建/编辑/查看共用；ro=查看只读）----
  buildSplitLayout(p, fac, planCode, matOpts, markOpts, wcOpts, micOpts, methodOpts, ro) {
    const dis = ro ? ' disabled' : '';
    const req = ro ? '' : '<span style="color:#dc2626;">*</span>';
    const navItem = (id, label, badge, cls, active) =>
      `<div class="split-nav-item${active?' active':''}" onclick="InspectionPlan.switchSplitNav('${id}')">
        ${label}
        ${badge ? `<span class="sn-badge ${cls}">${badge}</span>` : ''}
      </div>`;

    // 左侧导航（查看模式无添加按钮）
    const navItems = `
      <div class="split-nav-label">工序</div>
      ${navItem('header', icon('fileText', 14) + ' 抬头信息', '', '', true)}
      ${this.formOps.map((op, oi) => navItem(
        'op-'+oi,
        `<span class="sn-idx">${esc(op.opNum)}</span>${esc(op.opTypeName)} · ${esc(op.workCenterName)}`
      )).join('')}
      ${ro ? '' : '<button class="split-nav-add" onclick="InspectionPlan.addOperation()">+ 添加工序</button>'}`;

    // 右侧面板
    const panels = `
      <!-- 抬头信息面板 -->
      <div class="split-panel active" data-split="header">
        <div class="sn-section-title">抬头信息</div>
        <div class="sn-field-row">
          <div><label>检验计划编号</label><input value="${esc(planCode)}" disabled></div>
          <div><label>工厂</label><input value="${esc(ipFactoryOptions.find(f=>f.value===fac)?.label||fac)}" disabled></div>
        </div>
        <div class="sn-field-row">
          <div><label>物料编码${req}</label><select id="ipF_materialCode" onchange="InspectionPlan.onMaterialChange()"${dis}><option value="">— 请选择 —</option>${matOpts}</select></div>
          <div><label>物料名称</label><input id="ipF_materialName" value="${esc(p.materialName||'')}" readonly></div>
        </div>
        <div class="sn-field-row">
          <div><label>检验类型</label><input id="ipF_inspectType" value="${esc(this._inspectTypeLabel(p.materialCode))}" readonly placeholder="随物料自动带出"></div>
          <div><label>用途${req}</label><select id="ipF_purpose"${dis}>${this._purposeOptionsHtml(p.materialCode, p.purposeCode)}</select></div>
        </div>
        <div class="sn-field-row">
          <div><label>检验标识</label><select id="ipF_inspMark" onchange="InspectionPlan.onMarkChange()"${dis}>${markOpts}</select></div>
          <div><label>启用检验点</label>
            <div id="ipF_markInfo" style="font-size:12px;color:#6b7280;line-height:1.6;padding-top:5px;">${this._markInfoHtml(p.inspMark)}</div>
          </div>
        </div>
        <div class="sn-field-row">
          <div><label>状态</label>
            <div style="display:flex;flex-wrap:nowrap;gap:12px;padding-top:6px;">
              <label style="display:inline-flex;align-items:center;gap:4px;margin-bottom:0;font-weight:600;white-space:nowrap;flex-shrink:0;"><input type="radio" name="ipF_status" value="active" ${p.status!=='disabled'?'checked':''}${dis}> 启用</label>
              <label style="display:inline-flex;align-items:center;gap:4px;margin-bottom:0;font-weight:600;white-space:nowrap;flex-shrink:0;"><input type="radio" name="ipF_status" value="disabled" ${p.status==='disabled'?'checked':''}${dis}> 停用</label>
            </div>
          </div>
        </div>
      </div>
      <!-- 工序面板 -->
      ${this.formOps.map((op, oi) => this.buildSplitOpPanel(op, oi, wcOpts, micOpts, methodOpts, ro)).join('')}`;

    return `<div class="split-wrap" id="splitWrap">
      <div class="split-left" id="splitNav">${navItems}</div>
      <div class="split-right" id="splitRight">${panels}</div>
    </div>`;
  },

  // ---- 构建单个工序面板（新建/编辑/查看共用；ro=查看只读）----
  buildSplitOpPanel(op, oi, wcOpts, micOpts, methodOpts, ro) {
    const dis = ro ? ' disabled' : '';
    const wcSel = wcOpts.replace(`value="${op.workCenter}"`, `value="${op.workCenter}" selected`);
    const chars = op.chars || [];
    const activeRaw = this.activeChar[oi] || 0;
    const active = Math.max(0, Math.min(activeRaw, Math.max(0, chars.length - 1)));
    const charsHtml = chars.map((ch, ci) =>
      `<div class="ip-char-slot" style="display:${ci === active ? '' : 'none'}">${this.buildSplitMicItem(ch, oi, ci, micOpts, methodOpts, ro)}</div>`
    ).join('');
    const charNavHtml = chars.map((ch, ci) => `
      <div class="ip-char-nav-item ${ci === active ? 'on' : ''}" data-op="${oi}" data-ci="${ci}">
        <div class="cn-name">${esc(ch.micName||'新特性')} <span class="badge badge-${ch.micType==='qualitative'?'gray':'blue'} badge-sm">${ch.micType==='qualitative'?'定性':'定量'}</span></div>
      </div>`).join('');
    const charsSection = `
      <div class="sn-section-title">
        <span>检验特性（${chars.length}项）</span>
        ${ro ? '' : `<button class="btn-add" onclick="InspectionPlan.addChar(${oi})">+ 添加</button>`}
      </div>
      ${chars.length
        ? `<div class="ip-char-split"><div class="ip-char-nav">${charNavHtml}</div><div class="ip-char-detail">${charsHtml}</div></div>`
        : '<div class="clean-empty-chars">暂无检验特性</div>'}`;

    return `<div class="split-panel" data-split="op-${oi}">
      <div class="sn-section-title">
        <span>工序 ${esc(op.opNum)}</span>
      </div>
      <div class="sn-field-row">
        <div><label>工序号</label><input value="${esc(op.opNum)}" disabled></div>
        <div><label>工作中心</label><select class="ip-wc" data-op-idx="${oi}"${dis}>${wcSel}</select></div>
      </div>
      <div class="sn-field-row sn-single">
        <div><label>工序描述</label><input type="text" class="ip-opdesc" value="${esc(op.description||'')}" placeholder="（可选）" data-op-idx="${oi}"${dis}></div>
      </div>
      ${ro ? '' : `<button class="btn-danger btn-xs" style="margin-top:4px;" onclick="InspectionPlan.removeOperation(${oi})">删除此工序</button>`}
      ${charsSection}
    </div>`;
  },

  // 结果记录方式：未启用检验标识时，决定单工序内的汇总/单值录入粒度。
  // 检验点已从特性级移除（2026-12-14）：改由计划抬头选择检验标识统一启用，不再有 point 选项。
  _recordModeOptions(cur) {
    const mode = (cur === 'point' ? 'summary' : (cur || 'summary'));
    return [['summary','汇总记录（一格）'], ['single','单值记录（按样本量）']]
      .map(([v,l]) => `<option value="${v}"${v===mode?' selected':''}>${l}</option>`).join('');
  },

  // ---- 构建单个 MIC 项（三模式共用；ro=查看只读）----
  buildSplitMicItem(ch, oi, ci, micOpts, methodOpts, ro) {
    const isQuant = ch.micType === 'quantitative';
    const isQual = ch.micType === 'qualitative';
    const codeGroupMap = (typeof micDefaultCodeOptions !== 'undefined' ? micDefaultCodeOptions : {});
    const cgCodes = codeGroupMap[ch.codeGroup] || [];
    const dis = ro ? ' disabled' : '';
    const req = ro ? '' : '<span style="color:#dc2626;">*</span>';
    const sel = (opts, val) => val ? opts.replace(`value="${val}"`, `value="${val}" selected`) : opts;
    const micSel = sel(micOpts, ch.micId);
    const methodSel = sel(methodOpts, ch.methodId);
    const dcSel = sel(cgCodes.map(c=>`<option value="${c}">${c}</option>`).join(''), ch.defaultCode);
    // 取样程序在检验计划里与当前 MIC 关联（不在 MIC 主数据里维护）
    const spProcOpts = ((typeof SamplingProcedure !== 'undefined' ? SamplingProcedure.data : []) || [])
      .filter(p => p.status === 'active')
      .map(p => `<option value="${esc(p.code)}">${esc(p.code)} ${esc(p.name)}</option>`).join('');
    const spProcSel = sel(spProcOpts, ch.samplingProcedure);

    let typeFields = '';
    if (isQuant) {
      typeFields = `<div class="sn-field-row" style="grid-template-columns:1fr 1fr 1fr 1fr;">
        <div><label>单位</label><input type="text" class="ip-char-unit" value="${esc(ch.unit||'')}"${dis}></div>
        <div><label>小数位数</label><input type="number" class="ip-char-decimal" value="${ch.decimal||0}" min="0" max="6"${dis}></div>
        <div><label>上规格限${req}</label><input type="text" class="ip-char-upper" value="${esc(ch.upperSpec||'')}" placeholder="如 7.0"${dis}></div>
        <div><label>下规格限${req}</label><input type="text" class="ip-char-lower" value="${esc(ch.lowerSpec||'')}" placeholder="如 5.0"${dis}></div>
      </div>`;
    } else {
      typeFields = `<div class="sn-field-row">
        <div><label>代码组</label><input type="text" class="ip-char-codegroup" value="${esc(ch.codeGroup||'')}" readonly></div>
        <div><label>默认代码</label><select class="ip-char-defaultcode"${dis}><option value="">— 可选 —</option>${dcSel}</select></div>
      </div>`;
    }

    return `<div class="sn-mic-item ip-char-item" data-op-idx="${oi}" data-char-idx="${ci}">
      <div class="sn-mic-header">
        <span>${esc(ch.micName||'新特性')} <span class="badge ${isQuant?'badge-blue':'badge-purple'} badge-sm" style="margin-left:4px;">${isQuant?'定量':'定性'}</span></span>
        ${ro ? '' : `<button class="btn-danger btn-xs" onclick="InspectionPlan.removeChar(${oi},${ci})">删除</button>`}
      </div>
      <div class="sn-mic-body">
        <div class="sn-field-row" style="grid-template-columns:1fr 1fr 1fr;">
          <div><label>主检验特性（MIC）${req}</label><select class="form-input ip-mic-select" data-op-idx="${oi}" data-char-idx="${ci}"${dis}><option value="">— 请选择 —</option>${micSel}</select></div>
          <div><label>检验方法</label><select class="form-input ip-method" data-op-idx="${oi}" data-char-idx="${ci}"${dis}><option value="">— 可选 —</option>${methodSel}</select></div>
          <div><label>取样程序</label><select class="form-input ip-char-sp-proc"${dis}><option value="">— 不指定 —</option>${spProcSel}</select></div>
        </div>
        ${typeFields}
        <div class="sn-field-row" style="grid-template-columns:1.4fr 0.8fr 2fr;">
          <div><label>记录方式</label><select class="ip-char-recordmode"${dis}>${this._recordModeOptions(ch.recordMode)}</select></div>
          <div><label>样本量（单值）</label><input type="number" class="ip-char-samplesize" min="1" max="50" value="${ch.sampleSize||5}"${dis}></div>
          <div><label>检验点</label><div style="font-size:12px;color:#6b7280;line-height:1.5;">由计划抬头「检验标识」启用：检验点决定记录几次，点数不限；本特性的汇总/单值决定每个检验点内怎么记（汇总一格、单值按样本量逐条）${ch.pointNames ? `；旧配置「${esc(ch.pointNames)}」仅作兼容回退` : ''}</div></div>
        </div>
      </div>
    </div>`;
  },

  // ---- 渲染所有检验工序的特性区 ----
  renderAllChars(ro, micOpts, methodOpts) {
    return this.formOps.map((op, oi) => {
      if (op.opType !== 'inspection') return '';
      const wcName = ipWorkCenterOptions.find(w => w.value === op.workCenter);
      return `<div data-op-chars="${oi}" style="margin-bottom:6px;">` +
        `<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;font-size:13px;">` +
          `<span><span class="badge badge-blue" style="margin-right:6px;">${esc(op.opNum)}</span>${esc(wcName?wcName.label:op.workCenter)}</span>` +
          `${!ro ? `<button class="btn-add btn-xs" type="button" onclick="InspectionPlan.addChar(${oi})">+ 添加特性</button>` : ''}` +
        `</div>` +
        `${(op.chars||[]).map((ch, ci) => this.buildCharCard(ch, oi, ci, ro, micOpts, methodOpts)).join('')}` +
        `${(op.chars||[]).length === 0 ? `<div class="clean-empty-chars">暂无检验特性，点击上方按钮添加</div>` : ''}` +
        `</div>`;
    }).join('');
  },

  // ---- 构建工序表格行 ----
  buildOpRow(op, oi, ro, wcOpts) {
    const isSampling = op.opType === 'sampling';
    const isInspection = op.opType === 'inspection';
    const wcObj = ipWorkCenterOptions.find(w => w.value === op.workCenter);

    let charsCell = '';
    if (isInspection && op.chars && op.chars.length > 0) {
      charsCell = `<div class="clean-tag-row">` +
        op.chars.map((ch, ci) => {
          const cls = ch.micType === 'qualitative' ? 'clean-tag qual' : 'clean-tag';
          return `<span class="${cls}" data-op-idx="${oi}" data-char-idx="${ci}" title="${esc(ch.micName||'未命名')}">${esc(ch.micName||'未命名')}</span>`;
        }).join('') +
        `${!ro ? `<button class="btn-add btn-xs" onclick="InspectionPlan.addChar(${oi})">+</button>` : ''}` +
        `</div>`;
    } else if (isInspection) {
      charsCell = `<span class="badge badge-gray" style="margin-right:4px;">— 无 —</span>${!ro ? `<button class="btn-add btn-xs" onclick="InspectionPlan.addChar(${oi})">+</button>` : ''}`;
    } else {
      charsCell = `<span class="badge badge-gray">— 不适用 —</span>`;
    }

    return `<tr data-op-idx="${oi}">
      <td><span class="badge badge-blue">${esc(op.opNum)}</span></td>
      <td style="white-space:nowrap;">
        ${ro ? `<span class="badge ${isSampling?'badge-green':'badge-purple'}">${esc(op.opTypeName)}</span>`
          : `<label style="display:inline-flex;align-items:center;gap:3px;font-size:12px;margin-bottom:0;font-weight:600;margin-right:8px;cursor:pointer;">
              <input type="radio" class="ip-optype" name="ipOpType_${oi}" value="sampling" ${isSampling?'checked':''} data-op-idx="${oi}"> 取样
            </label>
            <label style="display:inline-flex;align-items:center;gap:3px;font-size:12px;margin-bottom:0;font-weight:600;cursor:pointer;">
              <input type="radio" class="ip-optype" name="ipOpType_${oi}" value="inspection" ${isInspection?'checked':''} data-op-idx="${oi}"> 检验
            </label>`
        }
      </td>
      <td>${ro ? `<span class="ro-value">${esc(op.workCenterName||op.workCenter)}</span>` : `<select class="ip-wc" data-op-idx="${oi}">${wcOpts}</select>`}</td>
      <td>${ro ? `<span class="ro-value">${esc(op.description||'—')}</span>` : `<input type="text" class="ip-opdesc" value="${esc(op.description||'')}" placeholder="（可选）" data-op-idx="${oi}">`}</td>
      <td><span class="badge badge-gray">— 不适用 —</span></td>
      <td>${charsCell}</td>
      <td>${!ro ? `<button class="btn-danger btn-xs" type="button" onclick="InspectionPlan.removeOperation(${oi})">删除</button>` : ''}</td>
    </tr>`;
  },

  // ---- 构建检验特性卡片（编辑/查看）----
  buildCharCard(ch, oi, ci, ro, micOpts, methodOpts) {
    const isQuant = ch.micType === 'quantitative';
    const isQual = ch.micType === 'qualitative';
    const codeGroupMap = (typeof micDefaultCodeOptions !== 'undefined' ? micDefaultCodeOptions : {});
    const cgCodes = codeGroupMap[ch.codeGroup] || [];
    const spProcOpts = ((typeof SamplingProcedure !== 'undefined' ? SamplingProcedure.data : []) || [])
      .filter(p => p.status === 'active')
      .map(p => `<option value="${esc(p.code)}">${esc(p.code)} ${esc(p.name)}</option>`).join('');

    // ── 只读模式：清单式布局 ──
    if (ro) {
      const row = (lbl, val, cls) =>
        `<div class="rc-field"><span class="rc-label">${lbl}</span><span class="rc-val${cls?' '+cls:''}">${val}</span></div>`;
      const methodVal = ch.methodCode
        ? `${esc(ch.methodName||'')}<span class="rc-sub">${esc(ch.methodCode)}</span>`
        : '<span class="rc-val empty">—</span>';
      let typeBody = '';
      if (isQuant) {
        typeBody = row('单位', esc(ch.unit||'—'), ch.unit?'':'empty')
                 + row('小数位数', ch.decimal||0)
                 + row('上规格限', esc(ch.upperSpec||'—'), ch.upperSpec?'':'empty')
                 + row('下规格限', esc(ch.lowerSpec||'—'), ch.lowerSpec?'':'empty');
      } else {
        typeBody = row('代码组', esc(ch.codeGroup||'—'), ch.codeGroup?'':'empty')
                 + row('默认代码', esc(ch.defaultCode||'—'), ch.defaultCode?'':'empty');
      }

      return `<div class="clean-info-card ro-char-card ip-char-item ${isQuant?'quant':'qual'}" data-op-idx="${oi}" data-char-idx="${ci}">
        <div class="rc-header">
          <div class="rc-title">
            <span class="rc-name">${esc(ch.micName||'新特性')}</span>
            <span class="badge ${isQuant?'badge-blue':'badge-purple'} badge-sm">${isQuant?'定量':'定性'}</span>
          </div>
          <div class="rc-code-block">
            <span class="rc-code">${esc(ch.micCode||'')}</span>
          </div>
        </div>
        <div class="rc-body">
          ${row('检验方法', methodVal)}
          ${row('取样程序', ch.samplingProcedure ? esc(ch.samplingProcedure) : '<span class="rc-val empty">—</span>')}
        </div>
        <div class="rc-divider"></div>
        <div class="rc-section-label">${isQuant?'规格限':'缺陷代码'}</div>
        <div class="rc-body">
          ${typeBody}
        </div>
      </div>`;
    }

    // ── 编辑模式：表单布局 ──
    return `<div class="clean-info-card ip-char-item" data-op-idx="${oi}" data-char-idx="${ci}">
      <h5>
        <span class="clean-char-meta">
          ${esc(ch.micName||'新特性')}
          <span class="badge ${isQuant?'badge-blue':'badge-purple'} badge-sm">${isQuant?'定量':'定性'}</span>
        </span>
        ${!ro ? `<button class="btn-danger btn-xs" type="button" onclick="InspectionPlan.removeChar(${oi},${ci})">删除</button>` : ''}
      </h5>
      <div class="clean-grid-3">
        <div class="form-group">
          <label>主检验特性（MIC）<span class="req">*</span></label>
          <select class="form-input ip-mic-select" data-op-idx="${oi}" data-char-idx="${ci}"><option value="">— 请选择 —</option>${micOpts}</select>
        </div>
        <div class="form-group">
          <label>检验方法</label>
          <select class="form-input ip-method" data-op-idx="${oi}" data-char-idx="${ci}"><option value="">— 可选 —</option>${methodOpts}</select>
        </div>
        <div class="form-group">
          <label>取样程序</label>
          <select class="form-input ip-char-sp-proc"><option value="">— 不指定 —</option>${spProcOpts.replace(`value="${ch.samplingProcedure||''}"`, `value="${ch.samplingProcedure||''}" selected`)}</select>
        </div>
      </div>
      <!-- 定量 -->
      <div class="ip-quant-fields" data-op-idx="${oi}" data-char-idx="${ci}" style="${isQuant?'':'display:none;'} display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:12px;margin-top:10px;">
        <div class="form-group">
          <label>单位</label>
          <input type="text" class="form-input ip-char-unit" value="${esc(ch.unit||'')}">
        </div>
        <div class="form-group">
          <label>小数位数</label>
          <input type="number" class="form-input ip-char-decimal" value="${ch.decimal||0}" min="0" max="6">
        </div>
        <div class="form-group">
          <label>上规格限<span class="req">*</span></label>
          <input type="text" class="form-input ip-char-upper" value="${esc(ch.upperSpec||'')}" placeholder="如 7.0">
        </div>
        <div class="form-group">
          <label>下规格限<span class="req">*</span></label>
          <input type="text" class="form-input ip-char-lower" value="${esc(ch.lowerSpec||'')}" placeholder="如 5.0">
        </div>
      </div>
      <!-- 定性 -->
      <div class="ip-qual-fields" data-op-idx="${oi}" data-char-idx="${ci}" style="${isQual?'':'display:none;'} display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:10px;">
        <div class="form-group">
          <label>代码组</label>
          <input type="text" class="form-input ip-char-codegroup" value="${esc(ch.codeGroup||'')}" readonly>
        </div>
        <div class="form-group">
          <label>默认代码</label>
          <select class="form-input ip-char-defaultcode"><option value="">— 可选 —</option>${cgCodes.map(c=>`<option value="${c}">${c}</option>`).join('')}</select>
        </div>
      </div>
      <div class="form-group" style="display:grid;grid-template-columns:1.4fr 0.8fr 2fr;gap:12px;margin-top:10px;">
        <div class="form-group"><label>记录方式</label><select class="form-input ip-char-recordmode">${this._recordModeOptions(ch.recordMode)}</select></div>
        <div class="form-group"><label>样本量（单值）</label><input type="number" class="form-input ip-char-samplesize" min="1" max="50" value="${ch.sampleSize||5}"></div>
        <div class="form-group"><label>检验点</label><div style="font-size:12px;color:#6b7280;line-height:1.5;">由计划抬头「检验标识」启用：检验点决定记录几次，点数不限；本特性的汇总/单值决定每个检验点内怎么记（汇总一格、单值按样本量逐条）${ch.pointNames ? `；旧配置「${esc(ch.pointNames)}」仅作兼容回退` : ''}</div></div>
      </div>
    </div>`;
  },

  // ---- MIC 选择变更 ----
  onMicChange(sel) {
    const opIdx = parseInt(sel.dataset.opIdx);
    const charIdx = parseInt(sel.dataset.charIdx);
    const opt = sel.selectedOptions[0];
    if (!opt || !opt.value) {
      // 清空
      const card = document.querySelector(`.ip-char-item[data-op-idx="${opIdx}"][data-char-idx="${charIdx}"]`);
      if (card) {
        const qf = card.querySelector('.ip-quant-fields'); if (qf) qf.style.display = 'none';
        const qlf = card.querySelector('.ip-qual-fields'); if (qlf) qlf.style.display = 'none';
      }
      return;
    }
    const micType = opt.dataset.micType;
    const card = document.querySelector(`.ip-char-item[data-op-idx="${opIdx}"][data-char-idx="${charIdx}"]`);
    if (!card) return;

    const quantFields = card.querySelector('.ip-quant-fields');
    const qualFields = card.querySelector('.ip-qual-fields');
    if (micType === 'quantitative') {
      if (quantFields) quantFields.style.display = 'grid';
      if (qualFields) qualFields.style.display = 'none';
      // 自动填入 MIC 默认值
      const unitEl = card.querySelector('.ip-char-unit');
      const decEl = card.querySelector('.ip-char-decimal');
      if (unitEl) unitEl.value = opt.dataset.micUnit || '';
      if (decEl) decEl.value = opt.dataset.micDecimal || '0';
    } else {
      if (quantFields) quantFields.style.display = 'none';
      if (qualFields) qualFields.style.display = 'grid';
      const cgEl = card.querySelector('.ip-char-codegroup');
      if (cgEl) cgEl.value = opt.dataset.micCodegroup || '';
      // 刷新默认代码选项
      const dcEl = card.querySelector('.ip-char-defaultcode');
      if (dcEl) {
        const cg = opt.dataset.micCodegroup || '';
        const codeGroupMap = (typeof micDefaultCodeOptions !== 'undefined' ? micDefaultCodeOptions : {});
        const codes = codeGroupMap[cg] || [];
        dcEl.innerHTML = '<option value="">— 可选 —</option>' + codes.map(c => `<option value="${c}">${c}</option>`).join('');
        dcEl.value = opt.dataset.micDefaultcode || '';
      }
    }
    // 自动填入 MIC 的默认方法
    const methodEl = card.querySelector('.ip-method');
    if (methodEl && opt.dataset.micMethod) {
      // 尝试匹配方法名到方法ID
      const methodName = opt.dataset.micMethod;
      const availMethod = (typeof imData !== 'undefined' ? imData : []).filter(m => m.status === 'active');
      const found = availMethod.find(m => m.name === methodName);
      if (found) methodEl.value = found.id;
    }
    this.refreshCharNav(opIdx, charIdx);
  },

  // ---- 添加/删除工序 ----
  addOperation() {
    const newNum = ipGenOpNum(this.formOps);
    this.formOps.push({
      opNum: newNum, opType:'inspection', opTypeName:'检验',
      workCenter:'WC-LAB-01', workCenterName:'理化实验室',
      description:'', chars:[]
    });
    this.rebuildSplitForm();
  },

  removeOperation(idx) {
    if (this.formOps.length <= 1) { toast('至少保留一道工序', 'block'); return; }
    this.formOps.splice(idx, 1);
    this.rebuildSplitForm();
  },

  // ---- 重建侧栏导航表单（编辑模式）----
  rebuildSplitForm() {
    const wrap = document.getElementById('splitWrap');
    if (!wrap) return;

    const fac = this.currentFactory;
    const wcOpts = ipWorkCenterOptions.map(w => `<option value="${w.value}">${w.label}</option>`).join('');
    const availMic = (typeof micData !== 'undefined' ? micData : []).filter(m => m.factory === fac && m.status === 'active');
    const micOpts = availMic.map(m => `<option value="${m.id}" data-mic-type="${m.micType}" data-mic-unit="${m.unit||''}" data-mic-decimal="${m.decimal||0}" data-mic-method="${m.defaultMethod||''}" data-mic-codegroup="${m.codeGroup||''}" data-mic-defaultcode="${m.defaultCode||''}">${m.code}（${m.shortText}）</option>`).join('');
    const availMethod = (typeof imData !== 'undefined' ? imData : []).filter(m => m.status === 'active');
    const methodOpts = availMethod.map(m => `<option value="${m.id}">${m.code}（${m.name}）</option>`).join('');
    const matOpts = ipMaterialOptions.map(m => `<option value="${m.code}">${m.code}（${m.name}）</option>`).join('');

    const navItem = (id, label, badge, cls, active) =>
      `<div class="split-nav-item${active?' active':''}" onclick="InspectionPlan.switchSplitNav('${id}')">
        ${label}
        ${badge ? `<span class="sn-badge ${cls}">${badge}</span>` : ''}
      </div>`;

    // 重建导航
    const navEl = document.getElementById('splitNav');
    if (navEl) {
      navEl.innerHTML = `
        <div class="split-nav-label">工序</div>
        ${navItem('header', icon('fileText', 14) + ' 抬头信息', '', '', true)}
        ${this.formOps.map((op, oi) => navItem(
          'op-'+oi,
          `<span class="sn-idx">${esc(op.opNum)}</span>${esc(op.opTypeName)} · ${esc(op.workCenterName)}`
        )).join('')}
        <button class="split-nav-add" onclick="InspectionPlan.addOperation()">+ 添加工序</button>`;
    }

    // 重建右侧面板（保留抬头信息值）
    const rightEl = document.getElementById('splitRight');
    if (rightEl) {
      // 保存抬头信息当前值
      const savedMatCode = document.getElementById('ipF_materialCode')?.value || '';
      const savedMatName = document.getElementById('ipF_materialName')?.value || '';
      const savedPurpose = document.getElementById('ipF_purpose')?.value || '';
      const savedMark = document.getElementById('ipF_inspMark')?.value || '';
      const savedStatus = document.querySelector('input[name="ipF_status"]:checked')?.value || 'active';

      rightEl.innerHTML = `
        <div class="split-panel active" data-split="header">
          <div class="sn-section-title">抬头信息</div>
          <div class="sn-field-row">
            <div><label>检验计划编号</label><input disabled></div>
            <div><label>工厂</label><input disabled></div>
          </div>
          <div class="sn-field-row">
            <div><label>物料编码<span style="color:#dc2626;">*</span></label><select id="ipF_materialCode" onchange="InspectionPlan.onMaterialChange()"><option value="">— 请选择 —</option>${matOpts}</select></div>
            <div><label>物料名称</label><input id="ipF_materialName" readonly></div>
          </div>
          <div class="sn-field-row">
            <div><label>检验类型</label><input id="ipF_inspectType" readonly placeholder="随物料自动带出"></div>
            <div><label>用途<span style="color:#dc2626;">*</span></label><select id="ipF_purpose">${this._purposeOptionsHtml(savedMatCode, savedPurpose)}</select></div>
          </div>
          <div class="sn-field-row">
            <div><label>检验标识</label><select id="ipF_inspMark" onchange="InspectionPlan.onMarkChange()">${'<option value="">— 不启用（普通结果录入） —</option>' + ipInspectionMarks.map(m => `<option value="${m.code}">${m.code} ${m.name}（${m.scene}）</option>`).join('')}</select></div>
            <div><label>启用检验点</label>
              <div id="ipF_markInfo" style="font-size:12px;color:#6b7280;line-height:1.6;padding-top:5px;">${this._markInfoHtml(savedMark)}</div>
            </div>
          </div>
          <div class="sn-field-row">
            <div><label>状态</label>
              <div style="display:flex;flex-wrap:nowrap;gap:12px;padding-top:6px;">
                <label style="display:inline-flex;align-items:center;gap:4px;margin-bottom:0;font-weight:600;white-space:nowrap;flex-shrink:0;"><input type="radio" name="ipF_status" value="active" ${savedStatus==='active'?'checked':''}> 启用</label>
                <label style="display:inline-flex;align-items:center;gap:4px;margin-bottom:0;font-weight:600;white-space:nowrap;flex-shrink:0;"><input type="radio" name="ipF_status" value="disabled" ${savedStatus==='disabled'?'checked':''}> 停用</label>
              </div>
            </div>
          </div>
        </div>
        ${this.formOps.map((op, oi) => this.buildSplitOpPanel(op, oi, wcOpts, micOpts, methodOpts)).join('')}`;

      // 恢复抬头信息值
      setTimeout(() => {
        const matSel = document.getElementById('ipF_materialCode');
        const matName = document.getElementById('ipF_materialName');
        if (matSel) matSel.value = savedMatCode;
        if (matName) matName.value = savedMatName;
        const markSel = document.getElementById('ipF_inspMark');
        if (markSel) markSel.value = savedMark;
        // 用途/检验类型按物料重新派生
        this._syncMaterialDerived();
      }, 10);
    }

    // 恢复操作面板中的表单值
    setTimeout(() => {
      this.formOps.forEach((op, oi) => {
        const panel = document.querySelector(`.split-panel[data-split="op-${oi}"]`);
        if (!panel) return;
        const wcEl = panel.querySelector('.ip-wc');
        if (wcEl) wcEl.value = op.workCenter;
        const descEl = panel.querySelector('.ip-opdesc');
        if (descEl) descEl.value = op.description || '';
        (op.chars||[]).forEach((ch, ci) => {
          const charItem = panel.querySelector(`.ip-char-item[data-char-idx="${ci}"]`);
          if (!charItem) return;
          const micEl = charItem.querySelector('.ip-mic-select');
          if (micEl) micEl.value = ch.micId || '';
          const methodEl = charItem.querySelector('.ip-method');
          if (methodEl) methodEl.value = ch.methodId || '';
          const spProcEl = charItem.querySelector('.ip-char-sp-proc');
          if (spProcEl) spProcEl.value = ch.samplingProcedure || '';
          const unitEl = charItem.querySelector('.ip-char-unit');
          if (unitEl) unitEl.value = ch.unit || '';
          const decEl = charItem.querySelector('.ip-char-decimal');
          if (decEl) decEl.value = ch.decimal || 0;
          const upperEl = charItem.querySelector('.ip-char-upper');
          if (upperEl) upperEl.value = ch.upperSpec || '';
          const lowerEl = charItem.querySelector('.ip-char-lower');
          if (lowerEl) lowerEl.value = ch.lowerSpec || '';
          const cgEl = charItem.querySelector('.ip-char-codegroup');
          if (cgEl) cgEl.value = ch.codeGroup || '';
          const dcEl = charItem.querySelector('.ip-char-defaultcode');
          if (dcEl) dcEl.value = ch.defaultCode || '';
          const rmEl = charItem.querySelector('.ip-char-recordmode'); if (rmEl) rmEl.value = ch.recordMode || 'summary';
          const ssEl = charItem.querySelector('.ip-char-samplesize'); if (ssEl) ssEl.value = ch.sampleSize || 5;
          const pnEl = charItem.querySelector('.ip-char-pointnames'); if (pnEl) pnEl.value = ch.pointNames || '';
        });
      });
    }, 20);

    // 绑定事件
    setTimeout(() => {
      const bc = document.getElementById('modalBackdrop');
      if (!bc) return;
      bc.querySelectorAll('.ip-mic-select').forEach(sel => {
        sel.addEventListener('change', (e) => this.onMicChange(e.target));
      });
      bc.querySelectorAll('.ip-optype').forEach(radio => {
        radio.addEventListener('change', (e) => this.onOpTypeChange(e.target));
      });
      this.bindCharNav();
    }, 30);
  },

  // ---- 添加/删除检验特性 ----
  addChar(opIdx) {
    if (!this.formOps[opIdx].chars) this.formOps[opIdx].chars = [];
    this.formOps[opIdx].chars.push({
      micId:'', micCode:'', micName:'', micType:'quantitative',
      methodId:'', methodCode:'', methodName:'',
      unit:'', decimal:0, upperSpec:'', lowerSpec:'',
      codeGroup:'', defaultCode:''
    });
    this.activeChar[opIdx] = this.formOps[opIdx].chars.length - 1;
    this.rebuildSplitForm();
  },

  removeChar(opIdx, charIdx) {
    this.formOps[opIdx].chars.splice(charIdx, 1);
    const len = this.formOps[opIdx].chars.length;
    this.activeChar[opIdx] = Math.max(0, Math.min(this.activeChar[opIdx] || 0, len - 1));
    this.rebuildSplitForm();
  },

  // ---- 物料变更：刷新检验类型，并按该物料可选用途重建下拉框 ----
  onMaterialChange() {
    const sel = document.getElementById('ipF_materialCode');
    const nameEl = document.getElementById('ipF_materialName');
    if (!sel) return;
    const opt = ipMaterialOptions.find(m => m.code === sel.value);
    if (nameEl) nameEl.value = opt ? opt.name : '';
    this._syncMaterialDerived();
  },

  // 根据当前抬头物料，刷新「检验类型」（只读）与「用途」（下拉可选）
  _syncMaterialDerived() {
    const matCode = document.getElementById('ipF_materialCode')?.value || '';
    const typeEl = document.getElementById('ipF_inspectType');
    const purEl = document.getElementById('ipF_purpose');
    if (typeEl) typeEl.value = this._inspectTypeLabel(matCode);
    if (purEl) purEl.innerHTML = this._purposeOptionsHtml(matCode, purEl.value);
  },

  // 检验类型的展示文本（一个物料可能有多个类型）："04 来自生产的收货检验、09 批量的常规检验"
  _inspectTypeLabel(matCode) {
    return ipMaterialInspectTypes(matCode)
      .map(t => t + ' ' + ipInspectTypeDesc(t))
      .join('、');
  },

  // 用途下拉选项：只列该物料检验类型对应的用途；selected 不在其中则默认第一个
  _purposeOptionsHtml(matCode, selected) {
    const list = ipPurposesOfMaterial(matCode);
    if (!list.length) return '<option value="">— 该物料无可用用途 —</option>';
    const want = list.some(x => x.code === selected) ? selected : list[0].code;
    return list.map(x => `<option value="${x.code}"${x.code === want ? ' selected' : ''}>${x.code} ${esc(x.name)}</option>`).join('');
  },

  // ---- 检验标识说明（抬头选中后展示该标识定义的维度字段）----
  _markInfoHtml(code) {
    const m = ipGetMark(code);
    if (!m) return '未启用检验点：结果按汇总 / 单值方式录入。';
    const fields = m.fields.map(f => `${f.required ? '<span style="color:#dc2626;">★</span>' : ''}${esc(f.label)}`).join('、');
    return `<span style="color:#1E3A5F;font-weight:600;">${esc(m.code)} ${esc(m.name)}</span> · ${esc(m.scene)}<br>` +
      `检验点维度字段：${fields}<br>` +
      `<span style="color:#9ca3af;">示例：${esc(m.example)} · 启用后整份计划所有工序按检验点方式录入（点数不限；单值/汇总决定每个检验点内的记录方式）</span>`;
  },

  // ---- 检验标识变更 ----
  onMarkChange() {
    const sel = document.getElementById('ipF_inspMark');
    const info = document.getElementById('ipF_markInfo');
    if (!sel || !info) return;
    info.innerHTML = this._markInfoHtml(sel.value);
  },

  // ---- 收集表单数据（侧栏导航模式）----
  collectFormData() {
    const ops = [];
    const splitRight = document.getElementById('splitRight');
    if (!splitRight) return ops;

    // 遍历每个工序面板
    const panels = splitRight.querySelectorAll('.split-panel[data-split^="op-"]');
    panels.forEach((panel) => {
      const splitId = panel.dataset.split; // "op-0", "op-1", ...
      const oi = parseInt(splitId.replace('op-', ''));

      const wcEl = panel.querySelector('.ip-wc');
      const wcVal = wcEl ? wcEl.value : '';
      const wcObj = ipWorkCenterOptions.find(w => w.value === wcVal);
      const descEl = panel.querySelector('.ip-opdesc');

      // 收集检验特性
      const chars = [];
      {
        const charItems = panel.querySelectorAll('.ip-char-item');
        charItems.forEach((charItem, ci) => {
          const micEl = charItem.querySelector('.ip-mic-select');
          const micVal = micEl ? micEl.value : '';
          const micObj = (typeof micData !== 'undefined' ? micData : []).find(m => m.id === micVal);
          const methodEl = charItem.querySelector('.ip-method');
          const methodVal = methodEl ? methodEl.value : '';
          const methodObj = (typeof imData !== 'undefined' ? imData : []).find(m => m.id === methodVal);
          const spProcEl = charItem.querySelector('.ip-char-sp-proc');
          const unitEl = charItem.querySelector('.ip-char-unit');
          const decEl = charItem.querySelector('.ip-char-decimal');
          const upperEl = charItem.querySelector('.ip-char-upper');
          const lowerEl = charItem.querySelector('.ip-char-lower');
          const cgEl = charItem.querySelector('.ip-char-codegroup');
          const dcEl = charItem.querySelector('.ip-char-defaultcode');
          const rmEl = charItem.querySelector('.ip-char-recordmode');
          const ssEl = charItem.querySelector('.ip-char-samplesize');
          const pnEl = charItem.querySelector('.ip-char-pointnames');
          // 检验点不再在计划里维护（2026-12-07）；编辑保存时保留旧值仅作兼容回退
          const oldPointNames = (this.formOps && this.formOps[oi] && this.formOps[oi].chars)
            ? this.formOps[oi].chars[ci]
            : null;

          if (!micVal) return;
          chars.push({
            micId: micVal,
            micCode: micObj ? micObj.code : '',
            micName: micObj ? micObj.shortText : '',
            micType: micObj ? micObj.micType : 'quantitative',
            methodId: methodVal,
            methodCode: methodObj ? methodObj.code : '',
            methodName: methodObj ? methodObj.name : '',
            samplingProcedure: spProcEl ? spProcEl.value : '',
            unit: unitEl ? unitEl.value : '',
            decimal: decEl ? parseInt(decEl.value)||0 : 0,
            upperSpec: upperEl ? upperEl.value : '',
            lowerSpec: lowerEl ? lowerEl.value : '',
            codeGroup: cgEl ? cgEl.value : '',
            defaultCode: dcEl ? dcEl.value : '',
            recordMode: rmEl ? rmEl.value : 'summary',
            sampleSize: ssEl ? (parseInt(ssEl.value,10) || 5) : 5,
            pointNames: pnEl ? pnEl.value.trim() : (oldPointNames && oldPointNames.pointNames) || ''
          });
        });
      }

      ops.push({
        opNum: this.formOps[oi]?.opNum || '',
        opType: 'inspection',
        opTypeName: '检验',
        workCenter: wcVal,
        workCenterName: wcObj ? wcObj.label : wcVal,
        description: descEl ? descEl.value : '',
        chars: chars
      });
    });
    return ops;
  },

  // ---- 保存 ----
  save() {
    const fac = this.currentFactory;
    const matCode = document.getElementById('ipF_materialCode')?.value || '';
    const inspMark = document.getElementById('ipF_inspMark')?.value || '';
    const statusRadio = document.querySelector('input[name="ipF_status"]:checked');
    const status = statusRadio ? statusRadio.value : 'active';

    // 用途在抬头下拉框中选择（候选=该物料各检验类型对应的用途）
    const purCode = document.getElementById('ipF_purpose')?.value || '';

    // 校验抬头
    if (!matCode) { toast('请选择物料编码'); return; }
    if (!purCode) {
      toast(ipPurposesOfMaterial(matCode).length ? '请选择用途' : '该物料的检验类型未配置对应用途，无法保存检验计划');
      return;
    }

    // 收集工序数据
    const ops = this.collectFormData();

    // 校验工序
    if (ops.length === 0) { toast('请至少添加一道工序'); return; }

    // 检验工序必须有检验特性
    for (const o of ops) {
      if (o.chars.length === 0) {
        toast(`检验工序 ${o.opNum} 必须至少添加一个检验特性`); return;
      }
    }

    // 定量特性必须有上下限
    for (const o of ops) {
      for (const ch of (o.chars||[])) {
        if (ch.micType === 'quantitative') {
          if (!ch.upperSpec && !ch.lowerSpec) {
            toast(`工序 ${o.opNum} 中定量特性 "${ch.micName}" 必须至少填写上规格限或下规格限`); return;
          }
        }
      }
    }

    const matObj = ipMaterialOptions.find(m => m.code === matCode);
    const purObj = ipPurposeOptions.find(p => p.code === purCode);
    const facObj = ipFactoryOptions.find(f => f.value === fac);
    const now = new Date().toISOString().slice(0,10);

    if (this.editId) {
      // 编辑模式
      const idx = ipData.findIndex(m => m.id === this.editId);
      if (idx >= 0) {
        ipData[idx].materialCode = matCode;
        ipData[idx].materialName = matObj ? matObj.name : '';
        ipData[idx].purposeCode = purCode;
        ipData[idx].purposeName = purObj ? purObj.name : '';
        ipData[idx].inspMark = inspMark;
        ipData[idx].status = status;
        ipData[idx].operations = ops;
        ipData[idx].changedDate = now;
      }
    } else {
      // 新建模式
      const planCode = ipGenPlanCode(fac);
      ipData.push({
        id: 'IP' + String(ipData.length + 1).padStart(3,'0'),
        code: planCode,
        factory: fac,
        factoryName: facObj ? facObj.label : fac,
        materialCode: matCode,
        materialName: matObj ? matObj.name : '',
        purposeCode: purCode,
        purposeName: purObj ? purObj.name : '',
        inspMark: inspMark,
        status: status,
        createdBy: (window.currentUser && window.currentUser.name) || '当前用户',
        createdDate: now,
        operations: ops
      });
    }

    const wasEdit = !!this.editId;
    this.closeModal();
    this.initFilters();
    this.renderTable();
    this.renderPagination();
    toast(wasEdit ? '检验计划修改成功' : '检验计划创建成功');
  },

  // ---- 停用/启用 ----
  toggleStatus(id) {
    const p = ipData.find(m => m.id === id);
    if (!p) return;
    if (p.status === 'active') {
      p.status = 'disabled';
      toast('已停用检验计划');
    } else if (p.status === 'disabled') {
      p.status = 'active';
      toast('已启用检验计划');
    }
    this.initFilters();
    this.renderTable();
    this.renderPagination();
  },

  // ---- 删除标记 ----
  markDelete(id) {
    if (!confirm('确定要删除此检验计划吗？删除后状态变为"已删除标记"，不可被新业务引用，但历史数据保留。')) return;
    const p = ipData.find(m => m.id === id);
    if (p) { p.status = 'deleted'; }
    this.initFilters();
    this.renderTable();
    this.renderPagination();
    toast('检验计划已删除');
  }
};

// ===== 查询变式注册（通用模块 V3/js/core/query-variant.js）=====
if (window.QueryVariant) {
  QueryVariant.register({
    pageId: 'inspection-plan',
    fields: ['ipMaterial', 'ipPurpose', 'ipStatus'],
    textFields: ['ipMaterial'],
    labels: { ipMaterial: '物料编码/名称', ipPurpose: '用途代码', ipStatus: '状态' },
    onApply: function () { InspectionPlan.search(); }
  });
}
