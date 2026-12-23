(() => {
  "use strict";

  const STORAGE_KEY = "study-ledger-v1";
  const DEFAULT_RATE = 1.62;
  const RATE_ENDPOINT = "https://api.frankfurter.dev/v2/rate/MYR/CNY";
  const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

  const ACCOUNTS = ["银行卡", "微信", "TNG", "支付宝", "现金"];

  const EXPENSE_CATEGORIES = [
    {
      id: "transport",
      name: "交通",
      icon: "🚕",
      color: "#e26f52",
      soft: "#f8e4de",
      subcategories: ["Grab/打车", "公交", "油费", "停车", "过路费"],
    },
    {
      id: "food",
      name: "饮食",
      icon: "🍜",
      color: "#d99b45",
      soft: "#f6ecd9",
      subcategories: ["早餐", "午餐", "晚餐", "咖啡", "零食", "聚餐"],
    },
    {
      id: "living",
      name: "生活",
      icon: "🏠",
      color: "#8b6f96",
      soft: "#efe8f2",
      subcategories: ["房租", "水电", "日用", "通讯", "洗衣"],
    },
    {
      id: "study",
      name: "学习",
      icon: "📚",
      color: "#557999",
      soft: "#e5edf4",
      subcategories: ["学费", "教材", "打印", "考试"],
    },
    {
      id: "shopping",
      name: "购物",
      icon: "🛍️",
      color: "#a46e8a",
      soft: "#f0e4eb",
      subcategories: ["服饰", "数码", "家居"],
    },
    {
      id: "fun",
      name: "娱乐",
      icon: "🎬",
      color: "#7167a6",
      soft: "#eae7f3",
      subcategories: ["电影", "游戏", "运动", "旅行"],
    },
    {
      id: "health",
      name: "医疗",
      icon: "💊",
      color: "#b45d62",
      soft: "#f3e3e4",
      subcategories: ["药品", "看诊"],
    },
    {
      id: "other",
      name: "其他",
      icon: "•••",
      color: "#787f78",
      soft: "#ebebe7",
      subcategories: ["其他", "转账"],
    },
  ];

  const INCOME_CATEGORIES = [
    {
      id: "allowance",
      name: "生活费",
      icon: "💰",
      color: "#5d6fa4",
      soft: "#e8ebf5",
      kind: "allowance",
      subcategories: ["固定生活费", "家人转账"],
    },
    {
      id: "temp-allowance",
      name: "临时追加",
      icon: "✨",
      color: "#b17b35",
      soft: "#f5ead7",
      kind: "tempAllowance",
      subcategories: ["临时生活费", "红包"],
    },
    {
      id: "reimbursement",
      name: "代收回款",
      icon: "🤝",
      color: "#567b9e",
      soft: "#e5edf4",
      kind: "reimbursement",
      subcategories: ["朋友回款"],
    },
    {
      id: "part-time",
      name: "兼职",
      icon: "💼",
      color: "#806c56",
      soft: "#eee8df",
      kind: "income",
      subcategories: ["兼职", "实习"],
    },
    {
      id: "other-income",
      name: "其他收入",
      icon: "•••",
      color: "#737a73",
      soft: "#ebebe7",
      kind: "income",
      subcategories: ["退款", "其他"],
    },
  ];

  const DEFAULT_STATE = {
    version: 1,
    transactions: [],
    settings: {
      allowanceAmount: 0,
      allowanceDay: 1,
      allowanceCurrency: "CNY",
      manualRate: null,
      rate: {
        value: DEFAULT_RATE,
        date: "",
        fetchedAt: "",
        source: "初始参考值",
      },
    },
  };

  const ui = {
    view: "home",
    billsMonth: startOfMonth(new Date()),
    statsMonth: startOfMonth(new Date()),
    billFilter: "all",
    record: null,
    rateLoading: false,
  };

  const navLens = {
    x: 0,
    vx: 0,
    targetX: 0,
    width: 0,
    lift: 0,
    targetLift: 0,
    rafId: 0,
    lastTime: 0,
    pointerId: null,
    startX: 0,
    isDragging: false,
    suppressClick: false,
    suppressTimer: null,
    pressedNav: null,
    hoveredNav: null,
  };

  let state = loadState();
  let toastTimer = null;
  let confirmResolver = null;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  document.addEventListener("DOMContentLoaded", init);

  function init() {
    setGreeting();
    bindEvents();
    initNavLens();
    loadRateIfNeeded();
    renderAll();
    registerServiceWorker();
  }

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (!saved || typeof saved !== "object") return structuredClone(DEFAULT_STATE);

      const settings = saved.settings || {};
      const rate = settings.rate || {};
      return {
        version: 1,
        transactions: Array.isArray(saved.transactions) ? saved.transactions : [],
        settings: {
          allowanceAmount: finiteNumber(settings.allowanceAmount, 0),
          allowanceDay: clamp(finiteNumber(settings.allowanceDay, 1), 1, 28),
          allowanceCurrency: settings.allowanceCurrency === "MYR" ? "MYR" : "CNY",
          manualRate: positiveNumber(settings.manualRate) ? Number(settings.manualRate) : null,
          rate: {
            value: positiveNumber(rate.value) ? Number(rate.value) : DEFAULT_RATE,
            date: typeof rate.date === "string" ? rate.date : "",
            fetchedAt: typeof rate.fetchedAt === "string" ? rate.fetchedAt : "",
            source: typeof rate.source === "string" ? rate.source : "本地缓存",
          },
        },
      };
    } catch {
      return structuredClone(DEFAULT_STATE);
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      showToast("本地空间不足，暂时无法保存");
    }
  }

  function bindEvents() {
    document.addEventListener("click", handleDocumentClick);
    document.addEventListener("keydown", handleKeydown);

    $("#recordForm").addEventListener("submit", handleRecordSubmit);
    $("#amountInput").addEventListener("input", handleAmountInput);
    $("#reimbursableInput").addEventListener("input", updateAmountConversion);
    $("#allReimbursableButton").addEventListener("click", setFullReimbursable);
    $("#deleteRecordButton").addEventListener("click", deleteEditingRecord);

    $("#allowanceForm").addEventListener("submit", handleAllowanceSettings);
    $("#refreshRateButton").addEventListener("click", () => loadRateIfNeeded(true));
    $("#settingsRefreshRate").addEventListener("click", () => loadRateIfNeeded(true));
    $("#manualRateInput").addEventListener("change", handleManualRate);
    $("#clearManualRate").addEventListener("click", clearManualRate);

    $("#exportDataButton").addEventListener("click", exportData);
    $("#importDataButton").addEventListener("click", () => $("#importFileInput").click());
    $("#importFileInput").addEventListener("change", importData);

    $("#confirmAcceptButton").addEventListener("click", () => closeConfirm(true));
    $$("[data-confirm-cancel]").forEach((button) =>
      button.addEventListener("click", () => closeConfirm(false)),
    );
  }

  function handleDocumentClick(event) {
    const nav = event.target.closest("[data-nav]");
    if (nav) {
      if (navLens.suppressClick) {
        navLens.suppressClick = false;
        return;
      }
      setView(nav.dataset.nav);
      return;
    }

    const goView = event.target.closest("[data-go-view]");
    if (goView) {
      setView(goView.dataset.goView);
      return;
    }

    const action = event.target.closest("[data-action]");
    if (action) {
      handleQuickAction(action.dataset.action);
      return;
    }

    const closeSheet = event.target.closest("[data-close-sheet]");
    if (closeSheet) {
      closeSheetByName(closeSheet.dataset.closeSheet);
      return;
    }

    const recordType = event.target.closest("[data-record-type]");
    if (recordType) {
      setRecordType(recordType.dataset.recordType);
      return;
    }

    const currency = event.target.closest("[data-currency]");
    if (currency) {
      setRecordCurrency(currency.dataset.currency);
      return;
    }

    const allowanceCurrency = event.target.closest("[data-allowance-currency]");
    if (allowanceCurrency) {
      const nextCurrency = allowanceCurrency.dataset.allowanceCurrency;
      if (["CNY", "MYR"].includes(nextCurrency)) {
        state.settings.allowanceCurrency = nextCurrency;
        saveState();
        renderSettings();
        renderHome();
      }
      return;
    }

    const account = event.target.closest("[data-account]");
    if (account) {
      setRecordAccount(account.dataset.account);
      return;
    }

    const category = event.target.closest("[data-form-category]");
    if (category) {
      selectFormCategory(category.dataset.formCategory);
      return;
    }

    const subcategory = event.target.closest("[data-form-subcategory]");
    if (subcategory) {
      selectFormSubcategory(subcategory.dataset.formSubcategory);
      return;
    }

    const filter = event.target.closest("[data-filter]");
    if (filter) {
      ui.billFilter = filter.dataset.filter;
      renderBills();
      return;
    }

    const transaction = event.target.closest("[data-record-id]");
    if (transaction) {
      openEditRecord(transaction.dataset.recordId);
      return;
    }

    const settle = event.target.closest("[data-settle-id]");
    if (settle) {
      settleReceivable(settle.dataset.settleId);
      return;
    }

    if (event.target.closest("#ratePill")) {
      setView("settings");
      return;
    }

    if (event.target.closest("#balanceAmountButton")) {
      const cycleTotals = getCycleTotals();
      if (cycleTotals.fixedAllowanceIncome <= 0) {
        openRecord("income", {
          categoryId: "allowance",
          currency: state.settings.allowanceCurrency,
        });
      } else {
        openRecord("income", {
          categoryId: "temp-allowance",
          currency: state.settings.allowanceCurrency,
        });
      }
      return;
    }

    if (event.target.closest("#billsPrevMonth")) {
      ui.billsMonth = shiftMonth(ui.billsMonth, -1);
      renderBills();
      return;
    }

    if (event.target.closest("#billsNextMonth")) {
      ui.billsMonth = shiftMonth(ui.billsMonth, 1);
      renderBills();
      return;
    }

    if (event.target.closest("#statsPrevMonth")) {
      ui.statsMonth = shiftMonth(ui.statsMonth, -1);
      renderStats();
      return;
    }

    if (event.target.closest("#statsNextMonth")) {
      ui.statsMonth = shiftMonth(ui.statsMonth, 1);
      renderStats();
    }
  }

  function handleKeydown(event) {
    if (event.key === "Escape") {
      if ($("#confirmLayer").classList.contains("is-open")) {
        closeConfirm(false);
      } else if ($("#receivableSheetLayer").classList.contains("is-open")) {
        closeSheetByName("receivable");
      } else if ($("#recordSheetLayer").classList.contains("is-open")) {
        closeSheetByName("record");
      }
    }
  }

  function setView(view) {
    const allowedViews = ["home", "bills", "stats", "settings"];
    if (!allowedViews.includes(view)) return;

    const changed = ui.view !== view;
    ui.view = view;
    $$(".view").forEach((section) => {
      section.classList.toggle("is-active", section.dataset.view === view);
    });
    $$("[data-nav]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.nav === view);
    });

    moveNavLensTo(view, { animate: changed || navLens.isDragging });

    if (view === "bills") renderBills();
    if (view === "stats") renderStats();
    if (view === "settings") renderSettings();

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function initNavLens() {
    const nav = $("#bottomNav");
    const lens = $("#navLiquidLens");
    if (!nav || !lens) return;

    syncNavLens(true);
    window.addEventListener("resize", () => syncNavLens(true));
    document.fonts?.ready?.then(() => syncNavLens(true));

    nav.addEventListener("pointerdown", handleNavPointerDown);
    window.addEventListener("pointermove", handleNavPointerMove, { passive: true });
    window.addEventListener("pointerup", handleNavPointerEnd);
    window.addEventListener("pointercancel", handleNavPointerCancel);
  }

  function getNavTabs() {
    return $$("#bottomNav [data-nav]");
  }

  function getNavButton(view) {
    return $(`#bottomNav [data-nav="${view}"]`);
  }

  function prefersReducedMotion() {
    return window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches || false;
  }

  function syncNavLens(immediate = false) {
    const lens = $("#navLiquidLens");
    const button = getNavButton(ui.view);
    if (!lens || !button) return;

    navLens.width = button.offsetWidth;
    navLens.targetX = button.offsetLeft;
    lens.style.width = `${navLens.width}px`;

    if (immediate || !lens.classList.contains("is-ready") || prefersReducedMotion()) {
      navLens.x = navLens.targetX;
      navLens.vx = 0;
      navLens.lift = 0;
      navLens.targetLift = 0;
      applyNavLensVisuals(0);
      lens.classList.remove("is-lifted", "is-crossing-center");
      lens.classList.add("is-ready");
      return;
    }

    startNavLensLoop();
  }

  function moveNavLensTo(view, { animate = true } = {}) {
    const lens = $("#navLiquidLens");
    const button = getNavButton(view);
    if (!lens || !button) return;

    navLens.width = button.offsetWidth;
    navLens.targetX = button.offsetLeft;
    lens.style.width = `${navLens.width}px`;

    if (!animate || prefersReducedMotion()) {
      navLens.x = navLens.targetX;
      navLens.vx = 0;
      navLens.lift = 0;
      navLens.targetLift = 0;
      applyNavLensVisuals(0);
      lens.classList.remove("is-lifted", "is-crossing-center");
      lens.classList.add("is-ready");
      return;
    }

    if (Math.abs(navLens.targetX - navLens.x) > 1) {
      navLens.targetLift = 1;
      lens.classList.add("is-lifted");
    } else if (!navLens.isDragging && navLens.pointerId === null) {
      navLens.targetLift = 0;
    }
    lens.classList.add("is-ready");
    startNavLensLoop();
  }

  function handleNavPointerDown(event) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (event.target.closest(".nav-add")) return;

    const nav = $("#bottomNav");
    const lens = $("#navLiquidLens");
    if (!nav || !lens) return;

    const tab = event.target.closest("[data-nav]");
    navLens.pointerId = event.pointerId;
    navLens.startX = event.clientX;
    navLens.isDragging = false;
    navLens.pressedNav = tab ? tab.dataset.nav : null;

    if (!prefersReducedMotion()) {
      navLens.targetLift = 1;
      lens.classList.add("is-lifted");
      startNavLensLoop();
    }
  }

  function handleNavPointerMove(event) {
    if (navLens.pointerId === null || event.pointerId !== navLens.pointerId) return;

    const nav = $("#bottomNav");
    const lens = $("#navLiquidLens");
    if (!nav || !lens) return;

    const dx = event.clientX - navLens.startX;
    if (!navLens.isDragging && Math.abs(dx) >= 6) {
      navLens.isDragging = true;
      navLens.targetLift = 1;
      lens.classList.add("is-lifted");
    }
    if (!navLens.isDragging) return;

    const tabs = getNavTabs();
    if (!tabs.length) return;

    const navRect = nav.getBoundingClientRect();
    const minX = tabs[0].offsetLeft;
    const maxX = tabs[tabs.length - 1].offsetLeft;
    const rawX = event.clientX - navRect.left - navLens.width / 2;

    if (rawX < minX) {
      navLens.targetX = minX - (minX - rawX) * 0.22;
    } else if (rawX > maxX) {
      navLens.targetX = maxX + (rawX - maxX) * 0.22;
    } else {
      navLens.targetX = rawX;
    }

    const nearest = findNearestNavTab(event.clientX - navRect.left);
    setHoveredNav(nearest ? nearest.dataset.nav : null);
    startNavLensLoop();
  }

  function handleNavPointerEnd(event) {
    if (navLens.pointerId === null || event.pointerId !== navLens.pointerId) return;

    const nav = $("#bottomNav");
    const wasDragging = navLens.isDragging;
    const pressedView = navLens.pressedNav;

    navLens.pointerId = null;
    navLens.isDragging = false;
    navLens.pressedNav = null;
    setHoveredNav(null);

    clearTimeout(navLens.suppressTimer);
    navLens.suppressClick = true;
    navLens.suppressTimer = setTimeout(() => {
      navLens.suppressClick = false;
    }, 320);

    if (wasDragging && nav) {
      const navRect = nav.getBoundingClientRect();
      const nearest = findNearestNavTab(event.clientX - navRect.left);
      const targetView = nearest ? nearest.dataset.nav : ui.view;
      if (targetView !== ui.view) {
        setView(targetView);
      } else {
        moveNavLensTo(ui.view, { animate: true });
      }
      return;
    }

    if (pressedView && pressedView !== ui.view) {
      setView(pressedView);
    } else {
      navLens.targetLift = 0;
      startNavLensLoop();
    }
  }

  function handleNavPointerCancel(event) {
    if (navLens.pointerId === null || event.pointerId !== navLens.pointerId) return;
    navLens.pointerId = null;
    navLens.isDragging = false;
    navLens.pressedNav = null;
    setHoveredNav(null);
    navLens.targetLift = 0;
    moveNavLensTo(ui.view, { animate: true });
  }

  function findNearestNavTab(localCenterX) {
    const tabs = getNavTabs();
    let best = null;
    let bestDistance = Infinity;
    tabs.forEach((tab) => {
      const center = tab.offsetLeft + tab.offsetWidth / 2;
      const distance = Math.abs(localCenterX - center);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = tab;
      }
    });
    return best;
  }

  function setHoveredNav(view) {
    if (navLens.hoveredNav === view) return;
    navLens.hoveredNav = view;
    getNavTabs().forEach((tab) => {
      tab.classList.toggle("is-lens-hover", Boolean(view && tab.dataset.nav === view));
    });
  }

  function startNavLensLoop() {
    if (navLens.rafId) return;
    navLens.lastTime = performance.now();
    navLens.rafId = requestAnimationFrame(stepNavLens);
  }

  function stepNavLens(now) {
    const lens = $("#navLiquidLens");
    if (!lens) {
      navLens.rafId = 0;
      return;
    }

    const dt = Math.min(Math.max((now - navLens.lastTime) / 1000, 0.001), 0.032);
    navLens.lastTime = now;

    const stiffness = navLens.isDragging ? 540 : 320;
    const damping = navLens.isDragging ? 35 : 24;
    const force = (navLens.targetX - navLens.x) * stiffness;
    navLens.vx += (force - navLens.vx * damping) * dt;
    navLens.x += navLens.vx * dt;

    if (
      !navLens.isDragging &&
      navLens.pointerId === null &&
      Math.abs(navLens.targetX - navLens.x) < 6 &&
      Math.abs(navLens.vx) < 150
    ) {
      navLens.targetLift = 0;
    }

    const liftRate = navLens.targetLift > navLens.lift ? 18 : 11;
    navLens.lift += (navLens.targetLift - navLens.lift) * Math.min(1, liftRate * dt);

    applyNavLensVisuals(navLens.vx);

    const settledX = Math.abs(navLens.targetX - navLens.x) < 0.35 && Math.abs(navLens.vx) < 6;
    const settledLift = Math.abs(navLens.targetLift - navLens.lift) < 0.015;

    if (!navLens.isDragging && navLens.pointerId === null && settledX && settledLift) {
      navLens.x = navLens.targetX;
      navLens.vx = 0;
      navLens.lift = navLens.targetLift;
      applyNavLensVisuals(0);
      if (navLens.lift < 0.02) {
        lens.classList.remove("is-lifted", "is-crossing-center");
        $("#bottomNav .nav-add")?.classList.remove("is-lens-pass");
      }
      navLens.rafId = 0;
      return;
    }

    navLens.rafId = requestAnimationFrame(stepNavLens);
  }

  function applyNavLensVisuals(velocity) {
    const lens = $("#navLiquidLens");
    const addBtn = $("#bottomNav .nav-add");
    if (!lens) return;

    const lift = clamp(navLens.lift, 0, 1);
    const speed = Math.abs(velocity);
    const stretch = clamp(speed * 0.00018, 0, 0.16) * (0.35 + lift * 0.65);
    const scaleX = 1 + lift * 0.09 + stretch;
    const scaleY = 1 + lift * 0.12 - stretch * 0.42;
    const tilt = clamp(velocity * 0.02, -16, 16);

    lens.style.setProperty("--lens-tilt", `${tilt.toFixed(1)}px`);
    lens.style.setProperty("--lens-glare", `${(tilt * 0.55).toFixed(1)}px`);
    lens.style.transform = `translate3d(${navLens.x.toFixed(2)}px, 0, 0) scale(${scaleX.toFixed(4)}, ${scaleY.toFixed(4)})`;

    if (addBtn) {
      const lensCenter = navLens.x + navLens.width / 2;
      const addCenter = addBtn.offsetLeft + addBtn.offsetWidth / 2;
      const crossing = lift > 0.15 && Math.abs(lensCenter - addCenter) < addBtn.offsetWidth * 0.56;
      lens.classList.toggle("is-crossing-center", crossing);
      addBtn.classList.toggle("is-lens-pass", crossing);
    }

    if (lift > 0.08) {
      lens.classList.add("is-lifted");
    } else if (!navLens.isDragging && navLens.pointerId === null) {
      lens.classList.remove("is-lifted");
    }
  }

  function handleQuickAction(action) {
    if (action === "record-expense") {
      openRecord("expense");
    } else if (action === "record-advance") {
      openRecord("advance");
    } else if (action === "record-allowance") {
      openRecord("income", {
        categoryId: "temp-allowance",
        currency: state.settings.allowanceCurrency,
      });
    } else if (action === "receivables") {
      openReceivables();
    }
  }

  function setGreeting() {
    const now = new Date();
    const hour = now.getHours();
    const greeting =
      hour < 6 ? "夜深了" : hour < 11 ? "早上好" : hour < 14 ? "中午好" : hour < 19 ? "下午好" : "晚上好";
    $("#greeting").textContent = `${greeting} · ${now.getMonth() + 1}月${now.getDate()}日 ${WEEKDAYS[now.getDay()]}`;
  }

  function renderAll() {
    renderHome();
    renderBills();
    renderStats();
    renderSettings();
    renderRateDisplays();
  }

  function renderHome() {
    const totals = getCycleTotals();
    const rate = getActiveRate();
    const cycle = getAllowanceCycle(new Date());
    const configuredAllowanceMYR = currencyToMYR(
      state.settings.allowanceAmount,
      state.settings.allowanceCurrency,
      rate,
    );
    const baseAllowance =
      totals.fixedAllowanceIncome > 0 ? totals.fixedAllowanceIncome : configuredAllowanceMYR;
    const effectiveAllowance = baseAllowance + totals.tempAllowanceIncome;
    const availableMYR = effectiveAllowance - totals.netExpense;
    const availableCNY = availableMYR * rate;
    const usedPercent =
      effectiveAllowance > 0
        ? clamp((totals.netExpense / effectiveAllowance) * 100, 0, 100)
        : totals.netExpense > 0
          ? 100
          : 0;

    const primaryIsCNY = state.settings.allowanceCurrency === "CNY";
    $("#balanceCurrencyMark").textContent = primaryIsCNY ? "¥" : "RM";
    $("#availableMYR").textContent = numberFormat(primaryIsCNY ? availableCNY : availableMYR);
    $("#availableSecondary").textContent = primaryIsCNY
      ? rmFormat(availableMYR)
      : cnyFormat(availableCNY);
    $("#allowanceProgress").style.width = `${usedPercent}%`;
    $("#cycleRange").textContent = formatCycleRange(cycle.start, cycle.end);
    $("#cycleLabel").textContent = `每月 ${state.settings.allowanceDay} 日 · ${primaryIsCNY ? "人民币" : "马币"}`;
    $("#allowanceStatus").textContent =
      totals.fixedAllowanceIncome > 0
        ? `已到账 ${
            primaryIsCNY
              ? cnyFormat(totals.fixedAllowanceIncome * rate)
              : rmFormat(totals.fixedAllowanceIncome)
          }`
        : state.settings.allowanceAmount > 0
          ? `预算 ${
              primaryIsCNY
                ? cnyFormat(state.settings.allowanceAmount)
                : rmFormat(state.settings.allowanceAmount)
            }`
          : "点击设置生活费";

    $("#cycleSpentMYR").textContent = rmFormat(totals.netExpense);
    $("#cycleSpentCNY").textContent = cnyFormat(totals.netExpense * rate);
    $("#pendingMYR").textContent = rmFormat(totals.pending);
    $("#pendingCNY").textContent = cnyFormat(totals.pending * rate);

    const recent = sortTransactions(state.transactions).slice(0, 5);
    $("#recentList").innerHTML = recent.length
      ? `<div class="glass-list">${recent.map((transaction, index) => transactionMarkup(transaction, index)).join("")}</div>`
      : emptyStateMarkup("还没有账单", "点一下“记一笔”，第一笔很快就能完成。");

    const receivableCount = state.transactions.filter(
      (transaction) => transaction.type === "expense" && transaction.kind === "advance" && !transaction.settled,
    ).length;
    $("#receivableBadge").hidden = receivableCount === 0;
    $("#receivableBadge").textContent = receivableCount > 9 ? "9+" : String(receivableCount);
  }

  function renderBills() {
    const rate = getActiveRate();
    const monthTransactions = transactionsInMonth(ui.billsMonth);
    const filtered = monthTransactions.filter((transaction) => {
      if (ui.billFilter === "all") return true;
      return transaction.type === ui.billFilter;
    });
    const totals = sumTransactions(monthTransactions);

    $("#billsMonthButton").textContent = formatMonthTitle(ui.billsMonth);
    $("#ledgerIncome").textContent = rmFormat(totals.income);
    $("#ledgerExpense").textContent = rmFormat(totals.expense);
    $("#ledgerNet").textContent = rmFormat(totals.income - totals.expense);

    $$("#billFilters [data-filter]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.filter === ui.billFilter);
    });

    if (!filtered.length) {
      $("#billsList").innerHTML = emptyStateMarkup(
        "这个月没有记录",
        ui.billFilter === "all" ? "换个月看看，或者新增一笔账单。" : "当前筛选下还没有账单。",
      );
      return;
    }

    const groups = new Map();
    sortTransactions(filtered).forEach((transaction) => {
      if (!groups.has(transaction.date)) groups.set(transaction.date, []);
      groups.get(transaction.date).push(transaction);
    });

    $("#billsList").innerHTML = Array.from(groups.entries())
      .map(([date, items], groupIndex) => {
        const groupTotals = sumTransactions(items);
        const groupNet = groupTotals.expense - groupTotals.income;
        return `
          <section class="date-group" style="animation-delay:${groupIndex * 25}ms">
            <div class="date-group-title">
              <span>${formatGroupDate(date)}</span>
              <span>${groupNet >= 0 ? "-" : "+"}${rmFormat(Math.abs(groupNet)).replace("RM ", "RM ")}</span>
            </div>
            <div class="glass-list">
              ${items
                .map(
                  (transaction, index) =>
                    `
                    <button
                      class="transaction-item"
                      type="button"
                      data-record-id="${escapeHtml(transaction.id)}"
                      style="animation-delay:${index * 25}ms"
                    >
                      ${transactionItemContent(transaction, rate)}
                    </button>
                  `,
                )
                .join("")}
            </div>
          </section>
        `;
      })
      .join("");
  }

  function renderStats() {
    const monthTransactions = transactionsInMonth(ui.statsMonth);
    const totals = sumTransactions(monthTransactions);
    const actualSpend = Math.max(0, totals.expense - totals.reimbursementIncome);
    const rate = getActiveRate();

    $("#statsMonthLabel").textContent = formatMonthTitle(ui.statsMonth);
    $("#statsSpentMYR").textContent = rmFormat(actualSpend);
    $("#statsSpentCNY").textContent = cnyFormat(actualSpend * rate);
    $("#donutTotal").textContent = rmCompact(actualSpend);

    const previousMonth = shiftMonth(ui.statsMonth, -1);
    const previousTotals = sumTransactions(transactionsInMonth(previousMonth));
    const previousSpend = Math.max(0, previousTotals.expense - previousTotals.reimbursementIncome);
    const compare = $("#statsCompare");
    if (previousSpend <= 0) {
      compare.classList.remove("is-up");
      compare.textContent = actualSpend > 0 ? "上个月暂无支出，暂无可比数据" : "本月还没有支出";
    } else {
      const difference = ((actualSpend - previousSpend) / previousSpend) * 100;
      compare.classList.toggle("is-up", difference > 0);
      compare.textContent =
        difference > 0
          ? `比上月多 ${Math.abs(difference).toFixed(0)}%`
          : difference < 0
            ? `比上月少 ${Math.abs(difference).toFixed(0)}%`
            : "与上月基本持平";
    }

    const categoryTotals = new Map();
    monthTransactions
      .filter((transaction) => transaction.type === "expense")
      .forEach((transaction) => {
        categoryTotals.set(
          transaction.categoryId,
          (categoryTotals.get(transaction.categoryId) || 0) + transaction.amountMYR,
        );
      });

    const categories = Array.from(categoryTotals.entries())
      .map(([id, amount]) => ({ category: getCategory(id), amount }))
      .sort((a, b) => b.amount - a.amount);
    const chartTotal = categories.reduce((sum, item) => sum + item.amount, 0);
    renderDonut(categories, chartTotal);
    renderDailyChart(monthTransactions);
    renderInsight(monthTransactions, categories, actualSpend);
  }

  function renderDonut(categories, total) {
    const donut = $("#categoryDonut");
    if (!total) {
      donut.style.background = "conic-gradient(rgba(32, 47, 40, 0.1) 0 100%)";
      $("#categoryLegend").innerHTML = '<span class="field-help">还没有分类数据</span>';
      return;
    }

    let cursor = 0;
    const segments = categories.map(({ category, amount }) => {
      const start = cursor;
      cursor += (amount / total) * 100;
      return `${category.color} ${start.toFixed(2)}% ${cursor.toFixed(2)}%`;
    });
    donut.style.background = `conic-gradient(${segments.join(",")})`;

    $("#categoryLegend").innerHTML = categories
      .slice(0, 5)
      .map(
        ({ category, amount }) => `
          <div class="legend-item">
            <span class="legend-dot" style="--legend-color:${category.color}"></span>
            <span class="legend-label">${escapeHtml(category.name)}</span>
            <span class="legend-amount">${rmCompact(amount)}</span>
          </div>
        `,
      )
      .join("");
  }

  function renderDailyChart(transactions) {
    const year = ui.statsMonth.getFullYear();
    const month = ui.statsMonth.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const daily = Array.from({ length: daysInMonth }, () => 0);

    transactions
      .filter((transaction) => transaction.type === "expense")
      .forEach((transaction) => {
        const date = parseDateKey(transaction.date);
        if (date && date.getMonth() === month && date.getFullYear() === year) {
          daily[date.getDate() - 1] += transaction.amountMYR;
        }
      });

    const max = Math.max(...daily, 1);
    const today = new Date();
    $("#dailyChart").innerHTML = daily
      .map((amount, index) => {
        const height = amount > 0 ? Math.max(4, (amount / max) * 88) : 4;
        const isToday =
          today.getFullYear() === year && today.getMonth() === month && today.getDate() === index + 1;
        const showLabel = index === 0 || (index + 1) % 5 === 0;
        return `
          <div class="daily-bar-wrap" title="${index + 1}日：${rmFormat(amount)}">
            <span
              class="daily-bar ${isToday ? "is-today" : ""}"
              style="height:${height}%;animation-delay:${index * 14}ms"
            ></span>
            <span class="daily-bar-label">${showLabel ? index + 1 : ""}</span>
          </div>
        `;
      })
      .join("");
  }

  function renderInsight(transactions, categories, actualSpend) {
    const insight = $("#insightCard");
    if (!actualSpend || !transactions.length) {
      insight.innerHTML = `
        <span class="insight-spark">✦</span>
        <div>
          <strong>记账小提示</strong>
          <p>开始记录后，这里会自动总结你的消费习惯。</p>
        </div>
      `;
      return;
    }

    const top = categories[0];
    const percentages = Math.round((top.amount / categories.reduce((sum, item) => sum + item.amount, 0)) * 100);
    insight.innerHTML = `
      <span class="insight-spark">✦</span>
      <div>
        <strong>本月消费观察</strong>
        <p>${escapeHtml(top.category.name)}是最大支出类别，占全部支出的 ${percentages}%。实际花费已扣除收到的垫付款。</p>
      </div>
    `;
  }

  function renderSettings() {
    $("#allowanceAmountInput").value = state.settings.allowanceAmount
      ? String(state.settings.allowanceAmount)
      : "";
    $("#allowanceDayInput").value = String(state.settings.allowanceDay);
    $("#allowanceAmountPrefix").textContent = state.settings.allowanceCurrency === "CNY" ? "¥" : "RM";
    $("#allowanceSettingsIcon").textContent =
      state.settings.allowanceCurrency === "CNY" ? "¥" : "RM";
    $$("#allowanceCurrencySwitch [data-allowance-currency]").forEach((button) => {
      button.classList.toggle(
        "is-active",
        button.dataset.allowanceCurrency === state.settings.allowanceCurrency,
      );
    });
    $("#manualRateInput").value = state.settings.manualRate ? String(state.settings.manualRate) : "";

    const rate = state.settings.rate;
    $("#settingsRateValue").textContent = `RM 1 = ¥ ${numberFormat(getActiveRate(), 4)}`;
    $("#settingsRateMeta").textContent = state.settings.manualRate
      ? "正在使用手动汇率"
      : rate.date
        ? `自动汇率 · ${rate.date}`
        : "尚未联网更新";
  }

  function renderRateDisplays() {
    const rate = getActiveRate();
    $("#ratePillText").textContent = `RM1 = ¥${numberFormat(rate, 4)}`;
    $("#rateCardValue").textContent = `RM 1 = ¥ ${numberFormat(rate, 4)}`;

    const rateInfo = state.settings.rate;
    if (state.settings.manualRate) {
      $("#rateCardMeta").textContent = "正在使用手动汇率";
    } else if (rateInfo.date) {
      $("#rateCardMeta").textContent = `参考中间价 · ${rateInfo.date}`;
    } else {
      $("#rateCardMeta").textContent = "使用本地参考值，联网后自动更新";
    }
    $("#settingsRateValue").textContent = `RM 1 = ¥ ${numberFormat(rate, 4)}`;
  }

  function transactionMarkup(transaction, index) {
    return `
      <button
        class="transaction-item"
        type="button"
        data-record-id="${escapeHtml(transaction.id)}"
        style="animation-delay:${index * 35}ms"
      >
        ${transactionItemContent(transaction)}
      </button>
    `;
  }

  function transactionItemContent(transaction) {
    const category = getCategory(transaction.categoryId);
    const amount = displayTransactionAmount(transaction);
    const title = transaction.note || transaction.subcategory || category.name;
    const metaParts = [category.name, transaction.subcategory, transaction.account].filter(
      (item, index, list) => item && list.indexOf(item) === index,
    );
    const typeClass =
      transaction.type === "income"
        ? "is-income"
        : transaction.kind === "advance"
          ? "is-advance"
          : "is-expense";
    const sign = transaction.type === "income" ? "+" : "-";

    let tag = "";
    if (transaction.kind === "advance") {
      tag = transaction.settled
        ? '<span class="reimbursable-tag is-settled">已回款</span>'
        : `<span class="reimbursable-tag">待收 ${formatOriginalCurrency(transaction.reimbursable, transaction.currency)}</span>`;
    }

    return `
      <span
        class="transaction-icon"
        style="--category-soft:${category.soft}"
        aria-hidden="true"
      >${category.icon}</span>
      <span class="transaction-main">
        <span class="transaction-title">
          <strong>${escapeHtml(title)}</strong>
        </span>
        <span class="transaction-subrow">
          <span class="transaction-meta">${escapeHtml(metaParts.join(" · "))}</span>
          ${tag}
        </span>
      </span>
      <span class="transaction-amount ${typeClass}">
        <strong>${sign}${amount.primary}</strong>
        <span>${amount.secondary}</span>
      </span>
    `;
  }

  function emptyStateMarkup(title, message) {
    return `
      <div class="empty-state">
        <span class="empty-state-icon">＋</span>
        <strong>${escapeHtml(title)}</strong>
        <p>${escapeHtml(message)}</p>
      </div>
    `;
  }

  function openRecord(type = "expense", options = {}) {
    const normalizedType = ["expense", "income", "advance"].includes(type) ? type : "expense";
    const defaultCategory =
      normalizedType === "income"
        ? (options.categoryId ? getIncomeCategory(options.categoryId) : INCOME_CATEGORIES[0])
        : getExpenseCategory(options.categoryId || defaultExpenseCategoryByTime());

    ui.record = {
      editId: null,
      type: normalizedType,
      currency:
        options.currency ||
        (normalizedType === "income" &&
        ["allowance", "temp-allowance"].includes(defaultCategory.id)
          ? state.settings.allowanceCurrency
          : "MYR"),
      account: "银行卡",
      categoryId: defaultCategory.id,
      subcategory: defaultCategory.subcategories[0],
    };

    $("#recordForm").reset();
    $("#recordDate").value = toDateKey(new Date());
    $("#amountConversion").textContent = "输入金额后自动换算";
    $("#reimbursableInput").value = "";
    $("#deleteRecordButton").hidden = true;
    updateRecordSheet();
    openSheet("record");
  }

  function openEditRecord(id) {
    const transaction = state.transactions.find((item) => item.id === id);
    if (!transaction) return;

    const type = transaction.kind === "advance" ? "advance" : transaction.type;
    const category = getCategory(transaction.categoryId);
    ui.record = {
      editId: transaction.id,
      type,
      currency: transaction.currency || "MYR",
      account: ACCOUNTS.includes(transaction.account) ? transaction.account : "银行卡",
      categoryId: transaction.categoryId,
      subcategory: transaction.subcategory || category.subcategories[0],
    };

    $("#recordForm").reset();
    $("#amountInput").value = String(transaction.amount);
    $("#recordDate").value = transaction.date;
    $("#noteInput").value = transaction.note || "";
    $("#reimbursableInput").value =
      transaction.kind === "advance" ? String(transaction.reimbursable || "") : "";
    $("#deleteRecordButton").hidden = false;
    updateRecordSheet();
    updateAmountConversion();
    openSheet("record");
  }

  function updateRecordSheet() {
    const record = ui.record;
    if (!record) return;
    const isEdit = Boolean(record.editId);
    const titles = {
      expense: isEdit ? "编辑账单" : "记一笔",
      income: isEdit ? "编辑收入" : "记收入",
      advance: isEdit ? "编辑垫付" : "帮买垫付",
    };
    $("#recordSheetTitle").textContent = titles[record.type];
    $("#recordSheetKicker").textContent = isEdit ? "EDIT RECORD" : "NEW RECORD";
    $(".save-record-button").textContent = isEdit ? "保存修改" : "保存账单";

    const typeIndex = ["expense", "income", "advance"].indexOf(record.type);
    $("#recordTypeTabs").dataset.index = String(typeIndex);
    $$("#recordTypeTabs [data-record-type]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.recordType === record.type);
    });

    $$("#currencySwitch [data-currency]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.currency === record.currency);
    });
    $("#amountCurrencyMark").textContent = record.currency === "MYR" ? "RM" : "¥";
    $("#advanceCurrencyMark").textContent = record.currency === "MYR" ? "RM" : "¥";
    $("#amountInput").placeholder = record.currency === "MYR" ? "0.00" : "0.00";

    $$("#accountChips [data-account]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.account === record.account);
    });
    $("#selectedAccountHint").textContent =
      record.type === "income" ? "选择收款账户" : record.type === "advance" ? "选择垫付账户" : "选择付款方式";

    $("#advanceFields").hidden = record.type !== "advance";
    renderFormCategories();
    renderFormSubcategories();
    updateAmountConversion();
  }

  function setRecordType(type) {
    if (!ui.record || !["expense", "income", "advance"].includes(type)) return;
    ui.record.type = type;

    if (type === "income") {
      if (!getIncomeCategory(ui.record.categoryId)) {
        ui.record.categoryId = INCOME_CATEGORIES[0].id;
        ui.record.subcategory = INCOME_CATEGORIES[0].subcategories[0];
      }
      if (
        !ui.record.editId &&
        ["allowance", "temp-allowance"].includes(ui.record.categoryId)
      ) {
        ui.record.currency = state.settings.allowanceCurrency;
      }
    } else if (!getExpenseCategory(ui.record.categoryId)) {
      ui.record.categoryId = "food";
      ui.record.subcategory = "午餐";
    }
    updateRecordSheet();
  }

  function setRecordCurrency(currency) {
    if (!ui.record || !["MYR", "CNY"].includes(currency)) return;
    ui.record.currency = currency;
    updateRecordSheet();
  }

  function setRecordAccount(account) {
    if (!ui.record || !ACCOUNTS.includes(account)) return;
    ui.record.account = account;
    updateRecordSheet();
  }

  function renderFormCategories() {
    const categories = ui.record.type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    $("#categoryChips").innerHTML = categories
      .map(
        (category) => `
          <button
            class="category-option ${category.id === ui.record.categoryId ? "is-active" : ""}"
            type="button"
            data-form-category="${category.id}"
          >
            <span>${category.icon}</span>
            ${escapeHtml(category.name)}
          </button>
        `,
      )
      .join("");
  }

  function renderFormSubcategories() {
    const category = getCategory(ui.record.categoryId);
    $("#subcategoryChips").innerHTML = category.subcategories
      .map(
        (name) => `
          <button
            class="${name === ui.record.subcategory ? "is-active" : ""}"
            type="button"
            data-form-subcategory="${escapeHtml(name)}"
          >${escapeHtml(name)}</button>
        `,
      )
      .join("");
  }

  function selectFormCategory(id) {
    const category = ui.record.type === "income" ? getIncomeCategory(id) : getExpenseCategory(id);
    if (!category) return;
    ui.record.categoryId = category.id;
    ui.record.subcategory = category.subcategories[0];
    if (
      !ui.record.editId &&
      ui.record.type === "income" &&
      ["allowance", "temp-allowance"].includes(category.id)
    ) {
      ui.record.currency = state.settings.allowanceCurrency;
    }
    renderFormCategories();
    renderFormSubcategories();
  }

  function selectFormSubcategory(subcategory) {
    ui.record.subcategory = subcategory;
    renderFormSubcategories();
  }

  function handleAmountInput(event) {
    let value = event.target.value.replace(/,/g, ".").replace(/[^\d.]/g, "");
    const parts = value.split(".");
    if (parts.length > 2) value = `${parts.shift()}.${parts.join("")}`;
    if (parts[1] && parts[1].length > 2) value = `${parts[0]}.${parts[1].slice(0, 2)}`;
    event.target.value = value;
    updateAmountConversion();
  }

  function updateAmountConversion() {
    if (!ui.record) return;
    const amount = parseAmount($("#amountInput").value);
    const rate = getActiveRate();
    if (amount <= 0) {
      $("#amountConversion").textContent = "输入金额后自动换算";
    } else if (ui.record.currency === "MYR") {
      $("#amountConversion").textContent = `约 ¥ ${numberFormat(amount * rate)} · 参考汇率`;
    } else {
      $("#amountConversion").textContent = `约 RM ${numberFormat(amount / rate)} · 参考汇率`;
    }

    if (ui.record.type === "advance") {
      const reimbursable = parseAmount($("#reimbursableInput").value);
      if (reimbursable > amount && amount > 0) {
        $("#reimbursableInput").value = $("#amountInput").value;
      }
    }
  }

  function setFullReimbursable() {
    $("#reimbursableInput").value = $("#amountInput").value;
    updateAmountConversion();
  }

  function handleRecordSubmit(event) {
    event.preventDefault();
    if (!ui.record) return;

    const amount = parseAmount($("#amountInput").value);
    if (amount <= 0) {
      showToast("请输入大于 0 的金额");
      $("#amountInput").focus();
      return;
    }

    const date = $("#recordDate").value;
    if (!date) {
      showToast("请选择账单日期");
      return;
    }

    const rate = getActiveRate();
    const rateToCNY = rate;
    const amountMYR = ui.record.currency === "MYR" ? amount : amount / rate;
    const category = getCategory(ui.record.categoryId);
    const isIncome = ui.record.type === "income";
    const isAdvance = ui.record.type === "advance";
    const kind = isIncome ? category.kind || "income" : isAdvance ? "advance" : "expense";
    const existing = ui.record.editId
      ? state.transactions.find((transaction) => transaction.id === ui.record.editId)
      : null;
    let reimbursable = 0;

    if (isAdvance) {
      reimbursable = parseAmount($("#reimbursableInput").value);
      if (reimbursable <= 0) {
        showToast("请填写可收回金额");
        $("#reimbursableInput").focus();
        return;
      }
      if (reimbursable > amount) {
        showToast("可收回金额不能高于垫付金额");
        return;
      }
    }

    const transaction = {
      id: existing?.id || createId(),
      type: isIncome ? "income" : "expense",
      kind,
      amount,
      currency: ui.record.currency,
      amountMYR: roundMoney(amountMYR),
      amountCNY: roundMoney(amountMYR * rateToCNY),
      rateToMYR: rateToCNY,
      account: ui.record.account,
      categoryId: category.id,
      subcategory: ui.record.subcategory,
      note: $("#noteInput").value.trim(),
      date,
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    if (isAdvance) {
      transaction.reimbursable = reimbursable;
      transaction.reimbursableMYR = roundMoney(
        ui.record.currency === "MYR" ? reimbursable : reimbursable / rate,
      );
      transaction.settled = existing?.settled || false;
      transaction.settledTxId = existing?.settledTxId || null;
    }

    if (existing) {
      const index = state.transactions.findIndex((item) => item.id === existing.id);
      state.transactions[index] = transaction;
    } else {
      state.transactions.push(transaction);
    }

    saveState();
    renderAll();
    closeSheetByName("record");
    showToast(existing ? "账单已更新" : isAdvance ? "垫付已记录，记得后续回款" : "账单已保存");
  }

  async function deleteEditingRecord() {
    if (!ui.record?.editId) return;
    const accepted = await askConfirm("删除这笔账单？", "删除后无法恢复。如果这是垫付账单，对应的回款记录也会一起移除。");
    if (!accepted) return;

    const transaction = state.transactions.find((item) => item.id === ui.record.editId);
    if (!transaction) return;

    state.transactions = state.transactions.filter((item) => {
      if (item.id === transaction.id) return false;
      if (transaction.settledTxId && item.id === transaction.settledTxId) return false;
      if (item.linkedId === transaction.id) return false;
      return true;
    });

    if (transaction.linkedId) {
      const parent = state.transactions.find((item) => item.id === transaction.linkedId);
      if (parent) {
        parent.settled = false;
        parent.settledTxId = null;
      }
    }

    saveState();
    renderAll();
    closeSheetByName("record");
    showToast("账单已删除");
  }

  function openReceivables() {
    const pending = sortTransactions(
      state.transactions.filter(
        (transaction) =>
          transaction.type === "expense" && transaction.kind === "advance" && !transaction.settled,
      ),
    );
    const total = pending.reduce((sum, transaction) => sum + (transaction.reimbursableMYR || 0), 0);
    const rate = getActiveRate();
    $("#receivableTotal").textContent = rmFormat(total);
    $("#receivableTotalCNY").textContent = cnyFormat(total * rate);
    $("#receivableList").innerHTML = pending.length
      ? pending
          .map(
            (transaction) => `
              <div class="receivable-item">
                <div>
                  <strong>${escapeHtml(transaction.note || transaction.subcategory || "帮买垫付")}</strong>
                  <span>${formatShortDate(transaction.date)} · ${transaction.account} · 应收回 ${formatOriginalCurrency(transaction.reimbursable, transaction.currency)}</span>
                </div>
                <button class="settle-button" type="button" data-settle-id="${escapeHtml(transaction.id)}">确认收款</button>
              </div>
            `,
          )
          .join("")
      : emptyStateMarkup("没有待回款", "帮朋友垫付后，记得填写可收回金额。");
    openSheet("receivable");
  }

  async function settleReceivable(id) {
    const transaction = state.transactions.find((item) => item.id === id);
    if (!transaction || transaction.settled) return;
    const accepted = await askConfirm(
      `确认收到 ${formatOriginalCurrency(transaction.reimbursable, transaction.currency)}？`,
      "将自动生成一笔“代收回款”收入，并从待回款中移除。",
    );
    if (!accepted) return;

    transaction.settled = true;
    transaction.settledAt = new Date().toISOString();
    const settlement = {
      id: createId(),
      type: "income",
      kind: "reimbursement",
      amount: transaction.reimbursable,
      currency: transaction.currency,
      amountMYR: transaction.reimbursableMYR,
      amountCNY: roundMoney(transaction.reimbursableMYR * getActiveRate()),
      rateToMYR: transaction.rateToMYR || getActiveRate(),
      account: transaction.account,
      categoryId: "reimbursement",
      subcategory: "朋友回款",
      note: `回款 · ${transaction.note || transaction.subcategory || "帮买垫付"}`,
      date: toDateKey(new Date()),
      createdAt: new Date().toISOString(),
      linkedId: transaction.id,
    };
    transaction.settledTxId = settlement.id;
    state.transactions.push(settlement);

    saveState();
    renderAll();
    openReceivables();
    showToast("已登记回款");
  }

  function handleAllowanceSettings(event) {
    event.preventDefault();
    const amount = Math.max(0, parseAmount($("#allowanceAmountInput").value));
    const day = clamp(Math.round(finiteNumber($("#allowanceDayInput").value, 1)), 1, 28);
    state.settings.allowanceAmount = roundMoney(amount);
    state.settings.allowanceDay = day;
    saveState();
    renderAll();
    showToast(`生活费周期已保存：每月 ${day} 日`);
  }

  async function loadRateIfNeeded(force = false) {
    if (ui.rateLoading) return;
    const today = toDateKey(new Date());
    const cached = state.settings.rate;
    if (!force && cached.date === today) {
      renderRateDisplays();
      return;
    }

    ui.rateLoading = true;
    $("#ratePill .rate-dot").classList.add("is-loading");
    $("#refreshRateButton").classList.add("is-spinning");
    $("#settingsRefreshRate").disabled = true;

    try {
      const response = await fetch(RATE_ENDPOINT, { cache: "no-store" });
      if (!response.ok) throw new Error(`Rate request failed: ${response.status}`);
      const data = await response.json();
      const value = Number(data.rate);
      if (!Number.isFinite(value) || value <= 0) throw new Error("Invalid exchange rate");

      state.settings.rate = {
        value,
        date: data.date || today,
        fetchedAt: new Date().toISOString(),
        source: "Frankfurter",
      };
      saveState();
      renderAll();
      if (force) showToast(`汇率已更新：RM1 = ¥${numberFormat(value, 4)}`);
    } catch {
      if (force) showToast("暂时无法更新，继续使用上次保存的汇率");
      renderRateDisplays();
    } finally {
      ui.rateLoading = false;
      $("#ratePill .rate-dot").classList.remove("is-loading");
      $("#refreshRateButton").classList.remove("is-spinning");
      $("#settingsRefreshRate").disabled = false;
    }
  }

  function handleManualRate() {
    const input = $("#manualRateInput");
    if (!input.value.trim()) {
      clearManualRate();
      return;
    }
    const value = Number(input.value);
    if (!Number.isFinite(value) || value <= 0) {
      showToast("请输入有效的汇率");
      input.value = "";
      return;
    }
    state.settings.manualRate = roundRate(value);
    saveState();
    renderAll();
    showToast("已使用手动汇率");
  }

  function clearManualRate() {
    state.settings.manualRate = null;
    saveState();
    renderAll();
    $("#manualRateInput").value = "";
    showToast("已恢复自动汇率");
  }

  function getActiveRate() {
    return state.settings.manualRate || state.settings.rate.value || DEFAULT_RATE;
  }

  function getAllowanceCycle(referenceDate) {
    const day = clamp(state.settings.allowanceDay, 1, 28);
    const year = referenceDate.getFullYear();
    const month = referenceDate.getMonth();
    let start = new Date(year, month, day);
    if (referenceDate.getDate() < day) start = new Date(year, month - 1, day);
    let next = new Date(start.getFullYear(), start.getMonth() + 1, day);
    const end = new Date(next.getFullYear(), next.getMonth(), next.getDate() - 1);
    return { start, end, next };
  }

  function getCycleTotals() {
    const cycle = getAllowanceCycle(new Date());
    const transactions = state.transactions.filter((transaction) => {
      const date = parseDateKey(transaction.date);
      return date && date >= cycle.start && date <= endOfDay(cycle.end);
    });
    const totals = sumTransactions(transactions);
    totals.pending = transactions
      .filter(
        (transaction) =>
          transaction.type === "expense" && transaction.kind === "advance" && !transaction.settled,
      )
      .reduce((sum, transaction) => sum + (transaction.reimbursableMYR || 0), 0);
    return totals;
  }

  function sumTransactions(transactions) {
    const totals = transactions.reduce(
      (totals, transaction) => {
        if (transaction.type === "income") {
          totals.income += transaction.amountMYR || 0;
          if (transaction.kind === "allowance" || transaction.kind === "tempAllowance") {
            totals.allowanceIncome += transaction.amountMYR || 0;
          }
          if (transaction.kind === "allowance") {
            totals.fixedAllowanceIncome += transaction.amountMYR || 0;
          }
          if (transaction.kind === "tempAllowance") {
            totals.tempAllowanceIncome += transaction.amountMYR || 0;
          }
          if (transaction.kind === "reimbursement") {
            totals.reimbursementIncome += transaction.amountMYR || 0;
          }
        } else {
          totals.expense += transaction.amountMYR || 0;
        }
        return totals;
      },
      {
        income: 0,
        expense: 0,
        allowanceIncome: 0,
        fixedAllowanceIncome: 0,
        tempAllowanceIncome: 0,
        reimbursementIncome: 0,
        netExpense: 0,
        pending: 0,
      },
    );
    return finalizeTotals(totals);
  }

  function finalizeTotals(totals) {
    totals.netExpense = Math.max(0, totals.expense - totals.reimbursementIncome);
    return totals;
  }

  function transactionsInMonth(monthDate) {
    return state.transactions.filter((transaction) => {
      const date = parseDateKey(transaction.date);
      return (
        date &&
        date.getFullYear() === monthDate.getFullYear() &&
        date.getMonth() === monthDate.getMonth()
      );
    });
  }

  function sortTransactions(transactions) {
    return [...transactions].sort((a, b) => {
      const dateCompare = String(b.date).localeCompare(String(a.date));
      if (dateCompare !== 0) return dateCompare;
      return String(b.createdAt).localeCompare(String(a.createdAt));
    });
  }

  function getCategory(id) {
    return (
      EXPENSE_CATEGORIES.find((category) => category.id === id) ||
      INCOME_CATEGORIES.find((category) => category.id === id) || {
        id: "unknown",
        name: "其他",
        icon: "•••",
        color: "#7d847d",
        soft: "#ebebe7",
        subcategories: ["其他"],
        kind: "income",
      }
    );
  }

  function getExpenseCategory(id) {
    return EXPENSE_CATEGORIES.find((category) => category.id === id) || EXPENSE_CATEGORIES[1];
  }

  function getIncomeCategory(id) {
    return INCOME_CATEGORIES.find((category) => category.id === id) || INCOME_CATEGORIES[0];
  }

  function defaultExpenseCategoryByTime() {
    const hour = new Date().getHours();
    if (hour < 10) return "food";
    if (hour < 15) return "food";
    if (hour < 21) return "food";
    return "transport";
  }

  function displayTransactionAmount(transaction) {
    const original = formatOriginalCurrency(transaction.amount, transaction.currency);
    if (transaction.currency === "CNY") {
      return { primary: original, secondary: `≈ RM ${numberFormat(transaction.amountMYR)}` };
    }
    const cny = transaction.amountCNY || transaction.amountMYR * (transaction.rateToMYR || getActiveRate());
    return { primary: original, secondary: `≈ ¥ ${numberFormat(cny)}` };
  }

  function formatOriginalCurrency(amount, currency) {
    return currency === "CNY" ? `¥${numberFormat(amount)}` : `RM ${numberFormat(amount)}`;
  }

  function formatCycleRange(start, end) {
    function point(date) {
      return `${date.getMonth() + 1}月${date.getDate()}日`;
    }
    return `${point(start)} - ${point(end)}`;
  }

  function formatMonthTitle(date) {
    return `${date.getFullYear()}年${date.getMonth() + 1}月`;
  }

  function formatShortDate(dateKey) {
    const date = parseDateKey(dateKey);
    return date ? `${date.getMonth() + 1}月${date.getDate()}日` : dateKey;
  }

  function formatGroupDate(dateKey) {
    const date = parseDateKey(dateKey);
    if (!date) return dateKey;
    const today = startOfDay(new Date());
    const target = startOfDay(date);
    const difference = Math.round((today - target) / 86400000);
    if (difference === 0) return `今天 · ${WEEKDAYS[date.getDay()]}`;
    if (difference === 1) return `昨天 · ${WEEKDAYS[date.getDay()]}`;
    return `${date.getMonth() + 1}月${date.getDate()}日 · ${WEEKDAYS[date.getDay()]}`;
  }

  function rmFormat(amount) {
    return `RM ${numberFormat(amount)}`;
  }

  function rmCompact(amount) {
    if (Math.abs(amount) >= 10000) return `RM${(amount / 1000).toFixed(1)}k`;
    return `RM${numberFormat(amount, 0)}`;
  }

  function cnyFormat(amount) {
    return `¥${numberFormat(amount)}`;
  }

  function numberFormat(value, maximumFractionDigits = 2) {
    return new Intl.NumberFormat("en-MY", {
      minimumFractionDigits: maximumFractionDigits,
      maximumFractionDigits,
    }).format(finiteNumber(value, 0));
  }

  function currencyToMYR(amount, currency, rate) {
    const value = finiteNumber(amount, 0);
    return currency === "CNY" ? value / rate : value;
  }

  function parseAmount(value) {
    const amount = Number(String(value ?? "").replace(/,/g, "."));
    const result = Number.isFinite(amount) && amount > 0 ? amount : 0;
    return result === 0 ? 0 : roundMoney(result);
  }

  function roundMoney(value) {
    return Math.round((finiteNumber(value, 0) + Number.EPSILON) * 100) / 100;
  }

  function roundRate(value) {
    return Math.round((finiteNumber(value, DEFAULT_RATE) + Number.EPSILON) * 10000) / 10000;
  }

  function positiveNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0;
  }

  function finiteNumber(value, fallback = 0) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function startOfMonth(date) {
    return new Date(date.getFullYear(), date.getMonth(), 1);
  }

  function startOfDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  function endOfDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
  }

  function shiftMonth(date, amount) {
    return new Date(date.getFullYear(), date.getMonth() + amount, 1);
  }

  function toDateKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function parseDateKey(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(year, month - 1, day);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function createId() {
    if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function openSheet(name) {
    const layer = name === "record" ? $("#recordSheetLayer") : $("#receivableSheetLayer");
    layer.classList.add("is-open");
    layer.setAttribute("aria-hidden", "false");
    document.body.classList.add("body-locked");
  }

  function closeSheetByName(name) {
    const layer = name === "record" ? $("#recordSheetLayer") : $("#receivableSheetLayer");
    layer.classList.remove("is-open");
    layer.setAttribute("aria-hidden", "true");
    if (!$(".sheet-layer.is-open")) document.body.classList.remove("body-locked");
  }

  function askConfirm(title, message) {
    $("#confirmTitle").textContent = title;
    $("#confirmMessage").textContent = message;
    $("#confirmLayer").classList.add("is-open");
    $("#confirmLayer").setAttribute("aria-hidden", "false");
    document.body.classList.add("body-locked");
    return new Promise((resolve) => {
      confirmResolver = resolve;
    });
  }

  function closeConfirm(accepted) {
    $("#confirmLayer").classList.remove("is-open");
    $("#confirmLayer").setAttribute("aria-hidden", "true");
    if (!$(".sheet-layer.is-open")) document.body.classList.remove("body-locked");
    if (confirmResolver) {
      confirmResolver(Boolean(accepted));
      confirmResolver = null;
    }
  }

  function showToast(message) {
    const toast = $("#toast");
    clearTimeout(toastTimer);
    toast.textContent = message;
    toast.classList.add("is-visible");
    toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 2600);
  }

  function exportData() {
    const payload = {
      app: "留学账本",
      exportedAt: new Date().toISOString(),
      state,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `留学账本-${toDateKey(new Date())}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast("备份文件已导出");
  }

  async function importData(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      const parsed = JSON.parse(await file.text());
      const imported = parsed.state || parsed;
      if (!Array.isArray(imported.transactions) || !imported.settings) {
        throw new Error("Invalid backup");
      }
      const accepted = await askConfirm(
        "导入这份备份？",
        "导入会覆盖当前设备上的全部账单和设置。建议先导出当前备份。",
      );
      if (!accepted) return;

      localStorage.setItem(STORAGE_KEY, JSON.stringify(imported));
      state = loadState();
      renderAll();
      setView("home");
      showToast("备份已导入");
    } catch {
      showToast("无法读取这份备份文件");
    }
  }

  function registerServiceWorker() {
    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
      window.addEventListener("load", () => {
        navigator.serviceWorker.register("./sw.js").catch(() => {
          // The app still works without offline caching.
        });
      });
    }
  }

})();
