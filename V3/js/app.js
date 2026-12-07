// ===== Common App Utilities =====
// 用户身份管理
(function() {
  var params = new URLSearchParams(window.location.search);
  var userId = params.get('user');
  if (!userId) {
    // 尝试从 localStorage 读取上次登录用户
    var saved = localStorage.getItem('pm_v2_current_user');
    if (saved) {
      try { userId = JSON.parse(saved).id; } catch(e) {}
    }
  }
  window.currentUserId = userId || 'admin';
  window.currentUserRole = 'admin'; // 'admin' for full access, 'viewer' for read-only
})();
function esc(s) { return String(s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m])); }
// 轻提示体系：info（确认/一般）/ success（成功）/ block（阻断），不阻塞操作
function toast(msg, type) {
  type = ['success', 'block', 'info'].indexOf(type) >= 0 ? type : 'info';
  var host = document.getElementById('appToastHost');
  if (!host) {
    host = document.createElement('div');
    host.id = 'appToastHost';
    host.className = 'app-toast-host';
    document.body.appendChild(host);
  }
  var el = document.createElement('div');
  el.className = 'app-toast app-toast-' + type;
  var icon = type === 'success' ? '✓' : (type === 'block' ? '!' : 'i');
  el.innerHTML = '<span class="app-toast-icon">' + icon + '</span>' +
    '<span class="app-toast-text">' + esc(msg) + '</span>' +
    '<button class="app-toast-close" title="关闭">×</button>';
  el.querySelector('.app-toast-close').addEventListener('click', function () { el.remove(); });
  host.appendChild(el);
  requestAnimationFrame(function () { el.classList.add('show'); });
  setTimeout(function () {
    el.classList.remove('show');
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 220);
  }, type === 'block' ? 4200 : 2800);
}
toast.info = function (msg) { toast(msg, 'info'); };
toast.success = function (msg) { toast(msg, 'success'); };
toast.block = function (msg) { toast(msg, 'block'); };

// 轻量悬停提示：任何带 data-tip 的元素（含 SVG 节点）自动显示 .ui-tooltip
(function () {
  var tip = null, active = null;
  function ensure() {
    if (!tip) { tip = document.createElement('div'); tip.className = 'ui-tooltip'; document.body.appendChild(tip); }
    return tip;
  }
  function place(e) {
    var t = ensure(), w = t.offsetWidth || 200, h = t.offsetHeight || 40;
    var x = e.clientX + 14, y = e.clientY + 14;
    if (x + w > window.innerWidth - 8) x = e.clientX - w - 14;
    if (y + h > window.innerHeight - 8) y = e.clientY - h - 14;
    t.style.left = Math.max(8, x) + 'px';
    t.style.top = Math.max(8, y) + 'px';
  }
  document.addEventListener('mouseover', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-tip]') : null;
    if (!el || el === active) return;
    active = el;
    var t = ensure();
    t.textContent = el.getAttribute('data-tip') || '';
    t.style.display = 'block';
    t.classList.remove('above'); t.classList.add('below');
    place(e);
    requestAnimationFrame(function () { t.classList.add('show'); });
  });
  document.addEventListener('mousemove', function (e) { if (active) place(e); });
  document.addEventListener('mouseout', function (e) {
    if (!active) return;
    if (e.relatedTarget && active.contains && active.contains(e.relatedTarget)) return;
    active = null;
    if (!tip) return;
    tip.classList.remove('show');
    setTimeout(function () { if (!active) tip.style.display = 'none'; }, 160);
  });
})();

// 列偏好：宽表默认收起次要列，用户可在筛选栏「列设置」中调整（设置存本机）
window.ColumnPrefs = {
  pages: {},
  register: function (pageId, cfg) {
    this.pages[pageId] = cfg;
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem('qm_colprefs_' + pageId) || 'null'); } catch (e) {}
    cfg.hidden = Array.isArray(saved) ? saved : (cfg.defaultHidden || []).slice();
    this.rebuild();
  },
  rebuild: function () {
    var self = this, css = '';
    Object.keys(this.pages).forEach(function (pid) {
      var cfg = self.pages[pid];
      (cfg.hidden || []).forEach(function (key) {
        var col = cfg.cols.filter(function (c) { return c.key === key; })[0];
        if (!col || col.locked) return;
        css += '#' + cfg.wrapper + ' th:nth-child(' + col.i + '),#' + cfg.wrapper +
          ' td:nth-child(' + col.i + '){display:none;}\n';
      });
    });
    var st = document.getElementById('qmColPrefsStyle');
    if (!st) { st = document.createElement('style'); st.id = 'qmColPrefsStyle'; document.head.appendChild(st); }
    st.textContent = css;
  },
  open: function (pageId) {
    var self = this, cfg = this.pages[pageId];
    if (!cfg) return toast('该页面暂无列设置');
    var html = '<div style="display:grid;grid-template-columns:repeat(2,1fr);gap:10px 16px;padding:4px 0;">' +
      cfg.cols.map(function (c) {
        var checked = (cfg.hidden || []).indexOf(c.key) < 0;
        return '<label style="display:flex;align-items:center;gap:8px;font-size:13px;' + (c.locked ? 'opacity:.6;' : '') + '">' +
          '<input type="checkbox" data-col="' + c.key + '"' + (checked ? ' checked' : '') +
          (c.locked ? ' disabled' : '') + '>' + esc(c.label) + '</label>';
      }).join('') + '</div>' +
      '<div style="margin-top:12px;color:var(--text-muted);font-size:12px;">默认收起次要列；「操作」列不可隐藏。设置保存在本机浏览器。</div>';
    showModal('列设置 · ' + cfg.name, html, [
      { text: '取消', cls: 'btn-secondary', action: closeModal },
      { text: '恢复默认', cls: 'btn-secondary', action: function () {
        cfg.hidden = (cfg.defaultHidden || []).slice();
        self._save(pageId); self.rebuild(); closeModal(); toast('已恢复默认列设置', 'success');
      } },
      { text: '应用', cls: 'btn-primary', action: function () {
        var boxes = document.querySelectorAll('#modalBackdrop input[data-col]'), hidden = [];
        Array.prototype.forEach.call(boxes, function (b) {
          var c = cfg.cols.filter(function (x) { return x.key === b.dataset.col; })[0];
          if (c && !c.locked && !b.checked) hidden.push(c.key);
        });
        cfg.hidden = hidden;
        self._save(pageId); self.rebuild(); closeModal(); toast('列设置已应用', 'success');
      } }
    ], 'modal-md');
  },
  _save: function (pageId) {
    try { localStorage.setItem('qm_colprefs_' + pageId, JSON.stringify(this.pages[pageId].hidden || [])); } catch (e) {}
  }
};

function getStatusBadge(status) {
  const m = { running:'运行中',standby:'待机',fault:'故障',maintenance:'维修中',stopped:'停用',scrapped:'报废' };
  const c = { running:'badge-green',standby:'badge-blue',fault:'badge-red',maintenance:'badge-yellow',stopped:'badge-gray',scrapped:'badge-gray' };
  return `<span class="badge ${c[status]||'badge-gray'}">${m[status]||status}</span>`;
}
function getSyncBadge(s) {
  const m = { synced:'已同步',pending:'待同步',failed:'同步失败' };
  const c = { synced:'badge-green',pending:'badge-yellow',failed:'badge-red' };
  return `<span class="badge ${c[s]||'badge-gray'}">${m[s]||s}</span>`;
}
function getFLStatusBadge(s) {
  const m = { active:'正常启用',disabled:'临时停用',invalid:'永久作废' };
  const c = { active:'badge-green',disabled:'badge-yellow',invalid:'badge-red' };
  return `<span class="badge ${c[s]||'badge-gray'}">${m[s]||s}</span>`;
}
function getFLTypeText(t) {
  const m = { plant:'厂区',workshop:'车间',production_line:'产线',workstation:'工位',auxiliary:'辅助区' };
  return m[t] || t;
}

// Modal
// 2026-12-04 修复：原实现用 action.toString() 把函数序列化进 onclick 字符串，
// 闭包捕获的局部变量（batchId 等）在点击时会丢失导致 ReferenceError。
// 现改为渲染后用 addEventListener 直接绑定函数引用；同时点弹窗外部不再关闭，
// 防止录入结果时误触背景丢失数据（只能通过右上角 × 或底部按钮关闭）。
let _modalActions = [];
function showModal(title, bodyHtml, footerBtns, cls) {
  const backdrop = document.getElementById('modalBackdrop');
  const btns = footerBtns || [{ text:'关闭',cls:'btn-secondary',action:closeModal }];
  _modalActions = btns.map(b => b.action);
  backdrop.innerHTML = `<div class="modal ${cls||''}" onclick="event.stopPropagation()">
    <div class="modal-header"><h2 class="modal-title">${title}</h2><button class="modal-close" onclick="closeModal()">×</button></div>
    <div class="modal-body">${bodyHtml}</div>
    <div class="modal-footer">${btns.map((b,i) => `<button class="btn ${b.cls||'btn-secondary'}" data-modal-btn="${i}">${b.text}</button>`).join('')}</div>
  </div>`;
  backdrop.querySelectorAll('[data-modal-btn]').forEach(el => {
    const fn = _modalActions[Number(el.dataset.modalBtn)];
    if (typeof fn === 'function') el.addEventListener('click', fn);
  });
  backdrop.classList.remove('hidden');
}
function closeModal() {
  document.getElementById('modalBackdrop').classList.add('hidden');
}

// Side Panel
function openSidePanel(title, subtitle, bodyHtml) {
  document.getElementById('sidePanelBackdrop').classList.add('show');
  const panel = document.getElementById('sidePanel');
  panel.innerHTML = `
    <div class="side-panel-header">
      <div><div class="modal-title">${title}</div><div style="font-size:12px;color:var(--text-secondary);">${subtitle||''}</div></div>
      <button class="modal-close" onclick="closeSidePanel()">×</button>
    </div>
    <div class="side-panel-body">${bodyHtml}</div>
    <div class="side-panel-footer"><button class="btn btn-secondary" onclick="closeSidePanel()">关闭</button></div>`;
  panel.classList.add('show');
}
function closeSidePanel() {
  document.getElementById('sidePanel').classList.remove('show');
  document.getElementById('sidePanelBackdrop').classList.remove('show');
}
