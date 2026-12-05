/**
 * 留样记录与观察（RetentionRecord）— 质量管理 → 留样管理 → 留样记录与观察
 *
 * 2026-12-04 决策（留样最小闭环，部分修正 2026-11-16「样品管理整体不立项」）：
 * - 不恢复位置树/五态样品台账，只做留样这一小块的合规记录；
 * - 数据来源：检验批取样 311 过账成功后由 QmStore.createFromSampling 自动生成（一批一条）；
 * - 观察：GMP 2010 版 225 条——成品留样每年至少目检一次，按留样规则频次汇总为观察任务；
 *   2026-12-04 起「留样记录」与「观察任务」合并为同一张表，观察信息内联在行内，不再切换视图；
 *   批量填「正常」，异常的逐条描述并升级质量通知单（必要时再建检验批复检）；
 * - 销毁：到期在同一条记录上走申请→确认销毁（551 过账，原型 mock）。
 */
const RetentionRecord = {
  page: 1, pageSize: 10, filtered: [],

  plantOptions: QmStore.plantOptions,

  render() {
    this.page = 1;
    return `
      <style>
        /* 留样记录表随视口自动收缩列宽与行距，无需手动缩放浏览器 */
        .rr-table { width: 100%; min-width: 0; }
        .rr-table th { padding: 9px 10px; font-size: 11px; letter-spacing: 0; }
        .rr-table td { padding: 9px 10px; font-size: 12px; }
        .rr-table .table-actions { flex-wrap: nowrap; }
        @media (max-width: 1680px) {
          .rr-table th { padding: 7px 8px; font-size: 10px; }
          .rr-table td { padding: 7px 8px; font-size: 11px; }
          .rr-table .table-actions .btn { padding: 3px 7px; font-size: 10px; }
        }
        @media (max-width: 1380px) {
          .rr-table th { padding: 6px 6px; font-size: 10px; }
          .rr-table td { padding: 6px 6px; font-size: 10px; }
          .rr-table .table-actions .btn { padding: 2px 5px; font-size: 10px; }
        }
      </style>
      <div style="display:flex;flex-direction:column;height:calc(100vh - 56px);width:100%;overflow:hidden;">
        <div style="background:linear-gradient(135deg,var(--primary),var(--primary-light));color:white;padding:16px 24px;flex-shrink:0;">
          <div style="font-size:18px;font-weight:700;">留样记录与观察</div>
          <div style="font-size:13px;opacity:0.8;">检验批 311 过账自动生成 · 按规则频次观察 · 异常升级质量通知单 · 到期销毁（GMP 225 条）</div>
        </div>
        <div id="rrFilterBar" style="flex-shrink:0;"></div>
        <div id="rrStatsBar" style="flex-shrink:0;"></div>
        <div class="table-wrapper" id="rrTableWrapper" style="flex:1;overflow:auto;width:100%;min-width:0;"></div>
        <div id="rrPagination" style="flex-shrink:0;"></div>
      </div>`;
  },

  init() {
    this.renderFilterBar();
    if (window.QueryVariant) {
      QueryVariant.mount('retention-record');
      QueryVariant.restore('retention-record');
      QueryVariant.bindRecent('retention-record');
    }
    this._syncStatusChecks();
    this.renderTable();
    this.renderPagination();
  },

  _val(id) {
    const e = document.getElementById(id);
    return e ? String(e.value || '').trim() : '';
  },

  search() {
    if (!this._val('rrFPlant')) return toast('工厂为必填项，请先选择工厂');
    this.page = 1; this.renderTable(); this.renderPagination();
  },

  defaultPlant() { return this.plantOptions.length ? this.plantOptions[0].code : ''; },

  // 状态多选：勾选框写入隐藏字段，查询变式按 id 读写隐藏字段即可
  _syncStatusFilter() {
    const v = [];
    if ((document.getElementById('rrStInStore') || {}).checked) v.push('inStore');
    if ((document.getElementById('rrStDestroyed') || {}).checked) v.push('destroyed');
    const e = document.getElementById('rrFStatus');
    if (e) e.value = v.join(',');
  },

  // 查询变式恢复后，把隐藏字段的值反向同步到勾选框
  _syncStatusChecks() {
    const v = this._val('rrFStatus');
    const arr = v ? v.split(',') : [];
    const a = document.getElementById('rrStInStore'); if (a) a.checked = arr.indexOf('inStore') !== -1;
    const b = document.getElementById('rrStDestroyed'); if (b) b.checked = arr.indexOf('destroyed') !== -1;
  },

  renderFilterBar() {
    const el = document.getElementById('rrFilterBar');
    if (!el) return;
    const def = this.defaultPlant();
    const plantOpts = this.plantOptions.map(p => `<option value="${p.code}"${p.code === def ? ' selected' : ''}>${p.code} ${p.name}</option>`).join('');
    el.innerHTML = `<div class="filter-bar">
      <div class="filter-group"><label>工厂 <span class="req">*</span></label><select id="rrFPlant"><option value="">请选择</option>${plantOpts}</select></div>
      <div class="filter-group"><label>物料编码</label><input type="text" id="rrFMaterial" placeholder="多个用逗号分隔，可手工录入"></div>
      <div class="filter-group"><label>SAP批次</label><input type="text" id="rrFBatch" placeholder="批次号"></div>
      <div class="filter-group"><label>到期日</label><div style="display:flex;gap:4px;align-items:center;"><input type="date" id="rrExpiryFrom"><span style="color:var(--text-muted);">~</span><input type="date" id="rrExpiryTo"></div></div>
      <div class="filter-group"><label>下次观察</label><div style="display:flex;gap:4px;align-items:center;"><input type="date" id="rrObserveFrom"><span style="color:var(--text-muted);">~</span><input type="date" id="rrObserveTo"></div></div>
      <div class="filter-group"><label>状态</label><div style="display:flex;gap:10px;height:32px;align-items:center;">
        <label style="display:flex;align-items:center;gap:4px;font-weight:400;white-space:nowrap;"><input type="checkbox" id="rrStInStore" checked onchange="RetentionRecord._syncStatusFilter()">在库</label>
        <label style="display:flex;align-items:center;gap:4px;font-weight:400;white-space:nowrap;"><input type="checkbox" id="rrStDestroyed" checked onchange="RetentionRecord._syncStatusFilter()">已销毁</label>
        <input type="hidden" id="rrFStatus" value="inStore,destroyed">
      </div></div>
      ${FilterActions.render({ pageId: 'retention-record', scope: 'RetentionRecord', onExport: 'exportData' })}
    </div>`;
  },

  filteredData() {
    const plant = this._val('rrFPlant');
    if (!plant) return [];
    const materials = this._val('rrFMaterial').split(/[,，\s]+/).filter(Boolean).map(s => s.toLowerCase());
    const batch = this._val('rrFBatch').toLowerCase();
    const status = this._val('rrFStatus').split(',').filter(Boolean);
    const expFrom = this._val('rrExpiryFrom'), expTo = this._val('rrExpiryTo');
    const obsFrom = this._val('rrObserveFrom'), obsTo = this._val('rrObserveTo');
    return QmStore.getRetentionRecords().filter(r => {
      if (r.plant !== plant) return false;
      if (materials.length && !materials.some(m => String(r.materialCode || '').toLowerCase().indexOf(m) !== -1)) return false;
      if (batch && String(r.sapBatch || '').toLowerCase().indexOf(batch) === -1) return false;
      if (status.length && status.indexOf(r.status) === -1) return false;
      if (expFrom && (!r.expiryDate || r.expiryDate < expFrom)) return false;
      if (expTo && (!r.expiryDate || r.expiryDate > expTo)) return false;
      if (obsFrom && (!r.nextObserveDate || r.nextObserveDate < obsFrom)) return false;
      if (obsTo && (!r.nextObserveDate || r.nextObserveDate > obsTo)) return false;
      return true;
    });
  },

  // 统计条用全量口径，提示本月应观察 / 已逾期数量，并提供批量填写正常入口
  renderStats() {
    const el = document.getElementById('rrStatsBar');
    if (!el) return;
    const all = QmStore.getRetentionRecords();
    const eom = new Date(); eom.setMonth(eom.getMonth() + 1); eom.setDate(0);
    const eomS = eom.toISOString().slice(0, 10);
    const today = new Date().toISOString().slice(0, 10);
    const inStore = all.filter(r => r.status === 'inStore');
    const due = inStore.filter(r => r.nextObserveDate && r.nextObserveDate <= eomS);
    const overdue = inStore.filter(r => r.nextObserveDate && r.nextObserveDate < today);
    el.innerHTML = `<div style="display:flex;align-items:center;flex-wrap:wrap;gap:12px 20px;padding:8px 24px;background:#f8fafc;border-bottom:1px solid var(--border);font-size:12px;color:var(--text-secondary);">
      <span>在库 <b style="color:#1E3A5F;font-size:14px;">${inStore.length}</b></span>
      <span>本月应观察 <b style="color:#1E3A5F;font-size:14px;">${due.length}</b></span>
      <span>已逾期 <b style="color:#b45309;font-size:14px;">${overdue.length}</b></span>
      <span style="flex:1;"></span>
      <button class="btn btn-sm" onclick="RetentionRecord.batchObserveNormal()" title="仅对筛选结果中本月内到期的在库留样生效">全部填写正常</button>
    </div>`;
  },

  renderTable() {
    const el = document.getElementById('rrTableWrapper');
    if (!el) return;
    this.filtered = this.filteredData();
    const start = (this.page - 1) * this.pageSize;
    const page = this.filtered.slice(start, start + this.pageSize);
    el.innerHTML = `<table class="data-table rr-table">
      <thead><tr>
        <th style="width:7.5%;">留样编号</th>
        <th style="width:5.5%;">工厂</th>
        <th style="width:7.5%;">物料编码</th>
        <th style="width:8.8%;">物料名称</th>
        <th style="width:8.2%;">SAP批次</th>
        <th style="width:5.5%;">留样量</th>
        <th style="width:9.4%;">移入库存地点（留样库位）</th>
        <th style="width:6.3%;">留样日期</th>
        <th style="width:6.3%;">到期日</th>
        <th style="width:8.8%;">下次观察</th>
        <th style="width:5.5%;">观察进度</th>
        <th style="width:4.4%;">状态</th>
        <th style="width:16.3%;">操作</th>
      </tr></thead>
      <tbody>${page.length ? page.map(r => this._renderRow(r)).join('')
        : '<tr><td colspan="13" class="empty-cell">暂无符合条件的留样记录（检验批取样 311 过账后自动生成）</td></tr>'}</tbody>
    </table>`;
    this.renderStats();
  },

  _renderRow(r) {
    const plant = this.plantOptions.find(p => p.code === r.plant);
    const sm = QmStore.retentionStatusMeta[r.status] || {};
    const inStore = r.status === 'inStore';
    const eom = new Date(); eom.setMonth(eom.getMonth() + 1); eom.setDate(0);
    const eomS = eom.toISOString().slice(0, 10);
    const today = new Date().toISOString().slice(0, 10);
    const overdue = inStore && r.nextObserveDate && r.nextObserveDate < today;
    const due = inStore && r.nextObserveDate && r.nextObserveDate <= eomS;
    const next = inStore && r.nextObserveDate
      ? esc(r.nextObserveDate) + (overdue ? ' <span class="badge badge-red badge-sm">已逾期</span>' : due ? ' <span class="badge badge-sm" style="background:#eef2f7;color:#1E3A5F;">待观察</span>' : '')
      : '—';
    return `<tr>
      <td style="font-family:monospace;font-size:12px;font-weight:600;color:#2563eb;">${esc(r.id)}</td>
      <td style="font-size:12px;">${esc(r.plant)} ${esc(plant ? plant.name : '')}</td>
      <td style="font-family:monospace;font-size:12px;">${esc(r.materialCode)}</td>
      <td style="font-size:13px;">${esc(r.materialName)}</td>
      <td style="font-family:monospace;font-size:12px;color:var(--text-secondary);">${esc(r.sapBatch || '—')}</td>
      <td style="font-size:12px;">${esc(r.retainQty)} ${esc(r.unit)}</td>
      <td style="font-size:12px;">${esc(r.location)}</td>
      <td style="font-size:12px;">${esc(r.sampleDate)}</td>
      <td style="font-size:12px;">${esc(r.expiryDate)}</td>
      <td style="font-size:12px;">${next}</td>
      <td style="font-size:12px;">${r.observedTimes} / ${r.observeTimes} 次</td>
      <td><span class="badge ${sm.cls || 'badge-gray'} badge-sm">${esc(sm.label || r.status)}</span></td>
      <td><div class="table-actions">
        <button class="btn btn-blue btn-sm" onclick="RetentionRecord.openObserve('${r.id}')">观察</button>
        <button class="btn btn-sm" onclick="RetentionRecord.quickNormal('${r.id}')">填写正常</button>
        <button class="btn btn-sm" style="background:#f59e0b;color:#fff;" onclick="RetentionRecord.openDestroy('${r.id}')" title="销毁过账 551">销毁</button>
        <button class="btn btn-blue btn-sm" onclick="RetentionRecord.openView('${r.id}')">查看</button>
      </div></td>
    </tr>`;
  },

  renderPagination() {
    const total = this.filtered.length;
    const totalPages = Math.ceil(total / this.pageSize) || 1;
    const el = document.getElementById('rrPagination');
    if (!el) return;
    el.innerHTML = `<div class="list-toolbar">
      <div class="list-info"><span class="list-count">共 ${total} 条</span></div>
      <div class="pagination">
        <button class="pagination-btn" ${this.page <= 1 ? 'disabled' : ''} onclick="RetentionRecord.prevPage()">‹</button>
        <span class="pagination-info">第 ${this.page} / ${totalPages} 页</span>
        <button class="pagination-btn" ${this.page >= totalPages ? 'disabled' : ''} onclick="RetentionRecord.nextPage()">›</button>
      </div>
    </div>`;
  },
  prevPage() {
    if (this.page > 1) this.page--;
    this.renderTable(); this.renderPagination();
  },
  nextPage() {
    const tp = Math.ceil(this.filtered.length / this.pageSize) || 1;
    if (this.page < tp) this.page++;
    this.renderTable(); this.renderPagination();
  },

  // ==================== 观察 ====================
  // 销毁后按钮保留，写入操作统一在此拦截并给出明确话术
  assertInStore(r, action) {
    if (r && r.status === 'inStore') return true;
    toast('该留样已销毁（551 凭证 ' + ((r && r.destroyDoc) || '—') + '），不支持' + action + '操作');
    return false;
  },

  openObserve(id) {
    const r = QmStore.getRetentionRecords().find(x => x.id === id);
    if (!r || !this.assertInStore(r, '观察')) return;
    showModal(`留样观察 · ${r.id}`, `
      <div style="padding:4px 0;">
        <div style="background:#f8fafc;border:1px solid #eef1f4;border-radius:8px;padding:10px 14px;margin-bottom:14px;font-size:13px;">
          ${esc(r.materialCode)} ${esc(r.materialName)} · SAP 批次 ${esc(r.sapBatch || '—')} · 留样量 ${esc(r.retainQty)} ${esc(r.unit)}<br>
          <span style="font-size:12px;color:var(--text-muted);">观察频次 ${esc(r.observeFreq)} · 第 ${r.observedTimes + 1} / ${r.observeTimes} 次 · 到期日 ${esc(r.expiryDate)}</span>
        </div>
        <div class="form-group">
          <label>观察结论 <span class="req">*</span></label>
          <select id="rrObsResult" onchange="RetentionRecord._onObsResultChange()">
            <option value="normal">正常（外观、包装完整性无异样）</option>
            <option value="abnormal">异常（需要描述并升级）</option>
          </select>
        </div>
        <div class="form-group" id="rrObsDescWrap" style="display:none;">
          <label>异常描述 <span class="req">*</span></label>
          <textarea id="rrObsDesc" rows="3" style="width:100%;" placeholder="异常现象：变色 / 吸潮 / 破损 / 澄清度变化…（保存后将创建「留样异常」质量通知单）"></textarea>
        </div>
        <div class="form-group">
          <label>观察人备注</label>
          <input type="text" id="rrObsRemark" placeholder="可选">
        </div>
      </div>`, [
      { text: '取消', cls: 'btn-secondary', action: closeModal },
      { text: '保存观察结果', cls: 'btn-primary', action: () => RetentionRecord.saveObserve(id) }
    ], 'modal-md');
  },

  _onObsResultChange() {
    const v = (document.getElementById('rrObsResult') || {}).value;
    const wrap = document.getElementById('rrObsDescWrap');
    if (wrap) wrap.style.display = v === 'abnormal' ? '' : 'none';
  },

  saveObserve(id) {
    const r = QmStore.getRetentionRecords().find(x => x.id === id);
    if (!r || !this.assertInStore(r, '观察')) return;
    const result = (document.getElementById('rrObsResult') || {}).value || 'normal';
    const desc = ((document.getElementById('rrObsDesc') || {}).value || '').trim();
    const remark = ((document.getElementById('rrObsRemark') || {}).value || '').trim();

    if (result === 'abnormal' && !desc) return toast('异常观察必须填写异常描述');

    let notificationId = '';
    if (result === 'abnormal') {
      const n = QmStore.addNotification({
        type: 'sample',
        title: '留样观察异常 — ' + r.materialName + '（' + r.id + '）',
        plant: r.plant, sourceType: 'RS', sourceNo: r.id, priority: '高',
        desc: '观察结论：异常。\n' + desc + (remark ? '\n备注：' + remark : '') + '\n后续：必要时新建检验批复检；留样实物隔离存放。'
      });
      notificationId = n.id;
    }

    const freqM = { '每 12 个月': 12, '每 6 个月': 6, '每 3 个月': 3 }[r.observeFreq] || 12;
    const next = new Date(); next.setMonth(next.getMonth() + freqM);
    const logs = Array.isArray(r.observeLogs) ? r.observeLogs.slice() : [];
    logs.push({
      time: new Date().toISOString().replace('T', ' ').slice(0, 19),
      by: (window.currentUser && window.currentUser.name) || '当前用户',
      result, desc: result === 'abnormal' ? desc : '', remark, notificationId
    });
    QmStore.updateRetentionRecord(id, {
      observedTimes: r.observedTimes + 1,
      nextObserveDate: next.toISOString().slice(0, 10),
      observeLogs: logs
    });

    closeModal();
    this.renderTable(); this.renderPagination();
    toast(notificationId
      ? '观察已记录（异常）· 已自动创建留样异常通知单 ' + notificationId
      : '观察已记录（正常）· 下次观察 ' + (r.observedTimes + 1 >= r.observeTimes ? '已完成全部次数' : '按频次顺延'));
  },

  // 批量填写正常：仅处理筛选结果中本月内到期的在库留样
  batchObserveNormal() {
    const endOfMonth = new Date(); endOfMonth.setMonth(endOfMonth.getMonth() + 1); endOfMonth.setDate(0);
    const eom = endOfMonth.toISOString().slice(0, 10);
    const list = this.filteredData().filter(r => r.status === 'inStore' && r.nextObserveDate && r.nextObserveDate <= eom);
    if (!list.length) return toast('本月内无到期观察任务');
    const next = new Date(); next.setMonth(next.getMonth() + 12);
    const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
    const by = (window.currentUser && window.currentUser.name) || '当前用户';
    list.forEach(r => {
      const logs = Array.isArray(r.observeLogs) ? r.observeLogs.slice() : [];
      logs.push({ time: now, by, result: 'normal', desc: '', remark: '批量填写正常', notificationId: '' });
      QmStore.updateRetentionRecord(r.id, {
        observedTimes: r.observedTimes + 1, nextObserveDate: next.toISOString().slice(0, 10), observeLogs: logs
      });
    });
    this.renderTable(); this.renderPagination();
    toast('已批量填写「正常」' + list.length + ' 条（异常情况请逐条录入观察）');
  },
  quickNormal(id) {
    const r = QmStore.getRetentionRecords().find(x => x.id === id);
    if (!r || !this.assertInStore(r, '填写正常')) return;
    const freqM = { '每 12 个月': 12, '每 6 个月': 6, '每 3 个月': 3 }[r.observeFreq] || 12;
    const next = new Date(); next.setMonth(next.getMonth() + freqM);
    const logs = Array.isArray(r.observeLogs) ? r.observeLogs.slice() : [];
    logs.push({
      time: new Date().toISOString().replace('T', ' ').slice(0, 19),
      by: (window.currentUser && window.currentUser.name) || '当前用户',
      result: 'normal', desc: '', remark: '快捷填写正常', notificationId: ''
    });
    QmStore.updateRetentionRecord(id, {
      observedTimes: r.observedTimes + 1, nextObserveDate: next.toISOString().slice(0, 10), observeLogs: logs
    });
    this.renderTable(); this.renderPagination();
    toast('已填写正常 · ' + r.id);
  },

  // ==================== 销毁（551 过账，原型 mock） ====================
  openDestroy(id) {
    const r = QmStore.getRetentionRecords().find(x => x.id === id);
    if (!r || !this.assertInStore(r, '销毁')) return;
    const today = new Date().toISOString().slice(0, 10);
    showModal(`留样销毁 · ${r.id}`, `
      <div style="padding:4px 0;">
        <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:10px 14px;margin-bottom:14px;font-size:13px;">
          ${esc(r.materialCode)} ${esc(r.materialName)} · 留样量 ${esc(r.retainQty)} ${esc(r.unit)} · 到期日 ${esc(r.expiryDate)}<br>
          <span style="font-size:12px;color:#b45309;">销毁将执行 551 过账（留样出账），销毁前确认观察次数是否已完成、QA 是否批准。</span>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:0 20px;">
          <div class="form-group">
            <label>库存地点（留样库位）</label>
            <input type="text" id="rrDestroyLoc" value="${esc(r.location)}" disabled style="background:#f1f5f9;color:#64748b;cursor:not-allowed;">
          </div>
          <div class="form-group">
            <label>销毁数量 <span class="req">*</span></label>
            <input type="number" id="rrDestroyQty" value="${esc(r.retainQty)}" min="0.001" step="any">
          </div>
          <div class="form-group">
            <label>过账日期 <span class="req">*</span></label>
            <input type="date" id="rrDestroyPostDate" value="${today}">
          </div>
        </div>
        <div class="form-group">
          <label>销毁原因 <span class="req">*</span></label>
          <textarea id="rrDestroyDesc" rows="3" style="width:100%;" placeholder="如：已超过保存期限（有效期后 1 年），观察次数已完成，QA 批准销毁"></textarea>
        </div>
      </div>`, [
      { text: '取消', cls: 'btn-secondary', action: closeModal },
      { text: '确认销毁', cls: 'btn-primary', action: () => RetentionRecord.saveDestroy(id) }
    ], 'modal-lg');
  },

  saveDestroy(id) {
    const r = QmStore.getRetentionRecords().find(x => x.id === id);
    if (!r || !this.assertInStore(r, '销毁')) return;
    const qty = String((document.getElementById('rrDestroyQty') || {}).value || '').trim();
    const postDate = this._val('rrDestroyPostDate');
    const desc = ((document.getElementById('rrDestroyDesc') || {}).value || '').trim();
    if (!qty || Number(qty) <= 0) return toast('请填写销毁数量（需大于 0）');
    if (!postDate) return toast('请选择过账日期');
    if (!desc) return toast('请填写销毁原因');
    const doc = '4900301' + String(Date.now()).slice(-6);
    QmStore.updateRetentionRecord(id, {
      status: 'destroyed', destroyDesc: desc, destroyQty: Number(qty), postDate,
      destroyDoc: doc, destroyTime: new Date().toISOString().replace('T', ' ').slice(0, 19)
    });
    closeModal();
    this.renderTable(); this.renderPagination();
    toast('留样已销毁 · 551 凭证 ' + doc + '（SAP 过账回执：成功）');
  },

  // ==================== 查看（只读详情） ====================
  openView(id) {
    const r = QmStore.getRetentionRecords().find(x => x.id === id);
    if (!r) return;
    const sm = QmStore.retentionStatusMeta[r.status] || {};
    const plant = this.plantOptions.find(p => p.code === r.plant);
    const kv = (k, v) => `<div><div style="font-size:12px;color:var(--text-secondary);margin-bottom:2px;">${k}</div><div style="font-size:13px;font-weight:500;">${v}</div></div>`;
    const snap = r.ruleSnapshot || {};
    const origin = snap.origin || {};
    const actual = snap.actual || {};
    const snapRows = [
      ['保存条件', 'storageCondition'], ['保存期限规则', 'keepRule'],
      ['观察频次', 'observeFreq'], ['观察次数', 'observeTimes'], ['留样量', 'retainQty']
    ].map(([label, key]) => {
      const o = origin[key], a = actual[key];
      const os = o == null ? '—' : String(o) + (key === 'retainQty' ? ' ' + (r.unit || '') : '');
      const as = a == null ? '—' : String(a) + (key === 'retainQty' ? ' ' + (r.unit || '') : '');
      return `<tr>
        <td style="padding:5px 8px;border-bottom:1px solid #eef1f4;">${label}</td>
        <td style="padding:5px 8px;border-bottom:1px solid #eef1f4;color:var(--text-secondary);">${esc(os)}</td>
        <td style="padding:5px 8px;border-bottom:1px solid #eef1f4;font-weight:500;${os !== as ? 'color:#1E3A5F;' : ''}">${esc(as)}</td>
      </tr>`;
    }).join('');
    const logs = Array.isArray(r.observeLogs) ? r.observeLogs : [];
    const logRows = logs.length ? logs.map((l, i) => {
      const corr = l.correctedAt
        ? `<div style="font-size:11px;color:#b45309;margin-top:3px;">更正于 ${esc(l.correctedAt)}${l.correctedBy ? ' · ' + esc(l.correctedBy) : ''}：${esc(l.correctedDesc || '')}${l.correctedRemark ? ' / ' + esc(l.correctedRemark) : ''}${l.correctedReason ? '（' + esc(l.correctedReason) + '）' : ''}</div>`
        : '';
      return `<tr>
        <td style="padding:6px 8px;border-bottom:1px solid #eef1f4;">${i + 1}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #eef1f4;font-size:11px;white-space:nowrap;">${esc(l.time || '—')}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #eef1f4;"><span class="badge ${l.result === 'abnormal' ? 'badge-red' : 'badge-green'} badge-sm">${l.result === 'abnormal' ? '异常' : '正常'}</span></td>
        <td style="padding:6px 8px;border-bottom:1px solid #eef1f4;">${esc(l.desc || '—')}${corr}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #eef1f4;">${esc(l.remark || '—')}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #eef1f4;font-size:11px;font-family:monospace;">${l.notificationId ? esc(l.notificationId) : '—'}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #eef1f4;"><button class="btn btn-sm" onclick="RetentionRecord.openCorrectObserve('${r.id}', ${i})">更正</button></td>
      </tr>`;
    }).join('') : '<tr><td colspan="7" class="empty-cell">暂无观察记录（录入观察后在此留痕）</td></tr>';
    const body = `
      <div style="padding:4px 0;">
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px 24px;padding:12px 16px;background:#f8fafc;border:1px solid #eef1f4;border-radius:8px;margin-bottom:14px;">
          ${kv('留样编号', '<span style="font-family:monospace;font-weight:600;">' + esc(r.id) + '</span>')}
          ${kv('状态', '<span class="badge ' + (sm.cls || 'badge-gray') + '">' + esc(sm.label || r.status) + '</span>')}
          ${kv('物料', esc(r.materialCode) + ' ' + esc(r.materialName))}
          ${kv('SAP 批次', '<span style="font-family:monospace;">' + esc(r.sapBatch || '—') + '</span>')}
        </div>
        <div style="display:flex;gap:6px;border-bottom:1px solid var(--border);margin-bottom:14px;">
          <button class="form-tab active" onclick="RetentionRecord._viewTab(this,'rrViewBase')">基本信息</button>
          <button class="form-tab" onclick="RetentionRecord._viewTab(this,'rrViewObserve')">观察记录</button>
          <button class="form-tab" onclick="RetentionRecord._viewTab(this,'rrViewRule')">规则与销毁</button>
        </div>
        <div id="rrViewBase" class="rr-view-pane">
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px 24px;padding:14px 16px;background:#f8fafc;border:1px solid #eef1f4;border-radius:8px;">
            ${kv('工厂', esc(r.plant) + ' ' + esc(plant ? plant.name : ''))}
            ${kv('来源检验批', '<span style="font-family:monospace;">' + esc(r.batchNo || '—') + '</span>')}
            ${kv('留样量', esc(r.retainQty) + ' ' + esc(r.unit))}
            ${kv('311 凭证', '<span style="font-family:monospace;">' + esc(r.doc311 || '—') + '</span>')}
            ${kv('移出库存地点（311 发出）', esc(r.sourceLocation || '—'))}
            ${kv('移入库存地点（留样库位）', esc(r.location))}
            ${kv('保存条件', esc(r.storageCondition || '—'))}
            ${kv('保存期限规则', esc(r.keepRule || '—'))}
            ${kv('留样日期', esc(r.sampleDate))}
            ${kv('到期日', esc(r.expiryDate))}
          </div>
        </div>
        <div id="rrViewObserve" class="rr-view-pane" style="display:none;">
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px 24px;padding:14px 16px;background:#f8fafc;border:1px solid #eef1f4;border-radius:8px;margin-bottom:12px;">
            ${kv('观察频次', esc(r.observeFreq))}
            ${kv('观察进度', r.observedTimes + ' / ' + r.observeTimes + ' 次')}
            ${kv('下次观察日', esc(r.nextObserveDate))}
            ${kv('观察记录数', logs.length + ' 条')}
          </div>
          <table style="width:100%;font-size:12px;border-collapse:collapse;border:1px solid #eef1f4;">
            <thead><tr style="background:#f8fafc;color:var(--text-secondary);">
              <th style="padding:7px 8px;text-align:left;">#</th>
              <th style="padding:7px 8px;text-align:left;">观察时间</th>
              <th style="padding:7px 8px;text-align:left;">结论</th>
              <th style="padding:7px 8px;text-align:left;">异常描述 / 更正</th>
              <th style="padding:7px 8px;text-align:left;">备注</th>
              <th style="padding:7px 8px;text-align:left;">关联通知单</th>
              <th style="padding:7px 8px;text-align:left;">操作</th>
            </tr></thead>
            <tbody>${logRows}</tbody>
          </table>
          <div style="font-size:12px;color:var(--text-muted);margin-top:8px;">
            观察记录只追加、不删除；填错可点「更正」修改描述与备注，原值与更正痕迹同时保留（GMP 数据完整性）。
          </div>
        </div>
        <div id="rrViewRule" class="rr-view-pane" style="display:none;">
          <div style="background:#fff;border:1px solid #eef1f4;border-radius:8px;margin-bottom:14px;overflow:hidden;">
            <div style="padding:8px 14px;background:#f8fafc;font-size:13px;font-weight:600;border-bottom:1px solid #eef1f4;">留样规则快照（311 过账时锁定）</div>
            <table style="width:100%;font-size:12px;border-collapse:collapse;">
              <thead><tr style="color:var(--text-secondary);">
                <th style="padding:6px 8px;text-align:left;">项目</th>
                <th style="padding:6px 8px;text-align:left;">规则原值</th>
                <th style="padding:6px 8px;text-align:left;">本次实际值</th>
              </tr></thead>
              <tbody>${snapRows}</tbody>
            </table>
          </div>
          ${r.status === 'destroyed' ? `
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px 24px;padding:14px 16px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;margin-bottom:12px;">
            ${kv('销毁时间', esc(r.destroyTime || '—'))}
            ${kv('551 凭证', '<span style="font-family:monospace;">' + esc(r.destroyDoc || '—') + '</span>')}
            ${kv('销毁数量', esc(r.destroyQty != null ? r.destroyQty : r.retainQty) + ' ' + esc(r.unit))}
            ${kv('过账日期', esc(r.postDate || '—'))}
          </div>` : ''}
          ${r.destroyDesc ? `<div style="background:#f8fafc;border:1px solid #eef1f4;border-radius:8px;padding:10px 14px;font-size:13px;margin-bottom:12px;"><b>销毁原因：</b>${esc(r.destroyDesc)}</div>` : ''}
          <div style="font-size:12px;color:var(--text-muted);">
            基础信息由检验批取样 311 过账自动生成并锁定，不可修改；仅可录入观察与到期销毁。异常观察自动升级质量通知单。
          </div>
        </div>
      </div>`;
    const buttons = [];
    buttons.push({ text: '录入观察', cls: 'btn-primary', action: () => { closeModal(); this.openObserve(id); } });
    buttons.push({ text: '关闭', cls: 'btn-secondary', action: closeModal });
    showModal(`留样记录 · ${esc(r.id)}`, body, buttons, 'modal-xl');
  },

  _viewTab(btn, paneId) {
    const box = btn.parentElement;
    box.querySelectorAll('.form-tab').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const wrap = box.parentElement;
    wrap.querySelectorAll('.rr-view-pane').forEach(p => p.style.display = 'none');
    const pane = document.getElementById(paneId);
    if (pane) pane.style.display = '';
  },

  openCorrectObserve(id, idx) {
    const r = QmStore.getRetentionRecords().find(x => x.id === id);
    if (!r) return;
    const logs = Array.isArray(r.observeLogs) ? r.observeLogs : [];
    const l = logs[idx];
    if (!l) return;
    showModal(`更正观察记录 · ${r.id} 第 ${idx + 1} 次`, `
      <div style="padding:4px 0;">
        <div style="background:#f8fafc;border:1px solid #eef1f4;border-radius:8px;padding:10px 14px;margin-bottom:12px;font-size:13px;">
          原记录：${esc(l.time || '—')} · ${l.result === 'abnormal' ? '异常' : '正常'}<br>
          原描述：${esc(l.desc || '—')}<br>
          原备注：${esc(l.remark || '—')}
        </div>
        <div style="font-size:12px;color:var(--text-secondary);margin-bottom:12px;">
          按 GMP 数据完整性要求，原记录保留不可删除，更正内容留痕显示；观察结论与次数不在此修改。
        </div>
        <div class="form-group"><label>更正后的异常描述</label><textarea id="rrCorrDesc" rows="3" style="width:100%;" placeholder="留空表示不修改">${esc(l.correctedDesc || l.desc || '')}</textarea></div>
        <div class="form-group"><label>更正后的备注</label><input type="text" id="rrCorrRemark" value="${esc(l.correctedRemark || l.remark || '')}" placeholder="留空表示不修改"></div>
        <div class="form-group"><label>更正原因 <span class="req">*</span></label><input type="text" id="rrCorrReason" placeholder="如：原描述笔误，样品批号录入错误"></div>
      </div>`, [
      { text: '取消', cls: 'btn-secondary', action: closeModal },
      { text: '保存更正', cls: 'btn-primary', action: () => RetentionRecord.saveCorrectObserve(id, idx) }
    ], 'modal-lg');
  },

  saveCorrectObserve(id, idx) {
    const r = QmStore.getRetentionRecords().find(x => x.id === id);
    if (!r) return;
    const logs = Array.isArray(r.observeLogs) ? r.observeLogs.slice() : [];
    const l = logs[idx];
    if (!l) return;
    const desc = this._val('rrCorrDesc');
    const remark = this._val('rrCorrRemark');
    const reason = this._val('rrCorrReason');
    if (!reason) return toast('请填写更正原因');
    const at = new Date().toISOString().replace('T', ' ').slice(0, 19);
    logs[idx] = Object.assign({}, l, {
      correctedDesc: desc, correctedRemark: remark, correctedReason: reason,
      correctedAt: at, correctedBy: (window.currentUser && window.currentUser.name) || '当前用户'
    });
    QmStore.updateRetentionRecord(id, { observeLogs: logs });
    if (l.notificationId) {
      const n = QmStore.getNotifications().find(x => x.id === l.notificationId);
      if (n) QmStore.updateNotification(l.notificationId, {
        desc: (n.desc || '') + '\n【观察记录更正 ' + at + '】' + (desc || '描述未改') + (remark ? '；备注：' + remark : '')
      });
    }
    closeModal();
    this.renderTable(); this.renderPagination();
    this.openView(id);
    toast('观察记录已更正并留痕');
  },

  // ==================== 导出 ====================
  exportData() {
    const head = ['留样编号', '工厂', '物料编码', '物料名称', 'SAP批次', '留样量', '单位', '移出库存地点', '移入库存地点（留样库位）', '保存条件', '保存期限规则', '留样日期', '到期日', '下次观察', '观察进度', '状态'];
    const lines = this.filteredData().map(r => [
      r.id, r.plant, r.materialCode, r.materialName, r.sapBatch, r.retainQty, r.unit,
      r.sourceLocation || '', r.location, r.storageCondition || '', r.keepRule || '',
      r.sampleDate, r.expiryDate, r.nextObserveDate,
      r.observedTimes + '/' + r.observeTimes,
      (QmStore.retentionStatusMeta[r.status] || {}).label || r.status
    ]);
    if (!lines.length) return toast('无数据可导出');
    const csv = '\uFEFF' + [head.join(',')].concat(lines.map(row => row.map(c => {
      const t = String(c == null ? '' : c);
      return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
    }).join(','))).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = '留样记录_' + new Date().toISOString().slice(0, 10) + '.csv';
    a.click();
    URL.revokeObjectURL(a.href);
    toast('已导出 ' + lines.length + ' 条');
  }
};

// 查询变式注册
if (window.QueryVariant) {
  QueryVariant.register({
    pageId: 'retention-record',
    fields: ['rrFPlant', 'rrFMaterial', 'rrFBatch', 'rrExpiryFrom', 'rrExpiryTo', 'rrObserveFrom', 'rrObserveTo', 'rrFStatus'],
    textFields: ['rrFMaterial', 'rrFBatch'],
    labels: {
      rrFPlant: '工厂', rrFMaterial: '物料编码', rrFBatch: 'SAP批次',
      rrExpiryFrom: '到期日起', rrExpiryTo: '到期日止',
      rrObserveFrom: '下次观察起', rrObserveTo: '下次观察止', rrFStatus: '状态'
    },
    onApply: function () { RetentionRecord.search(); }
  });
}
