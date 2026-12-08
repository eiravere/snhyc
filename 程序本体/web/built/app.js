(() => {
  var __defProp = Object.defineProperty;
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
  function requestKey() {
    const values = new Uint8Array(16);
    crypto.getRandomValues(values);
    values[6] = values[6] & 15 | 64;
    values[8] = values[8] & 63 | 128;
    return [...values].map((v) => ("0" + v.toString(16)).slice(-2)).join("");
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
  var themeName = (value) => ["orange", "purple", "cyan", "rose"].includes(value) ? value : "purple";
  function passwordProblem(value) {
    return typeof value === "string" && value.length >= 8 && value.length <= 32 && !/[^A-Za-z0-9]/.test(value) && /[A-Za-z]/.test(value) && /\d/.test(value) ? "" : "密码需为8到32位，至少包含1位字母和1位数字";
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

  // web/app.js
  var $ = (selector) => document.querySelector(selector);
  var esc = (value) => String(value != null ? value : "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  var paths = {
    home: "M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z",
    gift: "M3 8h18v4H3Zm2 4v9h14v-9M12 8v13M12 8C5 8 5 2 8 2c3 0 4 6 4 6Zm0 0c7 0 7-6 4-6-3 0-4 6-4 6Z",
    user: "M20 21v-2a7 7 0 0 0-14 0v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
    mail: "M3 5h18v14H3Zm0 1 9 7 9-7",
    lamp: "M9 18h6m-5 3h4M8 14c-5-5-1-12 4-12s9 7 4 12l-1 2H9Z",
    chevron: "m9 5 7 7-7 7",
    back: "m15 5-7 7 7 7",
    close: "m6 6 12 12M6 18 18 6",
    check: "m5 12 4 4L19 6",
    clock: "M12 8v5l3 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z",
    heart: "M20 4c-4-3-8 1-8 1S8 1 4 4C-4 11 12 21 12 21S28 11 20 4Z",
    pin: "M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
    logout: "M9 3H4v18h5m6-14 5 5-5 5M8 12h12",
    refresh: "M20 8a9 9 0 1 0 1 8M20 2v6h-6",
    send: "m22 2-7 20-4-9-9-4Zm0 0L11 13",
    lock: "M5 10h14v11H5Zm3 0V6a4 4 0 0 1 8 0v4",
    star: "m12 2 3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1Z",
    copy: "M9 9h12v12H9ZM4 15H2V2h13v2"
  };
  var icon = (name) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name] || paths.star}"/></svg>`;
  var date = (value) => value ? new Date(value).toLocaleString("zh-CN", { hour12: false, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }) : "暂无信息";
  var labels = { locked: "未达标", available: "可领取", pending_review: "待审核", needs_info: "待补充信息", preparing: "制作／备货中", pending_ship: "待发货", pending_receive: "待收货", received: "已领取", cancelled: "已取消", rejected: "已驳回", abnormal: "异常" };
  function downloadClaim(id) {
    const a = document.createElement("a");
    a.href = "/api/download?claim=" + id;
    a.download = "";
    document.body.append(a);
    a.click();
    a.remove();
  }
  function claimCard(c) {
    const editable = ["pending_review", "needs_info", "preparing", "pending_ship"].includes(c.status), cancelable = ["pending_review", "needs_info", "pending_ship"].includes(c.status);
    return `<article class="claim-card"><img src="${esc(c.gift_image)}" alt="${esc(c.gift_name)}"><div><span class="claim-id">领取单 #${c.id} · ${date(c.created_at)}</span><h3>${esc(c.gift_name)}</h3><p>${esc(c.anchor_name)} · ${c.kind === "digital" ? "电子资料" : esc(c.address_snapshot || c.requirements)}</p><span class="status ${c.status}">${labels[c.status]}</span>${c.public_note ? "<p>" + esc(c.public_note) + "</p>" : ""}${c.tracking ? "<p>" + esc(c.courier) + " · " + esc(c.tracking) + "</p>" : ""}<div class="claim-controls"><button class="text-button" data-act="claim-timeline" data-id="${c.id}">处理进度</button>${editable ? '<button class="text-button" data-act="claim-edit" data-id="' + c.id + '">修改领取信息</button>' : ""}${cancelable ? '<button class="text-button" data-act="claim-cancel" data-id="' + c.id + '">取消申请</button>' : ""}${c.file_id && ["received", "pending_receive"].includes(c.status) ? '<a class="button primary" href="/api/download?claim=' + c.id + '" download>下载资料</a>' : ""}${c.status === "pending_receive" ? '<button class="button primary" data-act="receive" data-id="' + c.id + '">确认收货</button>' : ""}</div></div></article>`;
  }
  var state;
  var csrf = "";
  var authMode = "login";
  var anchorId = Number(new URLSearchParams(location.search).get("anchor")) || 0;
  var pending = false;
  var modalKind = "";
  var modalGift = 0;
  var requestKeys = /* @__PURE__ */ new Map();
  var versions = {};
  var updateTag = "";
  var polling = false;
  var page = () => location.hash.slice(1) || "home";
  var toastTimer;
  function toast(message) {
    $("#toast").textContent = message;
    $("#toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("#toast").hidden = true, 5500);
  }
  async function api(path, input) {
    const response = await fetchTimed(path, __spreadValues({ method: input === void 0 ? "GET" : "POST", headers: __spreadValues(__spreadValues({ "X-App-Client": "shinian" }, csrf ? { "X-CSRF-Token": csrf } : {}), input === void 0 ? {} : { "Content-Type": "application/json" }) }, input === void 0 ? {} : { body: JSON.stringify(input) }));
    let value;
    try {
      value = await response.json();
    } catch (e) {
      throw new Error("后台连接中断，请检查电脑是否仍在运行");
    }
    if (!response.ok) {
      if (response.status === 401 && !path.includes("login")) {
        state = null;
        csrf = "";
        if ($("#modal").open) closeModal();
        render();
      }
      const error = new Error(value.error || "操作未完成");
      error.code = value.code;
      throw error;
    }
    return value;
  }
  async function load(renderPage = true) {
    const result = await api("/api/session" + (anchorId ? "?anchor=" + anchorId : ""));
    csrf = result.csrf || "";
    state = result.authenticated ? result : null;
    versions = {};
    updateTag = "";
    if (state) anchorId = state.anchorId;
    else if ($("#modal").open) closeModal();
    if (renderPage) render();
  }
  function brand() {
    return '<div class="brand"><img src="/assets/mark.svg" alt=""><div><b>时念</b><span>粉丝回馈平台</span></div></div>';
  }
  function avatar(user, size = "") {
    return user.avatar ? `<img class="avatar ${size}" src="${esc(user.avatar)}" alt="头像">` : `<span class="avatar ${size}">${esc((user.nickname || user.name || "念").slice(0, 1))}</span>`;
  }
  function auth() {
    return `<div class="auth-shell"><section class="auth-story">${brand()}<div class="story-copy"><span class="eyebrow">每一份陪伴，都值得被记住</span><h1>把喜欢，<br>留在日常里<span>。</span></h1><p>连接你喜欢的主播，<br>发现属于你的专属回馈。</p></div><img class="auth-art" src="/assets/shinian-anniversary.jpg" alt="时念主播宣传图"><div class="story-foot">时念文化 <span>INTERNAL BETA · 内测版</span></div></section><section class="auth-panel"><div class="auth-card"><span class="beta">内测版</span><h2>${authMode === "login" ? "欢迎回来" : "开始你的时念旅程"}</h2><p class="muted">${authMode === "login" ? "登录账号，查看你的灯牌与回馈礼。" : "注册一个账号，让每一份心意有迹可循。"}</p><div class="auth-tabs"><button data-act="auth-login" class="${authMode === "login" ? "selected" : ""}">登录</button><button data-act="auth-register" class="${authMode === "register" ? "selected" : ""}">注册</button></div><form id="auth-form"><label>用户名<input name="username" autocomplete="username" placeholder="输入用户名" minlength="3" maxlength="32" pattern="[A-Za-z0-9_]{3,32}" required></label><label>密码<input name="password" type="password" autocomplete="${authMode === "login" ? "current-password" : "new-password"}" placeholder="请输入8到32位密码，至少包含1位字母和1位数字" maxlength="128" required></label>${authMode === "register" ? '<label>确认密码<input name="confirm" type="password" autocomplete="new-password" placeholder="再输入一次密码"  required></label>' : ""}<button class="button primary full" type="submit">${authMode === "login" ? "登录时念" : "创建账号"}</button><p class="form-note">账号可在电脑和手机上登录，数据同步保存。</p></form><div class="divider"><span>先看一看</span></div><button class="button soft full" data-act="demo">体验演示账号 ${icon("chevron")}</button><p class="form-note">演示灯牌和礼物仅供体验，不代表真实领取权益。</p></div><div class="auth-copyright">时念文化 · 用心回应每一份陪伴</div></section></div>`;
  }
  function nav(current) {
    return [["home", "home", "首页"], ["gifts", "gift", "回馈礼"], ["me", "user", "我的"]].map(([route, glyph, label]) => `<button class="nav-item ${current === route ? "active" : ""}" data-route="${route}" ${current === route ? 'aria-current="page"' : ""}>${icon(glyph)}<span>${label}</span>${route === "me" && state.unread ? '<i class="dot"></i>' : ""}</button>`).join("");
  }
  function shell() {
    const route = page(), current = ["profile", "contact", "binding", "inbox", "claims", "password"].includes(route) ? "me" : ["home", "gifts", "me"].includes(route) ? route : "home";
    const titles = { home: ["你的专属回馈空间", "让每一份陪伴，都有温暖的回响。"], gifts: ["把心意带回家", "一路相伴，解锁属于你的回馈礼。"], me: ["我的时念", "关于你，关于每一份被珍藏的心意。"], profile: ["个人中心", "完善你的资料，让心意准确送达。"], contact: ["联系方式", "留下方便联系到你的方式。"], binding: ["绑定灯牌", "连接你的抖音账号，获取专属灯牌。"], inbox: ["信箱", "与主播的每一次交流，都在这里。"], claims: ["领取记录", "记录每一份正在路上的心意。"], password: ["修改密码", "保护你的账号，保留每一份陪伴。"] };
    const title = titles[route] || titles.home;
    return `<div class="layout"><aside class="sidebar">${brand()}<div class="nav-caption">我的空间</div><nav>${nav(current)}</nav><div class="sidebar-bottom"><div class="tiny-flower">✳</div><p>陪伴有回响<br><span>心意有归处</span></p><span class="beta">INTERNAL BETA</span></div></aside><div class="workspace"><header class="topbar"><div class="mobile-brand">${brand()}</div><div class="breadcrumb">我的空间 <span>/</span> ${title[0]}</div><div class="top-actions"><span class="beta">内测版</span><button class="icon-button" data-route="inbox" aria-label="打开信箱">${icon("mail")}${state.unread ? '<i class="dot"></i>' : ""}</button><button class="user-trigger" data-route="me">${avatar(state.user, "small")}<span>${esc(state.user.nickname)}</span></button></div></header><main><div class="page-heading"><div>${!["home", "gifts", "me"].includes(route) ? '<button class="back-link" data-route="me">' + icon("back") + "返回我的</button>" : ""}<h1>${title[0]}</h1><p>${title[1]}</p></div><button class="anchor-switch" data-act="anchors"><span class="anchor-mini">${esc(state.anchor.name.slice(0, 1))}</span><span><small>当前主播</small><b>${esc(state.anchor.name)}${state.anchor.is_demo ? " <em>演示</em>" : ""}</b></span>${icon("chevron")}</button></div>${state.user.is_demo ? '<div class="demo-banner">' + icon("star") + '演示体验中 · 灯牌等级为模拟数据，礼物和资料仅用于测试。<button data-act="logout">退出体验</button></div>' : ""}${content(route)}</main><footer class="page-footer"><span>时念文化 · 让陪伴被看见</span><span>内测版本</span></footer></div><nav class="mobile-nav">${nav(current)}</nav></div>`;
  }
  function stats() {
    var _a;
    const visible = state.binding || state.user.is_demo, lamp = state.lamp;
    return `<div class="stats-grid"><article class="stat-card"><span class="stat-icon peach">${icon("user")}</span><div><p>粉丝名字</p><b>${visible ? esc(((_a = state.binding) == null ? void 0 : _a.nickname) || "体验粉丝") : "暂无信息"}</b><span>${visible ? "已连接的抖音身份" : "绑定抖音账号后显示"}</span></div></article><article class="stat-card"><span class="stat-icon green">${icon("lamp")}</span><div><p>我的灯牌</p><b>${visible && lamp ? `${lamp.level}<small> 级</small>` : "暂无信息"}</b><span>${visible && lamp ? esc(state.anchor.name) + "的粉丝团" : "获取当前主播的灯牌后显示"}</span></div>${visible && lamp ? '<span class="level-mark">LV.' + lamp.level + "</span>" : ""}</article><article class="stat-card"><span class="stat-icon lavender">${icon("clock")}</span><div><p>更新时间</p><b class="time-value">${visible ? date(lamp == null ? void 0 : lamp.updated_at) : "暂无信息"}</b><span>来自灯牌获取记录</span></div><button class="small-link" data-route="binding">更新 ${icon("refresh")}</button></article></div>`;
  }
  function giftCard(gift) {
    return `<article class="gift-card"><button class="gift-image" data-act="gift" data-id="${gift.id}" aria-label="查看${esc(gift.name)}"><img src="${esc(gift.image)}" alt="${esc(gift.name)}" loading="lazy"><span class="requirement">${icon("lamp")} ${gift.level} 级灯牌</span></button><div class="gift-body"><div class="gift-name"><h3>${esc(gift.name)}</h3><span class="status ${gift.status}">${labels[gift.status]}</span></div><p>${esc(gift.description)}</p><div class="gift-bottom"><span>每人可领 ${gift.max_claims} 次</span><button data-act="gift" data-id="${gift.id}" class="text-button">查看详情 ${icon("chevron")}</button></div></div></article>`;
  }
  function empty(title, description, glyph = "gift") {
    return `<div class="empty-state">${icon(glyph)}<h3>${title}</h3><p>${description}</p></div>`;
  }
  function content(route) {
    if (route === "home") return `${homeHero()}${stats()}${!state.binding && !state.user.is_demo ? '<div class="binding-tip"><span class="stat-icon peach">' + icon("lamp") + '</span><div><b>点亮你的专属回馈</b><p>绑定抖音账号并获取灯牌等级，查看可以领取的礼物。</p></div><button class="button outline" data-route="binding">去绑定灯牌</button></div>' : ""}<section class="section"><div class="section-heading"><div><span class="eyebrow">A LITTLE SOMETHING FOR YOU</span><h2>陪伴，值得一份心意</h2></div><button class="text-button" data-route="gifts">全部回馈礼 ${icon("chevron")}</button></div>${state.gifts.length ? '<div class="gift-grid">' + state.gifts.slice(0, 3).map(giftCard).join("") + "</div>" : empty("心意正在准备中", "主播还没有发布回馈礼，稍后再来看看。")}</section>`;
    if (route === "gifts") return `${stats()}<div class="section-heading gift-heading"><div><h2>${esc(state.anchor.name)}的回馈礼 <span class="count">${state.gifts.length}</span></h2><p class="muted">达到对应灯牌等级后即可领取，发货时间由主播安排。</p></div><button class="button outline" data-route="claims">${icon("gift")} 领取记录</button></div>${state.gifts.length ? '<div class="gift-grid gifts-page">' + state.gifts.map(giftCard).join("") + "</div>" : empty("还没有回馈礼", "礼物的名称、图片、简介、等级和次数将由主播端配置。")}<div class="rules-note">${icon("heart")} 领取前请在个人中心填写收货地址；每项礼物的可领取次数由主播设置。</div>`;
    if (route === "me") return `<div class="me-layout"><section class="identity-card"><div class="identity-glow"></div>${avatar(state.user, "large")}<h2>${esc(state.user.nickname)}</h2><p>@${esc(state.user.username)}</p><span class="binding-pill">${icon("lamp")} ${state.user.is_demo ? "演示账号" : state.binding ? "已绑定抖音" : "尚未绑定抖音"}</span><div class="identity-divider"></div><p class="identity-bio">${esc(state.user.bio || "写下一句话，介绍独一无二的你。")}</p><button class="button outline" data-route="profile">编辑个人资料</button></section><section class="menu-card">${[["profile", "user", "个人中心", "昵称、生日、个性签名与收货地址"], ["contact", "mail", "联系方式", "邮箱与电话号码"], ["binding", "lamp", "绑定灯牌", "连接抖音账号与更新灯牌等级"], ["claims", "gift", "领取记录", "查看礼物进度与确认收货"], ["inbox", "mail", "信箱", "与主播沟通，无需绑定邮箱"], ["password", "lock", "修改密码", "验证原密码后设置新密码"]].map(([route2, glyph, title, sub]) => `<button class="menu-row" data-route="${route2}"><span class="menu-icon">${icon(glyph)}</span><span><b>${title}${route2 === "inbox" && state.unread ? '<i class="unread-count">' + state.unread + "</i>" : ""}</b><small>${sub}</small></span>${icon("chevron")}</button>`).join("")}<button class="menu-row logout" data-act="logout"><span class="menu-icon">${icon("logout")}</span><span><b>${state.user.is_demo ? "退出演示体验" : "退出登录"}</b></span>${icon("chevron")}</button></section></div>`;
    if (route === "profile") return `<section class="form-card"><div class="form-card-heading"><h2>个人资料</h2><span class="muted">信息仅用于你的账号与礼物寄送</span></div><div class="avatar-edit">${avatar(state.user, "medium")}<div><label class="button outline file-button">更换头像<input type="file" id="avatar-input" accept="image/png,image/jpeg,image/webp" hidden></label><p>PNG、JPG 或 WebP，系统会自动缩小图片</p></div></div><form id="profile-form"><div class="form-grid"><label>昵称<input name="nickname" value="${esc(state.user.nickname)}" maxlength="40" required></label><label>性别<select name="gender">${["", "男", "女", "不透露"].map((value) => `<option value="${value}" ${state.user.gender === value ? "selected" : ""}>${value || "请选择"}</option>`).join("")}</select></label><label>生日<input type="date" name="birthday" value="${esc(state.user.birthday)}" max="${businessToday()}"></label></div><label>个性签名<textarea name="bio" rows="2" maxlength="200" placeholder="写下一句关于你的话">${esc(state.user.bio)}</textarea></label><label id="address-field">收货地址 <span class="field-note">领取礼物前需填写</span><textarea name="address" rows="3" maxlength="500" placeholder="请填写完整收货地址，以及方便寄送的收件人和联系电话">${esc(state.user.address)}</textarea></label><div class="form-actions"><span>${icon("lock")} 你的资料会保存在账号下</span><button class="button primary" type="submit">保存个人资料</button></div></form></section>`;
    if (route === "contact") return `<section class="form-card narrow"><h2>联系方式</h2><p class="muted">这两项均为选填，不影响使用站内信。</p><form id="contact-form"><label>邮箱<input name="email" type="email" value="${esc(state.user.email)}" placeholder="填写你的邮箱" maxlength="160"></label><label>电话号码<input name="phone" type="tel" value="${esc(state.user.phone)}" placeholder="填写你的电话号码" maxlength="32"></label><div class="form-actions"><span></span><button class="button primary" type="submit">保存联系方式</button></div></form></section>`;
    if (route === "password") return passwordPage();
    if (route === "binding") return bindingPage();
    if (route === "inbox") return `<section class="inbox-card"><div class="inbox-header"><span class="anchor-mini">${esc(state.anchor.name.slice(0, 1))}</span><div><b>${esc(state.anchor.name)}</b><p>${state.anchor.is_demo ? "演示主播 · 当前不会自动回复" : "站内信 · 主播回复后会显示在这里"}</p></div><span class="mail-label">${icon("mail")} 站内信</span></div>${state.hasOlderMessages ? '<button class="text-button load-older" data-act="older-messages">加载更早消息</button>' : ""}<div class="messages" id="message-list">${state.messages.length ? state.messages.map((message) => `<div class="message ${message.sender}">${message.sender === "system" ? '<span class="system-label">' + icon("gift") + " 领取提醒</span>" : ""}<p>${esc(message.content)}</p><time>${date(message.created_at)}</time></div>`).join("") : empty("从一句问候开始", "你可以向主播咨询礼物、发货进度，或分享你的心意。", "mail")}</div><form id="message-form"><label class="sr-only" for="message-content">消息内容</label><textarea id="message-content" name="content" rows="2" maxlength="2000" placeholder="给主播发一条消息…" required></textarea><div><span>无需绑定邮箱</span><button class="button primary" type="submit">${icon("send")} 发送消息</button></div></form></section>`;
    if (route === "claims") return `<section class="claims-list">${(state.claims || []).map(claimCard).join("") || empty("还没有领取记录", "去回馈礼看看有哪些属于你的心意。")}</section>`;
    return content("home");
  }
  function bindingPage() {
    var _a;
    const c = state.challenge, b = state.binding, collector = state.collector, active = ["resolving", "connecting", "listening"].includes(collector.state);
    if (state.user.is_demo) return `<section class="form-card narrow"><div class="demo-empty">${icon("lamp")}<h2>这里是演示灯牌</h2><p>演示账号已提供 8 级模拟灯牌，方便体验礼物领取。<br>获取真实灯牌，请退出演示并注册你的账号。</p><button class="button primary" data-act="logout">退出演示体验</button></div></section>`;
    const states = { idle: "尚未开始", resolving: "正在读取直播间", connecting: "正在连接", listening: "正在等待你的灯牌", complete: "灯牌已更新", error: "连接未完成", timeout: "本次读取已结束" };
    return `<div class="binding-layout"><section class="form-card"><div class="step-title"><span>1</span><div><h2>绑定抖音账号</h2><p>通过简介中的随机校验码，核对你的抖音身份。</p></div>${b ? '<span class="status available">已绑定</span>' : ""}</div>${b ? `<div class="verified-account">${icon("check")}<div><b>${esc(b.nickname || "已验证抖音账号")}</b><p>${date(b.verifiedAt)} 通过简介校验</p></div><button class="text-button" data-act="reverify">重新验证简介</button><button class="text-button danger-text" data-act="unbind">解除绑定</button></div>` : `<form id="binding-form"><label>抖音个人主页链接<textarea name="url" rows="2" placeholder="粘贴自己的抖音主页分享链接" required>${esc((c == null ? void 0 : c.url) || "")}</textarea></label><button class="button primary" type="submit">${c ? "重新获取随机校验码" : "获取随机校验码"}</button></form>${c ? `<div class="challenge-box"><div><span>本次随机校验码</span><span>${c.status === "expired" ? "已过期" : c.status === "verified" ? "已验证" : "有效期至 " + date(c.expiresAt)}</span></div><div class="code-row"><strong>${esc(c.code)}</strong><button class="icon-button" data-act="copy-code" aria-label="复制校验码">${icon("copy")}</button></div><p>复制此码，放在抖音简介第一行最前面。保存后回到这里检查。</p><button class="button dark full" data-act="verify" ${c.status !== "waiting" ? "disabled" : ""}>我已修改简介，开始校验</button></div>` : ""}`}</section><section class="form-card"><div class="step-title"><span>2</span><div><h2>获取主播灯牌</h2><p>当前主播：${esc(state.anchor.name)}</p></div></div><div class="lamp-preview"><span class="lamp-orbit">${icon("lamp")}</span><div><b>${state.lamp ? state.lamp.level + "<small> 级</small>" : "待获取"}</b><p>更新时间：${date((_a = state.lamp) == null ? void 0 : _a.updated_at)}</p></div></div><div class="collector-status ${collector.state === "error" ? "error-note" : ""}"><span class="${active ? "pulse" : ""}"></span>${states[collector.state] || "尚未开始"}${collector.messages ? " · " + collector.messages + " 条互动消息" : ""}</div>${collector.error ? '<p class="error-note">' + esc(collector.error) + "</p>" : ""}<p class="form-note align-left">直播间链接由主播端提供。程序会从正常互动消息中识别你的账号与对应主播的灯牌；无需发送特殊校验弹幕。未读到数据不会当作零级。</p><button class="button ${active ? "outline" : "primary"} full" data-act="${active ? "stop-lamp" : "start-lamp"}" ${!b ? "disabled" : ""}>${active ? "停止本次读取" : state.lamp ? "更新灯牌等级" : "开始获取灯牌"}</button></section></div>`;
  }
  function render() {
    var _a, _b, _c, _d, _e, _f;
    $("#app").innerHTML = state ? shell() : auth();
    if (state && page() === "binding" && state.binding && state.challenge && state.challenge.status !== "verified") {
      const c = state.challenge, proof = document.createElement("div");
      proof.className = "challenge-box";
      proof.innerHTML = "<div><span>重新验证简介 · 有效期至 " + date(c.expiresAt) + '</span></div><div class="code-row"><strong>' + esc(c.code) + '</strong><button class="icon-button" data-act="copy-code" aria-label="复制校验码">' + icon("copy") + '</button></div><p>将本次随机码放在抖音简介最前面，保存后点击校验。重新验证同一账号会保留灯牌。</p><button class="button dark full" data-act="verify" ' + (c.status !== "waiting" ? "disabled" : "") + ">我已修改简介，开始校验</button>";
      (_a = $(".binding-layout .form-card")) == null ? void 0 : _a.append(proof);
    }
    if (state && page() === "home") {
      if (state.anchor.announcement || state.anchor.paused) {
        const notice = document.createElement("section");
        notice.className = "form-card anchor-notice";
        notice.innerHTML = "<h2>" + (state.anchor.paused ? "暂停新申请" : "主播公告") + "</h2><p>" + esc([state.anchor.paused ? state.anchor.pause_reason : "", state.anchor.announcement].filter(Boolean).join("\n")) + "</p>";
        (_b = $(".page-heading")) == null ? void 0 : _b.after(notice);
      }
    }
    if (state && page() === "me") {
      if (!state.user.is_demo) {
        const entry = document.createElement("a");
        entry.href = "/anchor?anchor=" + anchorId;
        entry.className = "menu-row admin-entry-link";
        entry.innerHTML = '<span class="menu-icon">' + icon("star") + "</span><span><b>主播工作台</b><small>开通主播身份或管理受邀主播的回馈</small></span>" + icon("chevron");
        (_c = $(".menu-card")) == null ? void 0 : _c.prepend(entry);
      }
      const badge = document.createElement("span");
      badge.className = "status " + (["admin", "founder"].includes(state.user.role) ? "available" : "received");
      badge.textContent = state.user.role === "founder" ? "创始人" : state.user.role === "admin" ? "平台管理员" : "普通用户";
      (_d = $(".identity-card h2")) == null ? void 0 : _d.after(badge);
      if (["admin", "founder"].includes(state.user.role)) {
        const entry = document.createElement("a");
        entry.href = "/admin";
        entry.className = "menu-row admin-entry-link";
        entry.innerHTML = '<span class="menu-icon">' + icon("lock") + "</span><span><b>管理后台</b><small>管理用户、主播、礼物与领取记录</small></span>" + icon("chevron");
        (_e = $(".menu-card")) == null ? void 0 : _e.prepend(entry);
      }
    }
    if (!state && authMode === "register") {
      const note = document.createElement("p");
      note.className = "form-note";
      note.textContent = "这里仅注册普通用户账号，管理员由平台单独授权。";
      (_f = $("#auth-form")) == null ? void 0 : _f.append(note);
    }
  }
  function openModal(kind, id = 0) {
    var _a;
    modalKind = kind;
    modalGift = id;
    const dialog = $("#modal");
    if (kind === "anchors") dialog.innerHTML = `<button class="modal-close icon-button" data-act="close" aria-label="关闭">${icon("close")}</button><span class="eyebrow">选择你喜欢的主播</span><h2>去谁的回馈空间？</h2><p class="muted">首页、回馈礼和信箱会随主播一起切换。</p><div class="anchor-list">${state.anchors.map((anchor) => `<button class="anchor-option ${anchor.id === anchorId ? "chosen" : ""}" data-act="select-anchor" data-id="${anchor.id}"><span class="anchor-avatar ${esc(themeName(anchor.theme))}">${esc(anchor.name.slice(0, 1))}</span><span><b>${esc(anchor.name)}${anchor.is_demo ? " <em>演示</em>" : ""}</b><small>${esc(anchor.intro)}</small></span>${icon(anchor.id === anchorId ? "check" : "chevron")}</button>`).join("")}</div>`;
    if (kind === "gift") {
      const gift = state.gifts.find((value) => value.id === id);
      if (!gift) return;
      const claimable = gift.eligible && gift.remaining > 0 && !gift.unavailable;
      dialog.innerHTML = `<button class="modal-close icon-button" data-act="close" aria-label="关闭">${icon("close")}</button><img class="detail-image" src="${esc(gift.image)}" alt="${esc(gift.name)}"><div class="detail-heading"><span class="requirement">${icon("lamp")} ${gift.level} 级灯牌</span><span class="status ${gift.status}">${labels[gift.status]}</span></div><h2>${esc(gift.name)}</h2><p class="detail-description">${esc(gift.description)}</p><div class="detail-rules"><div><span>来自主播</span><b>${esc(state.anchor.name)}</b></div><div><span>领取次数</span><b>已领 ${(_a = gift.used) != null ? _a : gift.claims.length} / ${gift.max_claims} 次（累计）</b></div><div><span>我的灯牌</span><b>${state.lamp ? state.lamp.level + " 级" : "暂无信息"}</b></div><div><span>发货时间</span><b>${gift.kind === "digital" ? "领取后直接下载" : "由主播安排"}</b></div></div>${gift.instructions ? '<p class="detail-description">' + esc(gift.instructions) + "</p>" : ""}${gift.kind === "custom" ? '<label>定制要求<textarea id="custom-requirements" maxlength="2000" required></textarea></label>' : ""}${gift.stock_remaining !== null ? '<p class="form-note">剩余库存：' + gift.stock_remaining + "</p>" : ""}${gift.claims.length ? '<div class="mini-claims">' + gift.claims.map((claim) => `<div><span>#${claim.id} · ${date(claim.created_at)}</span><span class="status ${claim.status}">${labels[claim.status]}</span>${claim.status === "pending_receive" ? `<button class="small-link" data-act="receive" data-id="${claim.id}">确认收货</button>` : ""}</div>`).join("") + "</div>" : ""}<button class="button ${claimable ? "primary" : "disabled-button"} full" data-act="claim" data-id="${gift.id}" ${!claimable ? "disabled" : ""}>${claimable ? gift.claims.length ? "再领一份" : "领取这份心意" : gift.unavailable || (!gift.eligible ? "灯牌等级未达标" : "已达到累计领取上限")}</button>${!state.binding && !state.user.is_demo ? '<button class="text-button full under-button" data-route="binding">去绑定灯牌</button>' : ""}<p class="form-note">${gift.kind === "digital" ? "领取后可直接下载，重复下载不消耗次数。" : gift.manual_review ? "提交后等待主播手动审核，发货前可在领取记录修改信息。" : "领取后进入待发货，发货前可修改信息。"}次数累计计算，不随时间刷新。</p>`;
    }
    if (!dialog.open) openDialog(dialog);
  }
  function closeModal() {
    $("#modal").close();
    modalKind = "";
  }
  function updateAnchorUrl(id) {
    const url = new URL(location.href);
    if (id) url.searchParams.set("anchor", String(id));
    else url.searchParams.delete("anchor");
    history.replaceState(null, "", url.pathname + url.search + url.hash);
  }
  async function selectAnchor(id) {
    await api("/api/preference", { anchorId: id });
    anchorId = id;
    if ($("#modal").open) closeModal();
    await load();
    updateAnchorUrl(anchorId);
  }
  async function perform(task, button) {
    if (pending) return;
    pending = true;
    if (button) {
      button.disabled = true;
      button.dataset.original = button.innerHTML;
      button.textContent = "处理中…";
    }
    try {
      await task();
    } catch (error) {
      toast(error.name === "TimeoutError" ? "操作超时，请稍后检查结果再重试" : error.message);
      if (error.code === "ADDRESS_REQUIRED") {
        closeModal();
        location.hash = "profile";
        setTimeout(() => {
          var _a;
          return (_a = $('[name="address"]')) == null ? void 0 : _a.focus();
        }, 50);
      }
    } finally {
      pending = false;
      if (button == null ? void 0 : button.isConnected) {
        button.disabled = false;
        button.innerHTML = button.dataset.original;
      }
    }
  }
  document.addEventListener("click", (event) => {
    const route = event.target.closest("[data-route]");
    if (route) {
      if ($("#modal").open) closeModal();
      location.hash = route.dataset.route;
      return;
    }
    const button = event.target.closest("[data-act]");
    if (!button) return;
    const action = button.dataset.act, id = Number(button.dataset.id);
    if (action === "auth-login" || action === "auth-register") {
      authMode = action === "auth-login" ? "login" : "register";
      render();
      return;
    }
    if (action === "close") {
      closeModal();
      return;
    }
    if (action === "anchors") {
      openModal("anchors");
      return;
    }
    if (action === "gift") {
      openModal("gift", id);
      return;
    }
    if (["claim-timeline", "claim-edit", "claim-cancel"].includes(action)) {
      perform(async () => {
        const c = state.claims.find((c2) => c2.id === id);
        if (!c) return;
        if (action === "claim-cancel") {
          if (!await showConfirmation({ title: "取消申请", message: "取消后会返还本次领取名额和库存。", confirmText: "确认取消", danger: true })) return;
          await api("/api/claim/cancel", { claimId: id });
          await load();
          toast("申请已取消");
          return;
        }
        const dialog = $("#modal");
        modalKind = action;
        if (action === "claim-edit") dialog.innerHTML = `<button class="modal-close icon-button" data-act="close" aria-label="关闭">${icon("close")}</button><h2>修改领取单 #${id}</h2><form id="claim-edit-form"><input type="hidden" name="claimId" value="${id}">${c.kind === "physical" ? '<label>本次收货地址、收件人及联系电话<textarea name="address" maxlength="500" required>' + esc(c.address_snapshot) + "</textarea></label>" : ""}${c.kind === "custom" ? '<label>定制要求<textarea name="requirements" maxlength="2000" required>' + esc(c.requirements) + "</textarea></label>" : ""}<p class="form-note">修改仅用于这张领取单。发货后不可修改，特殊情况请通过站内信联系主播。</p><button class="button primary" type="submit">保存领取信息</button></form>`;
        else {
          const events = await api("/api/claim/events?claim=" + id), names = { approve: "审核通过", supplement: "补充信息", reject: "申请驳回", cancel: "申请取消", prepare: "开始制作／备货", ready: "制作完毕", ship: "已发货", abnormal: "异常处理", resend: "已补发", note: "更新说明" };
          dialog.innerHTML = `<button class="modal-close icon-button" data-act="close" aria-label="关闭">${icon("close")}</button><h2>领取单 #${id} 的进度</h2><div class="claim-timeline">${events.items.map((v) => "<p><small>" + date(v.created_at) + "</small><br><b>" + esc(names[v.action] || v.action) + "</b><br>" + esc(v.note) + "</p>").join("") || "<p>历史领取单尚无详细处理记录。</p>"}</div>`;
        }
        if (!dialog.open) openDialog(dialog);
      }, button);
      return;
    }
    if (action === "copy-code") {
      navigator.clipboard.writeText(state.challenge.code).then(() => toast("校验码已复制，请放到简介开头")).catch(() => toast("请长按或选中校验码，手动复制"));
      return;
    }
    perform(async () => {
      var _a, _b;
      if (action === "demo") {
        await api("/api/demo", {});
        await load(false);
        const demoAnchor = state.anchors.find((anchor) => anchor.is_demo);
        if (demoAnchor) await selectAnchor(demoAnchor.id);
        else await load();
        return;
      }
      if (action === "logout") {
        await api("/api/logout", {});
        state = null;
        csrf = "";
        anchorId = 0;
        versions = {};
        updateTag = "";
        updateAnchorUrl(0);
        if ($("#modal").open) closeModal();
        location.hash = "home";
        render();
        return;
      }
      if (action === "select-anchor") {
        await selectAnchor(id);
        return;
      }
      if (action === "older-messages") {
        const list = $("#message-list"), height = (list == null ? void 0 : list.scrollHeight) || 0, scroll = (list == null ? void 0 : list.scrollTop) || 0;
        const result = await api("/api/messages?anchor=" + anchorId + "&before=" + (((_a = state.messages[0]) == null ? void 0 : _a.id) || 0));
        state.messages = mergeMessages(result.items, state.messages);
        state.hasOlderMessages = result.hasOlder;
        renderMessages();
        if (list) list.scrollTop = scroll + list.scrollHeight - height;
        return;
      }
      if (action === "claim") {
        if (!requestKeys.has(id)) requestKeys.set(id, requestKey());
        const result = await api("/api/claim", { giftId: id, requestKey: requestKeys.get(id), requirements: ((_b = $("#custom-requirements")) == null ? void 0 : _b.value) || "" });
        requestKeys.delete(id);
        await load();
        if (result.digital) {
          closeModal();
          location.hash = "claims";
          render();
          downloadClaim(result.claimId);
          toast("电子资料已领取，可在领取记录中再次下载");
        } else {
          openModal("gift", id);
          toast("申请已提交，请在领取记录查看进度");
        }
        return;
      }
      if (action === "receive") {
        if (!await showConfirmation({ title: "确认收货", message: "请确认你已实际收到这份礼物。确认后，该领取单会标记为已领取。", confirmText: "我已收到礼物" })) return;
        await api("/api/receive", { claimId: id });
        await load();
        if (modalKind === "gift") openModal("gift", modalGift);
        toast("已确认收货，谢谢你的陪伴");
        return;
      }
      if (action === "reverify") {
        await api("/api/binding/start", { url: state.binding.url });
        await load();
        toast("已生成新简介码，原有灯牌继续保留");
        return;
      }
      if (action === "verify") {
        const result = await api("/api/binding/verify", {});
        await load();
        toast(result.avatarSynced ? "绑定成功，已同步抖音头像" : "绑定成功；头像暂未同步，可在个人中心手动设置");
        return;
      }
      if (action === "unbind") {
        if (!await showConfirmation({ title: "解除抖音绑定", message: "解除后会清除当前灯牌信息，已有领取记录会保留。需要重新验证才能获取灯牌。", confirmText: "确认解除", danger: true })) return;
        await api("/api/binding/remove", {});
        await load();
        return;
      }
      if (action === "start-lamp") {
        await api("/api/lamp/start", { anchorId });
        await load();
        toast("已开始读取，请保持主播正在直播");
        return;
      }
      if (action === "stop-lamp") {
        await api("/api/lamp/stop", {});
        await load();
        return;
      }
    }, button);
  });
  document.addEventListener("invalid", (event) => {
    var _a, _b;
    const field = event.target;
    if (field.type === "password" && (((_a = field.form) == null ? void 0 : _a.id) === "auth-form" && authMode === "register" || ((_b = field.form) == null ? void 0 : _b.id) === "password-form" && field.name !== "currentPassword")) {
      event.preventDefault();
      toast("密码设置不规范，请重新设置");
    }
  }, true);
  document.addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.target, input = Object.fromEntries(new FormData(form)), button = form.querySelector('button[type="submit"]');
    perform(async () => {
      if (form.id === "claim-edit-form") {
        await api("/api/claim/edit", input);
        closeModal();
        await load();
        toast("领取信息已更新并通知主播");
        return;
      }
      if (form.id === "auth-form") {
        if (authMode === "register") {
          const problem = passwordProblem(input.password) || passwordProblem(input.confirm);
          if (problem) throw new Error(problem);
          if (input.password !== input.confirm) throw new Error("两次输入的密码不一致");
        }
        await api("/api/" + authMode, input);
        await load();
        return;
      }
      if (form.id === "password-form") {
        const problem = passwordProblem(input.newPassword) || passwordProblem(input.confirmPassword);
        if (problem) throw new Error(problem);
        if (input.newPassword !== input.confirmPassword) throw new Error("两次新密码不一致");
        await api("/api/password", input);
        await load();
        toast("密码已修改，其他设备的登录已退出");
        return;
      }
      if (form.id === "profile-form") {
        await api("/api/profile", input);
        await load();
        toast("个人资料已保存");
        return;
      }
      if (form.id === "contact-form") {
        await api("/api/contact", input);
        await load();
        toast("联系方式已保存");
        return;
      }
      if (form.id === "binding-form") {
        await api("/api/binding/start", input);
        await load();
        toast("已生成本次随机校验码");
        return;
      }
      if (form.id === "message-form") {
        await api("/api/message", { anchorId, content: input.content });
        form.reset();
        await load();
        $("#message-list").scrollTop = $("#message-list").scrollHeight;
        toast("消息已发送");
        return;
      }
    }, button);
  });
  document.addEventListener("change", (event) => {
    if (event.target.id !== "avatar-input") return;
    const file = event.target.files[0];
    if (!file) return;
    perform(async () => {
      if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024) throw new Error("请选择 10MB 以内的 PNG、JPG 或 WebP 图片");
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement("canvas"), scale = Math.min(1, 384 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      await api("/api/avatar", { image: canvas.toDataURL("image/webp", 0.85) });
      await load();
      toast("头像已更新");
    });
  });
  $("#modal").addEventListener("click", (event) => {
    if (event.target === $("#modal")) {
      const rect = $("#modal").getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeModal();
    }
  });
  $("#modal").addEventListener("close", () => {
    modalKind = "";
  });
  window.addEventListener("hashchange", () => {
    render();
    window.scrollTo(0, 0);
    if (page() === "inbox" && state) void api("/api/messages/read", { anchorId }).catch(() => {
    });
  });
  setInterval(pollUpdates, 4e3);
  load().catch((error) => {
    $("#app").innerHTML = '<div class="startup-error"><h2>暂时无法连接后台</h2><p>' + esc(error.message) + '</p><button class="button primary" data-act="retry">重新连接</button></div>';
  });
  document.addEventListener("click", (event) => {
    if (event.target.closest('[data-act="retry"]')) load().catch((error) => toast(error.message));
  });
  function homeHero() {
    if (state.anchor.banner) {
      const banners = JSON.parse(state.anchor.banners_json || "[]");
      return '<section class="artwork-hero"><img class="full-promo" src="' + esc(state.anchor.banner) + '" alt="' + esc(state.anchor.name) + '的宣传图" fetchpriority="high"><div class="promo-meta"><div><span class="eyebrow">专属回馈空间</span><h2>' + esc(state.anchor.name) + '</h2></div><button class="button primary" data-route="gifts">探索回馈礼 ' + icon("gift") + "</button></div></section>" + (banners.length > 1 ? '<section class="promo-gallery">' + banners.slice(1).map((src) => '<img src="' + esc(src) + '" alt="主播宣传图" loading="lazy">').join("") + "</section>" : "") + (state.anchor.live_url ? '<p class="live-entry"><a class="button outline" href="' + esc(state.anchor.live_url) + '" target="_blank" rel="noopener noreferrer">前往主播直播间</a></p>' : "");
    }
    return '<section class="hero"><div class="hero-copy"><span class="hero-tag">' + esc(state.anchor.name) + "</span><h2>让陪伴，<br>都有回响。</h2><p>" + esc(state.anchor.intro || "期待与你相遇") + '</p><button class="button primary" data-route="gifts">查看回馈礼</button><small>宣传图待主播上传</small></div><img class="hero-art" src="/assets/hero.svg" alt="页面示意插画"></section>';
  }
  function passwordPage() {
    if (state.user.is_demo) return '<section class="form-card narrow"><h2>演示账号不设置密码</h2><p class="muted">请注册自己的账号后使用此功能。</p></section>';
    return '<section class="form-card narrow"><h2>修改密码</h2><p class="muted">修改后，其他设备会退出登录；账号资料与领取记录保留。</p><form id="password-form"><label>原密码<input type="password" name="currentPassword" autocomplete="current-password" required maxlength="256"></label><label>新密码<input type="password" name="newPassword" autocomplete="new-password" required  maxlength="128" placeholder="请输入8到32位密码，至少包含1位字母和1位数字"></label><label>确认新密码<input type="password" name="confirmPassword" autocomplete="new-password" required  maxlength="128"></label><div class="form-actions"><span>8 到 32 位，至少包含 1 位字母和 1 位数字</span><button class="button primary" type="submit">保存新密码</button></div></form></section>';
  }
  function mergeMessages(older, newer) {
    return [...new Map([...older, ...newer].map((message) => [message.id, message])).values()].sort((a, b) => a.id - b.id);
  }
  function renderMessages() {
    const list = $("#message-list");
    if (!list) return;
    list.innerHTML = state.messages.map((message) => '<div class="message ' + message.sender + '">' + (message.sender === "system" ? '<span class="system-label">' + icon("gift") + " 站内提醒</span>" : "") + "<p>" + esc(message.content) + "</p><time>" + date(message.created_at) + "</time></div>").join("");
    const older = $('[data-act="older-messages"]');
    if (older && !state.hasOlderMessages) older.remove();
  }
  async function pollUpdates() {
    var _a, _b;
    if (!state || pending || polling || document.hidden) return;
    polling = true;
    const userId = state.user.id, selected = anchorId;
    try {
      const after = ((_a = state.messages.at(-1)) == null ? void 0 : _a.id) || 0, v = btoa(JSON.stringify(versions)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
      const response = await fetchTimed("/api/updates?" + new URLSearchParams({ anchor: String(selected), after: String(after), v }), { headers: __spreadValues({ "X-App-Client": "shinian" }, updateTag ? { "If-None-Match": updateTag } : {}) });
      if (response.status === 304) return;
      if (response.status === 401) {
        await load();
        return;
      }
      if (!response.ok) return;
      const result = await response.json();
      if (pending || !state || state.user.id !== userId || anchorId !== selected) return;
      versions = result.versions;
      updateTag = response.headers.get("etag") || "";
      const deleted = result.patch.deletionRevision !== void 0 && result.patch.deletionRevision !== state.deletionRevision;
      Object.assign(state, result.patch);
      if (state.anchorId !== selected || deleted) {
        const draft = (_b = $("#message-form textarea")) == null ? void 0 : _b.value;
        await load();
        if (draft !== void 0 && $("#message-form textarea")) $("#message-form textarea").value = draft;
        return;
      }
      const freshMessages = result.messages.filter((item) => !state.messages.some((old) => old.id === item.id));
      state.messages = mergeMessages(state.messages, result.messages);
      if (page() === "inbox" && freshMessages.length) {
        renderMessages();
        const list = $("#message-list");
        if (list) list.scrollTop = list.scrollHeight;
        void api("/api/messages/read", { anchorId }).catch(() => {
        });
      }
      if (Object.keys(result.patch).length && !["profile", "contact", "inbox", "password"].includes(page()) && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) render();
    } catch (e) {
    } finally {
      polling = false;
    }
  }
})();
