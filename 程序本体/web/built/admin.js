(() => {
  var __defProp = Object.defineProperty;
  var __defProps = Object.defineProperties;
  var __getOwnPropDescs = Object.getOwnPropertyDescriptors;
  var __getOwnPropSymbols = Object.getOwnPropertySymbols;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __propIsEnum = Object.prototype.propertyIsEnumerable;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __spreadValues = (a, b) => {
    for (var prop in b || (b = {}))
      if (__hasOwnProp.call(b, prop))
        __defNormalProp(a, prop, b[prop]);
    if (__getOwnPropSymbols)
      for (var prop of __getOwnPropSymbols(b)) {
        if (__propIsEnum.call(b, prop))
          __defNormalProp(a, prop, b[prop]);
      }
    return a;
  };
  var __spreadProps = (a, b) => __defProps(a, __getOwnPropDescs(b));

  // web/browser.js
  async function fetchTimed(url, options = {}, timeout = 5e4) {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    let timer;
    const expired = new Promise((_, reject) => {
      timer = setTimeout(() => {
        if (controller) controller.abort();
        const error = new Error("连接超时，请检查网络后重试");
        error.name = "TimeoutError";
        reject(error);
      }, timeout);
    });
    try {
      return await Promise.race([fetch(url, __spreadValues(__spreadValues({}, options), controller ? { signal: controller.signal } : {})), expired]);
    } finally {
      clearTimeout(timer);
    }
  }
  function openDialog(dialog) {
    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
      return;
    }
    if (dialog.hasAttribute("open")) return;
    const previous = document.activeElement, backdrop = document.createElement("div");
    backdrop.className = "dialog-fallback-backdrop";
    dialog.classList.add("dialog-fallback");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    if (!("open" in dialog)) Object.defineProperty(dialog, "open", { configurable: true, get: () => dialog.hasAttribute("open") });
    const keydown = (event) => {
      if (event.key === "Escape") {
        const cancel = new Event("cancel", { cancelable: true });
        if (dialog.dispatchEvent(cancel)) dialog.close();
        event.preventDefault();
      }
      if (event.key === "Tab") {
        const focusable = [...dialog.querySelectorAll("button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),a[href]")].filter((n) => n.getClientRects().length);
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (!first) {
          event.preventDefault();
          return;
        }
        if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
          last.focus();
          event.preventDefault();
        } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
          first.focus();
          event.preventDefault();
        }
      }
    };
    dialog.close = () => {
      if (!dialog.hasAttribute("open")) return;
      dialog.removeAttribute("open");
      backdrop.remove();
      document.removeEventListener("keydown", keydown, true);
      dialog.dispatchEvent(new Event("close"));
      if (previous && previous.isConnected) previous.focus();
    };
    document.body.append(backdrop);
    dialog.setAttribute("open", "");
    document.addEventListener("keydown", keydown, true);
    const focus = dialog.querySelector("button,input,textarea,select");
    if (focus) focus.focus();
  }

  // web/shared.js
  function businessToday(timestamp = Date.now()) {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(timestamp);
    const get = (key) => parts.find((part) => part.type === key).value;
    return `${get("year")}-${get("month")}-${get("day")}`;
  }
  function showConfirmation({ title = "请确认", message, confirmText = "确认", danger = false }) {
    return new Promise((resolve) => {
      const dialog = document.createElement("dialog");
      dialog.className = "confirmation-dialog";
      const heading = document.createElement("h2");
      heading.textContent = title;
      const copy = document.createElement("p");
      copy.textContent = message;
      const actions = document.createElement("div");
      actions.className = "confirmation-actions";
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.className = "button outline";
      cancel.textContent = "取消";
      const accept = document.createElement("button");
      accept.type = "button";
      accept.className = "button " + (danger ? "danger" : "primary");
      accept.textContent = confirmText;
      let finished = false;
      const finish = (value) => {
        if (finished) return;
        finished = true;
        dialog.close();
        dialog.remove();
        resolve(value);
      };
      cancel.addEventListener("click", () => finish(false));
      accept.addEventListener("click", () => finish(true));
      dialog.addEventListener("cancel", (event) => {
        event.preventDefault();
        finish(false);
      });
      dialog.addEventListener("close", () => finish(false));
      actions.append(cancel, accept);
      dialog.append(heading, copy, actions);
      document.body.append(dialog);
      openDialog(dialog);
      cancel.focus();
    });
  }

  // web/admin.js
  var $ = (selector) => document.querySelector(selector);
  var esc = (value) => String(value != null ? value : "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  var date = (value) => value ? new Date(value).toLocaleString("zh-CN", { hour12: false }) : "—";
  var statusNames = { pending_review: "待审核", needs_info: "待补充信息", preparing: "制作／备货中", cancelled: "已取消", rejected: "已驳回", abnormal: "异常", pending_ship: "待发货", pending_receive: "待收货", received: "已领取" };
  var sections = { overview: "数据概览", users: "用户管理", anchors: "主播管理", gifts: "礼物管理", claims: "领取管理", audit: "操作记录", administrators: "管理员与权限" };
  var auditActions = { edit: "修改", create: "添加", enable: "启用", disable: "停用", publish: "上架", unpublish: "下架", ship: "确认发货", "grant-local": "本机授权", "founder-local": "设置创始人", appoint: "任命管理员", permissions: "修改管理员权限", revoke: "撤销管理员", delete: "彻底删除" };
  var auditEntities = { user: "用户", anchor: "主播", gift: "礼物", claim: "领取单" };
  var user;
  var csrf = "";
  var section = "overview";
  var search = "";
  var page = 1;
  var filter = "";
  var includeDemos = false;
  var data = {};
  var busy = false;
  var editing = null;
  var toastTimer;
  var permissionDefs = [];
  var founder = () => (user == null ? void 0 : user.role) === "founder";
  var can = (key) => {
    var _a;
    return founder() || ((_a = user == null ? void 0 : user.permissions) == null ? void 0 : _a.includes(key));
  };
  var sectionPermissions = { users: "users.read", anchors: "anchors.read", gifts: "gifts.read", claims: "claims.read", audit: "audit.read" };
  var roleLabel = (role) => role === "founder" ? "创始人" : role === "admin" ? "管理员" : "普通用户";
  function toast(message) {
    $("#admin-toast").textContent = message;
    $("#admin-toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("#admin-toast").hidden = true, 5500);
  }
  async function api(path, input) {
    const response = await fetchTimed(path, __spreadValues({ method: input === void 0 ? "GET" : "POST", headers: __spreadValues(__spreadValues({ "X-App-Client": "shinian" }, csrf ? { "X-CSRF-Token": csrf } : {}), input === void 0 ? {} : { "Content-Type": "application/json" }) }, input === void 0 ? {} : { body: JSON.stringify(input) }));
    let result;
    try {
      result = await response.json();
    } catch (e) {
      throw new Error("后台暂时无法连接");
    }
    if (!response.ok) {
      if (response.status === 401) {
        close();
        user = null;
        csrf = "";
        login("会话已结束，请重新登录");
      }
      throw new Error(result.error || "操作未完成");
    }
    return result;
  }
  function login(note = "") {
    $("#admin-app").innerHTML = `<div class="admin-auth"><a href="/" class="admin-brand"><img src="/assets/mark.svg" alt=""><b>时念</b><span>管理后台</span></a><section class="admin-login"><span class="beta">PLATFORM ADMIN</span><h1>管理员登录</h1><p>使用平台明确授权的账号进入。</p>${note ? '<div class="admin-warning">' + esc(note) + "</div>" : ""}<form id="admin-login-form"><label>用户名<input name="username" autocomplete="username" maxlength="32" required></label><label>密码<input name="password" type="password" autocomplete="current-password" minlength="8" maxlength="128" required></label><button type="submit" class="button primary full">登录管理后台</button></form><p class="admin-security-note">普通用户即使取名 admin，也不具备管理权限。<br>管理后台不开放管理员注册。</p><a href="/" class="admin-return">返回用户端</a></section></div>`;
  }
  async function bootstrap() {
    const session = await api("/api/session");
    if (!session.authenticated) {
      login();
      return;
    }
    if (!["admin", "founder"].includes(session.user.role) || session.user.is_demo) {
      login("当前账号为普通用户，没有管理权限。请使用已授权的管理账号。");
      return;
    }
    user = session.user;
    csrf = session.csrf;
    if (section === "administrators" && !founder() || sectionPermissions[section] && !can(sectionPermissions[section])) section = "overview";
    await load();
  }
  async function load() {
    const params = new URLSearchParams(__spreadValues(__spreadValues(__spreadValues({ search, page: String(page) }, section === "claims" ? { status: filter } : {}), section === "gifts" ? { anchor: filter } : {}), section === "users" ? { demos: includeDemos ? "1" : "0" } : {}));
    data = await api("/api/admin/" + section + "?" + params);
    if (data.definitions) permissionDefs = data.definitions;
    render();
  }
  function pill(value, type = "") {
    return `<span class="status ${type}">${esc(value)}</span>`;
  }
  function action(name, label, id, extra = "") {
    var _a;
    const needs = { "delete-user": "users.delete", "delete-anchor": "anchors.delete", "delete-gift": "gifts.delete", user: "users.read", "user-status": "users.write", anchor: "anchors.read", "anchor-status": "anchors.write", gift: "gifts.read", "gift-status": "gifts.write", ship: "claims.ship" }[name];
    if (needs && !can(needs)) return "";
    if (["appoint", "edit-permissions", "revoke-admin"].includes(name) && !founder()) return "";
    if (name === "user" && !founder()) {
      const target = (_a = data.items) == null ? void 0 : _a.find((item) => item.id === id);
      if (target && (target.role === "founder" || target.role === "admin" && target.id !== user.id)) return '<span class="protected-account">受保护账号</span>';
    }
    if (name === "user" && !can("users.write")) label = "查看资料";
    if (name === "anchor" && !can("anchors.write")) label = "查看";
    if (name === "gift" && !can("gifts.write")) label = "查看";
    return `<button class="admin-action ${extra}" data-act="${name}" data-id="${id}">${label}</button>`;
  }
  function table(headers, rows, empty = "暂无记录") {
    return `<div class="table-wrap"><table class="admin-table"><thead><tr>${headers.map((label) => "<th>" + label + "</th>").join("")}</tr></thead><tbody>${rows.length ? rows.join("") : '<tr><td colspan="' + headers.length + '" class="table-empty">' + empty + "</td></tr>"}</tbody></table></div>`;
  }
  function pager() {
    return data.total === void 0 ? "" : `<div class="admin-pagination"><span>共 ${data.total} 条 · 第 ${page} 页</span><div><button class="button outline" data-act="previous" ${page <= 1 ? "disabled" : ""}>上一页</button><button class="button outline" data-act="next" ${page * 40 >= data.total ? "disabled" : ""}>下一页</button></div></div>`;
  }
  function toolbar() {
    return `<div class="admin-toolbar"><form id="admin-search-form"><label class="sr-only" for="admin-search">搜索</label><input id="admin-search" name="search" value="${esc(search)}" placeholder="${section === "users" ? "搜索用户名或昵称" : section === "claims" ? "搜索用户、主播或礼物" : "搜索名称"}"><button class="button outline" type="submit">搜索</button></form>${section === "users" ? '<label class="check-inline"><input id="show-demos" type="checkbox" ' + (includeDemos ? "checked" : "") + ">显示演示账号</label>" : ""}${section === "claims" ? '<label class="filter-label">状态<select id="admin-filter">' + [["", "全部状态"], ["pending_review", "待审核"], ["needs_info", "待补充信息"], ["preparing", "制作／备货中"], ["cancelled", "已取消"], ["rejected", "已驳回"], ["abnormal", "异常"], ["pending_ship", "待发货"], ["pending_receive", "待收货"], ["received", "已领取"]].map(([value, label]) => '<option value="' + value + '" ' + (filter === value ? "selected" : "") + ">" + label + "</option>").join("") + "</select></label>" : ""}${section === "gifts" ? '<label class="filter-label">主播<select id="admin-filter"><option value="">全部主播</option>' + data.anchors.map((anchor) => '<option value="' + anchor.id + '" ' + (String(anchor.id) === filter ? "selected" : "") + ">" + esc(anchor.name) + (anchor.is_demo ? "（演示）" : "") + "</option>").join("") + "</select></label>" : ""}${section === "anchors" && can("anchors.write") ? '<button class="button primary" data-act="new-anchor">添加主播</button>' : ""}${section === "gifts" && can("gifts.write") ? '<button class="button primary" data-act="new-gift">添加礼物</button>' : ""}</div>`;
  }
  function overview() {
    const c = data.counts;
    return `<div class="admin-overview">${[["用户账号", c.users, "不含演示账号"], ["启用主播", c.anchors, "用户端可选择的主播"], ["上架礼物", c.gifts, "所有主播的上架礼物"], ["待发货", c.pendingShip, "需要安排发货的领取单"], ["待收货", c.pendingReceive, "已发货，等待用户确认"], ["已领取", c.received, "用户已确认收到"]].map(([label, value, description]) => `<article><p>${label}</p><strong>${value != null ? value : "未授权"}</strong><span>${description}</span></article>`).join("")}</div><section class="admin-panel"><div class="admin-panel-heading"><h2>管理规则</h2></div><div class="admin-rules"><p>公开注册只创建普通用户。管理员由创始人任命并分配权限，用户名不决定身份。</p><p>账号停用后立即撤销登录会话；主播停用、礼物下架会保留已有领取记录。</p><p>平台确认实际发货后变为待收货，最终由用户本人确认收货。管理后台不能代用户标记已领取。</p><p>${c.demos === null ? "" : `演示账号 ${c.demos} 个，`}带“演示”的资料及领取单仅用于内测体验。</p></div></section>${can("audit.read") ? `<section class="admin-panel"><div class="admin-panel-heading"><h2>最近操作</h2><button data-section="audit" class="text-button">查看全部</button></div>${auditTable(data.recent)}</section>` : ""}`;
  }
  function auditTable(items) {
    return table(["时间", "管理员", "操作", "说明"], items.map((item) => `<tr><td class="nowrap">${date(item.created_at)}</td><td>${esc(item.username)}</td><td>${esc(auditActions[item.action] || item.action)} · ${esc(auditEntities[item.entity] || item.entity)} #${item.entity_id}</td><td>${esc(item.summary)}</td></tr>`));
  }
  function content() {
    if (section === "administrators") return administratorList();
    if (section === "overview") return overview();
    if (section === "audit") return `<section class="admin-panel">${auditTable(data.items)}${pager()}</section>`;
    if (section === "users") return `<section class="admin-panel">${toolbar()}${table(["账号", "身份", "状态", "注册时间", "操作"], data.items.map((item) => `<tr><td><b>${esc(item.username)}</b><small>${esc(item.nickname)}${item.is_demo ? " · 演示" : ""}</small></td><td>${pill(roleLabel(item.role), ["admin", "founder"].includes(item.role) ? "available" : "received")}</td><td>${pill(item.status === "active" ? "正常" : "已停用", item.status === "active" ? "available" : "locked")}</td><td class="nowrap">${date(item.created_at)}</td><td class="row-actions">${action("user", "查看 / 编辑", item.id)}${item.role === "user" ? action("user-status", item.status === "active" ? "停用" : "启用", item.id, item.status === "active" ? "danger-text" : "") : ""}${item.role === "user" ? action("delete-user", "删除", item.id, "danger-text") : ""}${founder() && item.role !== "founder" ? action("appoint", item.role === "admin" ? "设置权限" : "设为管理员", item.id) : ""}</td></tr>`))}${pager()}</section>`;
    if (section === "anchors") return `<section class="admin-panel">${toolbar()}${table(["主播", "直播链接", "状态", "操作"], data.items.map((item) => `<tr><td><b>${esc(item.name)}</b><small>${item.is_demo ? "演示主播" : "真实主播"} · #${item.id}</small></td><td class="url-cell">${esc(item.live_url || "未设置")}</td><td>${pill(item.active ? "启用" : "已停用", item.active ? "available" : "received")}</td><td class="row-actions">${action("anchor", "编辑", item.id)}${action("anchor-status", item.active ? "停用" : "启用", item.id, item.active ? "danger-text" : "")}${action("delete-anchor", "删除", item.id, "danger-text")}</td></tr>`))}</section>`;
    if (section === "gifts") return `<section class="admin-panel">${toolbar()}${table(["礼物", "归属主播", "领取条件", "状态", "操作"], data.items.map((item) => `<tr><td><div class="gift-cell"><img src="${esc(item.image)}" alt=""><div><b>${esc(item.name)}</b><small>#${item.id}</small></div></div></td><td>${esc(item.anchor_name)}${item.is_demo ? "<small>演示</small>" : ""}</td><td>${item.level} 级灯牌<small>每人 ${item.max_claims} 次</small></td><td>${pill(item.active ? "上架中" : "已下架", item.active ? "available" : "received")}</td><td class="row-actions">${action("gift", "编辑", item.id)}${action("gift-status", item.active ? "下架" : "上架", item.id, item.active ? "danger-text" : "")}${action("delete-gift", "删除", item.id, "danger-text")}</td></tr>`))}<p class="admin-list-note">修改领取次数不会删除历史记录；历史已领次数仍计入上限。</p></section>`;
    if (section === "claims") return `<section class="admin-panel">${toolbar()}${table(["领取单", "用户 / 主播", "收货地址", "状态", "操作"], data.items.map((item) => `<tr><td><b>#${item.id} · ${esc(item.gift_name)}</b><small>${date(item.created_at)}</small>${item.is_demo ? pill("演示记录", "received") : ""}</td><td><b>${esc(item.nickname)}</b><small>@${esc(item.username)}</small><small>${esc(item.anchor_name)}</small></td><td class="address-cell">${esc(item.address_snapshot)}</td><td>${pill(statusNames[item.status], item.status)}${item.shipped_at ? "<small>发货 " + date(item.shipped_at) + "</small>" : ""}${item.received_at ? "<small>收货 " + date(item.received_at) + "</small>" : ""}</td><td>${item.status === "pending_ship" ? action("ship", "确认发货", item.id) : item.status === "pending_receive" ? '<span class="muted">等待用户确认</span>' : '<span class="muted">已完成</span>'}</td></tr>`))}${pager()}</section>`;
  }
  function render() {
    $("#admin-app").innerHTML = `<div class="admin-layout"><aside class="admin-sidebar"><a href="/admin" class="admin-brand"><img src="/assets/mark.svg" alt=""><div><b>时念</b><span>平台管理后台</span></div></a><span class="admin-nav-label">工作台</span><nav>${Object.entries(sections).filter(([key]) => key === "administrators" ? founder() : !sectionPermissions[key] || can(sectionPermissions[key])).map(([key, label]) => `<button data-section="${key}" class="${section === key ? "selected" : ""}">${label}</button>`).join("")}</nav><a href="/" class="admin-return">进入用户端</a><div class="admin-sidebar-note">管理权限来自服务器授权<br>所有修改记录操作人</div></aside><div class="admin-workspace"><header class="admin-topbar"><span>时念文化 / 管理后台</span><div><span>${esc(user.nickname)} <b class="admin-role-badge">${roleLabel(user.role)}</b></span><button data-act="logout">退出登录</button></div></header><main class="admin-main"><div class="admin-heading"><div><span class="eyebrow">PLATFORM CONSOLE</span><h1>${sections[section]}</h1><p>管理你的用户、主播、礼物与领取进度。</p></div><button class="button outline" data-act="refresh">刷新数据</button></div>${content()}</main></div></div>`;
  }
  function close() {
    $("#admin-dialog").close();
    editing = null;
  }
  function modal(type, item = {}) {
    var _a, _b;
    const dialog = $("#admin-dialog");
    editing = { type, id: item.id || 0, image: type === "anchor" ? item.banner || "" : item.image || "", anchorId: item.anchor_id };
    let form = "";
    if (type === "user") {
      const value = item.user;
      editing.id = value.id;
      form = `<h2>用户资料 · ${esc(value.username)}</h2><p class="muted">${roleLabel(value.role)} · ${value.status === "active" ? "正常" : "已停用"} · 注册 ${date(value.created_at)}</p><div class="admin-detail-box"><b>抖音绑定</b><p>${item.binding ? esc(item.binding.nickname) + " · " + esc(item.binding.profile_url) : "尚未绑定"}</p><b>灯牌记录</b><p>${item.lamps.length ? item.lamps.map((lamp) => esc(lamp.anchor_name) + " · " + lamp.level + " 级 · " + date(lamp.updated_at) + (lamp.source === "demo" ? "（演示）" : "")).join("<br>") : "暂无记录"}</p><p>累计领取 ${item.claimCount} 次</p></div><form id="admin-edit-form"><div class="form-grid"><label>昵称<input name="nickname" value="${esc(value.nickname)}" maxlength="40" required></label><label>性别<select name="gender">${["", "男", "女", "不透露"].map((option) => `<option ${option === value.gender ? "selected" : ""} value="${option}">${option || "未设置"}</option>`).join("")}</select></label><label>生日<input type="date" name="birthday" value="${esc(value.birthday)}" max="${businessToday()}"></label></div><label>个性签名<textarea name="bio" maxlength="200">${esc(value.bio)}</textarea></label><label>收货地址<textarea name="address" maxlength="500">${esc(value.address)}</textarea></label><div class="form-grid"><label>邮箱<input name="email" type="email" value="${esc(value.email)}"></label><label>电话号码<input name="phone" value="${esc(value.phone)}"></label></div><p class="admin-security-note">不会修改已生成领取单中的地址快照。后台不提供密码查看或管理员权限分配。</p>${saveBar()}</form>`;
    }
    if (type === "anchor") form = `<h2>${item.id ? "编辑" : "添加"}主播</h2><p class="muted">正式版将由主播端填写直播间和宣传资料。</p><form id="admin-edit-form"><label>主播名称<input name="name" value="${esc(item.name || "")}" maxlength="80" required></label><label>简介<textarea name="intro" maxlength="200">${esc(item.intro || "")}</textarea></label><label>直播间链接<input name="live_url" value="${esc(item.live_url || "")}" placeholder="支持抖音官方完整链接或短链接" maxlength="2000"></label>${imageField("宣传图")}${!item.id ? '<label class="check-inline"><input type="checkbox" name="is_demo">这是演示主播</label>' : ""}<label class="check-inline"><input type="checkbox" name="active" ${item.active !== 0 ? "checked" : ""}>启用该主播</label>${saveBar()}</form>`;
    if (type === "gift") form = `<h2>${item.id ? "编辑" : "添加"}礼物</h2><form id="admin-edit-form"><label>归属主播<select name="anchor_id" ${item.id ? "disabled" : ""} required><option value="">请选择主播</option>${data.anchors.map((anchor) => `<option value="${anchor.id}" ${anchor.id === item.anchor_id ? "selected" : ""}>${esc(anchor.name)}${anchor.is_demo ? "（演示）" : ""}${!anchor.active ? "（停用）" : ""}</option>`).join("")}</select></label><label>礼物名称<input name="name" value="${esc(item.name || "")}" maxlength="80" required></label><label>礼物简介<textarea name="description" maxlength="1000" required>${esc(item.description || "")}</textarea></label><div class="form-grid"><label>所需灯牌等级<input name="level" type="number" value="${item.level || 1}" min="1" max="100" required></label><label>每人可领取次数<input name="max_claims" type="number" value="${item.max_claims || 1}" min="1" max="10000" required></label></div>${imageField("礼物图片")}<label class="check-inline"><input type="checkbox" name="active" ${item.active !== 0 ? "checked" : ""}>上架礼物</label><p class="admin-security-note">已有礼物的归属主播不能修改。历史领取次数会继续计入上限。</p>${saveBar()}</form>`;
    if (type === "administrator") form = administratorForm(item);
    dialog.innerHTML = `<button data-act="close" class="admin-dialog-close" aria-label="关闭">×</button>${form}`;
    const readonly = type === "user" ? !can("users.write") : type === "anchor" ? !can("anchors.write") : type === "gift" ? !can("gifts.write") : false;
    if (readonly) {
      dialog.querySelector("h2").textContent = { user: "查看用户", anchor: "查看主播", gift: "查看礼物" }[type];
      for (const field of dialog.querySelectorAll("input,select,textarea")) field.disabled = true;
      (_a = dialog.querySelector('button[type="submit"]')) == null ? void 0 : _a.remove();
      (_b = dialog.querySelector('[data-act="remove-image"]')) == null ? void 0 : _b.remove();
    }
    if (!dialog.open) openDialog(dialog);
  }
  function saveBar() {
    return '<div class="admin-save-bar"><button type="button" data-act="close" class="button outline">取消</button><button type="submit" class="button primary">保存修改</button></div>';
  }
  function imageField(label) {
    return `<label>${label}</label><div class="admin-image-field"><img id="admin-image-preview" ${editing.image ? 'src="' + esc(editing.image) + '"' : "hidden"} alt="图片预览"><input type="file" id="admin-image-input" accept="image/png,image/jpeg,image/webp"><small>选择图片后会自动压缩，支持 PNG、JPG、WebP。</small><button type="button" class="text-button" data-act="remove-image">清除图片</button></div>`;
  }
  async function perform(task, button) {
    if (busy) return;
    busy = true;
    const original = button == null ? void 0 : button.innerHTML;
    if (button) {
      button.disabled = true;
      button.textContent = "处理中…";
    }
    try {
      await task();
    } catch (error) {
      toast(error.message);
    } finally {
      busy = false;
      if (button == null ? void 0 : button.isConnected) {
        button.disabled = false;
        button.innerHTML = original;
      }
    }
  }
  document.addEventListener("click", (event) => {
    const nav = event.target.closest("[data-section]");
    if (nav) {
      section = nav.dataset.section;
      search = "";
      page = 1;
      filter = "";
      perform(async () => {
        await load();
        window.scrollTo(0, 0);
      });
      return;
    }
    const button = event.target.closest("[data-act]");
    if (!button) return;
    const act = button.dataset.act, id = Number(button.dataset.id);
    if (act === "close") {
      close();
      return;
    }
    if (act === "remove-image") {
      editing.image = "";
      $("#admin-image-preview").hidden = true;
      return;
    }
    perform(async () => {
      var _a;
      if (act === "refresh") {
        await load();
        return;
      }
      if (["delete-user", "delete-anchor", "delete-gift"].includes(act)) {
        const type = act.slice(7), preview = await api("/api/admin/" + type + "/delete-preview?id=" + id), c = preview.counts;
        const name = { user: "用户", anchor: "主播", gift: "礼物" }[type];
        if (!await showConfirmation({ title: "彻底删除" + name, message: `确认彻底删除${name}「${preview.label}」？
将删除 ${c.users} 个账号、${c.anchors} 位主播、${c.gifts} 项礼物、${c.claims} 条领取记录、${c.messages} 条站内信及 ${c.lamps} 条灯牌记录。
其中 ${c.pending} 条领取单尚未完成，也将一并删除。此操作无法在网页中恢复。`, confirmText: "确认彻底删除", danger: true })) return;
        await api("/api/admin/" + type + "/delete", { id, confirm: true, version: preview.version });
        page = 1;
        await load();
        toast("已彻底删除及清理关联数据");
        return;
      }
      if (act === "previous" || act === "next") {
        page += act === "previous" ? -1 : 1;
        await load();
        return;
      }
      if (act === "logout") {
        await api("/api/logout", {});
        user = null;
        csrf = "";
        login();
        return;
      }
      if (act === "new-admin") {
        permissionDefs = (await api("/api/admin/administrators")).definitions;
        modal("administrator");
        return;
      }
      if (act === "appoint" || act === "edit-permissions") {
        const detail = await api("/api/admin/administrators");
        permissionDefs = detail.definitions;
        const target = await api("/api/admin/user?id=" + id);
        modal("administrator", __spreadProps(__spreadValues({}, target.user), { permissions: ((_a = detail.items.find((item) => item.id === id)) == null ? void 0 : _a.permissions) || [] }));
        return;
      }
      if (act === "revoke-admin") {
        const target = data.items.find((item) => item.id === id);
        if (!await showConfirmation({ title: "撤销管理员", message: "确认撤销 " + target.username + " 的管理员身份？账号和数据保留，权限立即失效，所有设备会退出登录。", confirmText: "撤销管理员", danger: true })) return;
        await api("/api/admin/administrator/revoke", { userId: id });
        await load();
        toast("已撤销管理员");
        return;
      }
      if (act === "new-anchor") {
        modal("anchor");
        return;
      }
      if (act === "new-gift") {
        if (!data.anchors.length) throw new Error("请先添加主播");
        modal("gift");
        return;
      }
      if (act === "user") {
        modal("user", await api("/api/admin/user?id=" + id));
        return;
      }
      if (act === "anchor" || act === "gift") {
        modal(act, data.items.find((item) => item.id === id));
        return;
      }
      if (act === "user-status") {
        const item = data.items.find((item2) => item2.id === id), status = item.status === "active" ? "disabled" : "active";
        if (!await showConfirmation({ title: status === "disabled" ? "停用账号" : "启用账号", message: `确认${status === "disabled" ? "停用" : "启用"}账号 ${item.username}？${status === "disabled" ? "停用后会退出所有登录会话。" : ""}`, confirmText: "确认", danger: status === "disabled" })) return;
        await api("/api/admin/user/status", { id, status });
        await load();
        toast("账号状态已更新");
        return;
      }
      if (act === "anchor-status" || act === "gift-status") {
        const item = data.items.find((item2) => item2.id === id), active = !item.active;
        if (!await showConfirmation({ title: "更新状态", message: `确认${act === "gift-status" ? active ? "上架" : "下架" : active ? "启用" : "停用"}「${item.name}」？已有记录会保留。`, confirmText: "确认修改", danger: !active })) return;
        await api("/api/admin/" + (act === "gift-status" ? "gift" : "anchor") + "/status", { id, active });
        await load();
        toast("状态已更新");
        return;
      }
      if (act === "ship") {
        if (!await showConfirmation({ title: "确认实际发货", message: `领取单 #${id} 的礼物已经实际发货了吗？确认后会通知用户，并等待用户确认收货。`, confirmText: "已实际发货" })) return;
        await api("/api/admin/claim/ship", { id });
        await load();
        toast("已标记待收货，并发送站内信通知");
        return;
      }
    }, button);
  });
  document.addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.target, values = Object.fromEntries(new FormData(form)), button = form.querySelector('button[type="submit"]');
    perform(async () => {
      if (form.id === "admin-login-form") {
        await api("/api/admin/login", values);
        await bootstrap();
        return;
      }
      if (form.id === "admin-search-form") {
        search = values.search.trim();
        page = 1;
        await load();
        return;
      }
      if (form.id === "admin-edit-form" && editing.type === "administrator") {
        const target = editing.id ? { id: editing.id } : await api("/api/admin/administrator/candidate?username=" + encodeURIComponent(values.username.trim()));
        await api("/api/admin/administrator/save", { userId: target.id, permissions: new FormData(form).getAll("permission") });
        close();
        await load();
        toast("管理员权限已保存，对方需要重新登录");
        return;
      }
      if (form.id === "admin-edit-form") {
        const input = __spreadProps(__spreadValues({}, values), { id: editing.id });
        if (editing.type === "anchor") {
          input.banner = editing.image;
          input.active = values.active === "on";
          input.is_demo = values.is_demo === "on";
        }
        if (editing.type === "gift") {
          input.image = editing.image;
          input.anchor_id = editing.anchorId || Number(values.anchor_id);
          input.active = values.active === "on";
        }
        await api("/api/admin/" + editing.type + "/save", input);
        close();
        await load();
        toast("已保存，用户端会读取最新数据");
      }
    }, button);
  });
  document.addEventListener("change", (event) => {
    if (event.target.name === "permission") {
      const input = event.target, key = input.value, group = key.split(".")[0];
      if (input.checked && /\.(write|ship|delete)$/.test(key)) {
        const read = $('[name="permission"][value="' + group + '.read"]');
        if (read) read.checked = true;
      }
      if (!input.checked && key.endsWith(".read")) {
        for (const field of document.querySelectorAll('[name="permission"]')) if (field.value.startsWith(group + ".")) field.checked = false;
      }
    }
    if (event.target.id === "admin-filter") {
      filter = event.target.value;
      page = 1;
      perform(() => load());
    }
    if (event.target.id === "show-demos") {
      includeDemos = event.target.checked;
      page = 1;
      perform(() => load());
    }
    if (event.target.id === "admin-image-input") {
      const file = event.target.files[0];
      if (!file) return;
      perform(async () => {
        if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 12 * 1024 * 1024) throw new Error("请选择 12MB 以内的 PNG、JPG 或 WebP 图片");
        const bitmap = await createImageBitmap(file), scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height)), canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        const image = canvas.toDataURL("image/webp", 0.85);
        if (image.length > 28e5) throw new Error("压缩后图片仍太大，请选择小一些的图片");
        editing.image = image;
        $("#admin-image-preview").src = image;
        $("#admin-image-preview").hidden = false;
        toast("图片已准备好，保存表单后生效");
      });
    }
  });
  $("#admin-dialog").addEventListener("click", (event) => {
    if (event.target !== $("#admin-dialog")) return;
    const rect = event.target.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close();
  });
  bootstrap().catch((error) => login(error.message));
  function administratorList() {
    return '<section class="admin-panel"><div class="admin-panel-heading"><div><h2>管理员与权限</h2><p class="muted">只有创始人可以任命、撤销管理员及修改授权。</p></div><button class="button primary" data-act="new-admin">添加管理员</button></div>' + table(["账号", "身份", "开放权限", "操作"], data.items.map((item) => "<tr><td><b>" + esc(item.username) + "</b><small>" + esc(item.nickname) + "</small></td><td>" + pill(roleLabel(item.role), "available") + "</td><td>" + (item.role === "founder" ? '<span class="founder-protected">全部权限 · 身份受保护</span>' : esc(item.permissions.map((key) => {
      var _a;
      return ((_a = permissionDefs.find((def) => def.key === key)) == null ? void 0 : _a.label) || key;
    }).join("、") || "未开放业务权限")) + '</td><td class="row-actions">' + (item.role === "founder" ? '<span class="protected-account">不能修改或撤销</span>' : action("edit-permissions", "设置权限", item.id) + action("revoke-admin", "撤销管理员", item.id, "danger-text")) + "</td></tr>")) + "</section>";
  }
  function administratorForm(item) {
    const groups = [...new Set(permissionDefs.map((def) => def.group))];
    return "<h2>" + (item.id ? "设置管理员权限" : "添加管理员") + '</h2><p class="muted">请先让对方注册普通账号。管理员永远不能修改创始人或分配管理权限。</p><form id="admin-edit-form"><label>用户名<input name="username" value="' + esc(item.username || "") + '" ' + (item.id ? "disabled" : "required") + ' placeholder="输入对方已注册的用户名" maxlength="32"></label><div class="permission-grid">' + groups.map((group) => "<fieldset><legend>" + esc(group) + "</legend>" + permissionDefs.filter((def) => def.group === group).map((def) => {
      var _a;
      return '<label class="check-inline"><input type="checkbox" name="permission" value="' + def.key + '" ' + (((_a = item.permissions) == null ? void 0 : _a.includes(def.key)) ? "checked" : "") + ">" + esc(def.label) + "</label>";
    }).join("") + "</fieldset>").join("") + '</div><p class="admin-security-note">权限变更立即生效，对方需重新登录。未勾选的功能无法查看或操作。</p>' + saveBar() + "</form>";
  }
})();
