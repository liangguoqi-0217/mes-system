/**
 * 质量通知单（QualityNotification）— 质量管理 → 质量检验 → 质量通知单（简版）
 *
 * 2026-12-04 决策：一处三用——
 * 1. 结果异常记录载体（OOS/OOT 不做专门调查流程，通知单仅作记录，不阻断使用决策）；
 * 2. 留样异常升级（留样观察发现异常时从留样记录页创建，必要时再建检验批复检）；
 * 3. 稳定性研究抬头关联（记录研究编号与阶段结论；到点取样仍由 MES 排程生成 89 型批）。
 *
 * 简版范围：列表 + 创建 + 关联来源 + 处理记录 + 结案；不做 SAP QM 通知单 8 种类别全集。
 */
const QualityNotification = {
  page: 1, pageSize: 10, filtered: [],

  plantOptions: QmStore.plantOptions,

  render() {
    this.page = 1;
    return `
      <div style="display:flex;flex-direction:column;height:calc(100vh - 56px);width:100%;overflow:hidden;">
        <div style="background:linear-gradient(135deg,var(--primary),var(--primary-light));color:white;padding:16px 24px;display:flex;align-items:center;justify-content:space-between;flex-shrink:0;">
          <div>
            <div style="font-size:18px;font-weight:700;">质量通知单</div>
            <div style="font-size:13px;opacity:0.8;">OOS/OOT 调查 · 留样异常升级 · 稳定性研究抬头 —— 质量异常的统一载体</div>
          </div>
          <button class="btn btn-sm" style="background:#fff;color:var(--primary);border:1px solid #fff;font-weight:600;"
            onclick="QualityNotification.openCreate()">+ 创建通知单</button>
        </div>
        <div id="qnFilterBar" style="flex-shrink:0;"></div>
        <div class="table-wrapper" id="qnTableWrapper" style="flex:1;overflow:auto;width:100%;min-width:0;"></div>
        <div id="qnPagination" style="flex-shrink:0;"></div>
      </div>`;
  },

  init() {
    this.renderFilterBar();
    if (window.QueryVariant) {
      QueryVariant.mount('quality-notification');
      QueryVariant.restore('quality-notification');
      QueryVariant.bindRecent('quality-notification');
    }
    this.search();
  },

  _val(id) {
    const e = document.getElementById(id);
    return e ? String(e.value || '').trim() : '';
  },

  search() { this.page = 1; this.renderTable(); this.renderPagination(); },

  renderFilterBar() {
    const el = document.getElementById('qnFilterBar');
    if (!el) return;
    const typeOpts = Object.entries(QmStore.notifyTypeMeta).map(([k, m]) => `<option value="${k}">${m.label}</option>`).join('');
    const statusOpts = Object.entries(QmStore.notifyStatusMeta).map(([k, m]) => `<option value="${k}">${m.label}</option>`).join('');
    el.innerHTML = `<div class="filter-bar">
      <div class="filter-group"><label>类型</label><select id="qnFType"><option value="">全部</option>${typeOpts}</select></div>
      <div class="filter-group"><label>状态</label><select id="qnFStatus"><option value="">全部</option>${statusOpts}</select></div>
      <div class="filter-group"><label>关键字</label><input type="text" id="qnFKeyword" placeholder="通知单号 / 标题 / 来源单号"></div>
      ${FilterActions.render({ pageId: 'quality-notification', scope: 'QualityNotification', onExport: 'exportData' })}
    </div>`;
  },

  filteredData() {
    const type = this._val('qnFType');
    const status = this._val('qnFStatus');
    const kw = this._val('qnFKeyword').toLowerCase();
    return QmStore.getNotifications().filter(n => {
      if (type && n.type !== type) return false;
      if (status && n.status !== status) return false;
      if (kw && (n.id + ' ' + n.title + ' ' + (n.sourceNo || '')).toLowerCase().indexOf(kw) === -1) return false;
      return true;
    });
  },

  renderTable() {
    const el = document.getElementById('qnTableWrapper');
    if (!el) return;
    this.filtered = this.filteredData();
    const start = (this.page - 1) * this.pageSize;
    const page = this.filtered.slice(start, start + this.pageSize);

    el.innerHTML = `<table class="data-table qm-list" style="min-width:1200px;">
      <thead><tr>
        <th style="width:130px;">通知单号</th>
        <th style="width:110px;">类型</th>
        <th style="width:280px;">标题</th>
        <th style="width:170px;">来源对象</th>
        <th style="width:70px;">优先级</th>
        <th style="width:80px;">状态</th>
        <th style="width:90px;">创建人</th>
        <th style="width:140px;">创建时间</th>
        <th style="width:70px;">操作</th>
      </tr></thead>
      <tbody>${page.length ? page.map(n => this.renderRow(n)).join('')
        : '<tr><td colspan="9" class="empty-cell">暂无符合条件的质量通知单</td></tr>'}</tbody>
    </table>`;
  },

  renderRow(n) {
    const tm = QmStore.notifyTypeMeta[n.type] || {};
    const sm = QmStore.notifyStatusMeta[n.status] || {};
    const src = (QmStore.sourceTypeOptions.find(s => s.code === n.sourceType) || {}).label || '—';
    const prCls = n.priority === '高' ? 'badge-red' : (n.priority === '低' ? 'badge-gray' : 'badge-yellow');
    return `<tr>
      <td style="font-family:monospace;font-size:12px;font-weight:600;color:#2563eb;">${esc(n.id)}</td>
      <td><span class="badge ${tm.cls || 'badge-gray'} badge-sm">${esc(tm.label || n.type)}</span></td>
      <td style="font-size:13px;">${esc(n.title)}</td>
      <td style="font-size:12px;">${esc(src)}${n.sourceNo ? ' · <span style="font-family:monospace;">' + esc(n.sourceNo) + '</span>' : ''}</td>
      <td><span class="badge ${prCls} badge-sm">${esc(n.priority)}</span></td>
      <td><span class="badge ${sm.cls || 'badge-gray'} badge-sm">${esc(sm.label || n.status)}</span></td>
      <td style="font-size:12px;">${esc(n.createdBy)}</td>
      <td style="font-size:12px;">${esc(n.createTime)}</td>
      <td><div class="table-actions">
        <button class="btn btn-blue btn-sm" onclick="QualityNotification.openDetail('${n.id}')">查看</button>
      </div></td>
    </tr>`;
  },

  renderPagination() {
    const total = this.filtered.length;
    const totalPages = Math.ceil(total / this.pageSize) || 1;
    const el = document.getElementById('qnPagination');
    if (!el) return;
    el.innerHTML = `<div class="list-toolbar">
      <div class="list-info"><span class="list-count">共 ${total} 条</span></div>
      <div class="pagination">
        <button class="pagination-btn" ${this.page <= 1 ? 'disabled' : ''} onclick="QualityNotification.prevPage()">‹</button>
        <span class="pagination-info">第 ${this.page} / ${totalPages} 页</span>
        <button class="pagination-btn" ${this.page >= totalPages ? 'disabled' : ''} onclick="QualityNotification.nextPage()">›</button>
      </div>
    </div>`;
  },
  prevPage() { if (this.page > 1) { this.page--; this.renderTable(); this.renderPagination(); } },
  nextPage() { if (this.page < Math.ceil(this.filtered.length / this.pageSize)) { this.page++; this.renderTable(); this.renderPagination(); } },

  // ==================== 创建 ====================
  openCreate(preset) {
    preset = preset || {};
    const typeOpts = Object.entries(QmStore.notifyTypeMeta).map(([k, m]) =>
      `<option value="${k}" ${preset.type === k ? 'selected' : ''}>${m.label}</option>`).join('');
    const srcOpts = QmStore.sourceTypeOptions.map(s =>
      `<option value="${s.code}" ${preset.sourceType === s.code ? 'selected' : ''}>${s.label}</option>`).join('');
    const plantOpts = this.plantOptions.map(p =>
      `<option value="${p.code}" ${preset.plant === p.code ? 'selected' : ''}>${p.code} ${p.name}</option>`).join('');

    showModal('创建质量通知单', `
      <div style="padding:4px 0;">
        <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:14px 20px;">
          <div class="form-group"><label>通知单类型 <span class="req">*</span></label><select id="qnType">${typeOpts}</select></div>
          <div class="form-group"><label>工厂 <span class="req">*</span></label><select id="qnPlant">${plantOpts}</select></div>
          <div class="form-group full"><label>标题 <span class="req">*</span></label>
            <input type="text" id="qnTitle" value="${esc(preset.title || '')}" placeholder="一句话概括质量异常或调查事项"></div>
          <div class="form-group"><label>来源对象</label><select id="qnSrcType" onchange="QualityNotification._onSrcChange()">${srcOpts}</select></div>
          <div class="form-group"><label>来源单号</label>
            <input type="text" id="qnSrcNo" value="${esc(preset.sourceNo || '')}" placeholder="如检验批号 / 留样编号 / 研究编号"></div>
          <div class="form-group"><label>优先级</label><select id="qnPriority">
            <option>高</option><option selected>中</option><option>低</option></select></div>
        </div>
        <div class="form-group" style="margin-top:4px;">
          <label>问题描述 <span class="req">*</span></label>
          <textarea id="qnDesc" rows="3" style="width:100%;" placeholder="异常现象、发现途径、初步影响评估…">${esc(preset.desc || '')}</textarea>
        </div>
      </div>`, [
      { text: '取消', cls: 'btn-secondary', action: closeModal },
      { text: '创建', cls: 'btn-primary', action: () => QualityNotification.save() }
    ], 'modal-md');
  },

  _onSrcChange() { /* 保留：来源单号可按类型联想（原型从简） */ },

  save() {
    const v = id => (document.getElementById(id) || {}).value?.trim() || '';
    const type = v('qnType'), title = v('qnTitle'), desc = v('qnDesc');
    if (!type) return toast('请选择通知单类型');
    if (!title) return toast('请填写标题');
    if (!desc) return toast('请填写问题描述');
    QmStore.addNotification({
      type, title, desc,
      plant: v('qnPlant'), sourceType: v('qnSrcType'), sourceNo: v('qnSrcNo'), priority: v('qnPriority')
    });
    closeModal();
    this.search();
    toast('质量通知单已创建（MES 自建对象，暂不回写 SAP）');
  },

  // ==================== 查看 / 处理 / 结案（同一弹窗，按状态出按钮） ====================
  openDetail(id) {
    const n = QmStore.getNotifications().find(x => x.id === id);
    if (!n) return;
    const tm = QmStore.notifyTypeMeta[n.type] || {};
    const sm = QmStore.notifyStatusMeta[n.status] || {};
    const src = (QmStore.sourceTypeOptions.find(s => s.code === n.sourceType) || {}).label || '—';
    const plant = this.plantOptions.find(p => p.code === n.plant);
    const prCls = n.priority === '高' ? 'badge-red' : (n.priority === '低' ? 'badge-gray' : 'badge-yellow');

    const actionsHtml = (n.actions || []).map(a => `
      <div style="display:flex;gap:12px;padding:10px 0;border-bottom:1px dashed var(--border);">
        <div style="flex-shrink:0;width:140px;font-size:12px;color:var(--text-muted);font-family:monospace;">${esc(a.time)}</div>
        <div style="flex-shrink:0;width:60px;font-size:12px;font-weight:600;">${esc(a.by)}</div>
        <div style="font-size:13px;">${esc(a.text)}</div>
      </div>`).join('') || '<div style="color:var(--text-muted);font-size:13px;">暂无处理记录</div>';

    const closedHtml = n.status === 'closed' ? `
      <div style="margin-top:10px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:10px 14px;font-size:13px;">
        <b>结案说明：</b>${esc(n.closeDesc || '—')}（${esc(n.closedBy)} · ${esc(n.closedTime)}）
      </div>` : '';

    const body = `
      <div style="padding:4px 0;">
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px 24px;padding:14px 16px;background:#f8fafc;border:1px solid #eef1f4;border-radius:8px;margin-bottom:16px;">
          <div><div style="font-size:12px;color:var(--text-secondary);">通知单号</div><div style="font-family:monospace;font-weight:600;">${esc(n.id)}</div></div>
          <div><div style="font-size:12px;color:var(--text-secondary);">类型</div><div><span class="badge ${tm.cls || 'badge-gray'}">${esc(tm.label || n.type)}</span></div></div>
          <div><div style="font-size:12px;color:var(--text-secondary);">状态</div><div><span class="badge ${sm.cls || 'badge-gray'}">${esc(sm.label || n.status)}</span></div></div>
          <div><div style="font-size:12px;color:var(--text-secondary);">优先级</div><div><span class="badge ${prCls}">${esc(n.priority)}</span></div></div>
          <div><div style="font-size:12px;color:var(--text-secondary);">工厂</div><div style="font-size:13px;">${esc(n.plant)} ${esc(plant ? plant.name : '')}</div></div>
          <div><div style="font-size:12px;color:var(--text-secondary);">来源对象</div><div style="font-size:13px;">${esc(src)}${n.sourceNo ? ' · <span style="font-family:monospace;">' + esc(n.sourceNo) + '</span>' : ''}</div></div>
          <div><div style="font-size:12px;color:var(--text-secondary);">创建人</div><div style="font-size:13px;">${esc(n.createdBy)}</div></div>
          <div><div style="font-size:12px;color:var(--text-secondary);">创建时间</div><div style="font-size:12px;font-family:monospace;">${esc(n.createTime)}</div></div>
        </div>

        <div style="margin-bottom:16px;">
          <div style="font-size:13px;font-weight:700;padding-left:10px;border-left:3px solid var(--primary);margin-bottom:8px;">问题描述</div>
          <div style="font-size:13px;line-height:1.8;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:10px 14px;">${esc(n.desc)}</div>
        </div>

        <div style="margin-bottom:16px;">
          <div style="font-size:13px;font-weight:700;padding-left:10px;border-left:3px solid var(--primary);margin-bottom:4px;">处理过程</div>
          ${actionsHtml}
          ${n.status !== 'closed' ? `
          <div style="display:flex;gap:10px;margin-top:10px;">
            <input type="text" id="qnActionText" placeholder="追加处理记录：调查步骤 / 结论 / 措施…" style="flex:1;">
            <button class="btn btn-secondary btn-sm" onclick="QualityNotification.addAction('${n.id}')">追加记录</button>
          </div>` : ''}
          ${closedHtml}
        </div>
      </div>`;

    const buttons = [];
    if (n.status === 'open') {
      buttons.push({ text: '开始处理', cls: 'btn-primary', action: () => {
        QmStore.updateNotification(id, { status: 'proc' });
        QmStore.addAction(id, '开始处理（状态：待处理 → 处理中）');
        closeModal(); QualityNotification.openDetail(id); QualityNotification.search();
      } });
    }
    if (n.status === 'proc') {
      buttons.push({ text: '结案', cls: 'btn-primary', action: () => QualityNotification.openClose(id) });
    }
    buttons.push({ text: '关闭', cls: 'btn-secondary', action: closeModal });

    showModal(`质量通知单 · ${esc(n.id)}`, body, buttons, 'modal-lg');
  },

  addAction(id) {
    const el = document.getElementById('qnActionText');
    const text = el ? el.value.trim() : '';
    if (!text) return toast('请填写处理记录内容');
    QmStore.addAction(id, text);
    this.openDetail(id);
    this.renderTable();
    toast('处理记录已追加');
  },

  openClose(id) {
    showModal('结案确认', `
      <div style="padding:4px 0;">
        <div class="form-group">
          <label>结案说明 <span class="req">*</span></label>
          <textarea id="qnCloseDesc" rows="3" style="width:100%;" placeholder="调查结论、已采取措施、预防措施…"></textarea>
        </div>
        <div style="font-size:12px;color:var(--text-muted);background:#f8fafc;border:1px solid #eef1f4;border-radius:8px;padding:8px 12px;">
          通知单为 MES 内部记录（2026-12-04 决策：不做 OOS/OOT 调查流程、不阻断使用决策、不回写 SAP），结案后留档备查。
        </div>
      </div>`, [
      { text: '取消', cls: 'btn-secondary', action: () => { closeModal(); QualityNotification.openDetail(id); } },
      { text: '确认结案', cls: 'btn-primary', action: () => {
        const el = document.getElementById('qnCloseDesc');
        const desc = el ? el.value.trim() : '';
        if (!desc) return toast('请填写结案说明');
        QmStore.addAction(id, '结案：' + desc);
        QmStore.updateNotification(id, {
          status: 'closed', closeDesc: desc,
          closedBy: (window.currentUser && window.currentUser.name) || '当前用户',
          closedTime: new Date().toISOString().replace('T', ' ').slice(0, 19)
        });
        closeModal();
        this.search();
        toast('通知单已结案');
      } }
    ], 'modal-md');
  },

  // ==================== 导出 ====================
  exportData() {
    const head = ['通知单号', '类型', '标题', '来源类型', '来源单号', '优先级', '状态', '创建人', '创建时间'];
    const lines = this.filteredData().map(n => [
      n.id, (QmStore.notifyTypeMeta[n.type] || {}).label || n.type, n.title,
      (QmStore.sourceTypeOptions.find(s => s.code === n.sourceType) || {}).label || '',
      n.sourceNo || '', n.priority,
      (QmStore.notifyStatusMeta[n.status] || {}).label || n.status,
      n.createdBy, n.createTime
    ]);
    if (!lines.length) return toast('无数据可导出');
    const csv = '\uFEFF' + [head.join(',')].concat(lines.map(row => row.map(c => {
      const t = String(c == null ? '' : c);
      return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""' ) + '"' : t;
    }).join(','))).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = '质量通知单_' + new Date().toISOString().slice(0, 10) + '.csv';
    a.click();
    URL.revokeObjectURL(a.href);
    toast('已导出 ' + lines.length + ' 条');
  }
};

// 查询变式注册
if (window.QueryVariant) {
  QueryVariant.register({
    pageId: 'quality-notification',
    fields: ['qnFType', 'qnFStatus', 'qnFKeyword'],
    textFields: ['qnFKeyword'],
    labels: { qnFType: '类型', qnFStatus: '状态', qnFKeyword: '关键字' },
    onApply: function () { QualityNotification.search(); }
  });
}
