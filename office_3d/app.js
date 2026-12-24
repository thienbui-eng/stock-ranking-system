import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Reflector } from "three/addons/objects/Reflector.js";

const COLORS = {
  bg: 0x080d18,
  navy: 0x0b111e,
  slate: 0x0f172a,
  steel: 0x1a2639,
  cyan: 0x38bdf8,
  cyanBright: 0x00e5ff,
  amber: 0xf59e0b,
  green: 0x10b981,
  greenBright: 0x22c55e,
  red: 0xef4444
};

const RANGE_DAYS_MAP = {
  "1m": 32,
  "3m": 93,
  "6m": 184,
  "1y": 366
};

const RANGE_FALLBACK_BARS = {
  "1m": 22,
  "3m": 64,
  "6m": 128,
  "1y": 252
};

const NO_HISTORY_TEXT = "Không đủ dữ liệu lịch sử từ nguồn chính thống";

const CAMERA_PRESETS = {
  overview: { pos: new THREE.Vector3(0, 4.35, 10.6), target: new THREE.Vector3(0, 1.85, -2.8) },
  agent1: { pos: new THREE.Vector3(-2.1, 2.35, 4.5), target: new THREE.Vector3(-3.6, 1.15, 2.0) },
  agent2: { pos: new THREE.Vector3(-1.7, 2.25, -1.1), target: new THREE.Vector3(-3.2, 1.2, -3.5) },
  agent3: { pos: new THREE.Vector3(1.7, 2.25, -1.1), target: new THREE.Vector3(4.9, 1.2, -3.1) },
  agent4: { pos: new THREE.Vector3(2.1, 2.35, 4.5), target: new THREE.Vector3(5.6, 1.15, 2.0) },
  wall_us: { pos: new THREE.Vector3(0, 3.55, -2.2), target: new THREE.Vector3(0, 3.55, -9.65) },
  wall_vn: { pos: new THREE.Vector3(0.5, 3.45, -0.3), target: new THREE.Vector3(9.55, 3.45, -2.0) },
  shared_data: { pos: new THREE.Vector3(2.2, 2.15, 2.0), target: new THREE.Vector3(0, 0.72, -0.8) }
};

const DEFAULT_REFRESH_STEPS = [
  { agent: "agent1", label: "Agent 1 thu thập", state: "idle" },
  { agent: "agent2", label: "Agent 2 tính toán", state: "idle" },
  { agent: "agent3", label: "Agent 3 kiểm toán", state: "idle" },
  { agent: "agent4", label: "Agent 4 đồng bộ", state: "idle" }
];

const state = {
  data: null,
  chartsSeriesMap: null,
  chartResponseCache: {},
  flowEnabled: true,
  autoOrbit: false,
  activePreset: "overview",
  selectedEntity: null,
  activeMarketTab: "US",
  marketFilter: "ALL",
  cameraAnim: null,
  apiBase: null,
  isRefreshing: false,
  refreshPollTimer: null,
  marketSession: null,
  marketSessionFetchedMs: 0,
  sessionPollTimer: null,
  countdownTickTimer: null,
  autoToggleBusy: false,
  lastKnownUpdatedUtc: null,
  lwcLoadPromise: null,
  controlsRef: null,
  wallHitBoxes: {
    US: [],
    VN: []
  },
  refreshRuntime: {
    status: "IDLE",
    activeAgent: null,
    stepsMap: {}
  },
  chartModal: {
    isOpen: false,
    market: "US",
    symbol: "",
    range: "3m",
    mode: "candlestick",
    indicators: {
      ma20: true,
      ma50: true,
      rsi14: false
    },
    currentPayload: null,
    reqSeq: 0,
    mainChart: null,
    rsiChart: null
  }
};

const dom = {
  sceneRoot: document.getElementById("scene-root"),
  statusPill: document.getElementById("hud-status-pill"),
  timestamp: document.getElementById("hud-timestamp"),
  btnRefresh3D: document.getElementById("btn-refresh-3d"),
  btnRefreshLabel: document.getElementById("btn-refresh-label"),
  btnToggleAuto3D: document.getElementById("btn-toggle-auto-3d"),
  hudSessionBar: document.getElementById("hud-session-bar"),
  hudBadgeUs: document.getElementById("hud-badge-us"),
  hudModeUs: document.getElementById("hud-mode-us"),
  hudReasonUs: document.getElementById("hud-reason-us"),
  hudBadgeVn: document.getElementById("hud-badge-vn"),
  hudModeVn: document.getElementById("hud-mode-vn"),
  hudReasonVn: document.getElementById("hud-reason-vn"),
  hudSessionCountdown: document.getElementById("hud-session-countdown"),
  btnDashboard2D: document.getElementById("btn-dashboard-2d"),
  btnSettings: document.getElementById("btn-settings"),
  settingsPopover: document.getElementById("settings-popover"),
  btnPopFlow: document.getElementById("btn-pop-flow"),
  btnPopOrbit: document.getElementById("btn-pop-orbit"),
  refreshBanner: document.getElementById("hud-refresh-banner"),
  refreshPill: document.getElementById("hud-refresh-pill"),
  refreshStep: document.getElementById("hud-refresh-step"),
  refreshMeta: document.getElementById("hud-refresh-meta"),
  btnCloseBanner: document.getElementById("btn-close-banner"),
  progressFill: document.getElementById("hud-progress-fill"),
  agentChips: document.getElementById("hud-agent-chips"),
  refreshNotice: document.getElementById("hud-refresh-notice"),
  detailPanel: document.getElementById("detail-panel"),
  panelKicker: document.getElementById("panel-kicker"),
  panelTitle: document.getElementById("panel-title"),
  panelMeta: document.getElementById("panel-meta"),
  panelBody: document.getElementById("panel-body"),
  btnClosePanel: document.getElementById("btn-close-panel"),
  hoverTooltip: document.getElementById("hover-tooltip"),
  btnToggleFlow: document.getElementById("btn-toggle-flow"),
  dockButtons: Array.from(document.querySelectorAll(".dock-btn[data-cam]")),
  popCamButtons: Array.from(document.querySelectorAll(".pop-btn[data-cam]")),
  filterButtons: Array.from(document.querySelectorAll(".filter-btn[data-mfilter]")),
  chartOverlay: document.getElementById("chart-modal-overlay"),
  chartDialog: document.getElementById("chart-modal-dialog"),
  chartTitle: document.getElementById("chart-modal-title"),
  chartCloseX: document.getElementById("chart-modal-close-x"),
  chartCloseBtn: document.getElementById("chart-modal-close-btn"),
  chartRankBadge: document.getElementById("chart-rank-badge"),
  chartSymbolLabel: document.getElementById("chart-symbol-label"),
  chartExchangeLabel: document.getElementById("chart-exchange-label"),
  chartPrice: document.getElementById("chart-current-price"),
  chartChange: document.getElementById("chart-session-change"),
  chartScorePill: document.getElementById("chart-score-pill"),
  chartLegend: document.getElementById("chart-indicator-legend"),
  chartTooltip: document.getElementById("chart-crosshair-tooltip"),
  chartLoading: document.getElementById("chart-loading-state"),
  chartEmpty: document.getElementById("chart-empty-state"),
  tvMainChart: document.getElementById("tv-main-chart"),
  tvRsiWrap: document.getElementById("tv-rsi-wrap"),
  tvRsiChart: document.getElementById("tv-rsi-chart"),
  chartFooterSource: document.getElementById("chart-footer-source"),
  chartRangeBtns: Array.from(document.querySelectorAll(".chart-range-btn")),
  chartModeBtns: Array.from(document.querySelectorAll(".chart-mode-btn")),
  indMa20Btn: document.getElementById("btn-ind-ma20"),
  indMa50Btn: document.getElementById("btn-ind-ma50"),
  indRsi14Btn: document.getElementById("btn-ind-rsi14")
};

function esc(val) {
  return String(val === null || val === undefined ? "" : val)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function fmtNum(val, decimals = 2) {
  if (typeof val !== "number" || Number.isNaN(val)) {
    return esc(val ?? "—");
  }
  return val.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

function fmtPrice(market, val) {
  if (typeof val !== "number" || Number.isNaN(val)) {
    return "—";
  }
  if (market === "US") {
    return "$" + fmtNum(val, 2);
  }
  return fmtNum(val, 0) + " VND";
}

function fmtCompactPrice(market, val) {
  if (typeof val !== "number" || Number.isNaN(val)) {
    return "—";
  }
  if (market === "US") {
    return "$" + fmtNum(val, 2);
  }
  return fmtNum(val, 0);
}

function fmtCompactVolume(val) {
  if (typeof val !== "number" || Number.isNaN(val)) {
    return "-";
  }
  if (Math.abs(val) >= 1e9) return fmtNum(val / 1e9, 2) + "B";
  if (Math.abs(val) >= 1e6) return fmtNum(val / 1e6, 2) + "M";
  if (Math.abs(val) >= 1e3) return fmtNum(val / 1e3, 1) + "K";
  return fmtNum(val, 0);
}

function fmtDateVi(isoDate) {
  if (!isoDate) return "-";
  const parts = String(isoDate).split("-");
  if (parts.length !== 3) return String(isoDate);
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function statusCssClass(status) {
  if (status === "APPROVED") return "status-approved";
  if (status === "PARTIAL_APPROVED") return "status-partial";
  return "status-rejected";
}

function latestDataUtc(data) {
  if (!data) return "—";
  const usTs = data.markets?.US?.generated_at_utc;
  const vnTs = data.markets?.VN?.generated_at_utc;
  if (usTs && vnTs) {
    return usTs > vnTs ? usTs : vnTs;
  }
  return usTs || vnTs || data.exported_at_utc || "—";
}

function updateTopTimestamp(data) {
  const mLabel = state.marketFilter === "ALL" ? "US & VN" : state.marketFilter;
  dom.timestamp.textContent = `Mốc dữ liệu UTC: ${latestDataUtc(data)} | Thị trường: ${mLabel}`;
}

function ensureLightweightCharts() {
  if (window.LightweightCharts && typeof window.LightweightCharts.createChart === "function") {
    return Promise.resolve(window.LightweightCharts);
  }
  if (state.lwcLoadPromise) {
    return state.lwcLoadPromise;
  }
  const srcPath = window.location.pathname.includes("/office_3d/")
    ? "../vendor/lightweight-charts.js"
    : "./vendor/lightweight-charts.js";
  state.lwcLoadPromise = new Promise((resolve) => {
    const sc = document.createElement("script");
    sc.src = srcPath;
    sc.async = true;
    sc.onload = () => resolve(window.LightweightCharts || null);
    sc.onerror = () => resolve(null);
    document.head.appendChild(sc);
  });
  return state.lwcLoadPromise;
}

async function resolveBackendApiBase() {
  if (window.location.protocol === "file:") {
    state.apiBase = null;
    return null;
  }
  const params = new URLSearchParams(window.location.search);
  const customApi = params.get("api");
  const candidates = [];
  if (customApi) {
    candidates.push(customApi.replace(/\/+$/, ""));
  }
  candidates.push("");
  if (window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost") {
    if (window.location.port !== "8084") {
      candidates.push("http://127.0.0.1:8084");
    }
  }

  for (const base of candidates) {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 700);
    try {
      const resp = await fetch(`${base}/api/health?t=${Date.now()}`, {
        cache: "no-store",
        signal: ctrl.signal
      });
      window.clearTimeout(timer);
      if (resp.ok) {
        const payload = await resp.json();
        if (payload && payload.status === "ok") {
          state.apiBase = base;
          return base;
        }
      }
    } catch (_) {
      window.clearTimeout(timer);
    }
  }
  state.apiBase = null;
  return null;
}

async function loadOfficeData(bustCache = false) {
  const query = bustCache ? `?t=${Date.now()}` : "";
  if (window.location.protocol !== "file:") {
    const urls = [];
    if (bustCache && state.apiBase && state.apiBase !== "") {
      urls.push(`${state.apiBase}/office_3d/data/office_data.json${query}`);
    }
    urls.push(`./data/office_data.json${query}`);
    for (const u of urls) {
      try {
        const resp = await fetch(u, { cache: "no-store" });
        if (resp.ok) {
          return await resp.json();
        }
      } catch (_) {
      }
    }
  }
  if (window.OFFICE_3D_DATA) {
    return window.OFFICE_3D_DATA;
  }
  throw new Error("Không thể tải dữ liệu từ shared_data export.");
}

async function loadStaticChartsMap(bustCache = false) {
  if (!bustCache && state.chartsSeriesMap !== null) {
    return state.chartsSeriesMap;
  }
  if (!bustCache && window.OFFICE_3D_CHARTS && typeof window.OFFICE_3D_CHARTS === "object") {
    state.chartsSeriesMap = window.OFFICE_3D_CHARTS.series || window.OFFICE_3D_CHARTS;
    return state.chartsSeriesMap;
  }
  if (!bustCache && window.STATIC_CHARTS_DATA && typeof window.STATIC_CHARTS_DATA === "object") {
    state.chartsSeriesMap = window.STATIC_CHARTS_DATA.series || window.STATIC_CHARTS_DATA;
    return state.chartsSeriesMap;
  }
  if (window.location.protocol !== "file:") {
    const q = bustCache ? `?t=${Date.now()}` : "";
    const candidates = [`./data/office_charts.json${q}`];
    if (window.location.pathname.includes("/office_3d/")) {
      candidates.push(`../data/charts.json${q}`);
    }
    for (const url of candidates) {
      try {
        const resp = await fetch(url, { cache: "no-store" });
        if (resp.ok) {
          const payload = await resp.json();
          if (payload && typeof payload === "object") {
            state.chartsSeriesMap = payload.series || payload;
            return state.chartsSeriesMap;
          }
        }
      } catch (_) {
      }
    }
  }
  state.chartsSeriesMap = {};
  return state.chartsSeriesMap;
}

function configureDashboard2DLink(data) {
  if (state.apiBase === "") {
    dom.btnDashboard2D.href = "/";
    return;
  }
  if (state.apiBase) {
    dom.btnDashboard2D.href = `${state.apiBase}/`;
    return;
  }
  if (window.location.pathname.includes("/web_export/office_3d/") || window.location.pathname.includes("/office_3d/")) {
    dom.btnDashboard2D.href = "../index.html";
    return;
  }
  if (data && data.web_export_path) {
    dom.btnDashboard2D.href = data.web_export_path;
    return;
  }
  dom.btnDashboard2D.href = "http://127.0.0.1:8084/";
}

function computeClientSma(bars, period, decimals) {
  if (!Array.isArray(bars) || bars.length < period || period <= 0) {
    return [];
  }
  const out = [];
  let sum = 0;
  for (let i = 0; i < bars.length; i++) {
    sum += Number(bars[i].close);
    if (i >= period) {
      sum -= Number(bars[i - period].close);
    }
    if (i >= period - 1) {
      const factor = Math.pow(10, decimals);
      out.push({
        time: bars[i].time,
        value: Math.round((sum / period) * factor) / factor
      });
    }
  }
  return out;
}

function computeClientRsi(bars, period) {
  if (!Array.isArray(bars) || bars.length < period + 1 || period <= 0) {
    return [];
  }
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = Number(bars[i].close) - Number(bars[i - 1].close);
    if (diff > 0) gainSum += diff;
    else lossSum += -diff;
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  function toRsi(ag, al) {
    if (al === 0) return ag > 0 ? 100 : 50;
    const rs = ag / al;
    return Math.round((100 - 100 / (1 + rs)) * 100) / 100;
  }
  const out = [{ time: bars[period].time, value: toRsi(avgGain, avgLoss) }];
  for (let i = period + 1; i < bars.length; i++) {
    const diff = Number(bars[i].close) - Number(bars[i - 1].close);
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out.push({ time: bars[i].time, value: toRsi(avgGain, avgLoss) });
  }
  return out;
}

function expandBars(rawBars) {
  if (!Array.isArray(rawBars)) {
    return [];
  }
  return rawBars.map((item) => {
    if (Array.isArray(item)) {
      return {
        time: String(item[0]),
        open: Number(item[1]),
        high: Number(item[2]),
        low: Number(item[3]),
        close: Number(item[4]),
        volume: Number(item[5] || 0)
      };
    }
    return item;
  }).filter((b) => b && b.time && !Number.isNaN(b.close));
}

function sliceBars(allBars, rangeKey) {
  if (!Array.isArray(allBars) || allBars.length === 0) {
    return [];
  }
  const rk = (rangeKey || "3m").toLowerCase();
  const days = RANGE_DAYS_MAP[rk] || 93;
  const lastTime = allBars[allBars.length - 1].time;
  const lastMs = Date.parse(lastTime + "T00:00:00Z");
  if (!Number.isNaN(lastMs)) {
    const cutoff = new Date(lastMs - days * 86400000).toISOString().slice(0, 10);
    const sliced = allBars.filter((b) => b.time >= cutoff);
    if (sliced.length > 0) {
      return sliced;
    }
  }
  return allBars.slice(-(RANGE_FALLBACK_BARS[rk] || 64));
}

function buildChartPayloadFromRecord(market, symbol, rangeKey, rec) {
  const rk = (rangeKey || "3m").toLowerCase();
  const allBars = expandBars(rec && rec.bars);
  if (!rec || allBars.length === 0) {
    return {
      ok: true,
      available: false,
      market,
      symbol,
      exchange: (rec && rec.exchange) || null,
      currency: market === "US" ? "USD" : "VND",
      range: rk,
      source_name: (rec && rec.source_name) || null,
      source_url: (rec && rec.source_url) || null,
      fetched_at_utc: (rec && rec.fetched_at_utc) || null,
      total_sessions: 0,
      quote: (rec && rec.quote) || {},
      bars: [],
      indicators: { ma20: [], ma50: [], rsi14: [] },
      message: NO_HISTORY_TEXT
    };
  }
  const sliced = sliceBars(allBars, rk);
  const visSet = {};
  sliced.forEach((b) => { visSet[b.time] = true; });
  const decimals = market === "US" ? 2 : 0;
  return {
    ok: true,
    available: true,
    market,
    symbol,
    exchange: rec.exchange || null,
    currency: rec.currency || (market === "US" ? "USD" : "VND"),
    range: rk,
    source_name: rec.source_name || null,
    source_url: rec.source_url || null,
    fetched_at_utc: rec.fetched_at_utc || null,
    total_sessions: allBars.length,
    quote: rec.quote || {},
    bars: sliced,
    indicators: {
      ma20: computeClientSma(allBars, 20, decimals).filter((p) => visSet[p.time]),
      ma50: computeClientSma(allBars, 50, decimals).filter((p) => visSet[p.time]),
      rsi14: computeClientRsi(allBars, 14).filter((p) => visSet[p.time])
    },
    message: null
  };
}

function findRankingEntry(market, symbol) {
  const mObj = state.data?.markets?.[market];
  if (!mObj || !Array.isArray(mObj.rankings)) return null;
  return mObj.rankings.find((x) => String(x.symbol).toUpperCase() === String(symbol).toUpperCase()) || null;
}

async function fetchChartPayload(market, symbol, rangeKey) {
  const mkt = String(market || "US").toUpperCase();
  const sym = String(symbol || "").toUpperCase();
  const rk = String(rangeKey || "3m").toLowerCase();
  const cacheKey = `${mkt}|${sym}|${rk}`;
  const cached = state.chartResponseCache[cacheKey];
  if (cached && (Date.now() - cached.ts) < 180000) {
    return cached.payload;
  }

  if (state.apiBase !== null) {
    try {
      const apiUrl = `${state.apiBase}/api/chart?market=${encodeURIComponent(mkt)}&symbol=${encodeURIComponent(sym)}&range=${encodeURIComponent(rk)}`;
      const resp = await fetch(apiUrl, { cache: "no-store" });
      if (resp.ok) {
        const payload = await resp.json();
        if (payload && payload.ok) {
          state.chartResponseCache[cacheKey] = { ts: Date.now(), payload };
          return payload;
        }
      }
    } catch (_) {
    }
  }

  const seriesMap = await loadStaticChartsMap(false);
  const rec = seriesMap[`${mkt}_${sym}`] || null;
  const payload = buildChartPayloadFromRecord(mkt, sym, rk, rec);
  state.chartResponseCache[cacheKey] = { ts: Date.now(), payload };
  return payload;
}

function destroyModalCharts() {
  if (state.chartModal.mainChart) {
    try {
      state.chartModal.mainChart.remove();
    } catch (_) {
    }
    state.chartModal.mainChart = null;
  }
  if (state.chartModal.rsiChart) {
    try {
      state.chartModal.rsiChart.remove();
    } catch (_) {
    }
    state.chartModal.rsiChart = null;
  }
  dom.tvMainChart.innerHTML = "";
  dom.tvRsiChart.innerHTML = "";
}

function normalizeLwcTime(timeVal) {
  if (typeof timeVal === "string") return timeVal;
  if (timeVal && typeof timeVal === "object" && "year" in timeVal) {
    const mm = String(timeVal.month).padStart(2, "0");
    const dd = String(timeVal.day).padStart(2, "0");
    return `${timeVal.year}-${mm}-${dd}`;
  }
  return String(timeVal || "");
}

function syncChartToolbar() {
  dom.chartRangeBtns.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.chartRange === state.chartModal.range);
  });
  dom.chartModeBtns.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.chartMode === state.chartModal.mode);
  });
}

function updateChartLegend(market, ma20Val, ma50Val, rsiVal) {
  const tags = [];
  if (state.chartModal.indicators.ma20 && typeof ma20Val === "number") {
    tags.push(`<span class="ind-tag-ma20">MA(20): ${esc(fmtPrice(market, ma20Val))}</span>`);
  }
  if (state.chartModal.indicators.ma50 && typeof ma50Val === "number") {
    tags.push(`<span class="ind-tag-ma50">MA(50): ${esc(fmtPrice(market, ma50Val))}</span>`);
  }
  if (state.chartModal.indicators.rsi14 && typeof rsiVal === "number") {
    tags.push(`<span class="ind-tag-rsi14">RSI(14): ${esc(fmtNum(rsiVal, 2))}</span>`);
  }
  if (tags.length > 0) {
    dom.chartLegend.innerHTML = tags.join("");
    dom.chartLegend.classList.remove("hidden");
  } else {
    dom.chartLegend.innerHTML = "";
    dom.chartLegend.classList.add("hidden");
  }
}

function updateChartModalChrome(market, symbol, payload) {
  const entry = findRankingEntry(market, symbol);
  dom.chartTitle.textContent = `Đồ thị chứng khoán · ${symbol}`;
  dom.chartSymbolLabel.textContent = symbol;
  dom.chartExchangeLabel.textContent = entry?.exchange || payload?.exchange || (market === "US" ? "NASDAQ" : "HOSE");

  if (entry?.rank) {
    dom.chartRankBadge.classList.remove("hidden");
    dom.chartRankBadge.className = entry.rank <= 3 ? "chart-rank-pill" : "chart-rank-pill rank-std";
    dom.chartRankBadge.textContent = `TOP ${entry.rank}`;
  } else {
    dom.chartRankBadge.classList.add("hidden");
  }

  const entryPrice = typeof entry?.last_price?.value === "number" ? entry.last_price.value : null;
  const quotePrice = typeof payload?.quote?.last_price === "number" ? payload.quote.last_price : null;
  const lastBarPrice = payload?.bars?.length ? payload.bars[payload.bars.length - 1].close : null;
  const shownPrice = entryPrice ?? quotePrice ?? lastBarPrice;
  dom.chartPrice.textContent = shownPrice !== null ? fmtPrice(market, shownPrice) : "—";

  const pct = typeof payload?.quote?.change_pct === "number"
    ? payload.quote.change_pct
    : (typeof entry?.change_pct === "number" ? entry.change_pct : null);
  if (pct !== null && !Number.isNaN(pct)) {
    const sign = pct > 0 ? "+" : (pct < 0 ? "-" : "");
    const cls = pct > 0 ? "chg-up" : (pct < 0 ? "chg-down" : "chg-flat");
    dom.chartChange.textContent = `${sign}${fmtNum(Math.abs(pct), 2)}%`;
    dom.chartChange.className = `chart-session-change ${cls}`;
    dom.chartChange.classList.remove("hidden");
  } else {
    dom.chartChange.classList.add("hidden");
  }

  if (entry?.composite_score?.value !== undefined) {
    const concl = entry.agent1_conclusion?.value || "";
    const isYes = concl === "NÊN ĐẦU TƯ";
    dom.chartScorePill.textContent = `${fmtNum(entry.composite_score.value, 2)} / 100${concl ? " · " + concl : ""}`;
    dom.chartScorePill.className = `chart-score-pill ${isYes ? "invest-yes" : "invest-no"}`;
    dom.chartScorePill.classList.remove("hidden");
  } else {
    dom.chartScorePill.classList.add("hidden");
  }

  const srcSet = new Set();
  if (entry?.last_price?.source_name) srcSet.add(entry.last_price.source_name);
  if (entry?.composite_score?.source_name) srcSet.add(entry.composite_score.source_name);
  if (payload?.source_name) srcSet.add(payload.source_name);
  const srcText = srcSet.size > 0 ? Array.from(srcSet).join(" · ") : "—";
  const utcText = payload?.fetched_at_utc || entry?.last_price?.fetched_at_utc || latestDataUtc(state.data);
  dom.chartFooterSource.textContent = `Nguồn dữ liệu: ${srcText} · Cập nhật UTC: ${utcText}`;

  const ind = payload?.indicators || {};
  [
    { key: "ma20", btn: dom.indMa20Btn, base: "MA(20)" },
    { key: "ma50", btn: dom.indMa50Btn, base: "MA(50)" },
    { key: "rsi14", btn: dom.indRsi14Btn, base: "RSI(14)" }
  ].forEach((sp) => {
    const arr = ind[sp.key];
    const hasPts = Boolean(payload?.available && Array.isArray(arr) && arr.length > 0);
    sp.btn.disabled = !hasPts;
    if (!hasPts) {
      sp.btn.classList.remove("active");
      sp.btn.textContent = `${sp.base} N/A`;
    } else {
      sp.btn.textContent = sp.key === "rsi14" ? `RSI(14) ${fmtNum(arr[arr.length - 1].value, 1)}` : sp.base;
      sp.btn.classList.toggle("active", Boolean(state.chartModal.indicators[sp.key]));
    }
  });
}

async function renderInteractiveChart() {
  const payload = state.chartModal.currentPayload;
  const market = state.chartModal.market;
  destroyModalCharts();
  dom.chartLoading.classList.add("hidden");
  dom.chartTooltip.classList.add("hidden");
  dom.chartLegend.classList.add("hidden");

  if (!payload || !payload.available || !Array.isArray(payload.bars) || payload.bars.length === 0) {
    dom.tvMainChart.classList.add("hidden");
    dom.tvRsiWrap.classList.add("hidden");
    dom.chartEmpty.textContent = payload?.message || NO_HISTORY_TEXT;
    dom.chartEmpty.classList.remove("hidden");
    return;
  }

  const LWC = await ensureLightweightCharts();
  if (!state.chartModal.isOpen) return;
  if (!LWC || typeof LWC.createChart !== "function") {
    dom.tvMainChart.classList.add("hidden");
    dom.tvRsiWrap.classList.add("hidden");
    dom.chartEmpty.textContent = "Không thể khởi tạo thư viện TradingView Lightweight Charts";
    dom.chartEmpty.classList.remove("hidden");
    return;
  }

  dom.chartEmpty.classList.add("hidden");
  dom.tvMainChart.classList.remove("hidden");

  const bars = payload.bars;
  const ind = payload.indicators || {};
  const showMa20 = Boolean(state.chartModal.indicators.ma20 && ind.ma20?.length);
  const showMa50 = Boolean(state.chartModal.indicators.ma50 && ind.ma50?.length);
  const showRsi14 = Boolean(state.chartModal.indicators.rsi14 && ind.rsi14?.length);
  dom.tvRsiWrap.classList.toggle("hidden", !showRsi14);

  const chartWidth = Math.max(300, dom.tvMainChart.clientWidth || 820);
  const chartHeight = dom.tvMainChart.clientHeight || 320;

  const mainChart = LWC.createChart(dom.tvMainChart, {
    width: chartWidth,
    height: chartHeight,
    layout: {
      background: { type: "solid", color: "#0f172a" },
      textColor: "#94a3b8",
      fontFamily: "Segoe UI, system-ui, sans-serif",
      fontSize: 11.5,
      attributionLogo: false
    },
    grid: {
      vertLines: { color: "rgba(51, 65, 85, 0.25)" },
      horzLines: { color: "rgba(51, 65, 85, 0.42)", style: LWC.LineStyle.Dashed }
    },
    crosshair: {
      mode: LWC.CrosshairMode.Normal,
      vertLine: { color: "rgba(56, 189, 248, 0.42)", width: 1, style: LWC.LineStyle.Dashed, labelBackgroundColor: "#1e293b" },
      horzLine: { color: "rgba(56, 189, 248, 0.42)", width: 1, style: LWC.LineStyle.Dashed, labelBackgroundColor: "#1e293b" }
    },
    rightPriceScale: {
      borderColor: "#263449",
      scaleMargins: { top: 0.08, bottom: 0.25 }
    },
    timeScale: {
      borderColor: "#263449",
      timeVisible: false,
      rightOffset: 3,
      minBarSpacing: 2
    }
  });
  state.chartModal.mainChart = mainChart;

  const priceFormat = {
    type: "custom",
    minMove: market === "US" ? 0.01 : 1,
    formatter: (price) => fmtCompactPrice(market, price)
  };

  if (state.chartModal.mode === "line") {
    const isUp = bars[bars.length - 1].close >= bars[0].close;
    const lc = isUp ? "#10b981" : "#ef4444";
    const lineSeries = mainChart.addLineSeries({
      color: lc,
      lineWidth: 2,
      priceLineVisible: true,
      lastValueVisible: true,
      priceLineStyle: LWC.LineStyle.Dashed,
      priceFormat
    });
    lineSeries.setData(bars.map((b) => ({ time: b.time, value: b.close })));
  } else {
    const candleSeries = mainChart.addCandlestickSeries({
      upColor: "#10b981",
      downColor: "#ef4444",
      borderUpColor: "#10b981",
      borderDownColor: "#ef4444",
      wickUpColor: "#10b981",
      wickDownColor: "#ef4444",
      priceLineVisible: true,
      lastValueVisible: true,
      priceLineStyle: LWC.LineStyle.Dashed,
      priceFormat
    });
    candleSeries.setData(bars.map((b) => ({
      time: b.time,
      open: b.open,
      high: b.high,
      low: b.low,
      close: b.close
    })));
  }

  const volSeries = mainChart.addHistogramSeries({
    priceFormat: { type: "volume" },
    priceScaleId: "vol_overlay",
    lastValueVisible: false,
    priceLineVisible: false
  });
  mainChart.priceScale("vol_overlay").applyOptions({ scaleMargins: { top: 0.78, bottom: 0 } });
  volSeries.setData(bars.map((b) => ({
    time: b.time,
    value: b.volume,
    color: b.close >= b.open ? "rgba(16, 185, 129, 0.52)" : "rgba(239, 68, 68, 0.52)"
  })));

  const ma20Map = {};
  const ma50Map = {};
  const rsiMap = {};

  if (showMa20) {
    const s = mainChart.addLineSeries({ color: "#f59e0b", lineWidth: 1.8, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, priceFormat });
    s.setData(ind.ma20);
    ind.ma20.forEach((p) => { ma20Map[p.time] = p.value; });
  }
  if (showMa50) {
    const s = mainChart.addLineSeries({ color: "#38bdf8", lineWidth: 1.8, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, priceFormat });
    s.setData(ind.ma50);
    ind.ma50.forEach((p) => { ma50Map[p.time] = p.value; });
  }

  if (showRsi14) {
    ind.rsi14.forEach((p) => { rsiMap[p.time] = p.value; });
    const rsiChart = LWC.createChart(dom.tvRsiChart, {
      width: chartWidth,
      height: 92,
      layout: {
        background: { type: "solid", color: "#0b1220" },
        textColor: "#94a3b8",
        fontFamily: "Segoe UI, system-ui, sans-serif",
        fontSize: 10.5,
        attributionLogo: false
      },
      grid: {
        vertLines: { color: "rgba(51, 65, 85, 0.2)" },
        horzLines: { color: "rgba(51, 65, 85, 0.35)", style: LWC.LineStyle.Dashed }
      },
      rightPriceScale: { borderColor: "#263449", scaleMargins: { top: 0.1, bottom: 0.1 } },
      timeScale: { borderColor: "#263449", visible: false }
    });
    state.chartModal.rsiChart = rsiChart;
    const rsiSeries = rsiChart.addLineSeries({ color: "#c084fc", lineWidth: 2, priceLineVisible: false, lastValueVisible: true });
    rsiSeries.setData(ind.rsi14);
    rsiSeries.createPriceLine({ price: 70, color: "rgba(239, 68, 68, 0.55)", lineWidth: 1, lineStyle: LWC.LineStyle.Dashed, axisLabelVisible: true, title: "" });
    rsiSeries.createPriceLine({ price: 30, color: "rgba(16, 185, 129, 0.55)", lineWidth: 1, lineStyle: LWC.LineStyle.Dashed, axisLabelVisible: true, title: "" });
    rsiChart.timeScale().fitContent();

    let syncing = false;
    mainChart.timeScale().subscribeVisibleLogicalRangeChange((r) => {
      if (syncing || !r || !state.chartModal.rsiChart) return;
      syncing = true;
      state.chartModal.rsiChart.timeScale().setVisibleLogicalRange(r);
      syncing = false;
    });
    rsiChart.timeScale().subscribeVisibleLogicalRangeChange((r) => {
      if (syncing || !r || !state.chartModal.mainChart) return;
      syncing = true;
      state.chartModal.mainChart.timeScale().setVisibleLogicalRange(r);
      syncing = false;
    });
  }

  mainChart.timeScale().fitContent();

  const barMap = {};
  bars.forEach((b) => { barMap[b.time] = b; });
  const lastTime = bars[bars.length - 1].time;
  updateChartLegend(market, ma20Map[lastTime], ma50Map[lastTime], rsiMap[lastTime]);

  mainChart.subscribeCrosshairMove((param) => {
    if (!param || !param.point || !param.time || param.point.x < 0 || param.point.y < 0) {
      dom.chartTooltip.classList.add("hidden");
      updateChartLegend(market, ma20Map[lastTime], ma50Map[lastTime], rsiMap[lastTime]);
      return;
    }
    const tk = normalizeLwcTime(param.time);
    const bar = barMap[tk];
    if (!bar) {
      dom.chartTooltip.classList.add("hidden");
      return;
    }
    updateChartLegend(market, ma20Map[tk], ma50Map[tk], rsiMap[tk]);

    let html =
      `<div class="chart-tooltip-row"><span>Ngày:</span><strong>${esc(fmtDateVi(bar.time))}</strong></div>` +
      `<div class="chart-tooltip-row"><span>Mở:</span><strong>${esc(fmtCompactPrice(market, bar.open))}</strong></div>` +
      `<div class="chart-tooltip-row"><span>Cao:</span><strong>${esc(fmtCompactPrice(market, bar.high))}</strong></div>` +
      `<div class="chart-tooltip-row"><span>Thấp:</span><strong>${esc(fmtCompactPrice(market, bar.low))}</strong></div>` +
      `<div class="chart-tooltip-row"><span>Đóng:</span><strong>${esc(fmtCompactPrice(market, bar.close))}</strong></div>` +
      `<div class="chart-tooltip-row"><span>KL:</span><strong>${esc(fmtCompactVolume(bar.volume))}</strong></div>`;
    if (showMa20 && typeof ma20Map[tk] === "number") {
      html += `<div class="chart-tooltip-row"><span>MA(20):</span><strong class="ind-tag-ma20">${esc(fmtCompactPrice(market, ma20Map[tk]))}</strong></div>`;
    }
    if (showMa50 && typeof ma50Map[tk] === "number") {
      html += `<div class="chart-tooltip-row"><span>MA(50):</span><strong class="ind-tag-ma50">${esc(fmtCompactPrice(market, ma50Map[tk]))}</strong></div>`;
    }
    if (showRsi14 && typeof rsiMap[tk] === "number") {
      html += `<div class="chart-tooltip-row"><span>RSI(14):</span><strong class="ind-tag-rsi14">${esc(fmtNum(rsiMap[tk], 2))}</strong></div>`;
    }
    dom.chartTooltip.innerHTML = html;
    dom.chartTooltip.classList.remove("hidden");

    const boxW = dom.chartTooltip.offsetWidth || 168;
    const boxH = dom.chartTooltip.offsetHeight || 135;
    let leftPos = param.point.x + 16;
    if (leftPos + boxW > chartWidth - 68) {
      leftPos = param.point.x - boxW - 16;
    }
    leftPos = Math.max(10, Math.min(chartWidth - boxW - 10, leftPos));
    let topPos = param.point.y + 12;
    if (topPos + boxH > chartHeight - 10) {
      topPos = param.point.y - boxH - 12;
    }
    topPos = Math.max(36, Math.min(chartHeight - boxH - 10, topPos));
    dom.chartTooltip.style.left = `${leftPos}px`;
    dom.chartTooltip.style.top = `${topPos}px`;
  });
}

async function loadAndShowModalChart() {
  const { market, symbol, range } = state.chartModal;
  const seq = ++state.chartModal.reqSeq;
  syncChartToolbar();
  updateChartModalChrome(market, symbol, state.chartModal.currentPayload);
  destroyModalCharts();
  dom.chartTooltip.classList.add("hidden");
  dom.chartEmpty.classList.add("hidden");
  dom.tvMainChart.classList.add("hidden");
  dom.tvRsiWrap.classList.add("hidden");
  dom.chartLoading.classList.remove("hidden");

  const payload = await fetchChartPayload(market, symbol, range);
  if (!state.chartModal.isOpen || seq !== state.chartModal.reqSeq) {
    return;
  }
  state.chartModal.currentPayload = payload;
  updateChartModalChrome(market, symbol, payload);
  await renderInteractiveChart();
}

function openChartModal(market, symbol) {
  state.chartModal.isOpen = true;
  state.chartModal.market = String(market || "US").toUpperCase();
  state.chartModal.symbol = String(symbol || "").toUpperCase();
  state.chartModal.range = "3m";
  state.chartModal.mode = "candlestick";
  state.chartModal.currentPayload = null;
  if (state.controlsRef) {
    state.controlsRef.enabled = false;
  }
  dom.hoverTooltip.classList.add("hidden");
  dom.chartOverlay.classList.remove("hidden");
  loadAndShowModalChart();
}

function closeChartModal() {
  if (!state.chartModal.isOpen) return;
  state.chartModal.isOpen = false;
  state.chartModal.reqSeq++;
  destroyModalCharts();
  dom.chartOverlay.classList.add("hidden");
  dom.chartTooltip.classList.add("hidden");
  if (state.controlsRef) {
    state.controlsRef.enabled = true;
  }
}

window.__openChartModal = openChartModal;
window.__closeChartModal = closeChartModal;

function createEpoxyFloorTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#0b1220";
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 600; i++) {
    const x = (i * 97) % 512;
    const y = (i * 193) % 512;
    ctx.fillStyle = `rgba(30, 48, 76, ${(i % 5) * 0.02 + 0.02})`;
    ctx.fillRect(x, y, 22, 22);
  }

  ctx.strokeStyle = "rgba(56, 189, 248, 0.09)";
  ctx.lineWidth = 2;
  for (let p = 0; p <= 512; p += 128) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 512);
    ctx.moveTo(0, p);
    ctx.lineTo(512, p);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createServerGrateTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#0a1324";
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = "rgba(56, 189, 248, 0.55)";
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 240, 240);

  for (let y = 26; y < 232; y += 16) {
    for (let x = 26; x < 232; x += 16) {
      ctx.fillStyle = "rgba(56, 189, 248, 0.34)";
      ctx.fillRect(x, y, 10, 10);
    }
  }

  const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 118);
  grad.addColorStop(0, "rgba(56, 189, 248, 0.36)");
  grad.addColorStop(1, "rgba(56, 189, 248, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHoloAgentBadge(title, subtitle, accentCss, extraIcon) {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 148;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, 640, 148);

  const grad = ctx.createLinearGradient(0, 12, 640, 136);
  grad.addColorStop(0, "rgba(8, 19, 36, 0.88)");
  grad.addColorStop(1, "rgba(15, 29, 52, 0.78)");
  ctx.fillStyle = grad;
  ctx.strokeStyle = accentCss;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.roundRect(14, 14, 612, 120, 16);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = accentCss;
  ctx.globalAlpha = 0.16;
  ctx.beginPath();
  ctx.roundRect(18, 18, 604, 112, 14);
  ctx.fill();
  ctx.globalAlpha = 1;

  ctx.fillStyle = "#f8fafc";
  ctx.font = "700 34px Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(title, extraIcon ? 295 : 320, 56, 560);

  ctx.fillStyle = "#93c5fd";
  ctx.font = "500 22px Consolas, monospace";
  ctx.fillText(subtitle, extraIcon ? 295 : 320, 99, 540);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.85, 0.66, 1);
  return sprite;
}

function createShieldSprite() {
  const canvas = document.createElement("canvas");
  canvas.width = 160;
  canvas.height = 180;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, 160, 180);

  ctx.beginPath();
  ctx.moveTo(80, 18);
  ctx.lineTo(138, 42);
  ctx.lineTo(130, 108);
  ctx.quadraticCurveTo(116, 146, 80, 164);
  ctx.quadraticCurveTo(44, 146, 30, 108);
  ctx.lineTo(22, 42);
  ctx.closePath();
  ctx.fillStyle = "rgba(16, 185, 129, 0.25)";
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = "#34d399";
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(56, 92);
  ctx.lineTo(74, 112);
  ctx.lineTo(108, 70);
  ctx.lineWidth = 8;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#a7f3d0";
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sprite.scale.set(0.72, 0.81, 1);
  return sprite;
}

function drawMiniSparkline(ctx, points, x, y, w, h, lineColor, fillTop, fillBottom) {
  if (!Array.isArray(points) || points.length < 2) {
    ctx.strokeStyle = "rgba(148,163,184,0.35)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y + h * 0.5);
    ctx.lineTo(x + w, y + h * 0.5);
    ctx.stroke();
    return;
  }
  const minVal = Math.min(...points);
  const maxVal = Math.max(...points);
  const span = maxVal - minVal || 1;
  const stepX = w / (points.length - 1);

  ctx.beginPath();
  points.forEach((v, i) => {
    const px = x + i * stepX;
    const py = y + h - ((v - minVal) / span) * (h - 6) - 3;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0, fillTop);
  grad.addColorStop(1, fillBottom);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.beginPath();
  points.forEach((v, i) => {
    const px = x + i * stepX;
    const py = y + h - ((v - minVal) / span) * (h - 6) - 3;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 2.6;
  ctx.stroke();
}

function buildPanoramicMarketWallCanvas(marketKey, data) {
  const isUs = marketKey === "US";
  const canvasW = isUs ? 1600 : 1500;
  const canvasH = 740;
  const canvas = document.createElement("canvas");
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext("2d");

  const bgGrad = ctx.createLinearGradient(0, 0, 0, canvasH);
  bgGrad.addColorStop(0, "#0b1426");
  bgGrad.addColorStop(1, "#070e1c");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, canvasW, canvasH);

  ctx.strokeStyle = isUs ? "rgba(56, 189, 248, 0.55)" : "rgba(56, 189, 248, 0.42)";
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, canvasW - 8, canvasH - 8);

  const marketObj = data.markets?.[marketKey] || { rankings: [] };
  const statusText = marketObj.approved ? "APPROVED" : (marketObj.status || "PENDING");
  const statusColor = marketObj.approved ? "#10b981" : "#ef4444";

  ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
  ctx.fillRect(10, 10, canvasW - 20, 84);

  ctx.fillStyle = "#f8fafc";
  ctx.font = "700 38px Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(isUs ? "BẢNG XẾP HẠNG TOP 10 (US)" : "BẢNG XẾP HẠNG TOP 10 (VN)", canvasW * 0.5, 58);

  ctx.textAlign = "left";
  ctx.fillStyle = "#94a3b8";
  ctx.font = "600 16px Consolas, monospace";
  ctx.fillText(`UTC ${marketObj.generated_at_utc || "—"}`, 32, 54);

  ctx.fillStyle = statusColor;
  ctx.globalAlpha = 0.22;
  ctx.beginPath();
  ctx.roundRect(canvasW - 224, 28, 192, 44, 8);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = statusColor;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = "#86efac";
  ctx.font = "700 20px Consolas, monospace";
  ctx.textAlign = "center";
  ctx.fillText(statusText, canvasW - 128, 57);
  ctx.textAlign = "left";

  const hitBoxes = [];
  const rankings = (marketObj.rankings || []).slice(0, 10);
  const padX = 28;
  const gapX = 18;
  const cols = 5;
  const cardW = Math.floor((canvasW - padX * 2 - gapX * (cols - 1)) / cols);

  const topY = 114;
  const topH = 356;
  const botY = 492;
  const botH = 218;

  rankings.forEach((item, idx) => {
    const isTopRow = idx < 5;
    const col = idx % 5;
    const cx = padX + col * (cardW + gapX);
    const cy = isTopRow ? topY : botY;
    const ch = isTopRow ? topH : botH;

    const chg = typeof item.change_pct === "number" ? item.change_pct : 0;
    const isUp = chg >= 0;
    const accent = isUp ? "#22c55e" : "#ef4444";
    const strokeClr = isTopRow
      ? (isUp ? "rgba(34, 197, 94, 0.55)" : "rgba(239, 68, 68, 0.55)")
      : "rgba(56, 189, 248, 0.34)";

    ctx.fillStyle = "rgba(15, 25, 46, 0.88)";
    ctx.strokeStyle = strokeClr;
    ctx.lineWidth = isTopRow ? 2.5 : 1.8;
    ctx.beginPath();
    ctx.roundRect(cx, cy, cardW, ch, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f8fafc";
    ctx.font = `700 ${isTopRow ? 30 : 23}px Consolas, monospace`;
    ctx.fillText(item.symbol || "—", cx + 16, cy + (isTopRow ? 38 : 30));

    const chgLabel = typeof item.change_pct === "number"
      ? `${item.change_pct >= 0 ? "+" : ""}${fmtNum(item.change_pct, 2)}%`
      : "—";
    ctx.fillStyle = isUp ? "rgba(16, 185, 129, 0.22)" : "rgba(239, 68, 68, 0.22)";
    ctx.beginPath();
    ctx.roundRect(cx + cardW - 102, cy + (isTopRow ? 16 : 12), 86, isTopRow ? 28 : 24, 6);
    ctx.fill();
    ctx.fillStyle = isUp ? "#4ade80" : "#f87171";
    ctx.font = `700 ${isTopRow ? 15 : 13}px Consolas, monospace`;
    ctx.textAlign = "center";
    ctx.fillText(chgLabel, cx + cardW - 59, cy + (isTopRow ? 35 : 29));
    ctx.textAlign = "left";

    ctx.fillStyle = "#94a3b8";
    ctx.font = `600 ${isTopRow ? 14 : 12}px Consolas, monospace`;
    ctx.fillText(`#${item.rank} · ${item.exchange || ""}`, cx + 16, cy + (isTopRow ? 62 : 50));

    const sparkY = cy + (isTopRow ? 82 : 66);
    const sparkH = isTopRow ? 148 : 74;
    drawMiniSparkline(
      ctx,
      item.sparkline || [],
      cx + 16,
      sparkY,
      cardW - 32,
      sparkH,
      isUp ? "#34d399" : "#f87171",
      isUp ? "rgba(52, 211, 153, 0.34)" : "rgba(248, 113, 113, 0.3)",
      "rgba(15, 23, 42, 0.0)"
    );

    const priceText = fmtCompactPrice(marketKey, item.last_price?.value);
    ctx.fillStyle = "#f1f5f9";
    ctx.font = `700 ${isTopRow ? 27 : 20}px Consolas, monospace`;
    ctx.fillText(priceText, cx + 16, cy + ch - (isTopRow ? 74 : 48));

    ctx.fillStyle = "#38bdf8";
    ctx.font = `700 ${isTopRow ? 18 : 14}px Consolas, monospace`;
    ctx.textAlign = "right";
    ctx.fillText(`${fmtNum(item.composite_score?.value, 1)}đ`, cx + cardW - 16, cy + ch - (isTopRow ? 75 : 49));
    ctx.textAlign = "left";

    const badgeH = isTopRow ? 34 : 26;
    const badgeY = cy + ch - badgeH - 14;
    ctx.fillStyle = "rgba(16, 185, 129, 0.16)";
    ctx.strokeStyle = "rgba(34, 197, 94, 0.72)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(cx + 16, badgeY, cardW - 32, badgeH, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#86efac";
    ctx.font = `700 ${isTopRow ? 16 : 13}px Consolas, monospace`;
    ctx.textAlign = "center";
    ctx.fillText(statusText, cx + cardW * 0.5, badgeY + badgeH * 0.62);
    ctx.textAlign = "left";

    hitBoxes.push({
      market: marketKey,
      symbol: item.symbol,
      rank: item.rank,
      u0: cx / canvasW,
      u1: (cx + cardW) / canvasW,
      v0: 1 - (cy + ch) / canvasH,
      v1: 1 - cy / canvasH
    });
  });

  state.wallHitBoxes[marketKey] = hitBoxes;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSideInfoCanvas(kind, data) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 360;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "rgba(9, 18, 36, 0.9)";
  ctx.fillRect(0, 0, 512, 360);
  ctx.strokeStyle = kind === "audit" ? "#10b981" : "#38bdf8";
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, 500, 348);

  if (kind === "stats") {
    ctx.fillStyle = "#38bdf8";
    ctx.font = "700 22px Consolas, monospace";
    ctx.fillText("TỔNG QUAN ĐIỂM SỐ TOP 10 (US)", 24, 42);

    const us = (data.markets?.US?.rankings || []).slice(0, 8);
    us.forEach((item, idx) => {
      const bw = 42;
      const gap = 14;
      const x = 34 + idx * (bw + gap);
      const val = Number(item.composite_score?.value || 0);
      const bh = Math.max(20, (val / 100) * 190);
      const y = 278 - bh;
      const grad = ctx.createLinearGradient(0, y, 0, 278);
      grad.addColorStop(0, "#38bdf8");
      grad.addColorStop(1, "rgba(14, 165, 233, 0.25)");
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, bw, bh);
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "700 13px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText(item.symbol, x + bw / 2, 300);
      ctx.fillStyle = "#7dd3fc";
      ctx.fillText(fmtNum(val, 0), x + bw / 2, y - 8);
      ctx.textAlign = "left";
    });
    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 14px Consolas, monospace";
    ctx.fillText(`US ${data.pipeline_files?.analysis_us?.count ?? 18} mã · VN ${data.pipeline_files?.analysis_vn?.count ?? 18} mã`, 24, 332);
  } else {
    ctx.fillStyle = "#34d399";
    ctx.font = "700 22px Consolas, monospace";
    ctx.fillText("TRẠNG THÁI KIỂM TOÁN AGENT 3", 24, 42);
    const usA = data.audits?.US || {};
    const vnA = data.audits?.VN || {};
    [
      { label: "US AUDIT", score: `${usA.audit_score ?? 10}/10`, dec: usA.decision || "APPROVED", pts: `${usA.checked_points?.length || 20} điểm đối chiếu`, y: 86 },
      { label: "VN AUDIT", score: `${vnA.audit_score ?? 10}/10`, dec: vnA.decision || "APPROVED", pts: `${vnA.checked_points?.length || 10} điểm đối chiếu`, y: 196 }
    ].forEach((b) => {
      ctx.fillStyle = "rgba(16, 185, 129, 0.14)";
      ctx.strokeStyle = "rgba(52, 211, 153, 0.55)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(24, b.y, 464, 92, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#f8fafc";
      ctx.font = "700 24px Consolas, monospace";
      ctx.fillText(`${b.label}: ${b.score}`, 44, b.y + 38);
      ctx.fillStyle = "#4ade80";
      ctx.textAlign = "right";
      ctx.fillText(b.dec, 468, b.y + 38);
      ctx.textAlign = "left";
      ctx.fillStyle = "#94a3b8";
      ctx.font = "500 17px Consolas, monospace";
      ctx.fillText(`${b.pts} · Deductions: 0`, 44, b.y + 72);
    });
    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 14px Consolas, monospace";
    ctx.fillText(`UTC ${latestDataUtc(data)}`, 24, 332);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDeskMonitorCanvas(title, accentCss, points, phaseSeed) {
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 240;
  const ctx = canvas.getContext("2d");
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  function redraw(tick) {
    ctx.fillStyle = "#081224";
    ctx.fillRect(0, 0, 384, 240);
    ctx.strokeStyle = accentCss;
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, 376, 232);
    ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
    ctx.fillRect(6, 6, 372, 34);
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "700 15px Consolas, monospace";
    ctx.fillText(title, 14, 28);

    const series = (points && points.length > 4) ? points : [42, 44, 43, 46, 48, 47, 50, 52, 51, 55, 54, 57];
    const shifted = series.map((v, i) => v + Math.sin(tick * 2.2 + i * 0.45 + phaseSeed) * (Math.abs(v) * 0.008));
    drawMiniSparkline(
      ctx,
      shifted,
      14,
      54,
      356,
      118,
      accentCss,
      "rgba(56, 189, 248, 0.25)",
      "rgba(8, 18, 36, 0.0)"
    );

    for (let i = 0; i < 3; i++) {
      const y = 186 + i * 16;
      const w = 120 + ((Math.sin(tick * 1.4 + i * 1.9 + phaseSeed) * 0.5 + 0.5) * 180);
      ctx.fillStyle = "rgba(30, 41, 59, 0.9)";
      ctx.fillRect(14, y, 356, 10);
      ctx.fillStyle = i === 0 ? "#10b981" : accentCss;
      ctx.fillRect(14, y, w, 10);
    }
    tex.needsUpdate = true;
  }

  redraw(0);
  return { texture: tex, redraw };
}

function createServerRack(height = 2.65, width = 0.88, depth = 0.86) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    new THREE.MeshStandardMaterial({ color: 0x0d1524, metalness: 0.72, roughness: 0.34 })
  );
  body.position.y = height / 2;
  group.add(body);

  const edge = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.02, 0.03, depth + 0.02),
    new THREE.MeshBasicMaterial({ color: COLORS.cyan, transparent: true, opacity: 0.65 })
  );
  edge.position.y = height - 0.02;
  group.add(edge);

  const ledMaterials = [];
  const rows = Math.floor((height - 0.3) / 0.16);
  for (let r = 0; r < rows; r++) {
    const uy = 0.22 + r * 0.16;
    const slot = new THREE.Mesh(
      new THREE.BoxGeometry(width - 0.12, 0.11, 0.02),
      new THREE.MeshStandardMaterial({ color: 0x162235, metalness: 0.6, roughness: 0.4 })
    );
    slot.position.set(0, uy, depth / 2 + 0.008);
    group.add(slot);

    for (let c = 0; c < 4; c++) {
      const color = (r + c) % 4 === 0 ? COLORS.greenBright : COLORS.cyan;
      const mat = new THREE.MeshBasicMaterial({ color });
      const dot = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.022, 0.015), mat);
      dot.position.set(width / 2 - 0.16 - c * 0.065, uy, depth / 2 + 0.02);
      group.add(dot);
      ledMaterials.push({ mat, phase: r * 0.7 + c * 1.3 });
    }
  }
  return { group, ledMaterials };
}

function createDarkErgonomicChair() {
  const chair = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x1c2738, metalness: 0.7, roughness: 0.32 });
  const cushionMat = new THREE.MeshStandardMaterial({ color: 0x111927, roughness: 0.78 });
  const meshMat = new THREE.MeshStandardMaterial({ color: 0x192436, roughness: 0.68 });

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.032, 0.31), metalMat);
    leg.position.set(Math.sin(a) * 0.15, 0.058, Math.cos(a) * 0.15);
    leg.rotation.y = a;
    chair.add(leg);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.028, 10), metalMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(Math.sin(a) * 0.29, 0.026, Math.cos(a) * 0.29);
    chair.add(wheel);
  }
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.036, 0.34, 12), metalMat);
  stem.position.y = 0.24;
  chair.add(stem);

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.075, 0.46), cushionMat);
  seat.position.set(0, 0.44, 0.02);
  chair.add(seat);

  const back = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.56, 0.05), meshMat);
  back.position.set(0, 0.78, -0.2);
  back.rotation.x = -0.1;
  chair.add(back);

  const headRest = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.045), cushionMat);
  headRest.position.set(0, 1.11, -0.23);
  chair.add(headRest);

  [-0.26, 0.26].forEach((ax) => {
    const v = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.19, 0.04), metalMat);
    v.position.set(ax, 0.54, 0);
    chair.add(v);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.028, 0.25), metalMat);
    pad.position.set(ax, 0.64, 0.03);
    chair.add(pad);
  });
  return chair;
}

function createAnalystHumanoid(cfg) {
  const root = new THREE.Group();
  const suitMat = new THREE.MeshStandardMaterial({ color: cfg.suitHex, roughness: 0.55, metalness: 0.12 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: cfg.pantsHex, roughness: 0.62, metalness: 0.08 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.55 });
  const skinMat = new THREE.MeshStandardMaterial({ color: cfg.skinHex, roughness: 0.56 });
  const hairMat = new THREE.MeshStandardMaterial({ color: cfg.hairHex, roughness: 0.7 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x0d1118, roughness: 0.4 });

  const hips = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.23), pantsMat);
  hips.position.set(0, 0.52, 0);
  root.add(hips);

  [-0.105, 0.105].forEach((lx) => {
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.062, 0.4, 12), pantsMat);
    thigh.rotation.x = Math.PI / 2;
    thigh.position.set(lx, 0.51, 0.2);
    root.add(thigh);
    const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.044, 0.43, 12), pantsMat);
    calf.position.set(lx, 0.26, 0.41);
    root.add(calf);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.058, 0.2), shoeMat);
    shoe.position.set(lx, 0.038, 0.46);
    root.add(shoe);
  });

  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.58, 0);
  root.add(torsoPivot);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.188, 0.155, 0.49, 16), suitMat);
  torso.scale.set(1.1, 1.0, 0.68);
  torso.position.y = 0.245;
  torsoPivot.add(torso);

  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.1, 0.04), shirtMat);
  collar.position.set(0, 0.47, 0.1);
  torsoPivot.add(collar);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.055, 0.1, 12), skinMat);
  neck.position.set(0, 0.53, 0);
  torsoPivot.add(neck);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.625, 0.01);
  torsoPivot.add(headPivot);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 18, 16), skinMat);
  head.scale.set(0.95, 1.15, 1.02);
  head.position.y = 0.04;
  headPivot.add(head);

  const hairCrown = new THREE.Mesh(new THREE.SphereGeometry(0.112, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
  hairCrown.scale.set(0.99, 1.12, 1.05);
  hairCrown.position.set(0, 0.056, -0.016);
  hairCrown.rotation.x = -0.2;
  headPivot.add(hairCrown);

  const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.104, 14, 12), hairMat);
  hairBack.scale.set(0.96, 1.04, 0.68);
  hairBack.position.set(0, 0.025, -0.05);
  headPivot.add(hairBack);

  const arms = [];
  [-1, 1].forEach((side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.225, 0.43, 0);
    torsoPivot.add(shoulder);

    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.044, 0.28, 10), suitMat);
    upperArm.position.set(0, -0.12, 0.05);
    upperArm.rotation.x = -0.35;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.24, 0.11);
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.033, 0.26, 10), suitMat);
    forearm.rotation.x = Math.PI * 0.44;
    forearm.position.set(-side * 0.03, -0.02, 0.13);
    elbow.add(forearm);

    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.03, 0.082), skinMat);
    hand.position.set(-side * 0.045, -0.042, 0.27);
    elbow.add(hand);

    arms.push({ elbow, side });
  });

  return { root, torsoPivot, headPivot, arms };
}

function buildScene(data) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  dom.sceneRoot.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.bg);
  scene.fog = new THREE.FogExp2(COLORS.bg, 0.017);

  const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.copy(CAMERA_PRESETS.overview.pos);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.maxPolarAngle = Math.PI * 0.485;
  controls.minDistance = 2.6;
  controls.maxDistance = 22;
  controls.target.copy(CAMERA_PRESETS.overview.target);
  controls.autoRotate = false;
  controls.autoRotateSpeed = 0.45;
  state.controlsRef = controls;

  controls.addEventListener("start", () => {
    state.cameraAnim = null;
  });

  const ambient = new THREE.AmbientLight(0x8bb6e8, 0.62);
  scene.add(ambient);

  const hemi = new THREE.HemisphereLight(0x4a7bb0, 0x0b111e, 0.85);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xc8e4ff, 1.05);
  keyLight.position.set(2, 11, 8);
  scene.add(keyLight);

  const cyanGlowLeft = new THREE.PointLight(COLORS.cyan, 14, 18, 1.6);
  cyanGlowLeft.position.set(-5.2, 3.8, 0.4);
  scene.add(cyanGlowLeft);

  const cyanGlowRight = new THREE.PointLight(COLORS.cyan, 14, 18, 1.6);
  cyanGlowRight.position.set(5.2, 3.8, 0.4);
  scene.add(cyanGlowRight);

  const hubLight = new THREE.PointLight(COLORS.cyan, 4.0, 9, 2.0);
  hubLight.position.set(0, 1.65, -0.8);
  scene.add(hubLight);

  const corridorLight = new THREE.PointLight(COLORS.cyan, 9.5, 14, 1.4);
  corridorLight.position.set(-11.6, 3.2, -1.4);
  scene.add(corridorLight);

  const corridorLight2 = new THREE.PointLight(0x10b981, 5.5, 10, 1.5);
  corridorLight2.position.set(-11.6, 2.4, -5.2);
  scene.add(corridorLight2);

  const reflector = new Reflector(new THREE.PlaneGeometry(24, 22), {
    clipBias: 0.003,
    textureWidth: 1024,
    textureHeight: 1024,
    color: 0x26354d
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.y = 0;
  scene.add(reflector);

  const epoxyOverlay = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 22),
    new THREE.MeshStandardMaterial({
      map: createEpoxyFloorTexture(),
      transparent: true,
      opacity: 0.8,
      roughness: 0.36,
      metalness: 0.35
    })
  );
  epoxyOverlay.rotation.x = -Math.PI / 2;
  epoxyOverlay.position.y = 0.005;
  scene.add(epoxyOverlay);

  const wallMat = new THREE.MeshStandardMaterial({ color: 0x0b1220, roughness: 0.72, metalness: 0.28 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.78 });
  const ledCyanMat = new THREE.MeshBasicMaterial({ color: COLORS.cyan, transparent: true, opacity: 0.72 });
  const ledDimMat = new THREE.MeshBasicMaterial({ color: 0x1d4ed8, transparent: true, opacity: 0.45 });

  const backWall = new THREE.Mesh(new THREE.BoxGeometry(22, 6.8, 0.26), wallMat);
  backWall.position.set(0, 3.4, -9.95);
  scene.add(backWall);

  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.26, 6.8, 22), wallMat);
  rightWall.position.set(10.8, 3.4, 0);
  scene.add(rightWall);

  const corridorBack = new THREE.Mesh(new THREE.BoxGeometry(0.26, 6.8, 22), wallMat);
  corridorBack.position.set(-13.2, 3.4, 0);
  scene.add(corridorBack);

  const glassWallMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e3a5f,
    transparent: true,
    opacity: 0.24,
    roughness: 0.1,
    metalness: 0.35,
    depthWrite: false
  });
  const leftCurtain = new THREE.Mesh(new THREE.PlaneGeometry(20, 6.2), glassWallMat);
  leftCurtain.rotation.y = Math.PI / 2;
  leftCurtain.position.set(-10.2, 3.1, 0);
  scene.add(leftCurtain);

  for (let z = -9; z <= 9; z += 3.0) {
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.14, 6.6, 0.14), steelMat);
    mullion.position.set(-10.2, 3.3, z);
    scene.add(mullion);
  }
  const topRailL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 20.5), steelMat);
  topRailL.position.set(-10.2, 6.45, 0);
  scene.add(topRailL);

  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(26, 28),
    new THREE.MeshStandardMaterial({ color: 0x070c16, roughness: 0.85, metalness: 0.2 })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, 6.6, 2);
  scene.add(ceiling);

  const backCeilLed = new THREE.Mesh(new THREE.BoxGeometry(20.6, 0.05, 0.08), ledCyanMat);
  backCeilLed.position.set(0, 6.52, -9.65);
  scene.add(backCeilLed);
  const leftCeilLed = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 20), ledCyanMat);
  leftCeilLed.position.set(-10.05, 6.52, 0);
  scene.add(leftCeilLed);
  const rightCeilLed = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 20), ledCyanMat);
  rightCeilLed.position.set(10.55, 6.52, 0);
  scene.add(rightCeilLed);

  [-10.05, 10.55].forEach((cx) => {
    const cornerLed = new THREE.Mesh(new THREE.BoxGeometry(0.06, 6.5, 0.06), ledDimMat);
    cornerLed.position.set(cx, 3.25, -9.68);
    scene.add(cornerLed);
  });

  [-3.8, 0, 3.8].forEach((rx) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 15.5), ledDimMat);
    bar.position.set(rx, 6.55, -1.5);
    scene.add(bar);
  });

  const allRackLeds = [];
  [
    { x: -11.9, z: -6.2, ry: Math.PI / 2 },
    { x: -11.9, z: -3.2, ry: Math.PI / 2 },
    { x: -11.9, z: -0.2, ry: Math.PI / 2 },
    { x: -11.9, z: 2.8, ry: Math.PI / 2 },
    { x: -7.9, z: -8.7, ry: 0.25 },
    { x: 7.9, z: -8.7, ry: -0.25 },
    { x: 9.2, z: -7.6, ry: -0.75 }
  ].forEach((cfg) => {
    const rack = createServerRack(2.85, 0.92, 0.88);
    rack.group.position.set(cfg.x, 0, cfg.z);
    rack.group.rotation.y = cfg.ry;
    scene.add(rack.group);
    allRackLeds.push(...rack.ledMaterials);
  });

  const interactiveMeshes = [];
  const animatedHandles = {
    humanoids: [],
    monitors: [],
    workstations: {},
    rackLeds: allRackLeds
  };

  function registerInteractive(mesh, entityId, label, wallMarket = null) {
    mesh.userData.entityId = entityId;
    mesh.userData.label = label;
    mesh.userData.wallMarket = wallMarket;
    interactiveMeshes.push(mesh);
  }

  let currentSceneData = data;

  const usWallGroup = new THREE.Group();
  usWallGroup.position.set(0, 3.55, -9.65);
  scene.add(usWallGroup);

  const usBezel = new THREE.Mesh(new THREE.BoxGeometry(10.1, 4.82, 0.16), steelMat);
  usWallGroup.add(usBezel);

  let usWallTex = buildPanoramicMarketWallCanvas("US", currentSceneData);
  const usWallMat = new THREE.MeshBasicMaterial({ map: usWallTex });
  const usWallScreen = new THREE.Mesh(new THREE.PlaneGeometry(9.8, 4.52), usWallMat);
  usWallScreen.position.z = 0.09;
  usWallGroup.add(usWallScreen);
  registerInteractive(usWallScreen, "wall_us", "Bảng Xếp Hạng Top 10 (US) — Nhấp mã để mở đồ thị", "US");

  const statsPanelTex = createSideInfoCanvas("stats", currentSceneData);
  const statsPanelMat = new THREE.MeshBasicMaterial({ map: statsPanelTex, transparent: true, opacity: 0.95 });
  const statsPanel = new THREE.Mesh(new THREE.PlaneGeometry(2.65, 1.88), statsPanelMat);
  statsPanel.position.set(-6.85, 3.85, -8.85);
  statsPanel.rotation.y = 0.24;
  scene.add(statsPanel);

  const auditPanelTex = createSideInfoCanvas("audit", currentSceneData);
  const auditPanelMat = new THREE.MeshBasicMaterial({ map: auditPanelTex, transparent: true, opacity: 0.95 });
  const auditPanel = new THREE.Mesh(new THREE.PlaneGeometry(2.65, 1.88), auditPanelMat);
  auditPanel.position.set(6.85, 3.85, -8.85);
  auditPanel.rotation.y = -0.24;
  scene.add(auditPanel);

  const infoColLeft = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 4.6, 0.18),
    new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.25, roughness: 0.12 })
  );
  infoColLeft.position.set(-5.35, 2.3, -9.25);
  scene.add(infoColLeft);

  const infoColRight = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 4.6, 0.18),
    new THREE.MeshPhysicalMaterial({ color: 0x10b981, transparent: true, opacity: 0.25, roughness: 0.12 })
  );
  infoColRight.position.set(5.35, 2.3, -9.25);
  scene.add(infoColRight);

  const vnWallGroup = new THREE.Group();
  vnWallGroup.position.set(9.55, 3.45, -2.0);
  vnWallGroup.rotation.y = -Math.PI * 0.44;
  scene.add(vnWallGroup);

  const vnBezel = new THREE.Mesh(new THREE.BoxGeometry(9.1, 4.56, 0.16), steelMat);
  vnWallGroup.add(vnBezel);

  let vnWallTex = buildPanoramicMarketWallCanvas("VN", currentSceneData);
  const vnWallMat = new THREE.MeshBasicMaterial({ map: vnWallTex });
  const vnWallScreen = new THREE.Mesh(new THREE.PlaneGeometry(8.8, 4.26), vnWallMat);
  vnWallScreen.position.z = 0.09;
  vnWallGroup.add(vnWallScreen);
  registerInteractive(vnWallScreen, "wall_vn", "Bảng Xếp Hạng Top 10 (VN) — Nhấp mã để mở đồ thị", "VN");

  const hubGroup = new THREE.Group();
  hubGroup.position.set(0, 0, -0.8);
  scene.add(hubGroup);

  const hubPlinth = new THREE.Mesh(
    new THREE.BoxGeometry(1.9, 0.06, 1.75),
    new THREE.MeshStandardMaterial({ color: 0x111b2d, metalness: 0.72, roughness: 0.3 })
  );
  hubPlinth.position.y = 0.03;
  hubGroup.add(hubPlinth);

  const hubRim = new THREE.Mesh(
    new THREE.BoxGeometry(1.94, 0.02, 1.79),
    new THREE.MeshBasicMaterial({ color: COLORS.cyan, transparent: true, opacity: 0.55 })
  );
  hubRim.position.y = 0.06;
  hubGroup.add(hubRim);

  const hubRack = createServerRack(1.12, 1.5, 1.32);
  hubRack.group.position.y = 0.06;
  hubGroup.add(hubRack.group);
  animatedHandles.rackLeds.push(...hubRack.ledMaterials);

  const hubTopGrate = new THREE.Mesh(
    new THREE.PlaneGeometry(1.38, 1.2),
    new THREE.MeshBasicMaterial({ map: createServerGrateTexture() })
  );
  hubTopGrate.rotation.x = -Math.PI / 2;
  hubTopGrate.position.y = 1.19;
  hubGroup.add(hubTopGrate);

  const hubHit = new THREE.Mesh(
    new THREE.BoxGeometry(1.95, 1.4, 1.8),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hubHit.position.y = 0.7;
  hubGroup.add(hubHit);
  registerInteractive(hubHit, "shared_data", "Trung tâm Server Hub shared_data/");

  function buildWorkstation(cfg) {
    const group = new THREE.Group();
    group.position.copy(cfg.pos);
    group.rotation.y = cfg.rotY;
    scene.add(group);

    const floorHalo = new THREE.Mesh(
      new THREE.RingGeometry(1.42, 1.5, 36),
      new THREE.MeshBasicMaterial({ color: cfg.haloHex, transparent: true, opacity: 0.38, side: THREE.DoubleSide })
    );
    floorHalo.rotation.x = -Math.PI / 2;
    floorHalo.position.y = 0.012;
    group.add(floorHalo);

    const deskTopMat = new THREE.MeshStandardMaterial({ color: 0x182334, metalness: 0.45, roughness: 0.35 });
    const legMat = new THREE.MeshStandardMaterial({ color: 0x0e1624, metalness: 0.72, roughness: 0.32 });

    const deskMain = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.055, 0.88), deskTopMat);
    deskMain.position.set(0, 0.74, 0.56);
    group.add(deskMain);

    [-1.08, 1.08].forEach((lx) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 0.68), legMat);
      leg.position.set(lx, 0.36, 0.56);
      group.add(leg);
    });

    const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.055, 0.56), deskTopMat);
    wingL.position.set(-1.12, 0.74, 0.2);
    wingL.rotation.y = 0.38;
    group.add(wingL);

    const wingR = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.055, 0.56), deskTopMat);
    wingR.position.set(1.12, 0.74, 0.2);
    wingR.rotation.y = -0.38;
    group.add(wingR);

    const miniTower = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.54, 0.46),
      new THREE.MeshStandardMaterial({ color: 0x0e1828, metalness: 0.7, roughness: 0.35 })
    );
    miniTower.position.set(0.95, 0.27, 0.6);
    group.add(miniTower);

    const towerLed = new THREE.Mesh(
      new THREE.BoxGeometry(0.025, 0.36, 0.018),
      new THREE.MeshBasicMaterial({ color: cfg.haloHex })
    );
    towerLed.position.set(0.84, 0.28, 0.37);
    group.add(towerLed);

    const kb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.018, 0.14), legMat);
    kb.position.set(-0.04, 0.778, 0.36);
    group.add(kb);
    const mouse = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.022, 0.1), legMat);
    mouse.position.set(0.32, 0.78, 0.36);
    group.add(mouse);
    const notepad = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.012, 0.26),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.85 })
    );
    notepad.position.set(-0.62, 0.775, 0.34);
    notepad.rotation.y = 0.14;
    group.add(notepad);

    const monConfigs = cfg.monitors;
    const screenFrameMat = new THREE.MeshStandardMaterial({ color: 0x0b111e, metalness: 0.8, roughness: 0.28 });
    monConfigs.forEach((mc, idx) => {
      const mCtrl = createDeskMonitorCanvas(mc.title, mc.color, mc.points, idx * 1.4 + cfg.phase);
      animatedHandles.monitors.push(mCtrl);

      const pivot = new THREE.Group();
      pivot.position.set(mc.x, 1.09, mc.z);
      pivot.rotation.y = mc.ry + Math.PI;
      group.add(pivot);

      const frame = new THREE.Mesh(new THREE.BoxGeometry(mc.w, mc.h, 0.032), screenFrameMat);
      pivot.add(frame);

      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(mc.w - 0.04, mc.h - 0.04),
        new THREE.MeshBasicMaterial({ map: mCtrl.texture })
      );
      screen.position.z = 0.018;
      pivot.add(screen);

      const backGlow = new THREE.Mesh(
        new THREE.BoxGeometry(mc.w * 0.55, 0.022, 0.015),
        new THREE.MeshBasicMaterial({ color: cfg.haloHex, transparent: true, opacity: 0.5 })
      );
      backGlow.position.set(0, -mc.h * 0.5 + 0.04, -0.02);
      pivot.add(backGlow);
    });

    const chair = createDarkErgonomicChair();
    chair.position.set(0, 0, -0.2);
    group.add(chair);

    const analyst = createAnalystHumanoid(cfg.humanoid);
    analyst.root.position.set(0, 0, -0.2);
    group.add(analyst.root);
    animatedHandles.humanoids.push({ id: cfg.id, phase: cfg.phase, ...analyst });

    const labelSprite = createHoloAgentBadge(cfg.title, cfg.subtitle, cfg.badgeCss, cfg.hasShield);
    labelSprite.position.set(0, 1.96, 0.15);
    group.add(labelSprite);

    if (cfg.hasShield) {
      const shield = createShieldSprite();
      shield.position.set(1.55, 1.95, 0.15);
      group.add(shield);
    }

    const activeHaloMat = new THREE.MeshBasicMaterial({ color: cfg.haloHex, transparent: true, opacity: 0.0, side: THREE.DoubleSide });
    const activeHalo = new THREE.Mesh(new THREE.RingGeometry(1.52, 1.72, 36), activeHaloMat);
    activeHalo.rotation.x = -Math.PI / 2;
    activeHalo.position.y = 0.016;
    group.add(activeHalo);

    const beaconStem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.032, 0.22, 10),
      legMat
    );
    beaconStem.position.set(-0.98, 0.86, 0.66);
    group.add(beaconStem);

    const beaconLampMat = new THREE.MeshBasicMaterial({ color: cfg.haloHex, transparent: true, opacity: 0.35 });
    const beaconLamp = new THREE.Mesh(new THREE.SphereGeometry(0.058, 12, 12), beaconLampMat);
    beaconLamp.position.set(-0.98, 0.99, 0.66);
    group.add(beaconLamp);

    const hitBox = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 2.2, 1.9),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitBox.position.set(0, 1.1, 0.28);
    group.add(hitBox);
    registerInteractive(hitBox, cfg.id, `${cfg.title} (${cfg.subtitle})`);

    animatedHandles.workstations[cfg.id] = {
      id: cfg.id,
      floorHaloMat: floorHalo.material,
      activeHaloMat,
      towerLedMat: towerLed.material,
      beaconLampMat,
      beaconLamp,
      baseHaloHex: cfg.haloHex
    };
  }

  const usRankings = currentSceneData.markets?.US?.rankings || [];
  const vnRankings = currentSceneData.markets?.VN?.rankings || [];

  buildWorkstation({
    id: "agent1",
    pos: new THREE.Vector3(-4.55, 0, 2.25),
    rotY: Math.PI - 0.34,
    haloHex: COLORS.cyan,
    badgeCss: "#38bdf8",
    title: "Agent 1: Thu thập dữ liệu",
    subtitle: "Data Ingestion",
    phase: 0.2,
    humanoid: { suitHex: 0x172235, pantsHex: 0x0f172a, skinHex: 0xdab092, hairHex: 0x1e1916 },
    monitors: [
      { title: "NASDAQ LIVE", x: -0.92, z: 0.72, ry: 0.42, w: 0.64, h: 0.42, color: "#38bdf8", points: usRankings[0]?.sparkline },
      { title: "SEC EDGAR", x: -0.31, z: 0.86, ry: 0.14, w: 0.64, h: 0.42, color: "#22c55e", points: usRankings[1]?.sparkline },
      { title: "HOSE BOARD", x: 0.31, z: 0.86, ry: -0.14, w: 0.64, h: 0.42, color: "#f59e0b", points: vnRankings[0]?.sparkline },
      { title: "RAW INGEST", x: 0.92, z: 0.72, ry: -0.42, w: 0.64, h: 0.42, color: "#38bdf8", points: vnRankings[1]?.sparkline }
    ]
  });

  buildWorkstation({
    id: "agent2",
    pos: new THREE.Vector3(-3.95, 0, -3.5),
    rotY: Math.PI - 0.26,
    haloHex: COLORS.cyan,
    badgeCss: "#38bdf8",
    title: "Agent 2: Tính toán chỉ số",
    subtitle: "Analytics & Indicators",
    phase: 1.5,
    humanoid: { suitHex: 0x1f2937, pantsHex: 0x111827, skinHex: 0xd2a486, hairHex: 0x2a201b },
    monitors: [
      { title: "FACTOR MODEL", x: -0.66, z: 0.8, ry: 0.28, w: 0.68, h: 0.43, color: "#38bdf8", points: usRankings[2]?.sparkline },
      { title: "COMPOSITE", x: 0.0, z: 0.88, ry: 0, w: 0.68, h: 0.43, color: "#f59e0b", points: usRankings[3]?.sparkline },
      { title: "VN INDICES", x: 0.66, z: 0.8, ry: -0.28, w: 0.68, h: 0.43, color: "#22c55e", points: vnRankings[2]?.sparkline }
    ]
  });

  buildWorkstation({
    id: "agent3",
    pos: new THREE.Vector3(3.95, 0, -3.5),
    rotY: Math.PI + 0.26,
    haloHex: COLORS.green,
    badgeCss: "#34d399",
    title: "Agent 3: Kiểm toán độc lập",
    subtitle: "Independent Audit",
    hasShield: true,
    phase: 2.6,
    humanoid: { suitHex: 0x1a2634, pantsHex: 0x0f172a, skinHex: 0xdfb496, hairHex: 0x1b1715 },
    monitors: [
      { title: "US CROSS-CHECK", x: -0.66, z: 0.8, ry: 0.28, w: 0.68, h: 0.43, color: "#22c55e", points: usRankings[0]?.sparkline },
      { title: "AUDIT 10/10", x: 0.0, z: 0.88, ry: 0, w: 0.68, h: 0.43, color: "#10b981", points: usRankings[4]?.sparkline },
      { title: "VN CROSS-CHECK", x: 0.66, z: 0.8, ry: -0.28, w: 0.68, h: 0.43, color: "#22c55e", points: vnRankings[3]?.sparkline }
    ]
  });

  buildWorkstation({
    id: "agent4",
    pos: new THREE.Vector3(4.55, 0, 2.25),
    rotY: Math.PI + 0.34,
    haloHex: COLORS.cyan,
    badgeCss: "#38bdf8",
    title: "Agent 4: Xếp hạng & Đồng bộ",
    subtitle: "Ranking & Sync",
    phase: 3.8,
    humanoid: { suitHex: 0x141d2e, pantsHex: 0x0c1320, skinHex: 0xd9ad8d, hairHex: 0x241d19 },
    monitors: [
      { title: "TOP 10 US", x: -0.92, z: 0.72, ry: 0.42, w: 0.64, h: 0.42, color: "#38bdf8", points: usRankings[0]?.sparkline },
      { title: "TOP 10 VN", x: -0.31, z: 0.86, ry: 0.14, w: 0.64, h: 0.42, color: "#f59e0b", points: vnRankings[0]?.sparkline },
      { title: "WALL SYNC", x: 0.31, z: 0.86, ry: -0.14, w: 0.64, h: 0.42, color: "#22c55e", points: usRankings[5]?.sparkline },
      { title: "STATIC EXPORT", x: 0.92, z: 0.72, ry: -0.42, w: 0.64, h: 0.42, color: "#38bdf8", points: vnRankings[4]?.sparkline }
    ]
  });

  const opticalRoutes = [
    { owner: "agent1", color: COLORS.cyanBright, points: [new THREE.Vector3(-4.2, 0.03, 1.8), new THREE.Vector3(-2.6, 0.03, 0.8), new THREE.Vector3(-0.9, 0.03, -0.3)] },
    { owner: "agent1", color: COLORS.cyan, points: [new THREE.Vector3(-4.5, 0.03, 1.5), new THREE.Vector3(-3.0, 0.03, 0.2), new THREE.Vector3(-0.9, 0.03, -0.7)] },
    { owner: "agent2", color: COLORS.cyanBright, points: [new THREE.Vector3(-3.5, 0.03, -3.2), new THREE.Vector3(-2.0, 0.03, -2.0), new THREE.Vector3(-0.85, 0.03, -1.1)] },
    { owner: "agent2", color: COLORS.cyan, points: [new THREE.Vector3(-3.8, 0.03, -4.1), new THREE.Vector3(-1.8, 0.03, -6.5), new THREE.Vector3(-1.2, 0.03, -9.4)] },
    { owner: "agent3", color: COLORS.greenBright, points: [new THREE.Vector3(0.85, 0.03, -1.1), new THREE.Vector3(2.0, 0.03, -2.0), new THREE.Vector3(3.5, 0.03, -3.2)] },
    { owner: "agent3", color: COLORS.green, points: [new THREE.Vector3(3.8, 0.03, -4.1), new THREE.Vector3(1.8, 0.03, -6.5), new THREE.Vector3(1.2, 0.03, -9.4)] },
    { owner: "agent4", color: COLORS.cyanBright, points: [new THREE.Vector3(0.9, 0.03, -0.3), new THREE.Vector3(2.6, 0.03, 0.8), new THREE.Vector3(4.2, 0.03, 1.8)] },
    { owner: "agent4", color: COLORS.cyan, points: [new THREE.Vector3(4.6, 0.03, 1.3), new THREE.Vector3(6.8, 0.03, -0.5), new THREE.Vector3(9.4, 0.03, -2.0)] },
    { owner: "agent4", color: COLORS.cyanBright, points: [new THREE.Vector3(0, 0.03, -1.6), new THREE.Vector3(0, 0.03, -5.6), new THREE.Vector3(0, 0.03, -9.45)] }
  ];

  const flowGroup = new THREE.Group();
  scene.add(flowGroup);
  const flowTubes = [];
  const flowParticles = [];
  const particleGeo = new THREE.SphereGeometry(0.055, 8, 8);

  opticalRoutes.forEach((route) => {
    const curve = new THREE.CatmullRomCurve3(route.points);
    const tubeMat = new THREE.MeshBasicMaterial({ color: route.color, transparent: true, opacity: 0.45 });
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 0.018, 6, false), tubeMat);
    flowGroup.add(tube);
    flowTubes.push({ mat: tubeMat, owner: route.owner });

    for (let i = 0; i < 4; i++) {
      const pMesh = new THREE.Mesh(particleGeo, new THREE.MeshBasicMaterial({ color: route.color }));
      flowGroup.add(pMesh);
      flowParticles.push({
        mesh: pMesh,
        owner: route.owner,
        curve,
        t: i / 4,
        speed: 0.24 + (i % 2) * 0.04
      });
    }
  });

  function resolveWallHitTicker(hit) {
    const wm = hit.object?.userData?.wallMarket;
    if (!wm || !hit.uv) return null;
    const boxes = state.wallHitBoxes[wm] || [];
    const u = hit.uv.x;
    const v = hit.uv.y;
    for (const box of boxes) {
      if (u >= box.u0 && u <= box.u1 && v >= box.v0 && v <= box.v1) {
        return box;
      }
    }
    return null;
  }

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let pointerDownPos = { x: 0, y: 0 };

  renderer.domElement.addEventListener("pointerdown", (e) => {
    pointerDownPos = { x: e.clientX, y: e.clientY };
  });

  renderer.domElement.addEventListener("pointermove", (e) => {
    if (state.chartModal.isOpen) {
      dom.hoverTooltip.classList.add("hidden");
      return;
    }
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(interactiveMeshes, false);
    if (hits.length > 0) {
      const hit = hits[0];
      const tickerHit = resolveWallHitTicker(hit);
      renderer.domElement.style.cursor = "pointer";
      dom.hoverTooltip.textContent = tickerHit
        ? `Nhấp để mở đồ thị ${tickerHit.symbol} (${tickerHit.market} #${tickerHit.rank})`
        : (hit.object.userData.label || "");
      dom.hoverTooltip.style.left = `${e.clientX + 14}px`;
      dom.hoverTooltip.style.top = `${e.clientY + 14}px`;
      dom.hoverTooltip.classList.remove("hidden");
    } else {
      renderer.domElement.style.cursor = "grab";
      dom.hoverTooltip.classList.add("hidden");
    }
  });

  renderer.domElement.addEventListener("pointerup", (e) => {
    if (state.chartModal.isOpen) return;
    if (Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) > 6) return;
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(interactiveMeshes, false);
    if (hits.length > 0) {
      const hit = hits[0];
      const tickerHit = resolveWallHitTicker(hit);
      if (tickerHit) {
        openChartModal(tickerHit.market, tickerHit.symbol);
        return;
      }
      selectEntity(hit.object.userData.entityId);
    }
  });

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  const clock = new THREE.Clock();
  let lastMonTick = 0;

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.elapsedTime;
    const rt = state.refreshRuntime;
    const isRunningLive = rt.status === "RUNNING";
    const activeAg = rt.activeAgent;

    animatedHandles.humanoids.forEach((h) => {
      const isFocused = isRunningLive && h.id === activeAg;
      const t = elapsed + h.phase;
      h.torsoPivot.scale.z = 1 + Math.sin(t * 1.9) * 0.016;
      h.headPivot.rotation.y = Math.sin(t * (isFocused ? 1.2 : 0.48)) * 0.14;
      const tf = isFocused ? 15.0 : 8.0;
      const ta = isFocused ? 0.068 : 0.038;
      h.arms.forEach((a, idx) => {
        a.elbow.rotation.x = Math.sin(t * tf + idx * 1.8) * ta;
      });
    });

    if (elapsed - lastMonTick > 0.14) {
      lastMonTick = elapsed;
      animatedHandles.monitors.forEach((m) => m.redraw(elapsed));
      animatedHandles.rackLeds.forEach((l) => {
        const blink = Math.sin(elapsed * 3.1 + l.phase) > -0.35;
        l.mat.color.setHex(blink ? (l.phase % 2 > 1 ? COLORS.greenBright : COLORS.cyan) : 0x162235);
      });
    }

    Object.values(animatedHandles.workstations).forEach((ws) => {
      const st = rt.stepsMap[ws.id] || "idle";
      if (isRunningLive && (ws.id === activeAg || st === "running")) {
        const p = 0.5 + 0.5 * Math.sin(elapsed * 8.5);
        ws.activeHaloMat.color.setHex(COLORS.cyanBright);
        ws.activeHaloMat.opacity = 0.3 + p * 0.52;
        ws.floorHaloMat.opacity = 0.55 + p * 0.35;
        ws.beaconLampMat.color.setHex(p > 0.45 ? COLORS.cyanBright : COLORS.greenBright);
        ws.beaconLampMat.opacity = 0.5 + p * 0.5;
        ws.beaconLamp.scale.setScalar(1.0 + p * 0.42);
        ws.towerLedMat.color.setHex(p > 0.4 ? COLORS.cyanBright : ws.baseHaloHex);
      } else if (st === "failed") {
        ws.activeHaloMat.color.setHex(COLORS.red);
        ws.activeHaloMat.opacity = 0.38;
        ws.floorHaloMat.opacity = 0.38;
        ws.beaconLampMat.color.setHex(COLORS.red);
        ws.beaconLampMat.opacity = 0.85;
        ws.beaconLamp.scale.setScalar(1.1);
        ws.towerLedMat.color.setHex(COLORS.red);
      } else {
        ws.activeHaloMat.opacity = 0.0;
        ws.floorHaloMat.opacity = 0.38;
        ws.beaconLampMat.color.setHex(st === "done" ? COLORS.greenBright : ws.baseHaloHex);
        ws.beaconLampMat.opacity = st === "done" ? 0.72 : 0.35;
        ws.beaconLamp.scale.setScalar(1.0);
        ws.towerLedMat.color.setHex(ws.baseHaloHex);
      }
    });

    flowGroup.visible = state.flowEnabled || isRunningLive;
    if (flowGroup.visible) {
      flowTubes.forEach((ft) => {
        ft.mat.opacity = isRunningLive ? (ft.owner === activeAg ? 0.92 : 0.65) : 0.45;
      });
      flowParticles.forEach((p) => {
        const mult = isRunningLive ? (p.owner === activeAg ? 3.2 : 1.8) : 1.0;
        p.t = (p.t + dt * p.speed * mult) % 1;
        p.mesh.position.copy(p.curve.getPointAt(p.t));
        p.mesh.scale.setScalar(isRunningLive && p.owner === activeAg ? 1.5 : 1.0);
      });
    }

    if (state.cameraAnim) {
      const elapsedAnim = (performance.now() - state.cameraAnim.startTime) / 1000;
      const t = Math.min(elapsedAnim / state.cameraAnim.duration, 1);
      const ease = 1 - Math.pow(1 - t, 3);
      camera.position.lerpVectors(state.cameraAnim.fromPos, state.cameraAnim.toPos, ease);
      controls.target.lerpVectors(state.cameraAnim.fromTarget, state.cameraAnim.toTarget, ease);
      if (t >= 1) {
        state.cameraAnim = null;
      }
    }

    controls.autoRotate = state.autoOrbit && !state.chartModal.isOpen && !state.cameraAnim;
    controls.update();
    renderer.render(scene, camera);
  }

  animate();

  return {
    flyTo(presetKey) {
      const preset = CAMERA_PRESETS[presetKey] || CAMERA_PRESETS.overview;
      state.activePreset = presetKey;
      state.cameraAnim = {
        fromPos: camera.position.clone(),
        toPos: preset.pos.clone(),
        fromTarget: controls.target.clone(),
        toTarget: preset.target.clone(),
        startTime: performance.now(),
        duration: 0.78
      };
      dom.dockButtons.forEach((btn) => btn.classList.toggle("active", btn.dataset.cam === presetKey));
      dom.popCamButtons.forEach((btn) => btn.classList.toggle("active", btn.dataset.cam === presetKey));
    },
    applyFreshData(freshData) {
      currentSceneData = freshData;

      const nextUsTex = buildPanoramicMarketWallCanvas("US", currentSceneData);
      usWallMat.map = nextUsTex;
      usWallMat.needsUpdate = true;
      usWallTex.dispose();
      usWallTex = nextUsTex;

      const nextVnTex = buildPanoramicMarketWallCanvas("VN", currentSceneData);
      vnWallMat.map = nextVnTex;
      vnWallMat.needsUpdate = true;
      vnWallTex.dispose();
      vnWallTex = nextVnTex;

      const oldStats = statsPanelMat.map;
      statsPanelMat.map = createSideInfoCanvas("stats", currentSceneData);
      statsPanelMat.needsUpdate = true;
      if (oldStats) oldStats.dispose();

      const oldAudit = auditPanelMat.map;
      auditPanelMat.map = createSideInfoCanvas("audit", currentSceneData);
      auditPanelMat.needsUpdate = true;
      if (oldAudit) oldAudit.dispose();
    }
  };
}

function renderSourceLine(srcObj) {
  if (!srcObj) return "";
  const name = esc(srcObj.source_name || "—");
  const url = srcObj.source_url || "";
  const ts = esc(srcObj.fetched_at_utc || "—");
  const linkHtml = url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url)}</a>` : "—";
  return `<div class="source-line">Nguồn: ${name} · ${ts}<br>${linkHtml}</div>`;
}

function renderRankingTableHtml(marketKey) {
  const m = state.data.markets[marketKey];
  const accentClass = marketKey === "US" ? "us-accent" : "vn-accent";
  const textClass = marketKey === "US" ? "us-text" : "vn-text";
  const list = m.rankings || [];

  const rowsHtml = list.map((item) => {
    const score = fmtNum(item.composite_score?.value, 2);
    const price = fmtPrice(marketKey, item.last_price?.value);
    const concl = item.agent1_conclusion?.value || "—";
    const srcName = item.last_price?.source_name || item.composite_score?.source_name || "—";
    const ts = item.last_price?.fetched_at_utc || "—";
    return `
      <tr class="clickable-row" data-symbol="${esc(item.symbol)}" data-market="${marketKey}">
        <td><strong>#${esc(item.rank)}</strong></td>
        <td>
          <button type="button" class="ticker-btn ${textClass}" data-open-chart="${esc(marketKey)}|${esc(item.symbol)}">${esc(item.symbol)}</button>
          <br><small>${esc(item.exchange)}</small>
        </td>
        <td><strong>${score}</strong></td>
        <td>${esc(price)}</td>
        <td>
          <button type="button" class="mini-chart-btn" data-open-chart="${esc(marketKey)}|${esc(item.symbol)}">Đồ thị</button>
          <br><small>${esc(concl)}</small>
          <br><small class="source-line">${esc(srcName)} · ${esc(ts)}</small>
        </td>
      </tr>
    `;
  }).join("");

  const topCard = list[0] ? `
    <div class="data-card ${accentClass}">
      <div class="card-row">
        <button type="button" class="ticker-btn ${textClass}" data-open-chart="${esc(marketKey)}|${esc(list[0].symbol)}">#1 ${esc(list[0].symbol)} (${esc(list[0].exchange)})</button>
        <span class="score-badge ${textClass}">${fmtNum(list[0].composite_score?.value, 2)}/100</span>
      </div>
      <div class="card-row">
        <span>Giá: <strong>${esc(fmtPrice(marketKey, list[0].last_price?.value))}</strong> · ${esc(list[0].agent1_conclusion?.value)}</span>
        <button type="button" class="mini-chart-btn" data-open-chart="${esc(marketKey)}|${esc(list[0].symbol)}">Mở đồ thị</button>
      </div>
      ${renderSourceLine(list[0].last_price || list[0].composite_score)}
    </div>
  ` : "";

  return `
    ${topCard}
    <div class="section-label">Top 10 (${marketKey}) — Nhấp mã mở đồ thị / Nhấp dòng xem phân rã điểm</div>
    <table class="mini-table">
      <thead>
        <tr><th>#</th><th>Mã</th><th>Điểm</th><th>Giá</th><th>Đồ thị &amp; Nguồn</th></tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div id="factor-breakdown-box"></div>
  `;
}

function renderFactorBreakdown(marketKey, symbol) {
  const entry = findRankingEntry(marketKey, symbol);
  const box = document.getElementById("factor-breakdown-box");
  if (!entry || !box) return;
  const accentClass = marketKey === "US" ? "us-accent" : "vn-accent";
  const factorsHtml = (entry.score_breakdown?.factors || []).map((f) => `
    <div class="data-card ${accentClass}">
      <div class="card-row">
        <strong>${esc(f.label || f.factor_id)}</strong>
        <span class="score-badge">${fmtNum(f.factor_score, 2)} (w=${fmtNum(f.weight, 2)})</span>
      </div>
      <div>Giá trị thực: <strong>${fmtNum(f.raw_value, 4)}</strong> · Đóng góp: <strong>${fmtNum(f.weighted_contribution, 2)}</strong></div>
      ${renderSourceLine(f)}
    </div>
  `).join("");
  box.innerHTML = `<div class="section-label">Phân rã điểm — ${esc(symbol)}</div>${factorsHtml}`;
}

function renderDetailPanel(entityId) {
  const data = state.data;
  if (!data) return;
  state.selectedEntity = entityId;
  dom.detailPanel.classList.remove("hidden");

  const usMarket = data.markets.US;
  const vnMarket = data.markets.VN;
  const usAudit = data.audits.US;
  const vnAudit = data.audits.VN;

  if (entityId === "agent1") {
    dom.panelKicker.textContent = "AGENT 1 // DATA INGESTION";
    dom.panelTitle.textContent = "Agent 1 — Thu thập dữ liệu";
    dom.panelMeta.innerHTML = `<span>US: ${esc(data.pipeline_files.analysis_us?.file_name || "—")}</span><span>VN: ${esc(data.pipeline_files.analysis_vn?.file_name || "—")}</span>`;
    const activeM = state.activeMarketTab;
    const sourcesHtml = (data.sources[activeM] || []).map((s) => `
      <div class="data-card">
        <strong>${esc(s.source_name)}</strong>
        <div class="source-line">Mốc mới nhất: ${esc(s.latest_fetched_at_utc)}<br><a href="${esc(s.sample_url)}" target="_blank" rel="noopener noreferrer">${esc(s.sample_url)}</a></div>
      </div>
    `).join("");
    const top3Html = (data.markets[activeM].top3 || []).map((item) => `
      <div class="data-card ${activeM === "US" ? "us-accent" : "vn-accent"}">
        <div class="card-row">
          <button type="button" class="ticker-btn ${activeM === "US" ? "us-text" : "vn-text"}" data-open-chart="${activeM}|${esc(item.symbol)}">#${item.rank} ${esc(item.symbol)} (${esc(item.exchange)})</button>
          <button type="button" class="mini-chart-btn" data-open-chart="${activeM}|${esc(item.symbol)}">Đồ thị</button>
        </div>
        <div>${esc(item.analysis_summary_vi?.value || "")}</div>
        ${renderSourceLine(item.agent1_conclusion || item.last_price)}
      </div>
    `).join("");
    dom.panelBody.innerHTML = `
      <div class="panel-tabs">
        <button type="button" class="panel-tab ${activeM === "US" ? "active-us" : ""}" data-mtab="US">US (${data.pipeline_files.analysis_us?.analyzed_count ?? 18} mã)</button>
        <button type="button" class="panel-tab ${activeM === "VN" ? "active-vn" : ""}" data-mtab="VN">VN (${data.pipeline_files.analysis_vn?.analyzed_count ?? 18} mã)</button>
      </div>
      <div class="section-label">Nguồn dữ liệu chính thống (${activeM})</div>
      ${sourcesHtml}
      <div class="section-label">Phân tích Top 3 (${activeM})</div>
      ${top3Html}
    `;
  } else if (entityId === "agent2" || entityId === "agent4" || entityId === "wall_us" || entityId === "wall_vn") {
    const activeM = entityId === "wall_us" ? "US" : (entityId === "wall_vn" ? "VN" : state.activeMarketTab);
    if (entityId === "wall_us" || entityId === "wall_vn") {
      state.activeMarketTab = activeM;
    }
    dom.panelKicker.textContent = entityId === "agent2"
      ? "AGENT 2 // ANALYTICS & INDICATORS"
      : (entityId === "agent4" ? "AGENT 4 // RANKING & SYNC" : `PANORAMIC WALL // TOP 10 ${activeM}`);
    dom.panelTitle.textContent = entityId === "agent2"
      ? "Agent 2 — Tính toán chỉ số"
      : (entityId === "agent4" ? "Agent 4 — Xếp hạng & Đồng bộ" : `Bảng Xếp Hạng Top 10 (${activeM})`);
    const mObj = data.markets[activeM];
    dom.panelMeta.innerHTML = `<span>File: ${esc(mObj.approved_file || "—")}</span><span>UTC: ${esc(mObj.generated_at_utc || "—")}</span>`;
    dom.panelBody.innerHTML = `
      <div class="panel-tabs">
        <button type="button" class="panel-tab ${activeM === "US" ? "active-us" : ""}" data-mtab="US">Top 10 Mỹ (US)</button>
        <button type="button" class="panel-tab ${activeM === "VN" ? "active-vn" : ""}" data-mtab="VN">Top 10 Việt Nam (VN)</button>
      </div>
      ${renderRankingTableHtml(activeM)}
    `;
  } else if (entityId === "agent3") {
    dom.panelKicker.textContent = "AGENT 3 // INDEPENDENT AUDIT";
    dom.panelTitle.textContent = "Agent 3 — Kiểm toán độc lập";
    const activeM = state.activeMarketTab;
    const audit = activeM === "US" ? usAudit : vnAudit;
    dom.panelMeta.innerHTML = `<span>File: ${esc(audit?.file_name || "—")}</span><span>Round: ${esc(audit?.audit_round ?? "—")}</span><span>Score: ${esc(audit?.audit_score ?? "—")}/10</span><span>UTC: ${esc(audit?.generated_at_utc || "—")}</span>`;
    const findingsHtml = (audit?.findings || []).map((f) => `
      <div class="data-card ${audit?.approved ? "green-accent" : "red-accent"}">
        <div class="card-row"><strong>${esc(f.code)}</strong><span class="score-badge ${audit?.approved ? "green-text" : "red-text"}">${esc(audit?.decision)}</span></div>
        <div>${esc(f.message)}</div>
      </div>
    `).join("");
    const pointsHtml = (audit?.checked_points || []).map((cp) => `
      <tr>
        <td><button type="button" class="ticker-btn ${activeM === "US" ? "us-text" : "vn-text"}" data-open-chart="${activeM}|${esc(cp.symbol)}">${esc(cp.symbol)}</button></td>
        <td>${esc(cp.field)}</td>
        <td>${fmtNum(cp.recorded_value, 2)}</td>
        <td>${fmtNum(cp.live_audit_value, 2)}</td>
        <td class="${cp.matched ? "green-text" : "red-text"}">${cp.matched ? "MATCH" : "DIFF"}</td>
      </tr>
    `).join("");
    dom.panelBody.innerHTML = `
      <div class="panel-tabs">
        <button type="button" class="panel-tab ${activeM === "US" ? "active-us" : ""}" data-mtab="US">US (${usAudit?.decision || "—"})</button>
        <button type="button" class="panel-tab ${activeM === "VN" ? "active-vn" : ""}" data-mtab="VN">VN (${vnAudit?.decision || "—"})</button>
      </div>
      ${findingsHtml}
      <div class="section-label">Đối chiếu nguồn chính thống (${audit?.checked_points?.length || 0} điểm)</div>
      <table class="mini-table">
        <thead><tr><th>Mã</th><th>Trường</th><th>Ghi nhận</th><th>Live</th><th>KQ</th></tr></thead>
        <tbody>${pointsHtml}</tbody>
      </table>
    `;
  } else if (entityId === "shared_data") {
    dom.panelKicker.textContent = "CENTRAL SERVER HUB // SHARED_DATA";
    dom.panelTitle.textContent = "Trung tâm shared_data/";
    const orch = data.pipeline_files.orchestrator || {};
    dom.panelMeta.innerHTML = `<span>Run: ${esc(orch.run_id || "—")}</span><span>Status: ${esc(orch.final_status || "—")}</span><span>UTC: ${esc(orch.generated_at_utc || "—")}</span>`;
    dom.panelBody.innerHTML = (orch.handoffs || []).map((h) => `
      <div class="data-card ${h.stage === "approved" ? "green-accent" : h.file_name?.includes("_us_") ? "us-accent" : "vn-accent"}">
        <div class="card-row"><strong>${esc(h.stage?.toUpperCase())}</strong><span class="score-badge">v${esc(h.file_version)}</span></div>
        <div>${esc(h.producer)} &rarr; ${esc(h.consumer)}</div>
        <div class="source-line">${esc(h.file_name)} · ${esc(h.generated_at_utc)}</div>
      </div>
    `).join("");
  }

  dom.panelBody.querySelectorAll(".panel-tab[data-mtab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activeMarketTab = btn.dataset.mtab;
      renderDetailPanel(state.selectedEntity);
    });
  });
  dom.panelBody.querySelectorAll("[data-open-chart]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const [mk, sym] = btn.dataset.openChart.split("|");
      openChartModal(mk, sym);
    });
  });
  dom.panelBody.querySelectorAll("tr.clickable-row").forEach((row) => {
    row.addEventListener("click", () => {
      renderFactorBreakdown(row.dataset.market, row.dataset.symbol);
    });
  });
}

async function init() {
  await resolveBackendApiBase();
  const data = await loadOfficeData(false);
  state.data = data;
  await loadStaticChartsMap(false);

  const overall = data.overall_status || "APPROVED";
  dom.statusPill.textContent = overall;
  dom.statusPill.className = `status-pill ${statusCssClass(overall)}`;
  updateTopTimestamp(data);
  configureDashboard2DLink(data);

  const sceneApi = buildScene(data);

  function selectEntity(entityId) {
    if (CAMERA_PRESETS[entityId]) {
      sceneApi.flyTo(entityId);
    }
    renderDetailPanel(entityId);
  }
  window.__selectEntity = selectEntity;

  function setFlowEnabled(nextVal) {
    state.flowEnabled = nextVal;
    dom.btnToggleFlow.classList.toggle("active", nextVal);
    dom.btnToggleFlow.textContent = nextVal ? "Luồng dữ liệu: BẬT" : "Luồng dữ liệu: TẮT";
    dom.btnPopFlow.classList.toggle("toggle-on", nextVal);
    dom.btnPopFlow.textContent = nextVal ? "Luồng dữ liệu: BẬT" : "Luồng dữ liệu: TẮT";
  }

  function setRefreshLocked(locked) {
    state.isRefreshing = locked;
    dom.btnRefresh3D.disabled = locked;
    dom.btnRefreshLabel.textContent = locked ? "Đang làm mới..." : "Làm mới dữ liệu";
  }

  function updateRefreshHud(stObj, noticeMsg, isError) {
    dom.refreshBanner.classList.remove("hidden");
    const st = stObj?.status || "IDLE";
    dom.refreshPill.textContent = st;
    dom.refreshPill.className = `status-pill ${st === "APPROVED" ? "status-approved" : st === "RUNNING" ? "status-running" : st === "FAILED" ? "status-rejected" : "status-partial"}`;
    dom.refreshStep.textContent = stObj?.step_label || "Đang đồng bộ dữ liệu";
    const elapsed = typeof stObj?.elapsed_seconds === "number" ? stObj.elapsed_seconds.toFixed(1) : "0.0";
    dom.refreshMeta.textContent = `${elapsed}s · UTC ${stObj?.last_updated_utc || latestDataUtc(state.data)}`;
    dom.progressFill.style.width = `${Math.max(0, Math.min(100, Number(stObj?.progress_pct || 0)))}%`;

    const steps = (stObj?.steps?.length ? stObj.steps : DEFAULT_REFRESH_STEPS);
    const nextMap = {};
    dom.agentChips.innerHTML = steps.map((s) => {
      nextMap[s.agent] = s.state;
      const cls = s.state === "running" ? "chip-running" : s.state === "done" ? "chip-done" : s.state === "failed" ? "chip-failed" : "";
      return `<div class="hud-agent-chip ${cls}"><span>${esc(s.label)}</span><span class="chip-led"></span></div>`;
    }).join("");

    state.refreshRuntime.status = st;
    state.refreshRuntime.activeAgent = stObj?.active_agent || null;
    state.refreshRuntime.stepsMap = nextMap;
    if (st === "RUNNING") setFlowEnabled(true);

    const msg = noticeMsg || stObj?.error_reason;
    if (msg) {
      dom.refreshNotice.textContent = msg;
      dom.refreshNotice.classList.remove("hidden");
      dom.refreshNotice.classList.toggle("notice-error", Boolean(isError || st === "FAILED"));
    } else {
      dom.refreshNotice.classList.add("hidden");
    }
  }

  async function reloadDataFromDisk() {
    const freshData = await loadOfficeData(true);
    state.data = freshData;
    state.chartResponseCache = {};
    await loadStaticChartsMap(true);
    const ov = freshData.overall_status || "APPROVED";
    dom.statusPill.textContent = ov;
    dom.statusPill.className = `status-pill ${statusCssClass(ov)}`;
    updateTopTimestamp(freshData);
    sceneApi.applyFreshData(freshData);
    if (state.selectedEntity) renderDetailPanel(state.selectedEntity);
  }

  function fmtCountdownSec(totalSec) {
    const sec = Math.max(0, Math.floor(Number(totalSec) || 0));
    if (sec < 3600) {
      const mm = String(Math.floor(sec / 60)).padStart(2, "0");
      const ss = String(sec % 60).padStart(2, "0");
      return `${mm}:${ss}`;
    }
    const days = Math.floor(sec / 86400);
    const hours = Math.floor((sec % 86400) / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    if (days > 0) {
      return `${days}ng ${String(hours).padStart(2, "0")}g ${String(mins).padStart(2, "0")}p`;
    }
    return `${hours}g ${String(mins).padStart(2, "0")}p`;
  }

  function fmtIctShort(isoWithTz) {
    if (!isoWithTz || typeof isoWithTz !== "string") return "-";
    const m = isoWithTz.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
    if (!m) return isoWithTz;
    return `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]} ICT`;
  }

  function fmtMarketReasonShort(mInfo, code) {
    if (!mInfo) return "-";
    let lbl = "Ngoài giờ";
    if (mInfo.reason === "IN_SESSION") {
      lbl = mInfo.early_close_note ? "Đang khớp lệnh (đóng sớm)" : "Đang khớp lệnh";
    } else if (mInfo.reason === "LUNCH_BREAK") {
      lbl = "Nghỉ trưa (11:30–13:00)";
    } else if (mInfo.reason === "WEEKEND") {
      lbl = "Nghỉ cuối tuần";
    } else if (mInfo.reason === "HOLIDAY") {
      lbl = mInfo.holiday_name ? `Nghỉ lễ: ${mInfo.holiday_name}` : "Nghỉ lễ";
    }
    if (code === "US" && mInfo.tz_abbr) {
      lbl += ` · ${mInfo.tz_abbr}`;
    }
    return lbl;
  }

  function syncHudSubOffset() {
    if (!dom.hudSessionBar) return;
    const rect = dom.hudSessionBar.getBoundingClientRect();
    const bottomPx = Math.max(90, Math.ceil(rect.bottom));
    document.documentElement.style.setProperty("--hud-sub-offset", `${bottomPx + 8}px`);
  }

  function buildManualDualOpenHudText(sess, deltaSec) {
    const entries = [];
    const seen = {};
    ["VN", "US"].forEach((code) => {
      const mInfo = sess.markets && sess.markets[code];
      if (mInfo && mInfo.next_session_open_ict) {
        const remSec = typeof mInfo.seconds_until_open === "number"
          ? Math.max(0, mInfo.seconds_until_open - deltaSec)
          : null;
        seen[code] = true;
        entries.push({
          code,
          ictText: fmtIctShort(mInfo.next_session_open_ict),
          remSec,
          sortKey: remSec !== null ? remSec : Number.MAX_SAFE_INTEGER
        });
      }
    });

    if (sess.next_open_market && sess.next_open_ict && !seen[sess.next_open_market]) {
      const fbRem = typeof sess.seconds_until_next_open === "number"
        ? Math.max(0, sess.seconds_until_next_open - deltaSec)
        : null;
      entries.push({
        code: String(sess.next_open_market),
        ictText: fmtIctShort(sess.next_open_ict),
        remSec: fbRem,
        sortKey: fbRem !== null ? fbRem : Number.MAX_SAFE_INTEGER
      });
    }

    entries.sort((a, b) => a.sortKey - b.sortKey);

    if (entries.length > 0) {
      const parts = entries.map((item) =>
        `${item.code} ${item.ictText}${item.remSec !== null ? " (còn " + fmtCountdownSec(item.remSec) + ")" : ""}`
      );
      return `Chế độ MANUAL · Mở phiên: ${parts.join(" | ")}`;
    }

    if (sess.next_open_ict) {
      const nxtMkt = sess.next_open_market || "-";
      const nxtIct = fmtIctShort(sess.next_open_ict);
      const remOpen = typeof sess.seconds_until_next_open === "number"
        ? Math.max(0, sess.seconds_until_next_open - deltaSec)
        : null;
      return `Chế độ MANUAL · Mở phiên: ${nxtMkt} ${nxtIct}${remOpen !== null ? " (còn " + fmtCountdownSec(remOpen) + ")" : ""}`;
    }

    return "Chế độ MANUAL · Ngoài khung giờ khớp lệnh chính thức";
  }

  function renderHudSessionBar() {
    if (!dom.hudBadgeUs || !dom.hudBadgeVn || !dom.hudSessionCountdown) return;
    if (state.apiBase === null) {
      dom.hudBadgeUs.className = "hud-session-pill mode-manual";
      dom.hudModeUs.textContent = "MANUAL";
      dom.hudReasonUs.textContent = "Chế độ tĩnh";
      dom.hudBadgeVn.className = "hud-session-pill mode-manual";
      dom.hudModeVn.textContent = "MANUAL";
      dom.hudReasonVn.textContent = "Chế độ tĩnh";
      dom.hudSessionCountdown.textContent = "Chế độ web tĩnh (STATIC_MODE) · Cần chạy dashboard_server.py để bật AUTO";
      if (dom.btnToggleAuto3D) dom.btnToggleAuto3D.classList.add("hidden");
      syncHudSubOffset();
      return;
    }

    const sess = state.marketSession;
    if (!sess || !sess.markets) {
      syncHudSubOffset();
      return;
    }
    const deltaSec = Math.max(0, Math.floor((Date.now() - state.marketSessionFetchedMs) / 1000));
    const isPaused = Boolean(sess.paused);

    [
      { code: "US", badge: dom.hudBadgeUs, modeEl: dom.hudModeUs, reasonEl: dom.hudReasonUs },
      { code: "VN", badge: dom.hudBadgeVn, modeEl: dom.hudModeVn, reasonEl: dom.hudReasonVn }
    ].forEach((sp) => {
      const mInfo = sess.markets[sp.code] || {};
      const isAuto = mInfo.mode === "AUTO";
      if (isAuto && isPaused) {
        sp.badge.className = "hud-session-pill mode-paused";
        sp.modeEl.textContent = "AUTO · TẠM DỪNG";
      } else if (isAuto) {
        sp.badge.className = "hud-session-pill mode-auto";
        sp.modeEl.textContent = "AUTO";
      } else {
        sp.badge.className = "hud-session-pill mode-manual";
        sp.modeEl.textContent = "MANUAL";
      }
      sp.reasonEl.textContent = fmtMarketReasonShort(mInfo, sp.code);
    });

    if (dom.btnToggleAuto3D) {
      dom.btnToggleAuto3D.classList.remove("hidden");
      dom.btnToggleAuto3D.disabled = Boolean(state.autoToggleBusy);
      dom.btnToggleAuto3D.textContent = isPaused ? "Bật AUTO" : "Tạm dừng AUTO";
      dom.btnToggleAuto3D.classList.toggle("is-paused", isPaused);
    }

    if (sess.mode === "AUTO") {
      const actMkt = sess.active_market || "US";
      if (sess.refresh_running || state.isRefreshing) {
        const trig = sess.refresh_trigger_source === "AUTO" ? "AUTO" : "Thủ công";
        dom.hudSessionCountdown.textContent = `Đang chạy luồng 4 Agent (${trig} · ${sess.refresh_market || actMkt})...`;
      } else if (isPaused) {
        const closeIct = sess.markets[actMkt]?.current_session_close_ict;
        dom.hudSessionCountdown.textContent = `AUTO đang tạm dừng · Phiên ${actMkt} đang mở${closeIct ? " (đóng: " + fmtIctShort(closeIct) + ")" : ""}`;
      } else {
        const rem = typeof sess.seconds_until_next_refresh === "number"
          ? Math.max(0, sess.seconds_until_next_refresh - deltaSec)
          : null;
        const backoffTag = sess.consecutive_failures > 0
          ? ` · Backoff #${sess.consecutive_failures} (${Math.round((sess.backoff_seconds || 300) / 60)}p)`
          : "";
        dom.hudSessionCountdown.textContent = `Tự làm mới kế tiếp (${actMkt}): ${rem !== null ? fmtCountdownSec(rem) : "--:--"}${backoffTag}`;
      }
    } else {
      dom.hudSessionCountdown.textContent = buildManualDualOpenHudText(sess, deltaSec);
    }
    syncHudSubOffset();
  }

  function startRefreshPolling3D() {
    stopPolling();
    state.refreshPollTimer = window.setInterval(pollRefreshStatus, 2500);
  }

  async function pollMarketSession3D() {
    if (state.apiBase === null) {
      renderHudSessionBar();
      return null;
    }
    try {
      const resp = await fetch(`${state.apiBase}/api/market-session?t=${Date.now()}`, { cache: "no-store" });
      if (!resp.ok) return null;
      const sess = await resp.json();
      state.marketSession = sess;
      state.marketSessionFetchedMs = Date.now();
      renderHudSessionBar();

      if ((sess.refresh_running || sess.refresh_status === "RUNNING") && state.refreshPollTimer === null) {
        await pollRefreshStatus();
        startRefreshPolling3D();
      } else if (!sess.refresh_running && sess.last_updated_utc) {
        if (state.lastKnownUpdatedUtc && sess.last_updated_utc !== state.lastKnownUpdatedUtc) {
          state.lastKnownUpdatedUtc = sess.last_updated_utc;
          await reloadDataFromDisk();
          await pollRefreshStatus();
        } else if (!state.lastKnownUpdatedUtc) {
          state.lastKnownUpdatedUtc = sess.last_updated_utc;
        }
      }
      return sess;
    } catch (_) {
      return null;
    }
  }

  async function handleToggleAuto3D() {
    if (state.autoToggleBusy || state.apiBase === null) return;
    const nextPaused = !(state.marketSession && state.marketSession.paused);
    state.autoToggleBusy = true;
    renderHudSessionBar();
    try {
      const resp = await fetch(`${state.apiBase}/api/auto-refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paused: nextPaused }),
        cache: "no-store"
      });
      if (resp.ok) {
        const pl = await resp.json();
        if (pl && pl.market_session) {
          state.marketSession = pl.market_session;
          state.marketSessionFetchedMs = Date.now();
        } else {
          await pollMarketSession3D();
        }
      }
    } catch (_) {
    } finally {
      state.autoToggleBusy = false;
      renderHudSessionBar();
    }
  }

  function stopPolling() {
    if (state.refreshPollTimer !== null) {
      window.clearInterval(state.refreshPollTimer);
      state.refreshPollTimer = null;
    }
  }

  async function pollRefreshStatus() {
    if (state.apiBase === null) return null;
    try {
      const resp = await fetch(`${state.apiBase}/api/refresh-status?t=${Date.now()}`, { cache: "no-store" });
      if (!resp.ok) return null;
      const st = await resp.json();
      if (st.status === "RUNNING" || st.locked) {
        setRefreshLocked(true);
        updateRefreshHud(st, null, false);
        return st;
      }
      stopPolling();
      if (st.status === "APPROVED" || st.status === "FAILED") {
        state.lastKnownUpdatedUtc = st.last_updated_utc || state.lastKnownUpdatedUtc;
        await reloadDataFromDisk();
        updateRefreshHud(st, null, st.status === "FAILED");
        pollMarketSession3D();
      }
      setRefreshLocked(false);
      return st;
    } catch (_) {
      return null;
    }
  }

  async function triggerRefresh() {
    if (state.isRefreshing) return;
    setRefreshLocked(true);
    const base = state.apiBase;
  configureDashboard2DLink(state.data);
    if (base === null) {
      await reloadDataFromDisk();
      setRefreshLocked(false);
      updateRefreshHud(
        {
          status: "STATIC_MODE",
          step_label: "Chế độ web tĩnh — Đã nạp lại JSON mới nhất",
          elapsed_seconds: 0,
          progress_pct: 100,
          last_updated_utc: latestDataUtc(state.data),
          steps: DEFAULT_REFRESH_STEPS
        },
        "Đang chạy ở chế độ web tĩnh (không có backend Python): Đã tải lại tệp JSON & OHLCV hiện có. Để kích hoạt 4 Agent kéo dữ liệu live mới nhất, chạy qua dashboard_server.py.",
        false
      );
      return;
    }
    try {
      const preResp = await fetch(`${base}/api/refresh-status?t=${Date.now()}`, { cache: "no-store" });
      if (preResp.ok) {
        const preSt = await preResp.json();
        if (preSt && (preSt.status === "RUNNING" || preSt.locked)) {
          updateRefreshHud(preSt, null, false);
          startRefreshPolling3D();
          return;
        }
      }
    } catch (_) {
    }
    try {
      const resp = await fetch(`${base}/api/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ market: state.marketFilter || "ALL" }),
        cache: "no-store"
      });
      if (resp.status === 202 || resp.status === 409) {
        const pl = await resp.json();
        if (pl.refresh_status) updateRefreshHud(pl.refresh_status, null, false);
        startRefreshPolling3D();
        return;
      }
      await reloadDataFromDisk();
      setRefreshLocked(false);
      updateRefreshHud(
        { status: "FAILED", step_label: "Không thể kích hoạt làm mới", elapsed_seconds: 0, progress_pct: 0, steps: DEFAULT_REFRESH_STEPS },
        `Lỗi HTTP ${resp.status}`,
        true
      );
    } catch (err) {
      await reloadDataFromDisk();
      setRefreshLocked(false);
      updateRefreshHud(
        { status: "STATIC_MODE", step_label: "Không kết nối backend — Đã nạp lại JSON", elapsed_seconds: 0, progress_pct: 100, steps: DEFAULT_REFRESH_STEPS },
        String(err),
        false
      );
    }
  }

  dom.btnRefresh3D.addEventListener("click", triggerRefresh);
  if (dom.btnToggleAuto3D) {
    dom.btnToggleAuto3D.addEventListener("click", handleToggleAuto3D);
  }
  dom.btnCloseBanner.addEventListener("click", () => dom.refreshBanner.classList.add("hidden"));

  dom.btnSettings.addEventListener("click", (e) => {
    e.stopPropagation();
    const isHidden = dom.settingsPopover.classList.toggle("hidden");
    dom.btnSettings.setAttribute("aria-expanded", String(!isHidden));
  });
  document.addEventListener("click", (e) => {
    if (!dom.settingsPopover.classList.contains("hidden") && !dom.settingsPopover.contains(e.target) && !dom.btnSettings.contains(e.target)) {
      dom.settingsPopover.classList.add("hidden");
      dom.btnSettings.setAttribute("aria-expanded", "false");
    }
  });

  function handleCameraSelection(camKey) {
    sceneApi.flyTo(camKey);
    if (camKey === "overview" || camKey === "wall_us" || camKey === "wall_vn") {
      dom.detailPanel.classList.add("hidden");
      state.selectedEntity = null;
    } else {
      renderDetailPanel(camKey);
    }
  }

  dom.dockButtons.forEach((btn) => btn.addEventListener("click", () => handleCameraSelection(btn.dataset.cam)));
  dom.popCamButtons.forEach((btn) => btn.addEventListener("click", () => {
    handleCameraSelection(btn.dataset.cam);
    dom.settingsPopover.classList.add("hidden");
    dom.btnSettings.setAttribute("aria-expanded", "false");
  }));

  dom.filterButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.marketFilter = btn.dataset.mfilter;
      dom.filterButtons.forEach((b) => b.classList.toggle("active", b.dataset.mfilter === state.marketFilter));
      updateTopTimestamp(state.data);
      if (state.marketFilter === "US") {
        state.activeMarketTab = "US";
        sceneApi.flyTo("wall_us");
      } else if (state.marketFilter === "VN") {
        state.activeMarketTab = "VN";
        sceneApi.flyTo("wall_vn");
      } else {
        sceneApi.flyTo("overview");
      }
      if (state.selectedEntity) renderDetailPanel(state.selectedEntity);
    });
  });

  dom.btnToggleFlow.addEventListener("click", () => setFlowEnabled(!state.flowEnabled));
  dom.btnPopFlow.addEventListener("click", () => setFlowEnabled(!state.flowEnabled));
  dom.btnPopOrbit.addEventListener("click", () => {
    state.autoOrbit = !state.autoOrbit;
    dom.btnPopOrbit.classList.toggle("toggle-on", state.autoOrbit);
    dom.btnPopOrbit.textContent = state.autoOrbit ? "Tự xoay: BẬT" : "Tự xoay: TẮT";
  });

  dom.btnClosePanel.addEventListener("click", () => {
    dom.detailPanel.classList.add("hidden");
    state.selectedEntity = null;
  });

  dom.chartCloseX.addEventListener("click", closeChartModal);
  dom.chartCloseBtn.addEventListener("click", closeChartModal);
  dom.chartOverlay.addEventListener("click", (e) => {
    if (e.target === dom.chartOverlay) closeChartModal();
  });
  dom.chartDialog.addEventListener("wheel", (e) => e.stopPropagation(), { passive: true });
  dom.chartDialog.addEventListener("pointerdown", (e) => e.stopPropagation());

  dom.chartRangeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.chartModal.range = btn.dataset.chartRange;
      loadAndShowModalChart();
    });
  });
  dom.chartModeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.chartModal.mode = btn.dataset.chartMode;
      syncChartToolbar();
      renderInteractiveChart();
    });
  });
  [
    { key: "ma20", el: dom.indMa20Btn },
    { key: "ma50", el: dom.indMa50Btn },
    { key: "rsi14", el: dom.indRsi14Btn }
  ].forEach((sp) => {
    sp.el.addEventListener("click", () => {
      if (sp.el.disabled) return;
      state.chartModal.indicators[sp.key] = !state.chartModal.indicators[sp.key];
      sp.el.classList.toggle("active", state.chartModal.indicators[sp.key]);
      renderInteractiveChart();
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (state.chartModal.isOpen) {
        closeChartModal();
      } else if (!dom.settingsPopover.classList.contains("hidden")) {
        dom.settingsPopover.classList.add("hidden");
        dom.btnSettings.setAttribute("aria-expanded", "false");
      }
    }
  });

  window.addEventListener("resize", syncHudSubOffset);
  syncHudSubOffset();

  state.lastKnownUpdatedUtc = latestDataUtc(data);
  if (state.apiBase !== null) {
    await pollMarketSession3D();
    const st = await pollRefreshStatus();
    if (st && (st.status === "RUNNING" || st.locked)) {
      startRefreshPolling3D();
    }
    state.sessionPollTimer = window.setInterval(pollMarketSession3D, 3000);
    state.countdownTickTimer = window.setInterval(() => {
      if (state.apiBase !== null && state.marketSession) {
        renderHudSessionBar();
      }
    }, 1000);
  } else {
    renderHudSessionBar();
  }
}

function selectEntity(entityId) {
  if (typeof window.__selectEntity === "function") {
    window.__selectEntity(entityId);
  }
}

init().catch((err) => {
  dom.statusPill.textContent = "ERROR";
  dom.statusPill.className = "status-pill status-rejected";
  dom.timestamp.textContent = String(err.message || err);
});
