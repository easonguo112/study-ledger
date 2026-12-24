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
      icon: "📦",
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
      icon: "🪙",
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
    statsMode: "cycle",
    statsCycleOffset: 0,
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
        renderStats();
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

    const statsMode = event.target.closest("[data-stats-mode]");
    if (statsMode) {
      const nextMode = statsMode.dataset.statsMode;
      if (["cycle", "month"].includes(nextMode) && ui.statsMode !== nextMode) {
        ui.statsMode = nextMode;
        renderStats();
      }
      return;
    }

    const trendBar = event.target.closest("[data-trend-offset], [data-trend-month]");
    if (trendBar) {
      if (trendBar.dataset.trendOffset !== undefined) {
        ui.statsCycleOffset = Number(trendBar.dataset.trendOffset);
        renderStats();
      } else if (trendBar.dataset.trendMonth) {
        const [year, month] = trendBar.dataset.trendMonth.split("-").map(Number);
        if (year && month) {
          ui.statsMonth = new Date(year, month - 1, 1);
          renderStats();
        }
      }
      return;
    }

    const transaction = event.target.closest("[data-record-id]");
    if (transaction) {
      openEditRecord(transaction.dataset.recordId);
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

    if (event.target.closest("#statsPrevPeriod")) {
      if (ui.statsMode === "cycle") {
        ui.statsCycleOffset -= 1;
      } else {
        ui.statsMonth = shiftMonth(ui.statsMonth, -1);
      }
      renderStats();
      return;
    }

    if (event.target.closest("#statsNextPeriod")) {
      if (ui.statsMode === "cycle") {
        ui.statsCycleOffset += 1;
      } else {
        ui.statsMonth = shiftMonth(ui.statsMonth, 1);
      }
      renderStats();
      return;
    }

    if (event.target.closest("#statsPeriodLabel")) {
      if (ui.statsMode === "cycle" && ui.statsCycleOffset !== 0) {
        ui.statsCycleOffset = 0;
        renderStats();
        showToast("已回到当前生活费周期");
      } else if (ui.statsMode === "month") {
        const currentMonth = startOfMonth(new Date());
        if (
          ui.statsMonth.getFullYear() !== currentMonth.getFullYear() ||
          ui.statsMonth.getMonth() !== currentMonth.getMonth()
        ) {
          ui.statsMonth = currentMonth;
          renderStats();
          showToast("已回到本月");
        }
      }
    }
  }

  function handleKeydown(event) {
    if (event.key === "Escape") {
      if ($("#confirmLayer").classList.contains("is-open")) {
        closeConfirm(false);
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
    } else if (action === "record-allowance") {
      openRecord("income", {
        categoryId: "temp-allowance",
        currency: state.settings.allowanceCurrency,
      });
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
    const availableMYR = effectiveAllowance - totals.expense;
    const availableCNY = availableMYR * rate;
    const usedPercent =
      effectiveAllowance > 0
        ? clamp((totals.expense / effectiveAllowance) * 100, 0, 100)
        : totals.expense > 0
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

    const todayKey = toDateKey(new Date());
    const todayExpenseMYR = state.transactions
      .filter((transaction) => transaction.type === "expense" && transaction.date === todayKey)
      .reduce((sum, transaction) => sum + (transaction.amountMYR || 0), 0);

    $("#cycleSpentMYR").textContent = rmFormat(totals.expense);
    $("#cycleSpentCNY").textContent = cnyFormat(totals.expense * rate);
    $("#todaySpentMYR").textContent = rmFormat(todayExpenseMYR);
    $("#todaySpentCNY").textContent = cnyFormat(todayExpenseMYR * rate);

    const recent = sortTransactions(state.transactions).slice(0, 5);
    $("#recentList").innerHTML = recent.length
      ? `<div class="glass-list">${recent.map((transaction, index) => transactionMarkup(transaction, index)).join("")}</div>`
      : emptyStateMarkup("还没有账单", "点一下“记一笔”，第一笔很快就能完成。");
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
    const isCycle = ui.statsMode === "cycle";
    const rate = getActiveRate();
    const today = startOfDay(new Date());
    const primaryIsCNY = state.settings.allowanceCurrency === "CNY";

    $$("#statsModeSwitch [data-stats-mode]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.statsMode === ui.statsMode);
    });

    const period = isCycle ? getCycleByOffset(ui.statsCycleOffset) : getMonthPeriod(ui.statsMonth);
    const prevPeriod = isCycle
      ? getCycleByOffset(ui.statsCycleOffset - 1)
      : getMonthPeriod(shiftMonth(ui.statsMonth, -1));
    const status = getPeriodStatus(period, today);

    const periodTransactions = transactionsInRange(period.start, period.end);
    const totals = sumTransactions(periodTransactions);
    const expenses = periodTransactions.filter((transaction) => transaction.type === "expense");
    const actualSpend = totals.expense;

    const prevTotals = sumTransactions(transactionsInRange(prevPeriod.start, prevPeriod.end));
    const previousSpend = prevTotals.expense;

    $("#statsPrevPeriod").setAttribute("aria-label", isCycle ? "上一周期" : "上个月");
    $("#statsNextPeriod").setAttribute("aria-label", isCycle ? "下一周期" : "下个月");
    $("#statsPeriodLabel").textContent = isCycle
      ? formatCycleTitle(period.start, period.end)
      : formatMonthTitle(ui.statsMonth);
    $("#statsHeroLabel").textContent = isCycle
      ? status.state === "current"
        ? "本周期花费"
        : "该周期花费"
      : status.state === "current"
        ? "本月花费"
        : "该月花费";

    const periodTag = $("#statsPeriodTag");
    if (isCycle) {
      if (status.state === "current") {
        periodTag.textContent = `当前周期 · 剩 ${status.remainingDays} 天`;
      } else if (status.state === "past") {
        periodTag.textContent = `历史周期 · 共 ${period.days} 天`;
      } else {
        periodTag.textContent = `未来周期 · 共 ${period.days} 天`;
      }
    } else if (status.state === "current") {
      periodTag.textContent = `本月 · 已过 ${status.elapsedDays} 天`;
    } else if (status.state === "past") {
      periodTag.textContent = `历史月份 · ${period.days} 天`;
    } else {
      periodTag.textContent = `未来月份 · ${period.days} 天`;
    }

    $("#statsSpentMYR").textContent = rmFormat(actualSpend);
    $("#statsSpentCNY").textContent = cnyFormat(actualSpend * rate);
    $("#donutTotal").textContent = rmCompact(actualSpend);

    const unitText = isCycle ? "上周期" : "上月";
    const compare = $("#statsCompare");
    if (previousSpend <= 0) {
      compare.classList.remove("is-up");
      compare.textContent =
        actualSpend > 0 ? `${unitText}暂无支出，暂无可比数据` : `${isCycle ? "本期" : "本月"}还没有支出`;
    } else {
      const difference = ((actualSpend - previousSpend) / previousSpend) * 100;
      compare.classList.toggle("is-up", difference > 0);
      compare.textContent =
        difference > 0
          ? `比${unitText}多 ${Math.abs(difference).toFixed(0)}%`
          : difference < 0
            ? `比${unitText}少 ${Math.abs(difference).toFixed(0)}%`
            : `与${unitText}基本持平`;
    }

    const configuredAllowanceMYR = currencyToMYR(
      state.settings.allowanceAmount,
      state.settings.allowanceCurrency,
      rate,
    );
    const baseAllowance =
      totals.fixedAllowanceIncome > 0 ? totals.fixedAllowanceIncome : configuredAllowanceMYR;
    const effectiveAllowance = baseAllowance + totals.tempAllowanceIncome;
    const hasCycleBudget = isCycle && effectiveAllowance > 0;

    const budgetBox = $("#statsBudgetBox");
    budgetBox.hidden = !hasCycleBudget;
    if (hasCycleBudget) {
      const ratio = (actualSpend / effectiveAllowance) * 100;
      const isOver = actualSpend > effectiveAllowance;
      const progressBar = $("#statsBudgetProgress");
      progressBar.style.width = `${clamp(ratio, 0, 100)}%`;
      progressBar.classList.toggle("is-over", isOver);
      $("#statsBudgetUsed").textContent = isOver
        ? `已超支 ${(ratio - 100).toFixed(0)}%`
        : `已使用 ${ratio.toFixed(0)}%`;
      $("#statsBudgetRemain").textContent = `生活费 ${
        primaryIsCNY ? cnyFormat(effectiveAllowance * rate) : rmFormat(effectiveAllowance)
      }`;
    }

    const divisor =
      status.state === "current"
        ? Math.max(1, status.elapsedDays)
        : status.state === "past"
          ? period.days
          : 0;
    const dailyAvg = divisor > 0 ? actualSpend / divisor : 0;
    const maxExpense = expenses.reduce((max, item) => Math.max(max, item.amountMYR || 0), 0);

    $("#statsDailyAvg").textContent = rmFormat(dailyAvg);
    $("#statsDailyAvgSub").textContent = divisor > 0 ? `按 ${divisor} 天计算` : "尚未开始";
    $("#statsExpenseCount").textContent = `${expenses.length} 笔`;
    $("#statsMaxExpense").textContent = expenses.length ? `最高 ${rmFormat(maxExpense)}` : "暂无支出";

    const thirdLabel = $("#statsThirdMetricLabel");
    const thirdValue = $("#statsThirdMetricValue");
    const thirdSub = $("#statsThirdMetricSub");
    thirdValue.classList.remove("is-positive", "is-negative");

    if (hasCycleBudget) {
      const remainMYR = effectiveAllowance - actualSpend;
      const remainCNY = remainMYR * rate;
      const isOver = remainMYR < 0;
      thirdLabel.textContent = isOver ? "周期超支" : "周期结余";
      thirdValue.textContent = primaryIsCNY
        ? cnyFormat(Math.abs(remainCNY))
        : rmFormat(Math.abs(remainMYR));
      thirdValue.classList.add(isOver ? "is-negative" : "is-positive");
      thirdSub.textContent = primaryIsCNY
        ? `约 ${rmFormat(Math.abs(remainMYR))}`
        : `约 ${cnyFormat(Math.abs(remainCNY))}`;
    } else {
      thirdLabel.textContent = isCycle ? "周期收入" : "本月收入";
      thirdValue.textContent = rmFormat(totals.income);
      thirdSub.textContent = `约 ${cnyFormat(totals.income * rate)}`;
    }

    const categoryTotals = new Map();
    expenses.forEach((transaction) => {
      categoryTotals.set(
        transaction.categoryId,
        (categoryTotals.get(transaction.categoryId) || 0) + transaction.amountMYR,
      );
    });

    const categories = Array.from(categoryTotals.entries())
      .map(([id, amount]) => ({ category: getCategory(id), amount }))
      .sort((a, b) => b.amount - a.amount);

    renderPeriodTrend(isCycle, configuredAllowanceMYR);
    renderDonut(categories, actualSpend);
    const dailySeries = renderDailyChart(period, expenses);
    renderAccountChart(expenses, actualSpend);
    renderInsight({
      isCycle,
      status,
      categories,
      actualSpend,
      effectiveAllowance,
      dailySeries,
      rate,
      primaryIsCNY,
    });
  }

  function formatTrendValue(amount) {
    if (amount <= 0) return "0";
    if (amount >= 100000) return `${Math.round(amount / 1000)}k`;
    if (amount >= 10000) return `${(amount / 1000).toFixed(1)}k`;
    return String(Math.round(amount));
  }

  function renderPeriodTrend(isCycle, configuredAllowanceMYR) {
    const container = $("#periodTrendChart");
    const caption = $("#periodTrendCaption");
    $("#periodTrendTitle").textContent = isCycle ? "近 6 个周期花费对比" : "近 6 个月花费对比";
    const items = [];

    if (isCycle) {
      const endOffset = ui.statsCycleOffset <= 0 && ui.statsCycleOffset >= -5 ? 0 : ui.statsCycleOffset;
      for (let offset = endOffset - 5; offset <= endOffset; offset += 1) {
        const cycle = getCycleByOffset(offset);
        const amount = sumTransactions(transactionsInRange(cycle.start, cycle.end)).expense;
        items.push({
          label: `${cycle.start.getMonth() + 1}/${cycle.start.getDate()}`,
          amount,
          isActive: offset === ui.statsCycleOffset,
          attr: `data-trend-offset="${offset}"`,
          title: `${formatCycleTitle(cycle.start, cycle.end)}：${rmFormat(amount)}`,
        });
      }
    } else {
      const currentMonth = startOfMonth(new Date());
      const monthDiff =
        (ui.statsMonth.getFullYear() - currentMonth.getFullYear()) * 12 +
        (ui.statsMonth.getMonth() - currentMonth.getMonth());
      const anchor = monthDiff <= 0 && monthDiff >= -5 ? currentMonth : ui.statsMonth;
      for (let i = -5; i <= 0; i += 1) {
        const monthDate = shiftMonth(anchor, i);
        const amount = sumTransactions(transactionsInMonth(monthDate)).expense;
        const isActive =
          monthDate.getFullYear() === ui.statsMonth.getFullYear() &&
          monthDate.getMonth() === ui.statsMonth.getMonth();
        const key = `${monthDate.getFullYear()}-${String(monthDate.getMonth() + 1).padStart(2, "0")}`;
        items.push({
          label: `${monthDate.getMonth() + 1}月`,
          amount,
          isActive,
          attr: `data-trend-month="${key}"`,
          title: `${formatMonthTitle(monthDate)}：${rmFormat(amount)}`,
        });
      }
    }

    const maxAmount = Math.max(...items.map((item) => item.amount), 0);
    const showBudgetLine =
      isCycle && configuredAllowanceMYR > 0 && maxAmount > 0 && configuredAllowanceMYR <= maxAmount * 1.45;
    const ceiling = Math.max(maxAmount, showBudgetLine ? configuredAllowanceMYR * 1.08 : 1);
    const trackHeightPx = 104;
    const trackBottomPx = 23;
    const budgetRatio = showBudgetLine ? clamp(configuredAllowanceMYR / ceiling, 0.08, 0.94) : 0;
    const budgetBottomPx = trackBottomPx + budgetRatio * trackHeightPx;

    if (showBudgetLine) {
      caption.innerHTML = `<span class="trend-legend-dash" aria-hidden="true"></span>预算 ${escapeHtml(rmCompact(configuredAllowanceMYR))}`;
    } else if (isCycle && configuredAllowanceMYR > 0) {
      caption.textContent = `预算 ${rmCompact(configuredAllowanceMYR)} · 单位 RM`;
    } else {
      caption.textContent = "单位 RM · 点柱切换";
    }

    container.innerHTML = `
      ${
        showBudgetLine
          ? `<div class="trend-budget-line" style="bottom:${budgetBottomPx.toFixed(1)}px" aria-hidden="true"></div>`
          : ""
      }
      ${items
        .map((item, index) => {
          const height = item.amount > 0 ? Math.max(8, (item.amount / ceiling) * 100) : 4;
          const isOver = isCycle && configuredAllowanceMYR > 0 && item.amount > configuredAllowanceMYR;
          return `
            <button
              class="trend-bar-btn ${item.isActive ? "is-active" : ""} ${isOver ? "is-over" : ""}"
              type="button"
              ${item.attr}
              title="${escapeHtml(item.title)}"
            >
              <span class="trend-bar-value">${formatTrendValue(item.amount)}</span>
              <span class="trend-bar-track">
                <span class="trend-bar-fill" style="height:${height.toFixed(1)}%;animation-delay:${index * 35}ms"></span>
              </span>
              <span class="trend-bar-label">${escapeHtml(item.label)}</span>
            </button>
          `;
        })
        .join("")}
    `;
  }

  function renderDonut(categories, total) {
    const donut = $("#categoryDonut");
    if (!total) {
      donut.style.background = "conic-gradient(rgba(15, 23, 42, 0.08) 0 100%)";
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
      .map(({ category, amount }) => {
        const percent = Math.max(1, Math.round((amount / total) * 100));
        return `
          <div class="legend-item">
            <span class="legend-dot" style="--legend-color:${category.color}"></span>
            <span class="legend-label">${escapeHtml(category.name)}</span>
            <span class="legend-percent">${percent}%</span>
            <span class="legend-amount">${rmCompact(amount)}</span>
          </div>
        `;
      })
      .join("");
  }

  function renderDailyChart(period, expenses) {
    const daily = Array.from({ length: period.days }, (_, index) => {
      const date = new Date(
        period.start.getFullYear(),
        period.start.getMonth(),
        period.start.getDate() + index,
      );
      return {
        date,
        key: toDateKey(date),
        amount: 0,
      };
    });
    const byKey = new Map(daily.map((entry) => [entry.key, entry]));

    expenses.forEach((transaction) => {
      const entry = byKey.get(transaction.date);
      if (entry) entry.amount += transaction.amountMYR || 0;
    });

    const max = Math.max(...daily.map((item) => item.amount), 1);
    const todayKey = toDateKey(new Date());
    const isCycle = ui.statsMode === "cycle";
    $("#dailyChartCaption").textContent = isCycle
      ? `${period.start.getMonth() + 1}/${period.start.getDate()} - ${period.end.getMonth() + 1}/${period.end.getDate()}`
      : `${period.days} 天`;

    $("#dailyChart").innerHTML = daily
      .map((item, index) => {
        const height = item.amount > 0 ? Math.max(5, (item.amount / max) * 86) : 4;
        const isToday = item.key === todayKey;
        const isLast = index === daily.length - 1;
        const showLabel = index === 0 || isLast || (index % 6 === 0 && daily.length - 1 - index >= 3);
        const label = isCycle
          ? `${item.date.getMonth() + 1}/${item.date.getDate()}`
          : String(item.date.getDate());
        return `
          <div class="daily-bar-wrap" title="${item.date.getMonth() + 1}月${item.date.getDate()}日：${rmFormat(item.amount)}">
            <span
              class="daily-bar ${isToday ? "is-today" : ""}"
              style="height:${height}%;animation-delay:${index * 12}ms"
            ></span>
            <span class="daily-bar-label">${showLabel ? label : ""}</span>
          </div>
        `;
      })
      .join("");

    return daily;
  }

  function renderAccountChart(expenses, totalSpend) {
    const container = $("#accountChart");
    if (!totalSpend || !expenses.length) {
      container.innerHTML = '<span class="field-help">还没有账户支出数据</span>';
      return;
    }

    const accountMap = new Map();
    expenses.forEach((transaction) => {
      const name = transaction.account || "其他";
      const current = accountMap.get(name) || { name, amount: 0, count: 0 };
      current.amount += transaction.amountMYR || 0;
      current.count += 1;
      accountMap.set(name, current);
    });

    const list = Array.from(accountMap.values()).sort((a, b) => b.amount - a.amount);
    container.innerHTML = list
      .map((item) => {
        const percent = Math.max(1, Math.round((item.amount / totalSpend) * 100));
        return `
          <div class="account-bar-item">
            <div class="account-bar-head">
              <span><strong>${escapeHtml(item.name)}</strong> · ${item.count} 笔</span>
              <span><em>${percent}%</em> <strong>${rmFormat(item.amount)}</strong></span>
            </div>
            <div class="account-bar-track">
              <span class="account-bar-fill" style="width:${clamp(percent, 3, 100)}%"></span>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderInsight({
    isCycle,
    status,
    categories,
    actualSpend,
    effectiveAllowance,
    dailySeries,
    rate,
    primaryIsCNY,
  }) {
    const insight = $("#insightCard");
    if (!actualSpend || !categories.length) {
      insight.innerHTML = `
        <span class="insight-spark">✦</span>
        <div>
          <strong>记账小提示</strong>
          <p>开始记录后，这里会自动总结你在每个生活费周期的消费节奏。</p>
        </div>
      `;
      return;
    }

    const top = categories[0];
    const topPct = Math.round((top.amount / actualSpend) * 100);
    const peakDay = dailySeries.reduce(
      (best, item) => (item.amount > best.amount ? item : best),
      { amount: 0, date: null },
    );
    const parts = [`${top.category.name}是最大支出类别，占全部支出的 ${topPct}%`];

    if (peakDay.date && peakDay.amount > 0) {
      parts.push(
        `单日最高在 ${peakDay.date.getMonth() + 1}月${peakDay.date.getDate()}日（${rmFormat(peakDay.amount)}）`,
      );
    }

    if (isCycle && status.state === "current" && effectiveAllowance > 0) {
      const remainMYR = effectiveAllowance - actualSpend;
      if (remainMYR < 0) {
        const overText = primaryIsCNY
          ? cnyFormat(Math.abs(remainMYR * rate))
          : rmFormat(Math.abs(remainMYR));
        parts.push(`本周期已超出生活费额度 ${overText}`);
      } else if (status.remainingDays > 0) {
        const perDayMYR = remainMYR / status.remainingDays;
        const perDayText = primaryIsCNY
          ? `${cnyFormat(perDayMYR * rate)}（约 ${rmFormat(perDayMYR)}）`
          : `${rmFormat(perDayMYR)}（约 ${cnyFormat(perDayMYR * rate)}）`;
        parts.push(`距周期结束还有 ${status.remainingDays} 天，剩余日均可花约 ${perDayText}`);
      }
    }

    insight.innerHTML = `
      <span class="insight-spark">✦</span>
      <div>
        <strong>${isCycle ? "周期消费观察" : "月度消费观察"}</strong>
        <p>${escapeHtml(parts.join("；"))}。</p>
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
    const typeClass = transaction.type === "income" ? "is-income" : "is-expense";
    const sign = transaction.type === "income" ? "+" : "-";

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
    const normalizedType = type === "income" ? "income" : "expense";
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
    $("#deleteRecordButton").hidden = true;
    updateRecordSheet();
    openSheet("record");
  }

  function openEditRecord(id) {
    const transaction = state.transactions.find((item) => item.id === id);
    if (!transaction) return;

    const type = transaction.type === "income" ? "income" : "expense";
    const category =
      type === "income"
        ? getIncomeCategory(transaction.categoryId)
        : getExpenseCategory(transaction.categoryId);
    ui.record = {
      editId: transaction.id,
      type,
      currency: transaction.currency || "MYR",
      account: ACCOUNTS.includes(transaction.account) ? transaction.account : "银行卡",
      categoryId: category.id,
      subcategory: category.subcategories.includes(transaction.subcategory)
        ? transaction.subcategory
        : category.subcategories[0],
    };

    $("#recordForm").reset();
    $("#amountInput").value = String(transaction.amount);
    $("#recordDate").value = transaction.date;
    $("#noteInput").value = transaction.note || "";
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
    };
    $("#recordSheetTitle").textContent = titles[record.type];
    $(".save-record-button").textContent = isEdit ? "保存修改" : "保存账单";

    const typeIndex = record.type === "income" ? 1 : 0;
    $("#recordTypeTabs").dataset.index = String(typeIndex);
    $$("#recordTypeTabs [data-record-type]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.recordType === record.type);
    });

    $$("#currencySwitch [data-currency]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.currency === record.currency);
    });
    $("#amountCurrencyMark").textContent = record.currency === "MYR" ? "RM" : "¥";
    $("#amountInput").placeholder = "0.00";

    $$("#accountChips [data-account]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.account === record.account);
    });
    const accountLabel = $("#accountSectionLabel");
    if (accountLabel) {
      accountLabel.textContent = record.type === "income" ? "收款账户" : "付款账户";
    }

    renderFormCategories();
    renderFormSubcategories();
    updateAmountConversion();
  }

  function setRecordType(type) {
    if (!ui.record || !["expense", "income"].includes(type)) return;
    ui.record.type = type;

    if (type === "income") {
      if (!INCOME_CATEGORIES.some((item) => item.id === ui.record.categoryId)) {
        ui.record.categoryId = INCOME_CATEGORIES[0].id;
        ui.record.subcategory = INCOME_CATEGORIES[0].subcategories[0];
      }
      if (
        !ui.record.editId &&
        ["allowance", "temp-allowance"].includes(ui.record.categoryId)
      ) {
        ui.record.currency = state.settings.allowanceCurrency;
      }
    } else if (!EXPENSE_CATEGORIES.some((item) => item.id === ui.record.categoryId)) {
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
            <span class="category-option-icon">${category.icon}</span>
            <em class="category-option-name">${escapeHtml(category.name)}</em>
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
    const kind = isIncome ? category.kind || "income" : "expense";
    const existing = ui.record.editId
      ? state.transactions.find((transaction) => transaction.id === ui.record.editId)
      : null;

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

    if (existing) {
      const index = state.transactions.findIndex((item) => item.id === existing.id);
      state.transactions[index] = transaction;
    } else {
      state.transactions.push(transaction);
    }

    saveState();
    renderAll();
    closeSheetByName("record");
    showToast(existing ? "账单已更新" : "账单已保存");
  }

  async function deleteEditingRecord() {
    if (!ui.record?.editId) return;
    const accepted = await askConfirm("删除这笔账单？", "删除后无法恢复。");
    if (!accepted) return;

    const transaction = state.transactions.find((item) => item.id === ui.record.editId);
    if (!transaction) return;

    state.transactions = state.transactions.filter((item) => item.id !== transaction.id);

    saveState();
    renderAll();
    closeSheetByName("record");
    showToast("账单已删除");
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

  function daysBetween(startDate, endExclusiveDate) {
    const startUtc = Date.UTC(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
    const endUtc = Date.UTC(
      endExclusiveDate.getFullYear(),
      endExclusiveDate.getMonth(),
      endExclusiveDate.getDate(),
    );
    return Math.round((endUtc - startUtc) / 86400000);
  }

  function getAllowanceCycle(referenceDate) {
    const day = clamp(state.settings.allowanceDay, 1, 28);
    const year = referenceDate.getFullYear();
    const month = referenceDate.getMonth();
    let start = new Date(year, month, day);
    if (referenceDate.getDate() < day) start = new Date(year, month - 1, day);
    const next = new Date(start.getFullYear(), start.getMonth() + 1, day);
    const end = new Date(next.getFullYear(), next.getMonth(), next.getDate() - 1);
    return { start, end, next, days: daysBetween(start, next) };
  }

  function getCycleByOffset(offset = 0, referenceDate = new Date()) {
    const day = clamp(state.settings.allowanceDay, 1, 28);
    const current = getAllowanceCycle(referenceDate);
    const start = new Date(current.start.getFullYear(), current.start.getMonth() + offset, day);
    const next = new Date(start.getFullYear(), start.getMonth() + 1, day);
    const end = new Date(next.getFullYear(), next.getMonth(), next.getDate() - 1);
    return { start, end, next, days: daysBetween(start, next), offset };
  }

  function getMonthPeriod(monthDate) {
    const start = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1);
    const next = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 1);
    const end = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0);
    return { start, end, next, days: daysBetween(start, next) };
  }

  function getPeriodStatus(period, today = startOfDay(new Date())) {
    const startDay = startOfDay(period.start);
    const endDay = startOfDay(period.end);
    if (today < startDay) {
      return { state: "future", elapsedDays: 0, remainingDays: period.days };
    }
    if (today > endDay) {
      return { state: "past", elapsedDays: period.days, remainingDays: 0 };
    }
    const elapsedDays = daysBetween(startDay, today) + 1;
    return {
      state: "current",
      elapsedDays,
      remainingDays: Math.max(0, period.days - elapsedDays),
    };
  }

  function transactionsInRange(start, end) {
    const startTime = startOfDay(start);
    const endTime = endOfDay(end);
    return state.transactions.filter((transaction) => {
      const date = parseDateKey(transaction.date);
      return date && date >= startTime && date <= endTime;
    });
  }

  function getCycleTotals() {
    const cycle = getAllowanceCycle(new Date());
    return sumTransactions(transactionsInRange(cycle.start, cycle.end));
  }

  function sumTransactions(transactions) {
    return transactions.reduce(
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
      },
    );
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

  function formatCycleTitle(start, end) {
    const thisYear = new Date().getFullYear();
    const showYear = start.getFullYear() !== thisYear && end.getFullYear() !== thisYear;
    if (showYear) {
      return `${start.getFullYear()}.${start.getMonth() + 1}.${start.getDate()} - ${end.getMonth() + 1}.${end.getDate()}`;
    }
    return formatCycleRange(start, end);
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
    const layer = name === "record" ? $("#recordSheetLayer") : null;
    if (!layer) return;
    layer.classList.add("is-open");
    layer.setAttribute("aria-hidden", "false");
    document.body.classList.add("body-locked");
  }

  function closeSheetByName(name) {
    const layer = name === "record" ? $("#recordSheetLayer") : null;
    if (!layer) return;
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
