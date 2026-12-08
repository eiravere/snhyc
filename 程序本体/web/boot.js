/* Keep this small startup guard readable by older browser engines (ES5). */
(function () {
  'use strict';
  var nodes = ['app', 'anchor-app', 'admin-app'];
  function root() { for (var i = 0; i < nodes.length; i++) { var node = document.getElementById(nodes[i]); if (node) return node; } }
  function waiting() { var node = root(); return node && node.querySelector('.loading'); }
  function show(reason) {
    if (!waiting()) return;
    var node = root(), box = document.createElement('div'), title = document.createElement('h2'), copy = document.createElement('p'), retry = document.createElement('button'), link = document.createElement('a');
    box.className = 'startup-error'; title.textContent = '页面暂未启动'; copy.textContent = reason;
    retry.className = 'button primary'; retry.textContent = '重新加载'; retry.onclick = function () { location.reload(); };
    link.className = 'button outline'; link.textContent = '使用 HTTPS 重新打开'; link.href = 'https://snhyc.cn' + location.pathname + location.search + location.hash;
    box.appendChild(title); box.appendChild(copy); box.appendChild(retry); box.appendChild(link); node.innerHTML = ''; node.appendChild(box);
  }
  window.addEventListener('error', function (event) {
    if (!waiting()) return;
    var target = event.target;
    if (target && target.tagName === 'SCRIPT') show('页面脚本未能下载，请检查网络并重试。也可以换一个浏览器打开。');
    else if (event.message) show('浏览器未能运行页面脚本。请重新加载，或更新浏览器后重试。');
  }, true);
  window.addEventListener('unhandledrejection', function () { show('页面启动请求未完成，请检查网络并重试。'); });
  setTimeout(function () { show('页面加载时间过长。请重新加载，或切换 Wi-Fi／流量后再试。'); }, 25000);
  if (!String.prototype.replaceAll) String.prototype.replaceAll = function (search, value) { return this.split(search).join(value); };
  if (!Array.prototype.at) Array.prototype.at = function (index) { index = Number(index) || 0; return this[index < 0 ? this.length + index : index]; };
  if (!Object.fromEntries) Object.fromEntries = function (entries) { var result = {}; Array.from(entries).forEach(function (entry) { Object.defineProperty(result, entry[0], { value: entry[1], writable: true, enumerable: true, configurable: true }); }); return result; };
}());
