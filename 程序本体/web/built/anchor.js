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

  // web/anchor.js
  var $ = (s) => document.querySelector(s);
  var esc = (v) => String(v != null ? v : "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  var date = (t) => t ? new Date(t).toLocaleString("zh-CN", { hour12: false }) : "—";
  var statuses = { pending_review: "待审核", needs_info: "待补充信息", preparing: "制作／备货中", pending_ship: "待发货", pending_receive: "待收货", received: "已领取", cancelled: "已取消", rejected: "已驳回", abnormal: "异常" };
  var kinds = { physical: "实物", digital: "电子资料", custom: "定制内容" };
  var permissions = { "fans.read": "查看粉丝与灯牌", "fans.write": "备注与限制领取", "claims.read": "查看申请", "claims.write": "审核、制作与发放", "addresses.read": "查看收货地址", "messages": "站内信与批量通知", "gifts.write": "管理回馈与文件", "profile.write": "修改展示页与设置", "audit.read": "查看操作记录", "export": "导出领取清单" };
  var sections = { overview: "首页概览", fans: "粉丝管理", gifts: "回馈礼", claims: "领取申请", messages: "站内信", profile: "展示页与设置", verifications: "灯牌验证", statistics: "回馈统计", members: "协助管理员", notifications: "提醒设置", audit: "操作记录" };
  var required = { fans: "fans.read", gifts: "gifts.write", claims: "claims.read", messages: "messages", profile: "profile.write", verifications: "fans.read", statistics: "claims.read", audit: "audit.read" };
  var session;
  var workspace;
  var data = {};
  var anchorId = 0;
  var section = "overview";
  var page = 1;
  var search = "";
  var status = "";
  var giftFilter = "";
  var levelFilter = "";
  var claimedFilter = "";
  var sinceFilter = "";
  var pending = false;
  var editing = null;
  var threadUser = 0;
  var threadBefore = 0;
  var threadItems = [];
  var banners = [];
  var avatar = "";
  var toastTimer;
  var refreshTimer;
  var can = (p) => (workspace == null ? void 0 : workspace.owner) || (workspace == null ? void 0 : workspace.permissions.includes(p));
  var pill = (s) => `<span class="status ${esc(s)}">${esc(statuses[s] || s)}</span>`;
  var button = (act, label, id = "", className = "admin-action") => `<button type="button" class="${className}" data-act="${act}" data-id="${id}">${label}</button>`;
  function toast(v) {
    $("#toast").textContent = v;
    $("#toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("#toast").hidden = true, 5500);
  }
  async function api(path, input) {
    const r = await fetchTimed(path, __spreadValues({ method: input === void 0 ? "GET" : "POST", headers: __spreadValues({ "X-App-Client": "shinian", "X-CSRF-Token": (session == null ? void 0 : session.csrf) || "" }, input === void 0 ? {} : { "Content-Type": "application/json" }) }, input === void 0 ? {} : { body: JSON.stringify(input) }));
    let v;
    try {
      v = await r.json();
    } catch (e) {
      throw new Error("后台连接中断，请稍后刷新");
    }
    if (!r.ok) {
      if (r.status === 401) location.href = "/#me";
      throw new Error(v.error || "操作未完成");
    }
    return v;
  }
  var post = (path, input = {}) => api("/api/anchor/" + path, __spreadProps(__spreadValues({}, input), { anchorId }));
  var query = (path, extra = {}) => "/api/anchor/" + path + "?" + new URLSearchParams(__spreadValues({ anchor: String(anchorId), page: String(page), search, status, gift: giftFilter, level: levelFilter, claimed: claimedFilter, since: sinceFilter }, extra));
  function table(headers, rows) {
    return `<div class="table-wrap"><table class="admin-table"><thead><tr>${headers.map((h) => "<th>" + h + "</th>").join("")}</tr></thead><tbody>${rows.join("") || '<tr><td class="table-empty" colspan="' + headers.length + '">暂无记录</td></tr>'}</tbody></table></div>`;
  }
  function pager() {
    const total = data.total;
    return `<div class="admin-pagination"><span>${total == null ? "" : `共 ${total} 条 · `}第 ${page} 页</span><div>${button("prev", "上一页", "", "button outline")}${button("next", "下一页", "", "button outline")}</div></div>`;
  }
  function toolbar(extra = "") {
    return `<div class="admin-toolbar"><form id="search-form"><input name="search" aria-label="搜索" placeholder="搜索昵称、账号或回馈名称" value="${esc(search)}"><button class="button outline">搜索</button></form>${extra}</div>`;
  }
  function optionList(map, value) {
    return Object.entries(map).map(([k, v]) => `<option value="${k}" ${String(value) === k ? "selected" : ""}>${esc(v)}</option>`).join("");
  }
  async function bootstrap(preferred) {
    var _a;
    session = await api("/api/session");
    if (!session.authenticated) {
      $("#anchor-app").innerHTML = '<section class="anchor-empty"><h1>主播工作台</h1><p>使用你的现有账号登录，即可开通主播身份或进入受邀管理的主播空间。</p><a class="button primary" href="/#me">去登录用户账号</a></section>';
      return;
    }
    if (session.user.is_demo) {
      $("#anchor-app").innerHTML = '<section class="anchor-empty"><h1>请使用自己的账号</h1><p>演示账号无法开通主播身份。</p><a class="button primary" href="/#me">返回用户端</a></section>';
      return;
    }
    const result = await api("/api/anchor/bootstrap");
    const available = result.anchors.filter((a) => a.active);
    if (!available.length) {
      onboarding(result);
      return;
    }
    const requested = Number(preferred || new URLSearchParams(location.search).get("anchor") || session.anchorId);
    anchorId = ((_a = available.find((a) => a.id === requested)) == null ? void 0 : _a.id) || available[0].id;
    await load();
  }
  function onboarding(result) {
    workspace = null;
    $("#anchor-app").innerHTML = `<section class="anchor-empty"><span class="eyebrow">主播身份开通</span><h1>让每一份陪伴，都有回应。</h1><p>使用同一个时念账号管理你的直播间与粉丝回馈。已绑定抖音账号后，只需提交本人直播间链接，系统核对两个账号一致后自动开通。</p>${result.anchors.some((a) => !a.active) ? '<p class="error-note">你管理的部分主播已被平台停用，请联系平台处理。</p>' : ""}<div class="anchor-service">${result.binding ? "已绑定抖音：" + esc(result.binding.nickname) + " · " + date(result.binding.verifiedAt) : "尚未绑定抖音账号"}</div>${result.binding ? "" : '<a class="button outline" href="/#binding">去绑定抖音账号</a>'}<p class="anchor-hint">${result.binding ? "直接粘贴直播间分享链接即可，无需重新验证简介。" : "请先完成抖音账号绑定，再提交直播间链接。"}核对直播间可能需要主播正在直播。</p><form id="enroll-form"><label>本人直播间链接<textarea name="live_url" maxlength="2000" required placeholder="粘贴抖音直播间分享链接"></textarea></label><button class="button primary" ${result.binding ? "" : "disabled"}>验证归属并开通主播端</button></form><a class="admin-return" href="/#me">返回用户端</a></section>`;
  }
  async function load() {
    var _a;
    workspace = await api(query("state"));
    if (section === "members" && !workspace.owner || required[section] && !can(required[section])) section = "overview";
    data = await api(query(section === "profile" ? "state" : section));
    if (section === "profile") {
      banners = JSON.parse(workspace.anchor.banners_json || "[]");
      if (!banners.length && workspace.anchor.banner) banners = [workspace.anchor.banner];
      avatar = workspace.anchor.avatar || "";
    }
    if (section === "messages" && threadUser) {
      const v = await api(query("messages", { user: String(threadUser) }));
      threadItems = v.items;
      threadBefore = ((_a = threadItems[0]) == null ? void 0 : _a.id) || 0;
    }
    if (section === "verifications") data.service = await api(query("service"));
    render();
  }
  function render() {
    const anchor = workspace.anchor;
    $("#anchor-app").innerHTML = `<div class="admin-layout"><aside class="admin-sidebar"><a class="admin-brand" href="/anchor"><img src="/assets/mark.svg" alt=""><div><b>时念</b><span>主播工作台</span></div></a><label class="sr-only" for="anchor-select">切换主播</label><select class="anchor-select" id="anchor-select">${workspace.anchors.filter((a) => a.active).map((a) => `<option value="${a.id}" ${a.id === anchorId ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</select><span class="admin-nav-label">${workspace.owner ? "主播负责人" : "协助管理员"}</span><nav>${Object.entries(sections).filter(([key]) => key === "members" ? workspace.owner : !required[key] || can(required[key])).map(([key, name]) => `<button data-section="${key}" class="${section === key ? "selected" : ""}">${name}</button>`).join("")}</nav><a class="admin-return" href="/?anchor=${anchorId}#me">切换至用户端</a><div class="admin-sidebar-note">${esc(anchor.name)}<br>权限仅在当前主播空间生效</div></aside><div class="admin-workspace"><header class="admin-topbar"><span>时念文化 / 主播工作台</span><div><span>${esc(session.user.nickname)} <b class="admin-role-badge">${workspace.owner ? "主播" : "协助管理"}</b></span><a class="anchor-top-link" href="/?anchor=${anchorId}#home">查看展示页</a>${button("logout", "退出登录")}</div></header><main class="admin-main"><div class="admin-heading"><div><span class="eyebrow">${esc(anchor.name)}</span><h1>${sections[section]}</h1><p>${anchor.paused ? "已暂停新申请 · " + esc(anchor.pause_reason || "已有申请可继续处理") : "每一份心意，都有迹可循。"}</p></div>${button("refresh", "刷新数据", "", "button outline")}</div>${content()}</main></div></div>`;
  }
  function content() {
    if (section === "overview") return `<div class="admin-overview">${[["已验证粉丝", data.fans], ["近 24 小时新申请", data.newClaims], ["待处理／待发货", data.pending], ["粉丝未读消息", data.unread]].map(([name, n]) => `<article><p>${name}</p><strong>${n != null ? n : "—"}</strong><span>${n === null ? "未开放此项权限" : "当前主播空间"}</span></article>`).join("")}</div><section class="admin-panel anchor-panel"><h2>灯牌等级分布</h2><div class="anchor-levels">${data.levels.map((l) => `<span>${l.level} 级 · ${l.count} 人</span>`).join("") || '<p class="anchor-hint">暂无已验证粉丝</p>'}</div></section><section class="admin-panel anchor-panel"><h2>分享你的回馈空间</h2><p class="anchor-links">${esc(location.origin + "/?anchor=" + anchorId + "#home")}</p><div class="anchor-tools">${button("copy-share", "复制页面链接", "", "button outline")}${button("qr", "查看分享二维码", "", "button outline")}${button("enroll-new", "开通自己的主播身份", "", "button outline")}</div><p class="anchor-hint">每项回馈默认每人累计可领 1 次，可在回馈设置中调整。次数不按月份、时间或灯牌升级重置。</p></section>`;
    if (section === "fans") return `<section class="admin-panel">${toolbar(`<label class="filter-label">等级<input id="fan-level" type="number" min="1" max="100" placeholder="全部" value="${levelFilter}"></label><select id="claimed-filter" aria-label="领取记录筛选">${optionList({ "": "全部粉丝", yes: "有领取记录", no: "无领取记录" }, claimedFilter)}</select>`)}${table(["粉丝", "灯牌等级", "最近验证", "内部备注／限制", "操作"], data.items.map((f) => `<tr><td><b>${esc(f.nickname)}</b><small>@${esc(f.username)}</small><small>${esc(f.douyin_name)}</small></td><td>${f.level} 级</td><td>${date(f.updated_at)}</td><td>${esc(f.note)}${f.blocked ? "<small>已暂停领取：" + esc(f.reason) + "</small>" : ""}</td><td>${button("fan", "查看详情", f.id)}${can("fans.write") ? button("fan-edit", "备注／限制", f.id) : ""}${can("messages") ? button("thread", "站内信", f.id) : ""}</td></tr>`))}${pager()}</section>`;
    if (section === "gifts") return `<div class="anchor-tools">${button("gift-new", "创建回馈礼", "", "button primary")}</div><section class="admin-panel">${table(["回馈礼", "类型／等级", "领取上限／库存", "状态", "操作"], data.items.map((g) => `<tr><td><div class="gift-cell"><img src="${esc(g.image)}" alt=""><div><b>${esc(g.name)}</b><small>#${g.id}</small></div></div></td><td>${kinds[g.kind]}<small>${g.exact_level ? "仅限" : "达到"} ${g.level} 级</small></td><td>每人累计 ${g.max_claims} 次<small>${g.stock === null ? "不限量" : "剩余 " + g.stock_remaining + " / " + g.stock}</small></td><td>${pill(g.active ? "上架中" : "已下架")}</td><td>${button("gift", "编辑", g.id)}${button("gift-copy", "复制新一期", g.id)}${button("gift-toggle", g.active ? "下架" : "上架", g.id)}</td></tr>`))}</section><p class="anchor-hint">修改上限会保留已领取次数；新建回馈独立计算次数。已提交申请保留提交时的内容、等级和规则。</p>`;
    if (section === "claims") return `<section class="admin-panel">${toolbar(`<select id="status-filter" aria-label="申请状态">${optionList(__spreadValues({ "": "全部状态" }, statuses), status)}</select><input id="gift-filter" type="number" min="1" placeholder="回馈编号" value="${giftFilter}" aria-label="回馈编号"><input id="claim-level" type="number" min="1" max="100" placeholder="领取时等级" value="${levelFilter}" aria-label="领取时等级"><input id="since-filter" type="date" aria-label="申请起始日期" value="${sinceFilter ? new Date(Number(sinceFilter) + 288e5).toISOString().slice(0, 10) : ""}">`)}<div class="anchor-tools anchor-panel">${can("claims.write") ? button("batch", "批量处理所选", "", "button outline") : ""}${can("export") ? button("export", "导出当前筛选清单", "", "button outline") : ""}${can("messages") ? button("broadcast", "向指定回馈申请人发通知", "", "button outline") : ""}</div>${table(["选择", "申请", "粉丝／等级", "收货信息", "状态", "操作"], data.items.map((c) => {
      var _a;
      return `<tr><td><input type="checkbox" class="anchor-check" data-claim="${c.id}" aria-label="选择申请 ${c.id}"></td><td><b>#${c.id} ${esc(c.gift_name)}</b><small>${date(c.created_at)}</small><small>${kinds[c.kind]}</small></td><td>${esc(c.nickname)}<small>@${esc(c.username)} · ${(_a = c.level_snapshot) != null ? _a : "历史未记录"} 级</small></td><td class="address-cell">${can("addresses.read") ? esc(c.address_snapshot || c.requirements || "无需地址") : "未开放地址权限"}</td><td>${pill(c.status)}</td><td>${button("claim", "详情／处理", c.id)}${can("messages") ? button("thread", "站内信", c.user_id) : ""}</td></tr>`;
    }))}${pager()}</section>`;
    if (section === "profile") return profileForm();
    if (section === "members") return `<section class="admin-panel anchor-panel"><h2>添加或调整协助管理员</h2><p class="anchor-hint">填写对方已注册的用户名。同一个账号可协助多个主播，各主播分别授权。</p><form id="member-form" class="anchor-form"><label>用户名<input name="username" required maxlength="32"></label><div class="anchor-permissions">${Object.entries(permissions).map(([key, label]) => `<label class="check-inline"><input type="checkbox" name="permission" value="${key}">${label}</label>`).join("")}</div><button class="button primary">保存授权</button></form></section><section class="admin-panel">${table(["账号", "权限", "操作"], data.items.map((m) => `<tr><td>${esc(m.nickname)}<small>@${esc(m.username)}</small></td><td>${JSON.parse(m.permissions_json).map((k) => esc(permissions[k])).join("、") || "无业务权限"}</td><td>${button("member-edit", "调整权限", m.user_id)}${button("member-remove", "撤销", m.user_id)}</td></tr>`))}</section>`;
    if (section === "messages") return messagesContent();
    if (section === "verifications") return `<section class="admin-panel anchor-panel"><h2>当前验证服务</h2><p class="anchor-hint">粉丝从用户端发起灯牌读取后，会在这里显示连接状态。空闲表示当前没有进行中的读取。</p>${data.service.jobs.map((j) => `<div class="anchor-service">${esc({ idle: "空闲", resolving: "解析直播间", connecting: "连接中", listening: "接收互动中", complete: "验证完成", error: "连接异常", timeout: "已超时" }[j.state] || j.state)} · ${j.frames} 个数据包 · ${j.messages} 条互动${j.error ? " · " + esc(j.error) : ""}</div>`).join("") || "<p>当前空闲</p>"}</section><section class="admin-panel">${table(["粉丝", "等级", "验证结果", "时间"], data.items.map((v) => {
      var _a;
      return `<tr><td>${esc(v.nickname)}</td><td>${(_a = v.level) != null ? _a : "—"}</td><td>${esc(v.result)}</td><td>${date(v.created_at)}</td></tr>`;
    }))}${pager()}</section>`;
    if (section === "statistics") return `<section class="admin-panel">${table(["回馈", "申请总数", "已完成", "剩余库存"], data.items.map((g) => `<tr><td>#${g.id} ${esc(g.name)}</td><td>${g.applications}</td><td>${g.completed || 0}</td><td>${g.stock === null ? "不限量" : Math.max(0, g.stock - (g.occupied || 0))}</td></tr>`))}</section>`;
    if (section === "notifications") return `<section class="admin-panel anchor-panel"><h2>我的站内提醒</h2><p class="anchor-hint">设置当前账号在这位主播下接收的工作台提醒。只展示你有权限查看的事件。</p><form id="notifications-form" class="anchor-form">${Object.entries({ new_claim: "新申请", supplement: "粉丝修改／补充领取信息", message: "粉丝站内信", abnormal: "申请异常" }).map(([key, label]) => `<label class="check-inline"><input type="checkbox" name="notification" value="${key}" ${data.events.includes(key) ? "checked" : ""}>${label}</label>`).join("")}<p class="anchor-hint">提醒方式：工作台站内提醒。粉丝的审核与发放通知仍正常发送。</p><button class="button primary">保存提醒设置</button></form><div class="anchor-tools">${button("notifications-read", "将当前提醒标为已读", "", "button outline")}</div>${data.items.map((v) => "<p>" + date(v.created_at) + " · " + esc(v.summary) + "</p>").join("") || '<p class="anchor-hint">暂无新提醒</p>'}</section>`;
    if (section === "audit") return `<section class="admin-panel">${table(["时间", "操作人", "操作", "说明"], data.items.map((a) => `<tr><td>${date(a.created_at)}</td><td>${esc(a.username || "已删除账号")}</td><td>${esc(a.action)}</td><td>${esc(a.summary)}</td></tr>`))}${pager()}</section>`;
    return "";
  }
  function profileForm() {
    const a = workspace.anchor;
    return `<section class="admin-panel anchor-panel"><form id="profile-form" class="anchor-form"><div class="form-grid"><label>主播昵称<input name="name" value="${esc(a.name)}" maxlength="80" required></label><label>主播头像<input type="file" id="anchor-avatar" accept="image/png,image/jpeg,image/webp">${avatar ? `<img class="anchor-preview" id="avatar-preview" src="${esc(avatar)}" alt="主播头像">` : ""}</label></div><label>简介<textarea name="intro" maxlength="200">${esc(a.intro)}</textarea></label><label>宣传图（最多 8 张，可调整顺序）<input id="banner-upload" type="file" accept="image/png,image/jpeg,image/webp" multiple></label><div class="anchor-banners" id="banner-list">${bannerList()}</div><label>公告／领取须知<textarea name="announcement" rows="5" maxlength="4000">${esc(a.announcement)}</textarea></label><label>灯牌验证有效期（小时，0 表示不限制）<input name="verification_ttl" type="number" min="0" max="87600" value="${a.verification_ttl}"></label><label class="check-inline"><input name="paused" type="checkbox" ${a.paused ? "checked" : ""}>暂停接收新申请，继续处理已有申请</label><label>暂停原因<input name="pause_reason" maxlength="300" value="${esc(a.pause_reason)}"></label><button class="button primary">保存展示页与设置</button></form></section><section class="admin-panel anchor-panel"><h2>直播间归属</h2><p class="anchor-links">${esc(a.live_url)}</p>${workspace.owner ? '<p class="anchor-hint">直接提交新直播间链接，系统会核对其是否属于当前已绑定的抖音账号，无需重新验证简介。</p><form id="live-form"><label>新直播间链接<input name="live_url" required maxlength="2000"></label><button class="button outline">验证并更新链接</button></form>' : '<p class="anchor-hint">仅主播负责人可以更改直播间。</p>'}</section>`;
  }
  function bannerList() {
    return banners.map((src, i) => `<div class="anchor-banner"><img src="${esc(src)}" alt="宣传图 ${i + 1}">${button("banner-up", "前移", i)}${button("banner-remove", "移除", i)}</div>`).join("");
  }
  function messagesContent() {
    const current = data.items.find((u) => u.id === threadUser);
    return `<div class="anchor-grid"><section class="admin-panel">${toolbar()}${table(["粉丝", "未读", "会话"], data.items.map((u) => `<tr><td>${esc(u.nickname)}<small>@${esc(u.username)}</small></td><td>${u.unread}</td><td>${button("thread", "进入会话", u.id)}</td></tr>`))}${pager()}</section><section class="admin-panel anchor-panel"><h2>${current ? esc(current.nickname) : threadUser ? "粉丝会话" : "选择会话"}</h2>${threadUser ? `${button("older", "加载更早消息")}<div class="anchor-thread" id="thread-list">${threadHtml()}</div><form id="message-form"><label>回复<textarea name="content" maxlength="2000" required></textarea></label><label>常用回复<select id="quick-reply"><option value="">选择常用回复</option>${data.replies.map((r) => `<option value="${r.id}">${esc(r.content.slice(0, 35))}</option>`).join("")}</select></label><div class="anchor-tools"><button class="button primary">发送回复</button>${button("save-reply", "将当前文字保存为常用回复")}</div></form>` : '<p class="anchor-hint">选择左侧粉丝，查看与当前主播的独立会话。</p>'}<details><summary>管理常用回复</summary>${(data.replies || []).map((r) => `<p>${esc(r.content)} ${button("remove-reply", "删除", r.id)}</p>`).join("")}</details></section></div>`;
  }
  function threadHtml() {
    return threadItems.map((m) => `<article class="${m.sender}"><p>${esc(m.content)}</p><time>${date(m.created_at)}</time></article>`).join("") || "<p>暂无消息</p>";
  }
  function modal(title, html) {
    $("#anchor-dialog").innerHTML = `${button("close", "×", "", "admin-dialog-close")}<h2>${title}</h2>${html}`;
    if (!$("#anchor-dialog").open) openDialog($("#anchor-dialog"));
  }
  function field(label, name, value = "", type = "text", attrs = "") {
    return `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${attrs}></label>`;
  }
  function giftModal(g = {}, copy = false) {
    var _a;
    editing = __spreadProps(__spreadValues({}, g), { id: copy ? 0 : g.id || 0, image: g.image || "/assets/box.svg", file_id: g.file_id || null });
    const local = (t) => t ? new Date(t + 288e5).toISOString().slice(0, 16) : "";
    modal(copy ? "复制为新回馈" : g.id ? "编辑回馈礼" : "创建回馈礼", `<form id="gift-form" class="anchor-form"><div class="form-grid">${field("名称", "name", g.name || "", "text", 'required maxlength="80"')}<label>回馈类型<select name="kind">${optionList(kinds, g.kind || "physical")}</select></label>${field("所需灯牌等级", "level", g.level || 1, "number", 'min="1" max="100" required')}${field("每人累计领取上限", "max_claims", g.max_claims || 1, "number", 'min="1" max="10000" required')}${field("总库存（留空为不限量）", "stock", (_a = g.stock) != null ? _a : "", "number", 'min="0"')}${field("开放时间（留空为立即）", "starts_at", local(g.starts_at), "datetime-local")}${field("结束时间（留空为长期）", "ends_at", local(g.ends_at), "datetime-local")}</div><label>简介<textarea name="description" maxlength="1000">${esc(g.description)}</textarea></label><label>封面图片<input type="file" id="gift-image" accept="image/png,image/jpeg,image/webp"></label><img class="anchor-preview" id="gift-preview" src="${esc(editing.image)}" alt="回馈封面"><label>电子资料文件<input type="file" id="gift-file" accept=".png,.jpg,.jpeg,.webp,.pdf,.zip,.txt"></label><p id="file-state" class="anchor-hint">${g.file_id ? "已有上传资料 #" + g.file_id : "电子资料请上传 20MB 以内文件，实物无需上传。"}</p><label>领取说明／制作周期<textarea name="instructions" maxlength="4000">${esc(g.instructions)}</textarea></label><label class="check-inline"><input type="checkbox" name="exact_level" ${g.exact_level ? "checked" : ""}>仅指定等级可领取（不勾选时，高等级可领低等级回馈）</label><label class="check-inline"><input type="checkbox" name="active" ${g.active === 0 ? "" : "checked"}>上架并开放领取</label><p class="anchor-hint">实物与定制回馈手动审核；电子资料满足条件后直接领取。领取次数累计计算，不随时间刷新。</p><button class="button primary">保存回馈礼</button></form>`);
  }
  function actionForm(ids, c) {
    editing = { ids };
    return `<form id="claim-action-form" class="anchor-form"><input type="hidden" name="ids" value="${ids.join(",")}"><label>处理操作<select name="action">${optionList({ approve: "审核通过 → 待发货", supplement: "要求补充信息", prepare: "开始制作／备货", ready: "制作完毕 → 待发货", ship: "确认已发货 → 待收货", reject: "驳回并释放名额", cancel: "取消并释放名额", abnormal: "标记异常", resend: "记录补发 → 待收货", note: "更新处理备注" }, (c == null ? void 0 : c.status) === "pending_review" ? "approve" : (c == null ? void 0 : c.status) === "pending_ship" ? "ship" : "note")}</select></label><div class="form-grid">${(c == null ? void 0 : c.kind) === "custom" ? '<label>定制交付文件<input type="file" id="delivery-file" accept=".png,.jpg,.jpeg,.webp,.pdf,.zip,.txt"></label><input type="hidden" name="file_id" value=""><p id="delivery-file-state" class="anchor-hint">选择文件后，使用发货或补发操作交付给该粉丝。</p>' : ""}${field("快递公司", "courier", (c == null ? void 0 : c.courier) || "")}${field("运单号", "tracking", (c == null ? void 0 : c.tracking) || "")}</div><label>粉丝可见说明／驳回或补充原因<textarea name="note" maxlength="2000"></textarea></label><label>内部备注（粉丝不可见）<textarea name="internal_note" maxlength="2000">${esc(c == null ? void 0 : c.internal_note)}</textarea></label><p class="anchor-hint">每个操作都会重新检查申请状态；发货后粉丝不能修改领取信息。</p><button class="button primary">确认处理 ${ids.length} 张申请</button></form>`;
  }
  async function run(task) {
    if (pending) return;
    pending = true;
    document.body.setAttribute("aria-busy", "true");
    try {
      await task();
    } catch (e) {
      toast(e.name === "TimeoutError" ? "操作超时，请先刷新检查结果" : e.message);
    } finally {
      pending = false;
      document.body.removeAttribute("aria-busy");
    }
  }
  document.addEventListener("click", (e) => {
    const nav = e.target.closest("[data-section]");
    if (nav) {
      void run(async () => {
        section = nav.dataset.section;
        page = 1;
        search = "";
        status = "";
        giftFilter = "";
        levelFilter = "";
        claimedFilter = "";
        sinceFilter = "";
        threadUser = 0;
        await load();
      });
      return;
    }
    const b = e.target.closest("[data-act]");
    if (!b) return;
    const action = b.dataset.act, id = Number(b.dataset.id);
    if (action === "close") {
      $("#anchor-dialog").close();
      return;
    }
    void run(async () => {
      var _a, _b, _c, _d, _e, _f;
      if (action === "enroll-new") {
        onboarding(await api("/api/anchor/bootstrap"));
        return;
      }
      if (action === "notifications-read") {
        await post("notifications", { events: data.events, markRead: true });
        await load();
        return;
      }
      if (action === "refresh") {
        await load();
        return;
      }
      if (action === "logout") {
        await api("/api/logout", {});
        location.href = "/";
        return;
      }
      if (action === "prev" || action === "next") {
        if (action === "prev" && page === 1) return;
        if (action === "next" && (data.total !== void 0 ? page * 40 >= data.total : (((_a = data.items) == null ? void 0 : _a.length) || 0) < 40)) return;
        page += action === "next" ? 1 : -1;
        await load();
        return;
      }
      if (action === "copy-share") {
        try {
          await navigator.clipboard.writeText(location.origin + "/?anchor=" + anchorId + "#home");
          toast("页面链接已复制");
        } catch (e2) {
          toast("请手动复制页面上显示的链接");
        }
        return;
      }
      if (action === "qr") {
        modal("分享你的回馈空间", `<img class="anchor-qr" src="/api/anchor/qr?anchor=${anchorId}" width="260" height="260" alt="主播页面二维码"><p class="anchor-hint">扫码进入 ${esc(workspace.anchor.name)} 的回馈空间。临时内测网址变更后，请重新获取二维码。</p>`);
        return;
      }
      if (action === "gift-new") {
        giftModal();
        return;
      }
      if (["gift", "gift-copy", "gift-toggle"].includes(action)) {
        const g = data.items.find((g2) => g2.id === id);
        if (action === "gift-toggle") {
          await post("gift/save", __spreadProps(__spreadValues({}, g), { active: !g.active, exact_level: !!g.exact_level }));
          await load();
          toast("回馈状态已更新");
        } else giftModal(g, action === "gift-copy");
        return;
      }
      if (action === "banner-up") {
        if (id > 0) [banners[id - 1], banners[id]] = [banners[id], banners[id - 1]];
        $("#banner-list").innerHTML = bannerList();
        return;
      }
      if (action === "banner-remove") {
        banners.splice(id, 1);
        $("#banner-list").innerHTML = bannerList();
        return;
      }
      if (action === "fan") {
        const f = data.items.find((f2) => f2.id === id), d = await api(query("fan", { user: String(id) }));
        modal("粉丝详情", `<div class="anchor-summary"><b>${esc(f.nickname)} · @${esc(f.username)}</b><p>抖音：${esc(((_b = d.binding) == null ? void 0 : _b.nickname) || "暂无绑定")}<br>最近验证：${date((_c = d.lamp) == null ? void 0 : _c.updated_at)} · ${(_e = (_d = d.lamp) == null ? void 0 : _d.level) != null ? _e : "—"} 级</p>${table(["申请", "回馈", "提交时等级", "状态"], d.claims.map((c) => {
          var _a2;
          return `<tr><td>#${c.id}</td><td>${esc(c.gift_name)}</td><td>${(_a2 = c.level_snapshot) != null ? _a2 : "历史未记录"}</td><td>${pill(c.status)}</td></tr>`;
        }))}</div>`);
        return;
      }
      if (action === "fan-edit") {
        const f = data.items.find((f2) => f2.id === id);
        modal("备注与领取限制", `<form id="fan-form" class="anchor-form"><input type="hidden" name="userId" value="${id}"><label>内部备注<textarea name="note" maxlength="2000">${esc(f.note)}</textarea></label><label class="check-inline"><input type="checkbox" name="blocked" ${f.blocked ? "checked" : ""}>暂停该粉丝领取当前主播回馈</label><label>限制原因<textarea name="reason" maxlength="500">${esc(f.reason)}</textarea></label><button class="button primary">保存</button></form>`);
        return;
      }
      if (action === "claim") {
        const c = data.items.find((c2) => c2.id === id), events = await api(query("claim/events", { claim: String(id) }));
        modal("领取单 #" + id, `<div class="anchor-summary"><b>${esc(c.gift_name)} · ${esc(c.nickname)}</b><p>${pill(c.status)} · 提交时 ${(_f = c.level_snapshot) != null ? _f : "历史未记录"} 级<br>${esc(c.address_snapshot || "")}${c.requirements ? "<br>定制要求：" + esc(c.requirements) : ""}</p><details><summary>提交时回馈内容与规则</summary><pre>${esc(JSON.stringify(c.rules_snapshot, null, 2))}</pre></details><details open><summary>处理时间线</summary>${events.items.map((v) => "<p>" + date(v.created_at) + " · " + esc(v.action) + " " + esc(v.note) + "</p>").join("")}</details></div>${can("claims.write") ? actionForm([id], c) : ""}`);
        return;
      }
      if (action === "batch") {
        const ids = [...document.querySelectorAll("[data-claim]:checked")].map((n) => Number(n.dataset.claim));
        if (!ids.length) throw new Error("请先勾选申请");
        modal("批量处理", actionForm(ids));
        return;
      }
      if (action === "thread") {
        threadUser = id;
        section = "messages";
        page = 1;
        search = "";
        await post("messages/read", { userId: id });
        await load();
        return;
      }
      if (action === "older") {
        if (!threadBefore) return;
        const v = await api(query("messages", { user: String(threadUser), before: String(threadBefore) }));
        if (!v.items.length) {
          toast("没有更早的消息了");
          return;
        }
        threadItems = [...v.items, ...threadItems];
        threadBefore = threadItems[0].id;
        $("#thread-list").innerHTML = threadHtml();
        return;
      }
      if (action === "save-reply") {
        await post("reply/save", { content: $('#message-form [name="content"]').value });
        await load();
        toast("常用回复已保存");
        return;
      }
      if (action === "remove-reply") {
        await post("reply/remove", { id });
        await load();
        return;
      }
      if (action === "member-edit") {
        const m = data.items.find((m2) => m2.user_id === id), p = JSON.parse(m.permissions_json);
        $('#member-form [name="username"]').value = m.username;
        for (const c of document.querySelectorAll('[name="permission"]')) c.checked = p.includes(c.value);
        $("#member-form").scrollIntoView({ behavior: "smooth" });
        return;
      }
      if (action === "member-remove") {
        const m = data.items.find((m2) => m2.user_id === id);
        if (!await showConfirmation({ title: "撤销协助管理员", message: `撤销 ${m.username} 在当前主播下的权限？`, confirmText: "撤销权限", danger: true })) return;
        await post("member/remove", { username: m.username });
        await load();
        return;
      }
      if (action === "broadcast") {
        modal("向回馈申请人发送通知", `<form id="broadcast-form" class="anchor-form">${field("回馈编号", "giftId", giftFilter, "number", 'min="1" required')}<label>通知内容<textarea name="content" maxlength="2000" required></textarea></label><button class="button primary">发送通知</button></form>`);
        return;
      }
      if (action === "export") {
        const v = await api(query("export"));
        const safe = (v2) => {
          let s = String(v2 != null ? v2 : "");
          if (/^[\s]*[=+@\-\t\r]/.test(s)) s = "'" + s;
          return '"' + s.replaceAll('"', '""') + '"';
        };
        const rows = [["领取单", "账号", "昵称", "回馈", "类型", "提交等级", "收货地址", "定制要求", "状态", "快递公司", "运单号", "提交时间"], ...v.items.map((c) => [c.id, c.username, c.nickname, c.gift_name, kinds[c.kind], c.level_snapshot, c.address_snapshot, c.requirements, statuses[c.status], c.courier, c.tracking, date(c.created_at)])];
        const blob = new Blob(["\uFEFF" + rows.map((r) => r.map(safe).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }), url = URL.createObjectURL(blob), a = document.createElement("a");
        a.href = url;
        a.download = workspace.anchor.name + "-领取清单.csv";
        a.click();
        URL.revokeObjectURL(url);
        return;
      }
    });
  });
  document.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target, input = Object.fromEntries(new FormData(f));
    void run(async () => {
      if (f.id === "notifications-form") {
        await post("notifications", { events: [...f.querySelectorAll("[name=notification]:checked")].map((c) => c.value) });
        await load();
        toast("提醒设置已保存");
        return;
      }
      if (f.id === "enroll-form") {
        const v = await post("enroll", input);
        await bootstrap(v.id);
        toast("主播身份已开通");
        return;
      }
      if (f.id === "search-form") {
        search = input.search;
        page = 1;
        await load();
        return;
      }
      if (f.id === "profile-form") {
        await post("profile", __spreadProps(__spreadValues({}, input), { banners, avatar, paused: f.elements.paused.checked }));
        await load();
        toast("展示页与设置已保存");
        return;
      }
      if (f.id === "live-form") {
        await post("live", input);
        await load();
        toast("直播间归属已核对并更新");
        return;
      }
      if (f.id === "member-form") {
        await post("member/save", { username: input.username, permissions: [...f.querySelectorAll('[name="permission"]:checked')].map((c) => c.value) });
        await load();
        toast("权限已保存，立即生效");
        return;
      }
      if (f.id === "gift-form") {
        await post("gift/save", __spreadProps(__spreadValues({}, input), { id: editing.id, image: editing.image, file_id: editing.file_id, starts_at: input.starts_at ? (/* @__PURE__ */ new Date(input.starts_at + ":00+08:00")).getTime() : null, ends_at: input.ends_at ? (/* @__PURE__ */ new Date(input.ends_at + ":00+08:00")).getTime() : null, active: f.elements.active.checked, exact_level: f.elements.exact_level.checked }));
        $("#anchor-dialog").close();
        await load();
        toast("回馈礼已保存");
        return;
      }
      if (f.id === "fan-form") {
        await post("fan/save", __spreadProps(__spreadValues({}, input), { blocked: f.elements.blocked.checked }));
        $("#anchor-dialog").close();
        await load();
        toast("粉丝设置已保存");
        return;
      }
      if (f.id === "claim-action-form") {
        if (!await showConfirmation({ title: "确认处理申请", message: "请核对所选操作。发货表示已经实际寄出，驳回与取消会释放库存和领取名额。", confirmText: "确认处理" })) return;
        await post("claim/action", __spreadProps(__spreadValues({}, input), { ids: input.ids.split(",").map(Number) }));
        $("#anchor-dialog").close();
        await load();
        toast("申请已处理");
        return;
      }
      if (f.id === "message-form") {
        await post("message", { userId: threadUser, content: input.content });
        await load();
        toast("回复已发送");
        return;
      }
      if (f.id === "broadcast-form") {
        const v = await post("broadcast", input);
        $("#anchor-dialog").close();
        toast("已发送给 " + v.count + " 位申请人");
        return;
      }
    });
  });
  async function imageData(file, max = 1600) {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024) throw new Error("请选择 10MB 以内 PNG、JPG 或 WebP 图片");
    const bitmap = await createImageBitmap(file), c = document.createElement("canvas"), s = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    c.width = Math.max(1, Math.round(bitmap.width * s));
    c.height = Math.max(1, Math.round(bitmap.height * s));
    c.getContext("2d").drawImage(bitmap, 0, 0, c.width, c.height);
    bitmap.close();
    const result = c.toDataURL("image/webp", 0.85);
    if (result.length > 27e5) throw new Error("图片仍然过大，请选择较小图片");
    return result;
  }
  document.addEventListener("change", (e) => {
    const f = e.target;
    void run(async () => {
      if (f.id === "anchor-select") {
        anchorId = Number(f.value);
        await api("/api/preference", { anchorId });
        page = 1;
        threadUser = 0;
        search = "";
        await load();
        history.replaceState(null, "", "/anchor?anchor=" + anchorId);
        return;
      }
      const filters = { "status-filter": "status", "gift-filter": "gift", "fan-level": "level", "claim-level": "level", "claimed-filter": "claimed", "since-filter": "since" };
      if (filters[f.id]) {
        if (filters[f.id] === "status") status = f.value;
        if (filters[f.id] === "gift") giftFilter = f.value;
        if (filters[f.id] === "level") levelFilter = f.value;
        if (filters[f.id] === "claimed") claimedFilter = f.value;
        if (filters[f.id] === "since") sinceFilter = f.value ? String((/* @__PURE__ */ new Date(f.value + "T00:00:00+08:00")).getTime()) : "";
        page = 1;
        await load();
        return;
      }
      if (f.id === "quick-reply") {
        const reply = data.replies.find((r) => r.id === Number(f.value));
        if (reply) $('#message-form [name="content"]').value = reply.content;
        return;
      }
      if (f.id === "banner-upload") {
        if (banners.length + f.files.length > 8) throw new Error("最多上传 8 张宣传图");
        for (const file of f.files) banners.push(await imageData(file));
        $("#banner-list").innerHTML = bannerList();
        f.value = "";
        return;
      }
      if (f.id === "anchor-avatar" && f.files[0]) {
        avatar = await imageData(f.files[0], 384);
        let p = $("#avatar-preview");
        if (!p) {
          p = document.createElement("img");
          p.id = "avatar-preview";
          p.className = "anchor-preview";
          p.alt = "主播头像";
          f.after(p);
        }
        p.src = avatar;
        return;
      }
      if (f.id === "gift-image" && f.files[0]) {
        editing.image = await imageData(f.files[0]);
        $("#gift-preview").src = editing.image;
        return;
      }
      if (["gift-file", "delivery-file"].includes(f.id) && f.files[0]) {
        const file = f.files[0];
        if (file.size > 20 * 1024 * 1024) throw new Error("文件需小于 20MB");
        const statusNode = $(f.id === "delivery-file" ? "#delivery-file-state" : "#file-state");
        statusNode.textContent = "正在上传…";
        const data2 = await new Promise((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result).split(",")[1]);
          r.onerror = () => reject(new Error("读取文件失败"));
          r.readAsDataURL(file);
        });
        const v = await post(f.id === "delivery-file" ? "delivery/file" : "file", { name: file.name, data: data2 });
        if (f.id === "delivery-file") $("#claim-action-form [name=file_id]").value = v.id;
        else editing.file_id = v.id;
        statusNode.textContent = "已上传：" + v.name;
        return;
      }
    });
  });
  $("#anchor-dialog").addEventListener("close", () => editing = null);
  refreshTimer = setInterval(() => {
    var _a;
    if (!workspace || pending || document.hidden || $("#anchor-dialog").open || section === "profile" || section === "members" || section === "notifications" || section === "messages" && ((_a = $("#message-form textarea")) == null ? void 0 : _a.value) || ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) return;
    void run(load);
  }, 2e4);
  bootstrap().catch((e) => {
    $("#anchor-app").innerHTML = '<section class="anchor-empty"><h1>暂时无法打开工作台</h1><p>' + esc(e.message) + '</p><a class="button outline" href="/anchor">重试</a></section>';
  });
})();
