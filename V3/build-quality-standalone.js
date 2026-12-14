// 临时构建脚本：把质量模块打包为单文件 HTML（用后即删）
const fs = require('fs');
const path = require('path');

const root = __dirname;
const read = p => fs.readFileSync(path.join(root, p), 'utf8');

// 旧版单文件如存在则跳过覆盖（v2 已定为保留版本）
const oldFile = path.join(root, '质量模块原型-单文件.html');
const v1File = path.join(root, '质量模块原型-单文件-v1旧版.html');
if (fs.existsSync(v1File) && !fs.existsSync(oldFile)) fs.renameSync(v1File, oldFile);

const include = new Set([
  'js/data.js',
  'js/app.js',
  'js/core/persistence.js',
  'js/core/query-variant.js',
  'js/core/print.js',
  'js/core/filter-actions.js',
  'js/core/pagination.js',
  'js/core/sample-locations.js',
  'js/core/sap-mock.js',
  'js/core/qm-store.js',
  'js/core/icons.js',
  'js/pages/inspection-char.js',
  'js/pages/inspection-method.js',
  'js/pages/sampling-procedure.js',
  'js/pages/inspection-plan.js',
  'js/pages/inspection-batch.js',
  'js/pages/stability-annual.js',
  'js/pages/stability-plan.js',
  'js/pages/stability-data.js',
  'js/pages/retention-rule.js',
  'js/pages/defect-code.js',
  'js/pages/quality-notification.js',
  'js/pages/retention-record.js',
  'js/main.js',
]);

let html = read('main.html');

// 1) 内联 CSS
html = html.replace(
  /<link rel="stylesheet" href="css\/common.css">/,
  () => '<style>\n' + read('css/common.css') + '\n</style>'
);

// 2) 内联/裁剪 script 标签
html = html.replace(/<script src="([^"]+)"(?:\?[^"]*)?><\/script>/g, (m, src) => {
  if (!include.has(src)) return '<!-- skipped: ' + src + ' -->';
  let code = read(src);
  if (src === 'js/main.js') {
    // 只保留质量管理菜单
    code += `\n;(function(){ App.menu = App.menu.filter(m => m.id === 'quality-management'); })();\n`;
    // pageMap 定义时直接引用所有页面对象，未打包的页面需先注入空壳
    var stubs = ['MaterialMaster','BatchChar','MaterialDocList','OrderReadiness','MaterialDocReversal',
      'EquipmentMaster','FunctionalLocation','WorkCenter','EquipmentBOM','MeasurementRecord',
      'SparePartsStock','SpPurchase','SpIssue','SpReturn','SpReceipt','SpReservationPost','SpStockPost',
      'MaintPreventive','MaintenanceNotificationV3','MaintenanceWorkOrderV3','FaultCodeKnowledge',
      'MaintenanceReports','MaintenanceTasklist','MiniProgram','CostObject','ScheduledJob','RegDocList'];
    var stubCode = ';[' + stubs.map(s => JSON.stringify(s)).join(',') + '].forEach(function(n){' +
      'if(!window[n]) window[n]={render:function(){return "<div style=\'padding:40px;text-align:center;color:#999\'>该模块未包含在此原型中</div>";},init:function(){},setType:function(){}};});\n';
    code = stubCode + code;
  }
  // 防止 </script> 提前闭合
  code = code.replace(/<\/script>/gi, '<\\/script>');
  return '<script>\n' + code + '\n</script>';
});

const out = path.join(root, '质量模块原型-单文件.html');
fs.writeFileSync(out, html);
console.log('OK ->', out, Math.round(html.length / 1024) + ' KB');
