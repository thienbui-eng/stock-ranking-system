(function () {
  const NO_HISTORY_TEXT = "Không đủ dữ liệu lịch sử từ nguồn chính thống";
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

  const state = {
    activeTab: "ALL",
    latestPayload: null,
    expandedKeys: {},
    lastSignature: "",
    backendAvailable: null,
    refreshPollingTimer: null,
    isRefreshing: false,
    activeRunId: null,
    marketSession: null,
    marketSessionFetchedMs: 0,
    sessionPollingTimer: null,
    countdownTickerTimer: null,
    autoToggleBusy: false,
    lastKnownUpdatedUtc: null,
    chartResponseCache: {},
    staticSeriesMap: null,
    sparklineBars: {},
    sparklineLoading: {},
    chartModal: {
      isOpen: false,
      market: "US",
      symbol: "",
      range: "3m",
      mode: "candlestick",
      indicators: {
        ma20: false,
        ma50: false,
        rsi14: false
      },
      currentPayload: null,
      reqSeq: 0,
      mainChart: null,
      rsiChart: null
    }
  };

  const DEFAULT_STEPS = [
    { agent: "agent1", label: "Agent 1 thu thập", state: "idle" },
    { agent: "agent2", label: "Agent 2 xếp hạng", state: "idle" },
    { agent: "agent3", label: "Agent 3 kiểm toán", state: "idle" },
    { agent: "agent4", label: "Agent 4 cập nhật", state: "idle" }
  ];

  function esc(val) {
    return String(val === null || val === undefined ? "" : val)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function safeVal(km, key, fallbackLabel) {
    const dp = km && km[key];
    if (!dp || dp.value === null || dp.value === undefined) {
      return fallbackLabel;
    }
    return dp.value;
  }

  function fmtNumber(val, decimals) {
    if (typeof val !== "number" || Number.isNaN(val)) {
      return String(val);
    }
    return val.toLocaleString("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  }

  function fmtCurrencyUS(val, missingLabel) {
    if (typeof val !== "number") {
      return esc(val || missingLabel);
    }
    if (Math.abs(val) >= 1e12) {
      return "$" + fmtNumber(val / 1e12, 2) + "T";
    }
    if (Math.abs(val) >= 1e9) {
      return "$" + fmtNumber(val / 1e9, 2) + "B";
    }
    if (Math.abs(val) >= 1e6) {
      return "$" + fmtNumber(val / 1e6, 2) + "M";
    }
    return "$" + fmtNumber(val, 2);
  }

  function fmtCurrencyVN(val, missingLabel) {
    if (typeof val !== "number") {
      return esc(val || missingLabel);
    }
    if (Math.abs(val) >= 1e12) {
      return fmtNumber(val / 1e12, 2) + " nghìn tỷ VND";
    }
    if (Math.abs(val) >= 1e9) {
      return fmtNumber(val / 1e9, 2) + " tỷ VND";
    }
    return fmtNumber(val, 0) + " VND";
  }

  function fmtPriceByMarket(market, val) {
    if (typeof val !== "number" || Number.isNaN(val)) {
      return "-";
    }
    if (market === "US") {
      return "$" + fmtNumber(val, 2);
    }
    return fmtNumber(val, 0) + " VND";
  }

  function fmtAxisPrice(market, val) {
    if (typeof val !== "number" || Number.isNaN(val)) {
      return "";
    }
    if (market === "US") {
      return "$" + fmtNumber(val, 2);
    }
    return fmtNumber(val, 0);
  }

  function fmtCompactVolume(val) {
    if (typeof val !== "number" || Number.isNaN(val)) {
      return "-";
    }
    if (val >= 1e9) {
      return fmtNumber(val / 1e9, 2) + "B";
    }
    if (val >= 1e6) {
      return fmtNumber(val / 1e6, 2) + "M";
    }
    if (val >= 1e3) {
      return fmtNumber(val / 1e3, 1) + "K";
    }
    return fmtNumber(val, 0);
  }

  function fmtDateVi(isoStr) {
    if (!isoStr || typeof isoStr !== "string") {
      return "-";
    }
    const parts = isoStr.split("-");
    if (parts.length !== 3) {
      return isoStr;
    }
    return parts[2] + "/" + parts[1] + "/" + parts[0];
  }

  function normalizeLwcTime(t) {
    if (!t) {
      return "";
    }
    if (typeof t === "string") {
      return t;
    }
    if (typeof t === "object" && t.year && t.month && t.day) {
      const mm = String(t.month).padStart(2, "0");
      const dd = String(t.day).padStart(2, "0");
      return String(t.year) + "-" + mm + "-" + dd;
    }
    return String(t);
  }

  function chartIconSvg() {
    return (
      "<svg class='btn-icon-svg' viewBox='0 0 16 16' fill='none' aria-hidden='true'>" +
        "<path d='M2 13.5h12M3 10.5l3.2-3.2 2.4 2 4.4-4.8' stroke='currentColor' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/>" +
        "<path d='M10.5 4.5H13V7' stroke='currentColor' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/>" +
      "</svg>"
    );
  }

  function detailIconSvg() {
    return (
      "<svg class='btn-icon-svg' viewBox='0 0 16 16' fill='none' aria-hidden='true'>" +
        "<path d='M6.5 3.5H3.8A1.3 1.3 0 0 0 2.5 4.8v7.4a1.3 1.3 0 0 0 1.3 1.3h7.4a1.3 1.3 0 0 0 1.3-1.3V9.5M9.5 2.5h4v4M13.2 2.8L7.5 8.5' stroke='currentColor' stroke-width='1.4' stroke-linecap='round' stroke-linejoin='round'/>" +
      "</svg>"
    );
  }

  function fmtMetricDisplay(market, key, dp, missingLabel) {
    if (!dp || dp.value === null || dp.value === undefined || dp.value === missingLabel) {
      return missingLabel;
    }
    const v = dp.value;
    if (market === "US") {
      if (key === "last_price") {
        return "$" + fmtNumber(v, 2);
      }
      if (key === "market_cap" || key === "revenue_annual" || key === "net_income_annual" || key === "daily_dollar_volume_usd") {
        return fmtCurrencyUS(v, missingLabel);
      }
      if (key === "net_profit_margin_pct" || key === "earnings_yield_pct" || key === "price_to_52w_high_pct") {
        return fmtNumber(v, 2) + "%";
      }
      if (key === "pe_ratio") {
        return fmtNumber(v, 2) + "x";
      }
    } else {
      if (key === "last_price" || key === "prior_close_price" || key === "par_value") {
        return fmtNumber(v, 0) + " VND";
      }
      if (key === "total_value" || key === "charter_capital" || key === "liquidity_value_vnd") {
        return fmtCurrencyVN(v, missingLabel);
      }
      if (key === "total_volume" || key === "outstanding_shares") {
        return fmtNumber(v, 0) + " CP";
      }
      if (key === "turnover_ratio_pct" || key === "intraday_position_pct" || key === "change_pct") {
        return fmtNumber(v, 2) + "%";
      }
      if (key === "price_to_par_ratio") {
        return fmtNumber(v, 2) + "x";
      }
    }
    if (typeof v === "object") {
      return JSON.stringify(v);
    }
    return String(v);
  }

  function getCoreMetricSpecs(market) {
    if (market === "US") {
      return [
        { key: "last_price", label: "Giá hiện tại" },
        { key: "market_cap", label: "Vốn hóa" },
        { key: "net_income_annual", label: "Lợi nhuận ròng" },
        { key: "net_profit_margin_pct", label: "Biên LN ròng" }
      ];
    }
    return [
      { key: "last_price", label: "Giá đóng cửa" },
      { key: "total_value", label: "GTGD phiên" },
      { key: "total_volume", label: "KLGD phiên" },
      { key: "charter_capital", label: "Vốn điều lệ" }
    ];
  }

  function collectUniqueSources(entry) {
    const km = entry.key_metrics || {};
    const list = [];
    const seen = {};
    const bd = km.score_breakdown && km.score_breakdown.value;
    if (bd && Array.isArray(bd.factors)) {
      bd.factors.forEach(function (f) {
        const key = f.source_name + "|" + f.source_url + "|" + f.fetched_at_utc;
        if (!seen[key]) {
          seen[key] = true;
          list.push({
            source_name: f.source_name,
            source_url: f.source_url,
            fetched_at_utc: f.fetched_at_utc
          });
        }
      });
    }
    if (entry.composite_score) {
      const cs = entry.composite_score;
      const key = cs.source_name + "|" + cs.source_url + "|" + cs.fetched_at_utc;
      if (!seen[key]) {
        seen[key] = true;
        list.push({
          source_name: cs.source_name,
          source_url: cs.source_url,
          fetched_at_utc: cs.fetched_at_utc
        });
      }
    }
    return list;
  }

  function findRankingEntry(market, symbol) {
    if (!state.latestPayload || !state.latestPayload.markets) {
      return null;
    }
    const mState = state.latestPayload.markets[market];
    if (!mState || !Array.isArray(mState.rankings)) {
      return null;
    }
    const target = String(symbol || "").toUpperCase();
    for (let i = 0; i < mState.rankings.length; i++) {
      if (String(mState.rankings[i].symbol || "").toUpperCase() === target) {
        return mState.rankings[i];
      }
    }
    return null;
  }

  function buildSparklineHtml(rowKey, bars) {
    if (!Array.isArray(bars) || bars.length < 2) {
      if (bars && bars.length === 0) {
        return "<span class='spot-sparkline-empty'>Không đủ dữ liệu lịch sử</span>";
      }
      return "<span class='spot-sparkline-empty'>Đang tải chuỗi giá...</span>";
    }
    const closes = bars.map(function (b) { return Number(b.close); }).filter(function (v) { return !Number.isNaN(v); });
    if (closes.length < 2) {
      return "<span class='spot-sparkline-empty'>Không đủ dữ liệu lịch sử</span>";
    }
    let minVal = closes[0];
    let maxVal = closes[0];
    for (let i = 1; i < closes.length; i++) {
      if (closes[i] < minVal) minVal = closes[i];
      if (closes[i] > maxVal) maxVal = closes[i];
    }
    const span = maxVal - minVal || 1;
    const width = 280;
    const height = 54;
    const padX = 3;
    const padTop = 7;
    const padBottom = 6;
    const usableW = width - padX * 2;
    const usableH = height - padTop - padBottom;

    const coords = closes.map(function (val, idx) {
      const x = padX + (idx / (closes.length - 1)) * usableW;
      const y = padTop + (1 - (val - minVal) / span) * usableH;
      return [Number(x.toFixed(2)), Number(y.toFixed(2))];
    });

    const isUp = closes[closes.length - 1] >= closes[0];
    const strokeColor = isUp ? "#26a69a" : "#ef5350";
    const gradId = "spark-grad-" + rowKey.replace(/[^A-Za-z0-9_-]/g, "_");

    const linePts = coords.map(function (pt, idx) {
      return (idx === 0 ? "M" : "L") + pt[0] + "," + pt[1];
    }).join(" ");
    const firstX = coords[0][0];
    const lastPt = coords[coords.length - 1];
    const areaPath = linePts + " L" + lastPt[0] + "," + height + " L" + firstX + "," + height + " Z";

    return (
      "<svg class='spot-sparkline-svg' viewBox='0 0 " + width + " " + height + "' preserveAspectRatio='none' aria-hidden='true'>" +
        "<defs>" +
          "<linearGradient id='" + esc(gradId) + "' x1='0' y1='0' x2='0' y2='1'>" +
            "<stop offset='0%' stop-color='" + strokeColor + "' stop-opacity='0.34'/>" +
            "<stop offset='100%' stop-color='" + strokeColor + "' stop-opacity='0.01'/>" +
          "</linearGradient>" +
        "</defs>" +
        "<path d='" + areaPath + "' fill='url(#" + esc(gradId) + ")'/>" +
        "<path d='" + linePts + "' fill='none' stroke='" + strokeColor + "' stroke-width='1.9' stroke-linecap='round' stroke-linejoin='round'/>" +
      "</svg>"
    );
  }

  function renderAuditBar(marketState) {
    const statusCls = marketState.approved
      ? "status-approved"
      : marketState.status === "HALTED_MAX_ROUNDS"
        ? "status-halted"
        : "status-pending";
    const scoreText = marketState.audit_score !== null && marketState.audit_score !== undefined
      ? marketState.audit_score + " / 10"
      : "Chưa có";
    const roundText = marketState.audit_round !== null && marketState.audit_round !== undefined
      ? String(marketState.audit_round)
      : "-";
    const verText = marketState.file_version ? "v" + marketState.file_version : "-";
    const tsText = marketState.generated_at_utc || "-";

    return [
      "<span class='status-pill " + statusCls + "'>" + esc(marketState.status) + "</span>",
      "<div class='audit-chip'>Điểm Agent 3: <strong>" + esc(scoreText) + "</strong></div>",
      "<div class='audit-chip'>Vòng truy soát: <strong>" + esc(roundText) + "</strong></div>",
      "<div class='audit-chip'>Phiên bản: <strong>" + esc(verText) + "</strong></div>",
      "<div class='audit-chip'>Duyệt lúc: <strong data-approved-utc='" + esc(marketState.market) + "'>" + esc(tsText) + "</strong></div>"
    ].join("");
  }

  function renderSpotlightCards(market, entries, missingLabel) {
    const top3 = entries.slice(0, 3);
    const specs = getCoreMetricSpecs(market);
    return top3.map(function (entry) {
      const km = entry.key_metrics || {};
      const concl = safeVal(km, "agent1_conclusion", missingLabel);
      const conclCls = concl === "NÊN ĐẦU TƯ" ? "badge-invest" : "badge-avoid";
      const rankNum = entry.rank;
      const rankCls = "rank-" + rankNum;
      const badgeCls = "rank-badge-" + rankNum;
      const sources = collectUniqueSources(entry);

      const metricsHtml = specs.map(function (sp) {
        const dp = km[sp.key];
        const formatted = fmtMetricDisplay(market, sp.key, dp, missingLabel);
        return "<div class='metric-box'><span>" + esc(sp.label) + "</span><strong>" + esc(formatted) + "</strong></div>";
      }).join("");

      const sourcesHtml = sources.map(function (src) {
        return "<div><a href='" + esc(src.source_url) + "' target='_blank' rel='noopener noreferrer'>" +
          esc(src.source_name) + "</a> · <span>" + esc(src.fetched_at_utc) + "</span></div>";
      }).join("");

      const rowKey = market + "_" + entry.symbol;
      const cachedSparkBars = Object.prototype.hasOwnProperty.call(state.sparklineBars, rowKey)
        ? state.sparklineBars[rowKey]
        : null;

      return (
        "<article class='spotlight-card " + rankCls + "' data-symbol='" + esc(entry.symbol) + "'>" +
          "<div class='spot-head'>" +
            "<span class='rank-badge " + badgeCls + "'>TOP " + esc(rankNum) + "</span>" +
            "<span class='" + conclCls + "'>" + esc(concl) + "</span>" +
          "</div>" +
          "<div class='spot-symbol-row'>" +
            "<div><span class='spot-symbol'>" + esc(entry.symbol) + "</span>" +
            "<span class='spot-exchange'>" + esc(entry.exchange) + "</span></div>" +
            "<div class='spot-score'>" + esc(entry.composite_score.value) + " / 100</div>" +
          "</div>" +
          "<div class='spot-metrics'>" + metricsHtml + "</div>" +
          "<div class='spot-sparkline-wrap' id='spark-wrap-" + esc(rowKey) + "' data-open-chart-market='" + esc(market) + "' data-open-chart-symbol='" + esc(entry.symbol) + "' title='Xem đồ thị " + esc(entry.symbol) + "'>" +
            buildSparklineHtml(rowKey, cachedSparkBars) +
          "</div>" +
          "<div class='spot-sources'>" + sourcesHtml + "</div>" +
          "<div class='spot-actions'>" +
            "<button type='button' class='btn-chart-primary' data-open-chart-market='" + esc(market) + "' data-open-chart-symbol='" + esc(entry.symbol) + "'>" +
              chartIconSvg() + "<span>Xem đồ thị</span>" +
            "</button>" +
            "<button type='button' class='btn-detail-outline' data-toggle-key='" + esc(rowKey) + "' data-scroll-target='row-" + esc(rowKey) + "'>" +
              detailIconSvg() + "<span>Mở chi tiết nguồn</span>" +
            "</button>" +
          "</div>" +
        "</article>"
      );
    }).join("");
  }

  function renderDetailPanel(market, entry, missingLabel) {
    const km = entry.key_metrics || {};
    const bd = km.score_breakdown && km.score_breakdown.value;
    const factors = (bd && Array.isArray(bd.factors)) ? bd.factors : [];
    const auditInfo = (km.audit_verification && km.audit_verification.value) || {};
    const summaryVi = safeVal(km, "analysis_summary_vi", missingLabel);

    const factorRows = factors.map(function (f) {
      return (
        "<tr>" +
          "<td>" + esc(f.label) + "</td>" +
          "<td>" + esc(f.raw_value) + "</td>" +
          "<td>" + esc(f.factor_score) + " / 100</td>" +
          "<td>" + esc(f.weight) + "</td>" +
          "<td>" + esc(f.weighted_contribution) + "</td>" +
          "<td><a href='" + esc(f.source_url) + "' target='_blank' rel='noopener noreferrer'>" + esc(f.source_name) + "</a></td>" +
          "<td>" + esc(f.fetched_at_utc) + "</td>" +
        "</tr>"
      );
    }).join("");

    const metricRows = Object.keys(km).filter(function (k) {
      return k !== "score_breakdown" && k !== "audit_verification" && k !== "analysis_summary_vi" && k !== "agent1_input_ref" && k !== "highlight_tier";
    }).map(function (k) {
      const dp = km[k];
      return (
        "<tr>" +
          "<td>" + esc(k) + "</td>" +
          "<td>" + esc(fmtMetricDisplay(market, k, dp, missingLabel)) + "</td>" +
          "<td><a href='" + esc(dp.source_url) + "' target='_blank' rel='noopener noreferrer'>" + esc(dp.source_name) + "</a></td>" +
          "<td>" + esc(dp.fetched_at_utc) + "</td>" +
        "</tr>"
      );
    }).join("");

    return (
      "<div class='detail-grid'>" +
        "<div class='detail-card'>" +
          "<h4>Luận điểm thực tế Agent 1 &amp; Kiểm toán Agent 3</h4>" +
          "<p>" + esc(summaryVi) + "</p>" +
          "<p><strong>Kiểm toán Agent 3:</strong> Điểm " + esc(auditInfo.audit_score) + "/10 | Vòng " +
          esc(auditInfo.audit_round) + " | Duyệt lúc " + esc(auditInfo.audited_at_utc) + "</p>" +
        "</div>" +
        "<div class='detail-card'>" +
          "<h4>Chi tiết cấu thành điểm (Score Breakdown)</h4>" +
          "<table class='sub-table'><thead><tr>" +
            "<th>Yếu tố</th><th>Giá trị gốc</th><th>Điểm yếu tố</th><th>Trọng số</th><th>Đóng góp</th><th>Nguồn chính thống</th><th>Fetched UTC</th>" +
          "</tr></thead><tbody>" + factorRows + "</tbody></table>" +
        "</div>" +
        "<div class='detail-card'>" +
          "<h4>Toàn bộ chỉ số xác thực &amp; URL nguồn</h4>" +
          "<table class='sub-table'><thead><tr>" +
            "<th>Chỉ số</th><th>Giá trị</th><th>Nguồn chính thống</th><th>Fetched UTC</th>" +
          "</tr></thead><tbody>" + metricRows + "</tbody></table>" +
        "</div>" +
      "</div>"
    );
  }

  function renderRankingRows(market, entries, missingLabel) {
    const specs = getCoreMetricSpecs(market);
    return entries.map(function (entry) {
      const km = entry.key_metrics || {};
      const concl = safeVal(km, "agent1_conclusion", missingLabel);
      const conclCls = concl === "NÊN ĐẦU TƯ" ? "badge-invest" : "badge-avoid";
      const isTop3 = entry.rank <= 3;
      const badgeCls = isTop3 ? "rank-badge-" + entry.rank : "rank-badge-std";
      const rowKey = market + "_" + entry.symbol;
      const isExpanded = Boolean(state.expandedKeys[rowKey]);

      const metricsSummary = specs.map(function (sp) {
        return "<div><strong>" + esc(sp.label) + ":</strong> " + esc(fmtMetricDisplay(market, sp.key, km[sp.key], missingLabel)) + "</div>";
      }).join("");

      const sourcesHtml = collectUniqueSources(entry).map(function (src) {
        return "<div class='source-item'><a href='" + esc(src.source_url) + "' target='_blank' rel='noopener noreferrer'>" +
          esc(src.source_name) + "</a> (" + esc(src.fetched_at_utc) + ")</div>";
      }).join("");

      const mainRow = (
        "<tr id='row-" + esc(rowKey) + "' class='" + (isTop3 ? "top3-row" : "") + "'>" +
          "<td><span class='rank-badge " + badgeCls + "'>#" + esc(entry.rank) + "</span></td>" +
          "<td><button type='button' class='ticker-link-btn' data-open-chart-market='" + esc(market) + "' data-open-chart-symbol='" + esc(entry.symbol) + "' title='Xem đồ thị " + esc(entry.symbol) + "'>" + esc(entry.symbol) + "</button></td>" +
          "<td>" + esc(entry.exchange) + "</td>" +
          "<td><strong>" + esc(entry.composite_score.value) + "</strong></td>" +
          "<td><span class='" + conclCls + "'>" + esc(concl) + "</span></td>" +
          "<td>" + metricsSummary + "</td>" +
          "<td>" + sourcesHtml + "</td>" +
          "<td>" +
            "<div class='table-actions'>" +
              "<button type='button' class='btn-chart-sm' data-open-chart-market='" + esc(market) + "' data-open-chart-symbol='" + esc(entry.symbol) + "'>" +
                chartIconSvg() + "<span>Xem đồ thị</span>" +
              "</button>" +
              "<button type='button' class='btn-detail' data-toggle-key='" + esc(rowKey) + "'>" +
                (isExpanded ? "Thu gọn" : "Chi tiết nguồn") +
              "</button>" +
            "</div>" +
          "</td>" +
        "</tr>"
      );

      const detailRow = (
        "<tr id='detail-" + esc(rowKey) + "' class='detail-row " + (isExpanded ? "" : "hidden") + "'>" +
          "<td colspan='8'>" + renderDetailPanel(market, entry, missingLabel) + "</td>" +
        "</tr>"
      );

      return mainRow + detailRow;
    }).join("");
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

  function expandStaticBars(rawBars) {
    if (!Array.isArray(rawBars)) {
      return [];
    }
    return rawBars.map(function (item) {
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
    }).filter(function (b) {
      return b && b.time && !Number.isNaN(b.close);
    });
  }

  function sliceClientBars(allBars, rangeKey) {
    if (!Array.isArray(allBars) || allBars.length === 0) {
      return [];
    }
    const rk = (rangeKey || "3m").toLowerCase();
    const days = RANGE_DAYS_MAP[rk] || 93;
    const lastTime = allBars[allBars.length - 1].time;
    const lastMs = Date.parse(lastTime + "T00:00:00Z");
    if (!Number.isNaN(lastMs)) {
      const cutoffDate = new Date(lastMs - days * 86400000).toISOString().slice(0, 10);
      const sliced = allBars.filter(function (b) { return b.time >= cutoffDate; });
      if (sliced.length > 0) {
        return sliced;
      }
    }
    const fb = RANGE_FALLBACK_BARS[rk] || 64;
    return allBars.slice(-fb);
  }

  function buildPayloadFromStaticRecord(market, symbol, rangeKey, rec) {
    const rk = (rangeKey || "3m").toLowerCase();
    const allBars = expandStaticBars(rec && rec.bars);
    if (!rec || allBars.length === 0) {
      return {
        ok: true,
        available: false,
        market: market,
        symbol: symbol,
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
    const sliced = sliceClientBars(allBars, rk);
    const visSet = {};
    sliced.forEach(function (b) { visSet[b.time] = true; });
    const decimals = market === "US" ? 2 : 0;
    const ma20 = computeClientSma(allBars, 20, decimals).filter(function (p) { return visSet[p.time]; });
    const ma50 = computeClientSma(allBars, 50, decimals).filter(function (p) { return visSet[p.time]; });
    const rsi14 = computeClientRsi(allBars, 14).filter(function (p) { return visSet[p.time]; });

    return {
      ok: true,
      available: true,
      market: market,
      symbol: symbol,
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
        ma20: ma20,
        ma50: ma50,
        rsi14: rsi14
      },
      message: null
    };
  }

  async function loadStaticChartBundle() {
    if (state.staticSeriesMap !== null) {
      return state.staticSeriesMap;
    }
    if (window.STATIC_CHARTS_DATA && typeof window.STATIC_CHARTS_DATA === "object") {
      state.staticSeriesMap = window.STATIC_CHARTS_DATA.series || window.STATIC_CHARTS_DATA;
      return state.staticSeriesMap;
    }
    if (window.location.protocol !== "file:") {
      const candidates = ["./data/charts.json", "./charts.json"];
      for (let i = 0; i < candidates.length; i++) {
        try {
          const resp = await fetch(candidates[i], { cache: "no-store" });
          if (resp.ok) {
            const data = await resp.json();
            if (data && typeof data === "object") {
              state.staticSeriesMap = data.series || data;
              return state.staticSeriesMap;
            }
          }
        } catch (_) {
        }
      }
    }
    state.staticSeriesMap = {};
    return state.staticSeriesMap;
  }

  async function fetchChartPayload(market, symbol, rangeKey) {
    const mkt = String(market || "US").toUpperCase();
    const sym = String(symbol || "").toUpperCase();
    const rk = String(rangeKey || "3m").toLowerCase();
    const cacheKey = mkt + "|" + sym + "|" + rk;
    const cached = state.chartResponseCache[cacheKey];
    if (cached && (Date.now() - cached.ts) < 180000) {
      return cached.payload;
    }

    if (window.location.protocol !== "file:" && state.backendAvailable !== false) {
      try {
        const apiUrl = "./api/chart?market=" + encodeURIComponent(mkt) +
          "&symbol=" + encodeURIComponent(sym) +
          "&range=" + encodeURIComponent(rk);
        const resp = await fetch(apiUrl, { cache: "no-store" });
        if (resp.ok) {
          const payload = await resp.json();
          if (payload && payload.ok) {
            state.chartResponseCache[cacheKey] = { ts: Date.now(), payload: payload };
            return payload;
          }
        }
      } catch (_) {
      }
    }

    const safeSym = sym.replace(/[^A-Z0-9._-]/g, "_");
    if (window.location.protocol !== "file:") {
      try {
        const perSymResp = await fetch("./data/charts/" + mkt + "_" + safeSym + ".json", { cache: "no-store" });
        if (perSymResp.ok) {
          const rec = await perSymResp.json();
          const built = buildPayloadFromStaticRecord(mkt, sym, rk, rec);
          state.chartResponseCache[cacheKey] = { ts: Date.now(), payload: built };
          return built;
        }
      } catch (_) {
      }
    }

    const bundle = await loadStaticChartBundle();
    const recFromBundle = bundle && bundle[mkt + "_" + sym];
    const fallbackPayload = buildPayloadFromStaticRecord(mkt, sym, rk, recFromBundle || null);
    if (fallbackPayload.available) {
      state.chartResponseCache[cacheKey] = { ts: Date.now(), payload: fallbackPayload };
    }
    return fallbackPayload;
  }

  function hydrateSpotlightSparklines() {
    if (!state.latestPayload || !state.latestPayload.markets) {
      return;
    }
    ["US", "VN"].forEach(function (market) {
      const mState = state.latestPayload.markets[market];
      if (!mState || !mState.approved || !Array.isArray(mState.rankings)) {
        return;
      }
      mState.rankings.slice(0, 3).forEach(function (entry) {
        const rowKey = market + "_" + entry.symbol;
        if (state.sparklineLoading[rowKey]) {
          return;
        }
        if (Object.prototype.hasOwnProperty.call(state.sparklineBars, rowKey)) {
          const elExisting = document.getElementById("spark-wrap-" + rowKey);
          if (elExisting) {
            elExisting.innerHTML = buildSparklineHtml(rowKey, state.sparklineBars[rowKey]);
          }
          return;
        }
        state.sparklineLoading[rowKey] = true;
        fetchChartPayload(market, entry.symbol, "3m").then(function (payload) {
          state.sparklineLoading[rowKey] = false;
          state.sparklineBars[rowKey] = (payload && payload.available && Array.isArray(payload.bars))
            ? payload.bars
            : [];
          const wrapEl = document.getElementById("spark-wrap-" + rowKey);
          if (wrapEl) {
            wrapEl.innerHTML = buildSparklineHtml(rowKey, state.sparklineBars[rowKey]);
          }
        }).catch(function () {
          state.sparklineLoading[rowKey] = false;
          state.sparklineBars[rowKey] = [];
          const wrapEl = document.getElementById("spark-wrap-" + rowKey);
          if (wrapEl) {
            wrapEl.innerHTML = buildSparklineHtml(rowKey, []);
          }
        });
      });
    });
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
    const mainEl = document.getElementById("tv-main-chart");
    const rsiEl = document.getElementById("tv-rsi-chart");
    if (mainEl) mainEl.innerHTML = "";
    if (rsiEl) rsiEl.innerHTML = "";
  }

  function formatSessionChange(market, quote) {
    if (!quote || typeof quote !== "object") {
      return null;
    }
    const pct = quote.change_pct;
    const chg = quote.change_value;
    const hasPct = typeof pct === "number" && !Number.isNaN(pct);
    const hasChg = typeof chg === "number" && !Number.isNaN(chg);
    if (!hasPct && !hasChg) {
      return null;
    }
    const refVal = hasPct ? pct : chg;
    const cls = refVal > 0 ? "chg-up" : (refVal < 0 ? "chg-down" : "chg-flat");
    const sign = refVal > 0 ? "+" : (refVal < 0 ? "-" : "");

    let pctPart = "";
    if (hasPct) {
      pctPart = sign + fmtNumber(Math.abs(pct), 2) + "%";
    }
    let chgPart = "";
    if (hasChg) {
      if (market === "US") {
        chgPart = sign + "$" + fmtNumber(Math.abs(chg), 2);
      } else {
        chgPart = sign + fmtNumber(Math.abs(chg), 0) + " VND";
      }
    }
    let text = "";
    if (pctPart && chgPart) {
      text = pctPart + " (" + chgPart + ")";
    } else {
      text = pctPart || chgPart;
    }
    return { text: text, cls: cls };
  }

  function updateModalHeaderAndFooter(market, symbol, payload) {
    const entry = findRankingEntry(market, symbol);
    const km = (entry && entry.key_metrics) || {};

    document.getElementById("chart-modal-title").textContent = "Đồ thị chứng khoán · " + symbol;
    document.getElementById("chart-symbol-label").textContent = symbol;

    const exchangeVal = (entry && entry.exchange) || (payload && payload.exchange) || (market === "US" ? "NASDAQ" : "HOSE");
    document.getElementById("chart-exchange-label").textContent = exchangeVal;

    const rankBadge = document.getElementById("chart-rank-badge");
    if (entry && entry.rank) {
      rankBadge.classList.remove("hidden");
      const rCls = entry.rank <= 3 ? "rank-badge-" + entry.rank : "rank-badge-std";
      rankBadge.className = "rank-badge " + rCls;
      rankBadge.textContent = "TOP " + entry.rank;
    } else {
      rankBadge.classList.add("hidden");
    }

    const entryPrice = km.last_price && typeof km.last_price.value === "number" ? km.last_price.value : null;
    const quotePrice = payload && payload.quote && typeof payload.quote.last_price === "number" ? payload.quote.last_price : null;
    const lastBarPrice = (payload && Array.isArray(payload.bars) && payload.bars.length > 0)
      ? payload.bars[payload.bars.length - 1].close
      : null;
    const chosenPrice = entryPrice !== null ? entryPrice : (quotePrice !== null ? quotePrice : lastBarPrice);
    document.getElementById("chart-current-price").textContent =
      chosenPrice !== null ? fmtPriceByMarket(market, chosenPrice) : "-";

    const chgEl = document.getElementById("chart-session-change");
    const chgFormatted = formatSessionChange(market, payload && payload.quote);
    if (chgFormatted) {
      chgEl.textContent = chgFormatted.text;
      chgEl.className = "chart-session-change " + chgFormatted.cls;
      chgEl.classList.remove("hidden");
    } else {
      chgEl.textContent = "";
      chgEl.className = "chart-session-change hidden";
    }

    const scorePill = document.getElementById("chart-score-pill");
    if (entry && entry.composite_score && entry.composite_score.value !== undefined) {
      const concl = safeVal(km, "agent1_conclusion", "");
      const pillCls = concl === "NÊN ĐẦU TƯ" ? "badge-invest" : "badge-avoid";
      scorePill.className = pillCls;
      scorePill.textContent = entry.composite_score.value + " / 100" + (concl ? " · " + concl : "");
      scorePill.classList.remove("hidden");
    } else {
      scorePill.classList.add("hidden");
    }

    const sourceNames = [];
    if (entry) {
      collectUniqueSources(entry).forEach(function (s) {
        if (s.source_name && sourceNames.indexOf(s.source_name) === -1) {
          sourceNames.push(s.source_name);
        }
      });
    }
    if (payload && payload.source_name && sourceNames.indexOf(payload.source_name) === -1) {
      sourceNames.push(payload.source_name);
    }
    const sourceLabel = sourceNames.length > 0 ? sourceNames.join(" · ") : "-";
    const utcLabel = (payload && payload.fetched_at_utc) ||
      (entry && entry.composite_score && entry.composite_score.fetched_at_utc) || "-";
    document.getElementById("chart-footer-source").textContent =
      "Nguồn dữ liệu: " + sourceLabel + " · Cập nhật UTC: " + utcLabel;

    const indData = (payload && payload.indicators) || {};
    const specs = [
      { key: "ma20", id: "btn-ind-ma20", base: "MA(20)" },
      { key: "ma50", id: "btn-ind-ma50", base: "MA(50)" },
      { key: "rsi14", id: "btn-ind-rsi14", base: "RSI(14)" }
    ];
    specs.forEach(function (sp) {
      const btn = document.getElementById(sp.id);
      if (!btn) return;
      const arr = indData[sp.key];
      const hasPoints = Boolean(payload && payload.available && Array.isArray(arr) && arr.length > 0);
      if (!hasPoints) {
        btn.disabled = true;
        btn.classList.remove("active");
        btn.textContent = sp.base + " N/A";
      } else {
        btn.disabled = false;
        if (sp.key === "rsi14") {
          const lastRsi = arr[arr.length - 1].value;
          btn.textContent = "RSI(14) " + fmtNumber(lastRsi, 1);
        } else {
          btn.textContent = sp.base;
        }
        if (state.chartModal.indicators[sp.key]) {
          btn.classList.add("active");
        } else {
          btn.classList.remove("active");
        }
      }
    });
  }

  function syncToolbarButtons() {
    document.querySelectorAll(".chart-range-btn").forEach(function (btn) {
      if (btn.getAttribute("data-chart-range") === state.chartModal.range) {
        btn.classList.add("active");
      } else {
        btn.classList.remove("active");
      }
    });
    document.querySelectorAll(".chart-mode-btn").forEach(function (btn) {
      if (btn.getAttribute("data-chart-mode") === state.chartModal.mode) {
        btn.classList.add("active");
      } else {
        btn.classList.remove("active");
      }
    });
  }

  function updateIndicatorLegend(market, ma20Val, ma50Val, rsiVal) {
    const legendEl = document.getElementById("chart-indicator-legend");
    const tags = [];
    if (state.chartModal.indicators.ma20 && typeof ma20Val === "number") {
      tags.push("<span class='ind-tag-ma20'>MA(20): " + esc(fmtPriceByMarket(market, ma20Val)) + "</span>");
    }
    if (state.chartModal.indicators.ma50 && typeof ma50Val === "number") {
      tags.push("<span class='ind-tag-ma50'>MA(50): " + esc(fmtPriceByMarket(market, ma50Val)) + "</span>");
    }
    if (state.chartModal.indicators.rsi14 && typeof rsiVal === "number") {
      tags.push("<span class='ind-tag-rsi14'>RSI(14): " + esc(fmtNumber(rsiVal, 2)) + "</span>");
    }
    if (tags.length > 0) {
      legendEl.innerHTML = tags.join("");
      legendEl.classList.remove("hidden");
    } else {
      legendEl.innerHTML = "";
      legendEl.classList.add("hidden");
    }
  }

  function renderInteractiveChart() {
    const payload = state.chartModal.currentPayload;
    const market = state.chartModal.market;
    const loadingEl = document.getElementById("chart-loading-state");
    const emptyEl = document.getElementById("chart-empty-state");
    const mainEl = document.getElementById("tv-main-chart");
    const rsiWrapEl = document.getElementById("tv-rsi-wrap");
    const rsiEl = document.getElementById("tv-rsi-chart");
    const tooltipEl = document.getElementById("chart-crosshair-tooltip");
    const legendEl = document.getElementById("chart-indicator-legend");

    destroyModalCharts();
    loadingEl.classList.add("hidden");
    tooltipEl.classList.add("hidden");
    legendEl.classList.add("hidden");

    if (!payload || !payload.available || !Array.isArray(payload.bars) || payload.bars.length === 0) {
      mainEl.classList.add("hidden");
      rsiWrapEl.classList.add("hidden");
      emptyEl.textContent = (payload && payload.message) || NO_HISTORY_TEXT;
      emptyEl.classList.remove("hidden");
      return;
    }

    if (!window.LightweightCharts || typeof window.LightweightCharts.createChart !== "function") {
      mainEl.classList.add("hidden");
      rsiWrapEl.classList.add("hidden");
      emptyEl.textContent = "Không thể khởi tạo thư viện TradingView Lightweight Charts";
      emptyEl.classList.remove("hidden");
      return;
    }

    emptyEl.classList.add("hidden");
    mainEl.classList.remove("hidden");

    const LWC = window.LightweightCharts;
    const bars = payload.bars;
    const ind = payload.indicators || {};
    const showMa20 = Boolean(state.chartModal.indicators.ma20 && Array.isArray(ind.ma20) && ind.ma20.length > 0);
    const showMa50 = Boolean(state.chartModal.indicators.ma50 && Array.isArray(ind.ma50) && ind.ma50.length > 0);
    const showRsi14 = Boolean(state.chartModal.indicators.rsi14 && Array.isArray(ind.rsi14) && ind.rsi14.length > 0);

    if (showRsi14) {
      rsiWrapEl.classList.remove("hidden");
    } else {
      rsiWrapEl.classList.add("hidden");
    }

    const chartWidth = Math.max(300, mainEl.clientWidth || 880);
    const chartHeight = mainEl.clientHeight || 370;

    const mainChart = LWC.createChart(mainEl, {
      width: chartWidth,
      height: chartHeight,
      layout: {
        background: { type: "solid", color: "#141d2f" },
        textColor: "#94a3b8",
        fontFamily: '"Segoe UI", Arial, sans-serif',
        fontSize: 11.5,
        attributionLogo: false
      },
      grid: {
        vertLines: { color: "rgba(51, 65, 85, 0.22)" },
        horzLines: { color: "rgba(51, 65, 85, 0.38)", style: LWC.LineStyle.Dashed }
      },
      crosshair: {
        mode: LWC.CrosshairMode.Normal,
        vertLine: {
          color: "rgba(148, 163, 184, 0.45)",
          width: 1,
          style: LWC.LineStyle.Dashed,
          labelBackgroundColor: "#1e293b"
        },
        horzLine: {
          color: "rgba(148, 163, 184, 0.45)",
          width: 1,
          style: LWC.LineStyle.Dashed,
          labelBackgroundColor: "#1e293b"
        }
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

    const customPriceFormat = {
      type: "custom",
      minMove: market === "US" ? 0.01 : 1,
      formatter: function (price) {
        return fmtAxisPrice(market, price);
      }
    };

    if (state.chartModal.mode === "line") {
      const isUpTrend = bars[bars.length - 1].close >= bars[0].close;
      const lineColor = isUpTrend ? "#26a69a" : "#ef5350";
      const lineSeries = mainChart.addLineSeries({
        color: lineColor,
        lineWidth: 2,
        priceLineVisible: true,
        lastValueVisible: true,
        priceLineStyle: LWC.LineStyle.Dashed,
        priceLineWidth: 1,
        priceLineColor: lineColor,
        priceFormat: customPriceFormat
      });
      lineSeries.setData(bars.map(function (b) {
        return { time: b.time, value: b.close };
      }));
    } else {
      const candleSeries = mainChart.addCandlestickSeries({
        upColor: "#26a69a",
        downColor: "#ef5350",
        borderUpColor: "#26a69a",
        borderDownColor: "#ef5350",
        wickUpColor: "#26a69a",
        wickDownColor: "#ef5350",
        priceLineVisible: true,
        lastValueVisible: true,
        priceLineStyle: LWC.LineStyle.Dashed,
        priceLineWidth: 1,
        priceFormat: customPriceFormat
      });
      candleSeries.setData(bars.map(function (b) {
        return {
          time: b.time,
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close
        };
      }));
    }

    const volumeSeries = mainChart.addHistogramSeries({
      priceFormat: { type: "volume" },
      priceScaleId: "vol_overlay",
      lastValueVisible: false,
      priceLineVisible: false
    });
    mainChart.priceScale("vol_overlay").applyOptions({
      scaleMargins: { top: 0.79, bottom: 0 }
    });
    volumeSeries.setData(bars.map(function (b) {
      return {
        time: b.time,
        value: b.volume,
        color: b.close >= b.open ? "rgba(38, 166, 154, 0.58)" : "rgba(239, 83, 80, 0.58)"
      };
    }));

    const ma20ByTime = {};
    const ma50ByTime = {};
    const rsiByTime = {};

    if (showMa20) {
      const ma20Series = mainChart.addLineSeries({
        color: "#f59e0b",
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
        priceFormat: customPriceFormat
      });
      ma20Series.setData(ind.ma20);
      ind.ma20.forEach(function (p) { ma20ByTime[p.time] = p.value; });
    }

    if (showMa50) {
      const ma50Series = mainChart.addLineSeries({
        color: "#38bdf8",
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
        priceFormat: customPriceFormat
      });
      ma50Series.setData(ind.ma50);
      ind.ma50.forEach(function (p) { ma50ByTime[p.time] = p.value; });
    }

    if (showRsi14) {
      ind.rsi14.forEach(function (p) { rsiByTime[p.time] = p.value; });
      const rsiChart = LWC.createChart(rsiEl, {
        width: chartWidth,
        height: 105,
        layout: {
          background: { type: "solid", color: "#121a2b" },
          textColor: "#94a3b8",
          fontFamily: '"Segoe UI", Arial, sans-serif',
          fontSize: 11,
          attributionLogo: false
        },
        grid: {
          vertLines: { color: "rgba(51, 65, 85, 0.2)" },
          horzLines: { color: "rgba(51, 65, 85, 0.3)", style: LWC.LineStyle.Dashed }
        },
        rightPriceScale: {
          borderColor: "#263449",
          scaleMargins: { top: 0.12, bottom: 0.12 }
        },
        timeScale: {
          borderColor: "#263449",
          visible: false
        }
      });
      state.chartModal.rsiChart = rsiChart;

      const rsiSeries = rsiChart.addLineSeries({
        color: "#c084fc",
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: true
      });
      rsiSeries.setData(ind.rsi14);
      rsiSeries.createPriceLine({
        price: 70,
        color: "rgba(239, 83, 80, 0.55)",
        lineWidth: 1,
        lineStyle: LWC.LineStyle.Dashed,
        axisLabelVisible: true,
        title: ""
      });
      rsiSeries.createPriceLine({
        price: 30,
        color: "rgba(38, 166, 154, 0.55)",
        lineWidth: 1,
        lineStyle: LWC.LineStyle.Dashed,
        axisLabelVisible: true,
        title: ""
      });
      rsiChart.timeScale().fitContent();

      let syncing = false;
      mainChart.timeScale().subscribeVisibleLogicalRangeChange(function (range) {
        if (syncing || !range || !state.chartModal.rsiChart) return;
        syncing = true;
        state.chartModal.rsiChart.timeScale().setVisibleLogicalRange(range);
        syncing = false;
      });
      rsiChart.timeScale().subscribeVisibleLogicalRangeChange(function (range) {
        if (syncing || !range || !state.chartModal.mainChart) return;
        syncing = true;
        state.chartModal.mainChart.timeScale().setVisibleLogicalRange(range);
        syncing = false;
      });
    }

    mainChart.timeScale().fitContent();

    const barByTime = {};
    bars.forEach(function (b) { barByTime[b.time] = b; });

    const lastTime = bars[bars.length - 1].time;
    updateIndicatorLegend(market, ma20ByTime[lastTime], ma50ByTime[lastTime], rsiByTime[lastTime]);

    mainChart.subscribeCrosshairMove(function (param) {
      if (!param || !param.point || !param.time || param.point.x < 0 || param.point.y < 0) {
        tooltipEl.classList.add("hidden");
        updateIndicatorLegend(market, ma20ByTime[lastTime], ma50ByTime[lastTime], rsiByTime[lastTime]);
        return;
      }
      const timeKey = normalizeLwcTime(param.time);
      const bar = barByTime[timeKey];
      if (!bar) {
        tooltipEl.classList.add("hidden");
        return;
      }

      updateIndicatorLegend(market, ma20ByTime[timeKey], ma50ByTime[timeKey], rsiByTime[timeKey]);

      let rowsHtml =
        "<div class='chart-tooltip-row'><span>Ngày:</span><strong>" + esc(fmtDateVi(bar.time)) + "</strong></div>" +
        "<div class='chart-tooltip-row'><span>Mở:</span><strong>" + esc(fmtPriceByMarket(market, bar.open)) + "</strong></div>" +
        "<div class='chart-tooltip-row'><span>Cao:</span><strong>" + esc(fmtPriceByMarket(market, bar.high)) + "</strong></div>" +
        "<div class='chart-tooltip-row'><span>Thấp:</span><strong>" + esc(fmtPriceByMarket(market, bar.low)) + "</strong></div>" +
        "<div class='chart-tooltip-row'><span>Đóng:</span><strong>" + esc(fmtPriceByMarket(market, bar.close)) + "</strong></div>" +
        "<div class='chart-tooltip-row'><span>KL:</span><strong>" + esc(fmtCompactVolume(bar.volume)) + "</strong></div>";

      if (showMa20 && typeof ma20ByTime[timeKey] === "number") {
        rowsHtml += "<div class='chart-tooltip-row'><span>MA(20):</span><strong class='ind-tag-ma20'>" + esc(fmtPriceByMarket(market, ma20ByTime[timeKey])) + "</strong></div>";
      }
      if (showMa50 && typeof ma50ByTime[timeKey] === "number") {
        rowsHtml += "<div class='chart-tooltip-row'><span>MA(50):</span><strong class='ind-tag-ma50'>" + esc(fmtPriceByMarket(market, ma50ByTime[timeKey])) + "</strong></div>";
      }
      if (showRsi14 && typeof rsiByTime[timeKey] === "number") {
        rowsHtml += "<div class='chart-tooltip-row'><span>RSI(14):</span><strong class='ind-tag-rsi14'>" + esc(fmtNumber(rsiByTime[timeKey], 2)) + "</strong></div>";
      }

      tooltipEl.innerHTML = rowsHtml;
      tooltipEl.classList.remove("hidden");

      const boxW = tooltipEl.offsetWidth || 175;
      const boxH = tooltipEl.offsetHeight || 135;
      const stageW = mainEl.clientWidth || chartWidth;
      const stageH = mainEl.clientHeight || chartHeight;

      let leftPos = param.point.x + 16;
      if (leftPos + boxW > stageW - 72) {
        leftPos = param.point.x - boxW - 16;
      }
      leftPos = Math.max(10, Math.min(stageW - boxW - 10, leftPos));

      let topPos = param.point.y + 14;
      if (topPos + boxH > stageH - 12) {
        topPos = param.point.y - boxH - 14;
      }
      topPos = Math.max(36, Math.min(stageH - boxH - 10, topPos));

      tooltipEl.style.left = leftPos + "px";
      tooltipEl.style.top = topPos + "px";
    });
  }

  async function loadAndRenderModalChart() {
    const mkt = state.chartModal.market;
    const sym = state.chartModal.symbol;
    const rk = state.chartModal.range;
    const seq = ++state.chartModal.reqSeq;

    syncToolbarButtons();
    updateModalHeaderAndFooter(mkt, sym, state.chartModal.currentPayload);

    const loadingEl = document.getElementById("chart-loading-state");
    const emptyEl = document.getElementById("chart-empty-state");
    const mainEl = document.getElementById("tv-main-chart");
    const rsiWrapEl = document.getElementById("tv-rsi-wrap");
    const tooltipEl = document.getElementById("chart-crosshair-tooltip");

    destroyModalCharts();
    tooltipEl.classList.add("hidden");
    emptyEl.classList.add("hidden");
    mainEl.classList.add("hidden");
    rsiWrapEl.classList.add("hidden");
    loadingEl.classList.remove("hidden");

    const payload = await fetchChartPayload(mkt, sym, rk);
    if (!state.chartModal.isOpen || seq !== state.chartModal.reqSeq) {
      return;
    }

    state.chartModal.currentPayload = payload;
    updateModalHeaderAndFooter(mkt, sym, payload);
    renderInteractiveChart();
  }

  function openChartModal(market, symbol) {
    state.chartModal.isOpen = true;
    state.chartModal.market = String(market || "US").toUpperCase();
    state.chartModal.symbol = String(symbol || "").toUpperCase();
    state.chartModal.range = "3m";
    state.chartModal.mode = "candlestick";
    state.chartModal.currentPayload = null;

    const overlay = document.getElementById("chart-modal-overlay");
    overlay.classList.remove("hidden");
    document.body.style.overflow = "hidden";
    loadAndRenderModalChart();
  }

  function closeChartModal() {
    if (!state.chartModal.isOpen) {
      return;
    }
    state.chartModal.isOpen = false;
    state.chartModal.reqSeq++;
    destroyModalCharts();
    document.getElementById("chart-modal-overlay").classList.add("hidden");
    document.getElementById("chart-crosshair-tooltip").classList.add("hidden");
    document.body.style.overflow = "";
  }

  function renderMarketSection(market, marketState, missingLabel) {
    const suffix = market.toLowerCase();
    const auditBar = document.getElementById("audit-bar-" + suffix);
    const warnEl = document.getElementById("warn-" + suffix);
    const blockEl = document.getElementById("block-" + suffix);
    const contentEl = document.getElementById("content-" + suffix);
    const spotEl = document.getElementById("spotlight-" + suffix);
    const tbodyEl = document.getElementById("tbody-" + suffix);

    auditBar.innerHTML = renderAuditBar(marketState);

    if (marketState.last_rejected_audit && marketState.last_rejected_audit.warning_message) {
      warnEl.classList.remove("hidden");
      warnEl.textContent = marketState.last_rejected_audit.warning_message;
    } else {
      warnEl.classList.add("hidden");
      warnEl.textContent = "";
    }

    if (!marketState.approved || !Array.isArray(marketState.rankings) || marketState.rankings.length === 0) {
      contentEl.classList.add("hidden");
      blockEl.classList.remove("hidden");
      const summary = marketState.audit_summary || {};
      const findingsHtml = Array.isArray(summary.findings) && summary.findings.length > 0
        ? "<ul>" + summary.findings.map(function (f) {
            return "<li>[" + esc(f.severity) + "] " + esc(f.code) + ": " + esc(f.message) + "</li>";
          }).join("") + "</ul>"
        : "";
      blockEl.innerHTML = (
        "<h3>Hiển thị bị chặn — Trạng thái: " + esc(marketState.status) + "</h3>" +
        "<p>" + esc(marketState.block_reason || "Chưa đạt ngưỡng kiểm toán Agent 3.") + "</p>" +
        findingsHtml
      );
      spotEl.innerHTML = "";
      tbodyEl.innerHTML = "";
      return;
    }

    blockEl.classList.add("hidden");
    contentEl.classList.remove("hidden");
    spotEl.innerHTML = renderSpotlightCards(market, marketState.rankings, missingLabel);
    tbodyEl.innerHTML = renderRankingRows(market, marketState.rankings, missingLabel);
  }

  function applyTabVisibility() {
    const secUs = document.getElementById("section-us");
    const secVn = document.getElementById("section-vn");
    if (state.activeTab === "US") {
      secUs.classList.remove("hidden");
      secVn.classList.add("hidden");
    } else if (state.activeTab === "VN") {
      secUs.classList.add("hidden");
      secVn.classList.remove("hidden");
    } else {
      secUs.classList.remove("hidden");
      secVn.classList.remove("hidden");
    }
    document.querySelectorAll(".tab-btn").forEach(function (btn) {
      if (btn.getAttribute("data-tab") === state.activeTab) {
        btn.classList.add("active");
      } else {
        btn.classList.remove("active");
      }
    });
  }

  function latestApprovedUtcFromPayload(payload) {
    if (!payload || !payload.markets) {
      return null;
    }
    const usTs = payload.markets.US && payload.markets.US.generated_at_utc;
    const vnTs = payload.markets.VN && payload.markets.VN.generated_at_utc;
    if (usTs && vnTs) {
      return usTs > vnTs ? usTs : vnTs;
    }
    return usTs || vnTs || null;
  }

  function renderDashboard(payload) {
    const badge = document.getElementById("overall-badge");
    badge.textContent = payload.overall_status;
    badge.className = "status-pill " + (
      payload.overall_status === "APPROVED"
        ? "status-approved"
        : payload.overall_status === "HALTED_MAX_ROUNDS"
          ? "status-halted"
          : "status-pending"
    );

    const dataUtc = latestApprovedUtcFromPayload(payload);
    const refreshInfo = document.getElementById("refresh-info");
    refreshInfo.textContent = "Mốc dữ liệu UTC: " + (dataUtc || "-") + " | Đồng bộ: " + (payload.server_time_utc || "-");

    const missingLabel = payload.missing_data_label || "không đủ dữ liệu";
    renderMarketSection("US", payload.markets.US, missingLabel);
    renderMarketSection("VN", payload.markets.VN, missingLabel);
    applyTabVisibility();
    hydrateSpotlightSparklines();
  }

  function setRefreshControlsLocked(locked) {
    const btn = document.getElementById("btn-refresh");
    const sel = document.getElementById("refresh-market-select");
    state.isRefreshing = locked;
    btn.disabled = locked;
    sel.disabled = locked;
    btn.textContent = locked ? "Đang làm mới live..." : "Làm mới dữ liệu";
  }

  function renderRefreshProgress(statusObj, customNotice, isErrorNotice) {
    const panel = document.getElementById("refresh-progress-panel");
    const pill = document.getElementById("refresh-state-pill");
    const stepText = document.getElementById("refresh-step-label");
    const elapsedEl = document.getElementById("refresh-elapsed");
    const lastUtcEl = document.getElementById("refresh-last-utc");
    const fillEl = document.getElementById("refresh-bar-fill");
    const stepsGrid = document.getElementById("refresh-steps-grid");
    const alertBox = document.getElementById("refresh-alert-box");

    panel.classList.remove("hidden");

    const st = (statusObj && statusObj.status) || "IDLE";
    pill.textContent = st;
    if (st === "APPROVED") {
      pill.className = "status-pill status-approved";
    } else if (st === "RUNNING") {
      pill.className = "status-pill status-running";
    } else if (st === "FAILED") {
      pill.className = "status-pill status-halted";
    } else {
      pill.className = "status-pill status-pending";
    }

    stepText.textContent = (statusObj && statusObj.step_label) || "Sẵn sàng làm mới dữ liệu";
    const elapsedVal = statusObj && typeof statusObj.elapsed_seconds === "number"
      ? statusObj.elapsed_seconds.toFixed(1)
      : "0.0";
    elapsedEl.textContent = "Đã chạy: " + elapsedVal + "s";

    const fallbackUtc = latestApprovedUtcFromPayload(state.latestPayload);
    const lastUtc = (statusObj && statusObj.last_updated_utc) || fallbackUtc || "-";
    lastUtcEl.textContent = "Mốc UTC mới nhất: " + lastUtc;

    const pct = Math.max(0, Math.min(100, Number((statusObj && statusObj.progress_pct) || 0)));
    fillEl.style.width = pct + "%";

    const steps = (statusObj && Array.isArray(statusObj.steps) && statusObj.steps.length > 0)
      ? statusObj.steps
      : DEFAULT_STEPS;
    stepsGrid.innerHTML = steps.map(function (s) {
      const cls = s.state === "running"
        ? "step-running"
        : s.state === "done"
          ? "step-done"
          : s.state === "failed"
            ? "step-failed"
            : "";
      const stateText = s.state === "running"
        ? "Đang chạy"
        : s.state === "done"
          ? "Hoàn tất"
          : s.state === "failed"
            ? "Lỗi"
            : "Chờ";
      return (
        "<div class='step-card " + cls + "'>" +
          "<span><strong>" + esc(s.label) + "</strong></span>" +
          "<span style='display:flex;align-items:center;gap:6px;'><small>" + esc(stateText) + "</small><span class='step-dot'></span></span>" +
        "</div>"
      );
    }).join("");

    const errMsg = customNotice || (statusObj && statusObj.error_reason);
    if (errMsg) {
      alertBox.classList.remove("hidden");
      const errTime = (statusObj && statusObj.error_at_utc) ? " (Mốc lỗi UTC: " + statusObj.error_at_utc + ")" : "";
      alertBox.textContent = errMsg + errTime;
      if (isErrorNotice || st === "FAILED") {
        alertBox.classList.add("alert-error");
      } else {
        alertBox.classList.remove("alert-error");
      }
    } else {
      alertBox.classList.add("hidden");
      alertBox.textContent = "";
      alertBox.classList.remove("alert-error");
    }
  }

  async function detectBackendAvailable() {
    if (window.location.protocol === "file:") {
      state.backendAvailable = false;
      return false;
    }
    try {
      const resp = await fetch("./api/health?t=" + Date.now(), { cache: "no-store" });
      if (!resp.ok) {
        state.backendAvailable = false;
        return false;
      }
      const data = await resp.json();
      const ok = Boolean(data && data.status === "ok");
      state.backendAvailable = ok;
      const link3d = document.getElementById("link-office-3d");
      if (ok && link3d) {
        link3d.classList.remove("hidden");
      }
      return ok;
    } catch (_) {
      state.backendAvailable = false;
      return false;
    }
  }

  async function fetchRankings(forceRender) {
    const stamp = Date.now();
    const candidates = [
      "./api/rankings?t=" + stamp,
      "./data/rankings.json?t=" + stamp,
      "./rankings.json?t=" + stamp
    ];
    let lastErr = null;
    for (let i = 0; i < candidates.length; i++) {
      if (window.location.protocol === "file:" && i === 0) {
        continue;
      }
      try {
        const resp = await fetch(candidates[i], { cache: "no-store" });
        if (!resp.ok) {
          lastErr = new Error("HTTP " + resp.status);
          continue;
        }
        const payload = await resp.json();
        if (!payload || !payload.markets) {
          continue;
        }
        const sig = JSON.stringify({
          s: payload.overall_status,
          us: [
            payload.markets.US.status,
            payload.markets.US.approved_file,
            payload.markets.US.generated_at_utc,
            payload.markets.US.audit_score,
            payload.markets.US.last_rejected_audit && payload.markets.US.last_rejected_audit.file_name
          ],
          vn: [
            payload.markets.VN.status,
            payload.markets.VN.approved_file,
            payload.markets.VN.generated_at_utc,
            payload.markets.VN.audit_score,
            payload.markets.VN.last_rejected_audit && payload.markets.VN.last_rejected_audit.file_name
          ]
        });
        state.latestPayload = payload;
        if (forceRender || sig !== state.lastSignature) {
          state.lastSignature = sig;
          renderDashboard(payload);
        } else {
          const dataUtc = latestApprovedUtcFromPayload(payload);
          document.getElementById("refresh-info").textContent =
            "Mốc dữ liệu UTC: " + (dataUtc || "-") + " | Đồng bộ: " + (payload.server_time_utc || "-");
        }
        return true;
      } catch (err) {
        lastErr = err;
      }
    }
    if (window.STATIC_RANKINGS_DATA && window.STATIC_RANKINGS_DATA.markets) {
      state.latestPayload = window.STATIC_RANKINGS_DATA;
      renderDashboard(window.STATIC_RANKINGS_DATA);
      return true;
    }
    document.getElementById("refresh-info").textContent = "Lỗi tải dữ liệu JSON: " + String(lastErr || "Không tìm thấy nguồn");
    return false;
  }

  function fmtCountdownDuration(totalSec) {
    const sec = Math.max(0, Math.floor(Number(totalSec) || 0));
    if (sec < 3600) {
      const mm = String(Math.floor(sec / 60)).padStart(2, "0");
      const ss = String(sec % 60).padStart(2, "0");
      return mm + ":" + ss;
    }
    const days = Math.floor(sec / 86400);
    const hours = Math.floor((sec % 86400) / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    if (days > 0) {
      return days + "ng " + String(hours).padStart(2, "0") + "g " + String(mins).padStart(2, "0") + "p";
    }
    return hours + "g " + String(mins).padStart(2, "0") + "p";
  }

  function fmtIctTimestampShort(isoWithTz) {
    if (!isoWithTz || typeof isoWithTz !== "string") {
      return "-";
    }
    const m = isoWithTz.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
    if (!m) {
      return isoWithTz;
    }
    return m[3] + "/" + m[2] + "/" + m[1] + " " + m[4] + ":" + m[5] + " ICT";
  }

  function formatMarketReasonShort(mObj, marketCode) {
    if (!mObj) {
      return "-";
    }
    const r = mObj.reason;
    let label = "Ngoài giờ khớp lệnh";
    if (r === "IN_SESSION") {
      label = mObj.early_close_note ? "Đang khớp lệnh (đóng sớm)" : "Đang khớp lệnh";
    } else if (r === "LUNCH_BREAK") {
      label = "Nghỉ trưa (11:30–13:00)";
    } else if (r === "WEEKEND") {
      label = "Nghỉ cuối tuần";
    } else if (r === "HOLIDAY") {
      label = mObj.holiday_name ? ("Nghỉ lễ: " + mObj.holiday_name) : "Nghỉ lễ chính thức";
    }
    if (marketCode === "US" && mObj.tz_abbr) {
      label += " · " + mObj.tz_abbr;
    }
    return label;
  }

  function buildManualDualOpenText(sess, deltaSec) {
    const entries = [];
    const seen = {};
    ["VN", "US"].forEach(function (code) {
      const mInfo = sess.markets && sess.markets[code];
      if (mInfo && mInfo.next_session_open_ict) {
        const remSec = typeof mInfo.seconds_until_open === "number"
          ? Math.max(0, mInfo.seconds_until_open - deltaSec)
          : null;
        seen[code] = true;
        entries.push({
          code: code,
          ictText: fmtIctTimestampShort(mInfo.next_session_open_ict),
          remSec: remSec,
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
        ictText: fmtIctTimestampShort(sess.next_open_ict),
        remSec: fbRem,
        sortKey: fbRem !== null ? fbRem : Number.MAX_SAFE_INTEGER
      });
    }

    entries.sort(function (a, b) {
      return a.sortKey - b.sortKey;
    });

    if (entries.length > 0) {
      const parts = entries.map(function (item) {
        return item.code + " " + item.ictText +
          (item.remSec !== null ? " (còn " + fmtCountdownDuration(item.remSec) + ")" : "");
      });
      return "Chế độ MANUAL · Mở phiên: " + parts.join(" | ");
    }

    if (sess.next_open_ict) {
      const nxtMkt = sess.next_open_market || "-";
      const nxtIct = fmtIctTimestampShort(sess.next_open_ict);
      const remOpen = typeof sess.seconds_until_next_open === "number"
        ? Math.max(0, sess.seconds_until_next_open - deltaSec)
        : null;
      return "Chế độ MANUAL · Mở phiên: " + nxtMkt + " " + nxtIct +
        (remOpen !== null ? " (còn " + fmtCountdownDuration(remOpen) + ")" : "");
    }

    return "Chế độ MANUAL · Ngoài khung giờ khớp lệnh chính thức";
  }

  function renderMarketSessionBar() {
    const pillUs = document.getElementById("session-badge-us");
    const modeUs = document.getElementById("session-mode-us");
    const reasonUs = document.getElementById("session-reason-us");
    const pillVn = document.getElementById("session-badge-vn");
    const modeVn = document.getElementById("session-mode-vn");
    const reasonVn = document.getElementById("session-reason-vn");
    const countdownEl = document.getElementById("session-countdown-box");
    const toggleBtn = document.getElementById("btn-toggle-auto");

    if (!pillUs || !pillVn || !countdownEl) {
      return;
    }

    if (state.backendAvailable === false) {
      pillUs.className = "session-market-pill mode-manual";
      modeUs.textContent = "MANUAL";
      reasonUs.textContent = "Chế độ tĩnh";
      pillVn.className = "session-market-pill mode-manual";
      modeVn.textContent = "MANUAL";
      reasonVn.textContent = "Chế độ tĩnh";
      countdownEl.textContent = "Chế độ web tĩnh (STATIC_MODE) · Cần chạy dashboard_server.py để bật làm mới tự động (AUTO)";
      if (toggleBtn) {
        toggleBtn.classList.add("hidden");
      }
      return;
    }

    const sess = state.marketSession;
    if (!sess || !sess.markets) {
      return;
    }

    const deltaSec = Math.max(0, Math.floor((Date.now() - state.marketSessionFetchedMs) / 1000));
    const isPaused = Boolean(sess.paused);

    [
      { code: "US", pill: pillUs, modeEl: modeUs, reasonEl: reasonUs },
      { code: "VN", pill: pillVn, modeEl: modeVn, reasonEl: reasonVn }
    ].forEach(function (spec) {
      const mInfo = sess.markets[spec.code] || {};
      const isAuto = mInfo.mode === "AUTO";
      if (isAuto && isPaused) {
        spec.pill.className = "session-market-pill mode-paused";
        spec.modeEl.textContent = "AUTO · TẠM DỪNG";
      } else if (isAuto) {
        spec.pill.className = "session-market-pill mode-auto";
        spec.modeEl.textContent = "AUTO";
      } else {
        spec.pill.className = "session-market-pill mode-manual";
        spec.modeEl.textContent = "MANUAL";
      }
      spec.reasonEl.textContent = formatMarketReasonShort(mInfo, spec.code);
    });

    if (toggleBtn) {
      toggleBtn.classList.remove("hidden");
      toggleBtn.disabled = Boolean(state.autoToggleBusy);
      toggleBtn.textContent = isPaused ? "Bật AUTO" : "Tạm dừng AUTO";
      if (isPaused) {
        toggleBtn.classList.add("is-paused");
      } else {
        toggleBtn.classList.remove("is-paused");
      }
    }

    if (sess.mode === "AUTO") {
      const actMkt = sess.active_market || "US";
      if (sess.refresh_running || state.isRefreshing) {
        const trigLabel = sess.refresh_trigger_source === "AUTO" ? "AUTO" : "Thủ công";
        countdownEl.textContent = "Đang chạy luồng 4 Agent (" + trigLabel + " · " + (sess.refresh_market || actMkt) + ")...";
      } else if (isPaused) {
        const closeIct = sess.markets[actMkt] && sess.markets[actMkt].current_session_close_ict;
        countdownEl.textContent =
          "AUTO đang tạm dừng · Phiên " + actMkt + " đang mở" +
          (closeIct ? " (đóng phiên: " + fmtIctTimestampShort(closeIct) + ")" : "");
      } else {
        const rem = typeof sess.seconds_until_next_refresh === "number"
          ? Math.max(0, sess.seconds_until_next_refresh - deltaSec)
          : null;
        const backoffNote = sess.consecutive_failures > 0
          ? " · Backoff lỗi #" + sess.consecutive_failures + " (" + Math.round((sess.backoff_seconds || 300) / 60) + "p)"
          : "";
        countdownEl.textContent =
          "Tự động làm mới kế tiếp (" + actMkt + "): " +
          (rem !== null ? fmtCountdownDuration(rem) : "--:--") + backoffNote;
      }
    } else {
      countdownEl.textContent = buildManualDualOpenText(sess, deltaSec);
    }
  }

  async function pollMarketSessionOnce() {
    if (state.backendAvailable === false || window.location.protocol === "file:") {
      renderMarketSessionBar();
      return null;
    }
    try {
      const resp = await fetch("./api/market-session?t=" + Date.now(), { cache: "no-store" });
      if (!resp.ok) {
        return null;
      }
      const sess = await resp.json();
      state.marketSession = sess;
      state.marketSessionFetchedMs = Date.now();
      renderMarketSessionBar();

      if ((sess.refresh_running || sess.refresh_status === "RUNNING") && state.refreshPollingTimer === null) {
        await pollRefreshStatusOnce();
        startRefreshPolling();
      } else if (!sess.refresh_running && sess.last_updated_utc) {
        if (state.lastKnownUpdatedUtc && sess.last_updated_utc !== state.lastKnownUpdatedUtc) {
          state.lastKnownUpdatedUtc = sess.last_updated_utc;
          state.chartResponseCache = {};
          state.sparklineBars = {};
          await fetchRankings(true);
          await pollRefreshStatusOnce();
        } else if (!state.lastKnownUpdatedUtc) {
          state.lastKnownUpdatedUtc = sess.last_updated_utc;
        }
      }
      return sess;
    } catch (_) {
      return null;
    }
  }

  async function handleToggleAutoClick() {
    if (state.autoToggleBusy || state.backendAvailable === false) {
      return;
    }
    const nextPaused = !(state.marketSession && state.marketSession.paused);
    state.autoToggleBusy = true;
    renderMarketSessionBar();
    try {
      const resp = await fetch("./api/auto-refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paused: nextPaused }),
        cache: "no-store"
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data && data.market_session) {
          state.marketSession = data.market_session;
          state.marketSessionFetchedMs = Date.now();
        } else {
          await pollMarketSessionOnce();
        }
      }
    } catch (_) {
    } finally {
      state.autoToggleBusy = false;
      renderMarketSessionBar();
    }
  }

  function stopRefreshPolling() {
    if (state.refreshPollingTimer !== null) {
      window.clearInterval(state.refreshPollingTimer);
      state.refreshPollingTimer = null;
    }
  }

  async function pollRefreshStatusOnce() {
    try {
      const resp = await fetch("./api/refresh-status?t=" + Date.now(), { cache: "no-store" });
      if (!resp.ok) {
        return null;
      }
      const st = await resp.json();
      if (st.status === "RUNNING" || st.locked) {
        setRefreshControlsLocked(true);
        renderRefreshProgress(st, null, false);
        return st;
      }
      if (st.status === "APPROVED") {
        stopRefreshPolling();
        setRefreshControlsLocked(false);
        state.lastKnownUpdatedUtc = st.last_updated_utc || state.lastKnownUpdatedUtc;
        state.chartResponseCache = {};
        state.sparklineBars = {};
        await fetchRankings(true);
        renderRefreshProgress(st, null, false);
        pollMarketSessionOnce();
        return st;
      }
      if (st.status === "FAILED") {
        stopRefreshPolling();
        setRefreshControlsLocked(false);
        await fetchRankings(true);
        renderRefreshProgress(st, null, true);
        pollMarketSessionOnce();
        return st;
      }
      stopRefreshPolling();
      setRefreshControlsLocked(false);
      return st;
    } catch (_) {
      return null;
    }
  }

  function startRefreshPolling() {
    stopRefreshPolling();
    state.refreshPollingTimer = window.setInterval(function () {
      pollRefreshStatusOnce();
    }, 2500);
  }

  async function handleRefreshClick() {
    if (state.isRefreshing) {
      return;
    }
    setRefreshControlsLocked(true);

    const hasBackend = await detectBackendAvailable();
    if (!hasBackend) {
      await fetchRankings(true);
      setRefreshControlsLocked(false);
      renderRefreshProgress(
        {
          status: "STATIC_MODE",
          step_label: "Chế độ web tĩnh — Đã tải lại tệp JSON hiện có",
          elapsed_seconds: 0,
          progress_pct: 100,
          last_updated_utc: latestApprovedUtcFromPayload(state.latestPayload),
          steps: DEFAULT_STEPS
        },
        "Đang mở ở chế độ web tĩnh (không có backend Python): Hệ thống đã nạp lại dữ liệu JSON hiện có. Chức năng kích hoạt 4 Agent kéo dữ liệu live mới nhất từ nguồn chính thống cần chạy qua server cục bộ (dashboard_server.py).",
        false
      );
      return;
    }

    const marketSel = document.getElementById("refresh-market-select");
    const chosenMarket = (marketSel && marketSel.value) ? marketSel.value : "ALL";

    try {
      const preResp = await fetch("./api/refresh-status?t=" + Date.now(), { cache: "no-store" });
      if (preResp.ok) {
        const preStatus = await preResp.json();
        if (preStatus && (preStatus.status === "RUNNING" || preStatus.locked)) {
          state.activeRunId = preStatus.run_id || null;
          renderRefreshProgress(preStatus, null, false);
          startRefreshPolling();
          return;
        }
      }
    } catch (_) {
    }

    renderRefreshProgress(
      {
        status: "RUNNING",
        step_label: "Đang gửi yêu cầu kích hoạt luồng 4 Agent (" + chosenMarket + ")...",
        elapsed_seconds: 0,
        progress_pct: 5,
        last_updated_utc: latestApprovedUtcFromPayload(state.latestPayload),
        steps: [
          { agent: "agent1", label: "Agent 1 thu thập", state: "running" },
          { agent: "agent2", label: "Agent 2 xếp hạng", state: "pending" },
          { agent: "agent3", label: "Agent 3 kiểm toán", state: "pending" },
          { agent: "agent4", label: "Agent 4 cập nhật", state: "pending" }
        ]
      },
      null,
      false
    );

    try {
      const resp = await fetch("./api/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ market: chosenMarket }),
        cache: "no-store"
      });

      if (resp.status === 404 || resp.status === 405 || resp.status === 501) {
        state.backendAvailable = false;
        await fetchRankings(true);
        setRefreshControlsLocked(false);
        renderRefreshProgress(
          {
            status: "STATIC_MODE",
            step_label: "Chế độ web tĩnh — Đã tải lại tệp JSON hiện có",
            elapsed_seconds: 0,
            progress_pct: 100,
            last_updated_utc: latestApprovedUtcFromPayload(state.latestPayload),
            steps: DEFAULT_STEPS
          },
          "Máy chủ hiện tại là máy chủ tệp tĩnh không hỗ trợ API Python: Đã tải lại tệp JSON hiện có. Để kéo dữ liệu live mới nhất qua 4 Agent, vui lòng chạy server cục bộ dashboard_server.py.",
          false
        );
        return;
      }

      const data = await resp.json();
      if (resp.status === 202 || (resp.status === 409 && data && data.already_running)) {
        const stObj = data.refresh_status || null;
        if (stObj) {
          state.activeRunId = stObj.run_id || null;
          renderRefreshProgress(stObj, null, false);
        }
        startRefreshPolling();
        return;
      }

      setRefreshControlsLocked(false);
      renderRefreshProgress(
        {
          status: "FAILED",
          step_label: "Không thể khởi tạo tiến trình làm mới",
          elapsed_seconds: 0,
          progress_pct: 0,
          last_updated_utc: latestApprovedUtcFromPayload(state.latestPayload),
          steps: DEFAULT_STEPS
        },
        "Yêu cầu làm mới trả về mã HTTP " + resp.status + ": " + esc((data && (data.message || data.error)) || "Lỗi không xác định"),
        true
      );
    } catch (err) {
      await fetchRankings(true);
      setRefreshControlsLocked(false);
      renderRefreshProgress(
        {
          status: "STATIC_MODE",
          step_label: "Không kết nối được backend Python — Đã tải lại dữ liệu hiện có",
          elapsed_seconds: 0,
          progress_pct: 100,
          last_updated_utc: latestApprovedUtcFromPayload(state.latestPayload),
          steps: DEFAULT_STEPS
        },
        "Không kết nối được API server cục bộ (" + String(err) + "). Chức năng kéo dữ liệu live cần chạy qua server cục bộ dashboard_server.py.",
        false
      );
    }
  }

  document.addEventListener("click", function (ev) {
    const openChartBtn = ev.target.closest("[data-open-chart-symbol]");
    if (openChartBtn) {
      const mkt = openChartBtn.getAttribute("data-open-chart-market") || "US";
      const sym = openChartBtn.getAttribute("data-open-chart-symbol") || "";
      if (sym) {
        openChartModal(mkt, sym);
      }
      return;
    }

    const rangeBtn = ev.target.closest("[data-chart-range]");
    if (rangeBtn) {
      const nextRange = rangeBtn.getAttribute("data-chart-range") || "3m";
      if (state.chartModal.isOpen && state.chartModal.range !== nextRange) {
        state.chartModal.range = nextRange;
        loadAndRenderModalChart();
      }
      return;
    }

    const modeBtn = ev.target.closest("[data-chart-mode]");
    if (modeBtn) {
      const nextMode = modeBtn.getAttribute("data-chart-mode") || "candlestick";
      if (state.chartModal.isOpen && state.chartModal.mode !== nextMode) {
        state.chartModal.mode = nextMode;
        syncToolbarButtons();
        renderInteractiveChart();
      }
      return;
    }

    const indBtn = ev.target.closest("[data-indicator]");
    if (indBtn) {
      if (indBtn.disabled) {
        return;
      }
      const indKey = indBtn.getAttribute("data-indicator");
      if (state.chartModal.isOpen && indKey && Object.prototype.hasOwnProperty.call(state.chartModal.indicators, indKey)) {
        state.chartModal.indicators[indKey] = !state.chartModal.indicators[indKey];
        updateModalHeaderAndFooter(
          state.chartModal.market,
          state.chartModal.symbol,
          state.chartModal.currentPayload
        );
        renderInteractiveChart();
      }
      return;
    }

    if (
      ev.target.id === "chart-modal-overlay" ||
      ev.target.closest("#chart-modal-close-x") ||
      ev.target.closest("#chart-modal-close-btn")
    ) {
      closeChartModal();
      return;
    }

    const tabBtn = ev.target.closest(".tab-btn");
    if (tabBtn) {
      state.activeTab = tabBtn.getAttribute("data-tab") || "ALL";
      applyTabVisibility();
      return;
    }

    const toggleBtn = ev.target.closest("[data-toggle-key]");
    if (toggleBtn) {
      const key = toggleBtn.getAttribute("data-toggle-key");
      const scrollTargetId = toggleBtn.getAttribute("data-scroll-target");
      if (scrollTargetId) {
        state.expandedKeys[key] = true;
      } else {
        state.expandedKeys[key] = !state.expandedKeys[key];
      }
      if (state.latestPayload) {
        renderDashboard(state.latestPayload);
      }
      if (scrollTargetId) {
        const el = document.getElementById(scrollTargetId);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }
    }
  });

  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape" && state.chartModal.isOpen) {
      closeChartModal();
    }
  });

  window.addEventListener("resize", function () {
    if (!state.chartModal.isOpen) {
      return;
    }
    const mainEl = document.getElementById("tv-main-chart");
    if (mainEl && state.chartModal.mainChart) {
      const w = Math.max(300, mainEl.clientWidth || 880);
      state.chartModal.mainChart.applyOptions({ width: w });
      if (state.chartModal.rsiChart) {
        state.chartModal.rsiChart.applyOptions({ width: w });
      }
    }
  });

  document.getElementById("btn-refresh").addEventListener("click", function () {
    handleRefreshClick();
  });

  const autoBtnEl = document.getElementById("btn-toggle-auto");
  if (autoBtnEl) {
    autoBtnEl.addEventListener("click", function () {
      handleToggleAutoClick();
    });
  }

  async function bootstrap() {
    const ok = await detectBackendAvailable();
    await fetchRankings(true);
    state.lastKnownUpdatedUtc = latestApprovedUtcFromPayload(state.latestPayload);
    if (ok) {
      await pollMarketSessionOnce();
      const st = await pollRefreshStatusOnce();
      if (st && (st.status === "RUNNING" || st.locked)) {
        startRefreshPolling();
      }
      state.sessionPollingTimer = window.setInterval(function () {
        if (state.backendAvailable !== false) {
          pollMarketSessionOnce();
        }
      }, 3000);
      state.countdownTickerTimer = window.setInterval(function () {
        if (state.backendAvailable !== false && state.marketSession) {
          renderMarketSessionBar();
        }
      }, 1000);
    } else {
      renderMarketSessionBar();
    }
    window.setInterval(function () {
      if (state.backendAvailable !== false) {
        fetchRankings(false);
      }
    }, 10000);
  }

  bootstrap();
})();
