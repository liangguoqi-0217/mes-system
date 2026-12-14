/* ==================== 目录类型管理（SAP QM Catalog） ====================
 * SAP 目录（QM-PT-BD-CAT）层级：目录类型 → 代码组 → 代码 → 选择集（工厂级）
 *   目录类型 TQ15/TQ15T（集团级）  代码组 QPGR/QPGT（集团级）
 *   代码     QPCD/QPCDT（集团级）  选择集 QPAM/QPAS（工厂级 plant-wide）
 *
 * 本页为只读清单：数据由后台定时从 SAP 导入（QS41/QS51），页面不提供任何写操作。
 * 导入范围：仅质量相关目录类型 1/2/3/5/6/8/9/E（SAP 标准 12 类中的 8 类，
 *   排除 PM 侧的 A 活动(PM) / B 对象零件 / C 损坏概览 / D 编码）。
 *
 * 展示范围（2026-11-16 简化）：
 *   查询条件只保留「目录类型 / 代码组」；
 *   列表固定 6 列：目录类型、目录类型描述、代码组、代码组描述、代码、代码描述；
 *   删除「选择集」列（工厂级），选择集原始数据仍在 DC_SETS 中保留，需要时另做报表。
 * ==================================================================== */

/* ---------- 常量：工厂 ---------- */
const DC_PLANTS = {
  '2001': '陕西步长制药',
  '2002': '山东丹红制药',
  '2003': '山东神州制药'
};

/* ---------- 常量：已导入的质量相关目录类型（SAP TQ15） ---------- */
const DC_CATALOG_TYPES = [
  { code: '1', text: '特性属性' },
  { code: '2', text: '任务' },
  { code: '3', text: '使用决策' },
  { code: '5', text: '原因' },
  { code: '6', text: '缺陷结果' },
  { code: '8', text: '活动（QM）' },
  { code: '9', text: '缺陷类型' },
  { code: 'E', text: '缺陷位置' }
];

/* ---------- Mock：代码组 + 代码（后台自 SAP 导入，导入的均为生效数据） ---------- */
const DC_GROUPS = [
  { type: '9', group: 'QM-DF-01', text: '片剂外观缺陷', codes: [
    ['001', '裂纹'], ['002', '黑点/斑点'], ['003', '变色'], ['004', '缺角/碎片'],
    ['005', '粘连'], ['006', '麻点'] ] },
  { type: '9', group: 'QM-DF-02', text: '含量与溶出缺陷', codes: [
    ['001', '含量偏低'], ['002', '含量偏高'], ['003', '溶出度不合格'],
    ['004', '含量均匀度超标'], ['005', '有关物质超标'] ] },
  { type: '9', group: 'QM-DF-03', text: '包装缺陷', codes: [
    ['001', '铝箔破损'], ['002', '批号漏印/错印'], ['003', '装量不足'],
    ['004', '说明书缺失'], ['005', '封口不严'] ] },
  { type: '9', group: 'QM-DF-04', text: '注射剂可见异物', codes: [
    ['001', '玻璃屑'], ['002', '纤维'], ['003', '白块'], ['004', '焦屑'] ] },
  { type: '9', group: 'QM-DF-05', text: '微生物缺陷', codes: [
    ['001', '菌落总数超标'], ['002', '检出控制菌'], ['003', '细菌内毒素超标'] ] },

  { type: '3', group: 'QM-UD-01', text: '使用决策（放行类）', codes: [
    ['A1', '放行'], ['A2', '让步接收'], ['A3', '返工'], ['A5', '报废/销毁'],
    ['A6', '降级使用'], ['A7', '重新加工'] ] },
  { type: '3', group: 'QM-UD-02', text: '使用决策（拒收类）', codes: [
    ['R1', '拒收退回供应商'], ['R2', '隔离待处理'], ['R3', '待复检'] ] },

  { type: '5', group: 'QM-CA-01', text: '设备类原因', codes: [
    ['001', '设备参数漂移'], ['002', '模具/冲头磨损'], ['003', '计量器具失准'] ] },
  { type: '5', group: 'QM-CA-02', text: '物料类原因', codes: [
    ['001', '原辅料含量波动'], ['002', '辅料批次差异'], ['003', '原料受潮结块'] ] },
  { type: '5', group: 'QM-CA-03', text: '人员与环境类原因', codes: [
    ['001', '操作未按SOP执行'], ['002', '培训不足'], ['003', '环境温湿度超标'], ['004', '清场不彻底'] ] },
  { type: '5', group: 'QM-CA-04', text: '工艺类原因', codes: [
    ['001', '工艺参数超出范围'], ['002', '混合时间不足'], ['003', '干燥温度异常'] ] },

  { type: 'E', group: 'QM-DL-01', text: '固体制剂缺陷位置', codes: [
    ['001', '片芯'], ['002', '包衣层'], ['003', '铝塑板'], ['004', '外箱'], ['005', '标签'] ] },
  { type: 'E', group: 'QM-DL-02', text: '注射剂缺陷位置', codes: [
    ['001', '安瓿瓶身'], ['002', '胶塞'], ['003', '瓶口'], ['004', '托盘包装'] ] },

  { type: '1', group: 'QM-AT-01', text: '外观属性', codes: [
    ['01', '符合规定'], ['02', '不符合规定'], ['03', '有裂纹'], ['04', '有斑点'] ] },
  { type: '1', group: 'QM-AT-02', text: '气味与味道属性', codes: [
    ['01', '无异味'], ['02', '有异臭'], ['03', '气味偏淡'] ] },

  { type: '2', group: 'QM-TK-01', text: '质量通知任务', codes: [
    ['001', '通知质量负责人'], ['002', '启动偏差调查'], ['003', '通知生产车间'],
    ['004', '通知供应商'], ['005', '隔离同批次产品'] ] },

  { type: '6', group: 'QM-DR-01', text: '不合格处置结果', codes: [
    ['001', '返工后合格'], ['002', '报废'], ['003', '降级销售'],
    ['004', '退回供应商'], ['005', '让步放行'] ] },

  { type: '8', group: 'QM-AC-01', text: '纠正与预防措施', codes: [
    ['001', '调整工艺参数'], ['002', '更换模具/冲头'], ['003', '加强中控检测'],
    ['004', '修订SOP'], ['005', '追加培训'] ] }
];

/* ---------- Mock：选择集（工厂级，收录代码）——页面已不展示，仅保留原始数据 ---------- */
const DC_SETS = [
  { plant: '2001', type: '9', set: 'SET-DF-TAB', text: '片剂车间缺陷集', members: [
    'QM-DF-01|001', 'QM-DF-01|002', 'QM-DF-01|003', 'QM-DF-01|004', 'QM-DF-01|005',
    'QM-DF-02|001', 'QM-DF-02|002', 'QM-DF-02|003', 'QM-DF-02|005',
    'QM-DF-03|001', 'QM-DF-03|002', 'QM-DF-03|003' ] },
  { plant: '2001', type: '9', set: 'SET-DF-PKG', text: '包装线缺陷集', members: [
    'QM-DF-03|001', 'QM-DF-03|002', 'QM-DF-03|003', 'QM-DF-03|004', 'QM-DF-03|005', 'QM-DF-01|004' ] },
  { plant: '2001', type: '3', set: 'SET-UD-01', text: '固体制剂使用决策', members: [
    'QM-UD-01|A1', 'QM-UD-01|A2', 'QM-UD-01|A3', 'QM-UD-01|A5', 'QM-UD-01|A6',
    'QM-UD-02|R2', 'QM-UD-02|R3' ] },
  { plant: '2001', type: 'E', set: 'SET-DL-01', text: '片剂缺陷位置集', members: [
    'QM-DL-01|001', 'QM-DL-01|002', 'QM-DL-01|003', 'QM-DL-01|004', 'QM-DL-01|005' ] },
  { plant: '2001', type: '5', set: 'SET-CA-TAB', text: '片剂偏差原因集', members: [
    'QM-CA-01|001', 'QM-CA-01|002', 'QM-CA-02|001', 'QM-CA-03|001', 'QM-CA-04|001', 'QM-CA-04|002' ] },

  { plant: '2002', type: '9', set: 'SET-DF-INJ', text: '注射剂缺陷集', members: [
    'QM-DF-04|001', 'QM-DF-04|002', 'QM-DF-04|003', 'QM-DF-04|004',
    'QM-DF-05|001', 'QM-DF-05|002', 'QM-DF-05|003', 'QM-DF-01|002', 'QM-DF-01|003' ] },
  { plant: '2002', type: '3', set: 'SET-UD-02', text: '注射剂使用决策', members: [
    'QM-UD-01|A1', 'QM-UD-01|A3', 'QM-UD-01|A5', 'QM-UD-02|R1', 'QM-UD-02|R2', 'QM-UD-02|R3' ] },
  { plant: '2002', type: 'E', set: 'SET-DL-02', text: '注射剂缺陷位置集', members: [
    'QM-DL-02|001', 'QM-DL-02|002', 'QM-DL-02|003', 'QM-DL-02|004' ] },

  { plant: '2003', type: '9', set: 'SET-DF-MIC', text: '微生物缺陷集', members: [
    'QM-DF-05|001', 'QM-DF-05|002', 'QM-DF-05|003', 'QM-DF-02|005' ] },
  { plant: '2003', type: '5', set: 'SET-CA-01', text: '偏差原因集', members: [
    'QM-CA-01|001', 'QM-CA-03|001', 'QM-CA-03|003', 'QM-CA-03|004' ] },
  { plant: '2003', type: '8', set: 'SET-AC-01', text: 'CAPA活动集', members: [
    'QM-AC-01|001', 'QM-AC-01|003', 'QM-AC-01|004', 'QM-AC-01|005' ] }
];

/* ---------- 展开为扁平行：一代码一条 ---------- */
const DC_CODES = (function () {
  const typeText = {};
  DC_CATALOG_TYPES.forEach(t => { typeText[t.code] = t.text; });

  const rows = [];
  DC_GROUPS.forEach(g => {
    g.codes.forEach(c => {
      rows.push({
        id: g.type + '|' + g.group + '|' + c[0],
        catalogType: g.type,
        catalogTypeText: typeText[g.type] || '',
        codeGroup: g.group,
        codeGroupText: g.text,
        code: c[0],
        codeText: c[1]
      });
    });
  });
  return rows;
})();

/* ---------- 页面对象 ---------- */
const DefectCode = {
  page: 1,
  pageSize: 100,
  filtered: [],

  /* ==================== 渲染 ==================== */

  render() {
    this.page = 1;
    this.filtered = [];
    return `
      <div style="display:flex;flex-direction:column;height:calc(100vh - 56px);width:100%;overflow:hidden;">
        <!-- 标题栏 -->
        <div style="background:linear-gradient(135deg,var(--primary),var(--primary-light));color:white;padding:16px 24px;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-shrink:0;flex-wrap:wrap;">
          <div>
            <div style="font-size:18px;font-weight:700;">目录类型管理</div>
            <div style="font-size:13px;opacity:0.85;">查询质量相关的目录与代码</div>
          </div>
        </div>

        <div id="dcFilterBar" style="flex-shrink:0;"></div>

        <style>
          #dcTableWrapper { scrollbar-width: thin; scrollbar-color: rgba(203,213,225,0.6) transparent; }
          #dcTableWrapper::-webkit-scrollbar { width: 6px; height: 0; }
          #dcTableWrapper::-webkit-scrollbar-thumb { background: rgba(203,213,225,0.6); border-radius: 3px; }
          #dcTableWrapper::-webkit-scrollbar-track { background: transparent; }
          /* 目录网格：全边框 + 层级分隔线，便于看清 目录类型 → 代码组 → 代码 的归属关系 */
          #dcTableWrapper .data-table { border-collapse: collapse; }
          #dcTableWrapper .data-table th,
          #dcTableWrapper .data-table td { border: 1px solid #e5e7eb; }
          #dcTableWrapper .data-table tr.dc-group-start td { border-top: 1px solid #cbd5e1; }
          #dcTableWrapper .data-table tr.dc-type-start td { border-top: 2px solid #94a3b8; }
          /* 列表字体统一黑色 */
          #dcTableWrapper .data-table th,
          #dcTableWrapper .data-table td { color: #000; }
          /* 目录类型多选下拉：按钮摘要 + 勾选面板 */
          #dcTypeBox { position: relative; }
          #dcTypeBox .dc-type-btn {
            display:flex;align-items:center;gap:6px;width:100%;min-width:200px;height:34px;
            padding:7px 12px;border:1px solid var(--border);border-radius:var(--radius-sm);
            background:#fff;font-size:13px;color:var(--text);cursor:pointer;text-align:left;
          }
          #dcTypeBox .dc-type-btn:hover { border-color:var(--primary); }
          #dcTypeBox .dc-type-sum { flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap; }
          #dcTypeBox .dc-type-sum.dc-type-empty { color:var(--text-muted); }
          #dcTypeBox .dc-type-caret { color:var(--text-muted);font-size:10px;flex-shrink:0; }
          #dcTypeBox .dc-type-panel {
            position:absolute;z-index:40;top:calc(100% + 4px);left:0;min-width:240px;
            max-height:300px;overflow:auto;padding:6px;background:#fff;
            border:1px solid var(--border);border-radius:var(--radius-sm);
            box-shadow:0 10px 26px rgba(15,23,42,0.14);
          }
          #dcTypeBox .dc-type-item { display:flex;align-items:center;gap:8px;padding:7px 8px;border-radius:6px;font-size:13px;font-weight:400;color:var(--text);cursor:pointer; }
          #dcTypeBox .dc-type-item:hover { background:#f1f5f9; }
          #dcTypeBox .dc-type-item input[type="checkbox"] { width:14px;height:14px;min-width:0;padding:0;margin:0;border-radius:3px;accent-color:var(--primary);flex-shrink:0; }
          #dcTypeBox .dc-type-code { margin-left:auto;font-size:11px;color:var(--text-muted);font-family:monospace; }
          #dcTypeBox .dc-type-ops { display:flex;align-items:center;gap:12px;margin-top:4px;padding:7px 8px 3px;border-top:1px solid var(--border);font-size:12px; }
          #dcTypeBox .dc-type-ops a { color:var(--primary);cursor:pointer; }
          #dcTypeBox .dc-type-ops a:hover { text-decoration:underline; }
        </style>
        <div class="table-wrapper" id="dcTableWrapper" style="flex:1;overflow:auto;width:100%;min-width:0;"></div>
        <div id="dcPagination" style="flex-shrink:0;"></div>
      </div>`;
  },

  init() {
    this.renderFilterBar();
    if (window.QueryVariant) {
      QueryVariant.mount('defect-code');
      QueryVariant.restore('defect-code');
      QueryVariant.bindRecent('defect-code');
    }
    this._syncTypeChecks();
    this.renderTable();
    this.renderPagination();
  },

  refresh() {
    this.page = 1;
    this.renderTable();
    this.renderPagination();
    toast('数据已刷新');
  },

  /* ==================== 筛选栏 ==================== */

  renderFilterBar() {
    const el = document.getElementById('dcFilterBar');
    if (!el) return;

    // 目录类型多选下拉：按钮摘要 + 勾选面板，隐藏字段作数据源供查询变式按 id 读写
    const allCodes = DC_CATALOG_TYPES.map(t => t.code).join(',');
    const typeItems = DC_CATALOG_TYPES
      .map(t => `<label class="dc-type-item"><input type="checkbox" value="${t.code}" checked onchange="DefectCode._syncTypeFilter()"><span>${t.text}</span><span class="dc-type-code">${t.code}</span></label>`)
      .join('');
    const groupOpts = DC_GROUPS
      .map(g => `<option value="${g.group}">${g.group} ${g.text}</option>`).join('');

    el.innerHTML = `
      <div class="filter-bar" style="flex-wrap:wrap;">
        <div class="filter-group" style="min-width:220px;">
          <label>目录类型</label>
          <div class="dc-type" id="dcTypeBox">
            <button type="button" class="dc-type-btn" onclick="DefectCode.toggleTypePanel(event)">
              <span class="dc-type-sum" id="dcTypeSum">全部（${DC_CATALOG_TYPES.length}）</span>
              <span class="dc-type-caret">▾</span>
            </button>
            <div class="dc-type-panel" id="dcTypePanel" style="display:none;">
              ${typeItems}
              <div class="dc-type-ops">
                <a onclick="DefectCode._toggleAllTypes(true)">全选</a>
                <a onclick="DefectCode._toggleAllTypes(false)">清空</a>
                <span style="margin-left:auto;color:var(--text-muted);" id="dcTypeCount">已选 ${DC_CATALOG_TYPES.length}</span>
              </div>
            </div>
          </div>
          <input type="hidden" id="dcCatalogType" value="${allCodes}">
        </div>
        <div class="filter-group"><label>代码组</label><select id="dcCodeGroup"><option value="">全部</option>${groupOpts}</select></div>
        ${FilterActions.render({ pageId: 'defect-code', scope: "DefectCode", onExport: "exportData" })}
      </div>`;
  },

  // 目录类型多选下拉：勾选框写入隐藏字段（逗号分隔），并刷新按钮摘要
  _syncTypeFilter() {
    const v = [];
    document.querySelectorAll('#dcTypePanel input[type="checkbox"]:checked').forEach(cb => v.push(cb.value));
    const e = document.getElementById('dcCatalogType');
    if (e) e.value = v.join(',');
    this._syncTypeSummary();
  },

  _toggleAllTypes(on) {
    document.querySelectorAll('#dcTypePanel input[type="checkbox"]').forEach(cb => { cb.checked = on; });
    this._syncTypeFilter();
  },

  // 按钮摘要：全选显示「全部（N）」；1~2 个列名称，更多则「首个 等 N 个」
  _syncTypeSummary() {
    const picked = DC_CATALOG_TYPES.filter(t => {
      const cb = document.querySelector('#dcTypePanel input[type="checkbox"][value="' + t.code + '"]');
      return cb && cb.checked;
    });
    const sum = document.getElementById('dcTypeSum');
    if (sum) {
      let text;
      if (picked.length === DC_CATALOG_TYPES.length) text = '全部（' + DC_CATALOG_TYPES.length + '）';
      else if (picked.length === 0) text = '请选择目录类型';
      else if (picked.length <= 2) text = picked.map(t => t.text).join('、');
      else text = picked[0].text + ' 等 ' + picked.length + ' 个';
      sum.textContent = text;
      sum.classList.toggle('dc-type-empty', picked.length === 0);
    }
    const cnt = document.getElementById('dcTypeCount');
    if (cnt) cnt.textContent = '已选 ' + picked.length;
  },

  // 展开/收起勾选面板
  toggleTypePanel(e) {
    if (e && e.stopPropagation) e.stopPropagation();
    const p = document.getElementById('dcTypePanel');
    if (!p) return;
    const willOpen = p.style.display === 'none';
    p.style.display = willOpen ? 'block' : 'none';
    if (willOpen) this._bindTypeOutside();
    else this._closeTypePanel();
  },

  _closeTypePanel() {
    const p = document.getElementById('dcTypePanel');
    if (p) p.style.display = 'none';
    if (this._typeOutside) {
      document.removeEventListener('click', this._typeOutside);
      this._typeOutside = null;
    }
  },

  // 点面板外任意处收起（延迟绑定，避免本次点击立刻触发关闭）
  _bindTypeOutside() {
    if (this._typeOutside) return;
    const self = this;
    this._typeOutside = function (ev) {
      const box = document.getElementById('dcTypeBox');
      if (box && box.contains && box.contains(ev.target)) return;
      self._closeTypePanel();
    };
    setTimeout(() => document.addEventListener('click', this._typeOutside), 0);
  },

  // 把隐藏字段的值反向同步到勾选框 + 按钮摘要。
  // 空值（含查询变式回填的空条件、历史遗留的空选择）一律回退为「全选质量相关目录类型」，
  // 保证用户一进入目录类型管理页就默认勾选全部质量相关目录类型。
  _syncTypeChecks() {
    let v = this._val('dcCatalogType');
    if (!v) {
      v = DC_CATALOG_TYPES.map(t => t.code).join(',');
      const e = document.getElementById('dcCatalogType');
      if (e) e.value = v;
    }
    const arr = v.split(',');
    document.querySelectorAll('#dcTypePanel input[type="checkbox"]').forEach(cb => {
      cb.checked = arr.indexOf(cb.value) !== -1;
    });
    this._syncTypeSummary();
  },

  _val(id) {
    const e = document.getElementById(id);
    return e ? String(e.value || '').trim() : '';
  },

  search() {
    this.page = 1;
    this.renderTable();
    this.renderPagination();
    if (window.QueryVariant) {
      QueryVariant.saveAuto('defect-code');
      QueryVariant.recordUsed('defect-code');
    }
  },

  resetFilter() {
    const all = DC_CATALOG_TYPES.map(t => t.code).join(',');
    const typeEl = document.getElementById('dcCatalogType'); if (typeEl) typeEl.value = all;
    const groupEl = document.getElementById('dcCodeGroup'); if (groupEl) groupEl.value = '';
    this._syncTypeChecks();
    this.search();
    if (window.QueryVariant) QueryVariant.resetSelection('defect-code');
  },

  /* ==================== 表格 ==================== */

  // 基础行：一代码一行
  // 排序：目录类型（SAP 定义顺序）→ 代码组 → 代码，保证相同值相邻，供合并单元格使用
  _baseRows() {
    const order = {};
    DC_CATALOG_TYPES.forEach((t, i) => { order[t.code] = i; });
    return DC_CODES
      .slice()
      .sort(function (a, b) {
        const oa = order[a.catalogType] == null ? 99 : order[a.catalogType];
        const ob = order[b.catalogType] == null ? 99 : order[b.catalogType];
        if (oa !== ob) return oa - ob;
        if (a.codeGroup !== b.codeGroup) return a.codeGroup < b.codeGroup ? -1 : 1;
        return a.code < b.code ? -1 : (a.code > b.code ? 1 : 0);
      });
  },

  renderTable() {
    const types = this._val('dcCatalogType').split(',').filter(Boolean);
    const group = this._val('dcCodeGroup');

    this.filtered = this._baseRows().filter(r => {
      if (types.length && types.indexOf(r.catalogType) === -1) return false;
      if (group && r.codeGroup !== group) return false;
      return true;
    });

    const pg = Pagination.slice(this.filtered, this.page, this.pageSize);
    this.page = pg.stat.page;
    const page = pg.rows;

    const el = document.getElementById('dcTableWrapper');
    if (!el) return;

    const head = `
      <tr>
        <th style="width:90px;">目录类型</th>
        <th style="width:140px;">目录类型描述</th>
        <th style="width:120px;">代码组</th>
        <th style="width:200px;">代码组描述</th>
        <th style="width:90px;">代码</th>
        <th>代码描述</th>
      </tr>`;

    const spans = this._mergeSpans(page);
    const body = page.length
      ? page.map((r, i) => this.renderRow(r, spans[i])).join('')
      : `<tr><td colspan="6" class="empty-cell">暂无符合条件的目录记录</td></tr>`;

    el.innerHTML = `<table class="data-table qm-list"><thead>${head}</thead><tbody>${body}</tbody></table>`;
  },

  // 当前页内计算合并跨度：目录类型 / 目录类型描述 / 代码组 / 代码组描述 四列
  // 返回每行的 {type, typeText, group, groupText}；为 0 表示该格被上方合并掉，不输出 td
  // 注：合并在当前页内进行，跨页不合并（分页表格的常规做法）
  _mergeSpans(rows) {
    const cols = [
      { k: 'type', get: function (r) { return r.catalogType; } },
      { k: 'typeText', get: function (r) { return r.catalogTypeText; } },
      { k: 'group', get: function (r) { return r.codeGroup; } },
      { k: 'groupText', get: function (r) { return r.codeGroupText; } }
    ];
    const spans = rows.map(function () { return {}; });
    cols.forEach(function (col) {
      let i = 0;
      while (i < rows.length) {
        let j = i + 1;
        while (j < rows.length && col.get(rows[j]) === col.get(rows[i])) j++;
        spans[i][col.k] = j - i;
        for (let m = i + 1; m < j; m++) spans[m][col.k] = 0;
        i = j;
      }
    });
    return spans;
  },

  renderRow(r, span) {
    span = span || {};
    const cell = function (n, html, style) {
      if (n === 0) return '';                       // 被上方合并，不渲染
      if (n == null) n = 1;
      const rs = n > 1 ? ` rowspan="${n}"` : '';
      return `<td${rs} style="${style || ''}vertical-align:middle;">${html}</td>`;
    };

    // 层级分隔：新目录类型 / 新代码组的起始行加粗分隔线
    const cls = (span.group > 0 ? ' dc-group-start' : '') + (span.type > 0 ? ' dc-type-start' : '');

    return `<tr class="${cls.trim()}">
      ${cell(span.type, esc(r.catalogType), 'font-family:monospace;font-size:12px;font-weight:600;')}
      ${cell(span.typeText, esc(r.catalogTypeText), '')}
      ${cell(span.group, esc(r.codeGroup), 'font-family:monospace;font-size:12px;font-weight:600;')}
      ${cell(span.groupText, esc(r.codeGroupText), '')}
      <td style="font-family:monospace;font-size:12px;font-weight:600;">${esc(r.code)}</td>
      <td>${esc(r.codeText)}</td>
    </tr>`;
  },

  renderPagination() {
    if (!document.getElementById('dcPagination')) return;
    Pagination.render('dcPagination', 'DefectCode',
      Pagination.stat(this.filtered.length, this.page, this.pageSize),
      { total: this.filtered.length, unit: '行', sizes: [20, 50, 100], sizeSuffix: '条/页' });
  },

  totalRows() { return this.filtered.length; },
  prevPage() { Pagination.go(this, -1); this.renderPagination(); },
  nextPage() { Pagination.go(this, 1); this.renderPagination(); },
  changePageSize(v) { Pagination.setSize(this, v); this.renderPagination(); },

  /* ==================== 导出（只读：仅导出当前查询结果） ==================== */

  exportData() {
    if (!this.filtered || this.filtered.length === 0) return toast('无数据可导出');
    const head = ['目录类型', '目录类型描述', '代码组', '代码组描述', '代码', '代码描述'];
    const lines = [head.join(',')];
    this.filtered.forEach(r => {
      const cells = [r.catalogType, r.catalogTypeText, r.codeGroup, r.codeGroupText,
        r.code, r.codeText];
      lines.push(cells.map(v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"').join(','));
    });
    const csv = '\uFEFF' + lines.join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = '目录类型管理_' + new Date().toISOString().substring(0, 10) + '.csv';
    a.click();
    URL.revokeObjectURL(url);
    toast('导出成功（共 ' + this.filtered.length + ' 行）');
  }
};

/* ===== 查询变式注册（通用模块 V3/js/core/query-variant.js）===== */
if (window.QueryVariant) {
  QueryVariant.register({
    pageId: 'defect-code',
    fields: ['dcCatalogType', 'dcCodeGroup'],
    textFields: [],
    labels: {
      dcCatalogType: '目录类型', dcCodeGroup: '代码组'
    },
    onRestore: function () { DefectCode._syncTypeChecks(); },
    onApply: function () { DefectCode.search(); }
  });
}
