import { computeMetrics as computePortfolioMetrics } from './pnl.js';
import { escapeHtml, validatePortfolioData } from './validation.js';

const STORAGE_KEY = 'vantage_en_v1';

const MONTHS = [
    'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
    'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'
];

const VIEW_META = {
    overview: { title: 'Overview', sub: 'Portfolio performance, equity curve & exposure' },
    positions: { title: 'Positions', sub: 'Active holdings, mark-to-market & entry theses' },
    trades: { title: 'Trades', sub: 'Closed trade ledger & post-trade review journal' },
    calendar: { title: 'P&L Calendar', sub: 'Daily realized performance & weekly breakdown' },
    capital: { title: 'Capital & Data', sub: 'Cash flow ledger, JSON portability & state controls' }
};

const EMPTY_STATE = {
    currency: 'USD',
    positions: [],
    trades: [],
    deposits: []
};

let state = loadState();
let activeView = 'overview';
let chartMode = 'pnl';
let tradeOutcomeFilter = 'ALL';
let expandedTradeId = null;
let calDate = new Date();
let selectedDateStr = toISODate(new Date());
let confirmCallback = null;

// ====================================================================
// STORAGE & FORMATTERS
// ====================================================================
function loadState() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
            return validatePortfolioData(JSON.parse(raw));
        }
    } catch (err) {
        console.error('Failed to load state:', err);
    }
    return JSON.parse(JSON.stringify(EMPTY_STATE));
}

function saveState() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
        showToast('Storage error: unable to save locally.');
    }
}

function toISODate(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

const esc = escapeHtml;

function fmtMoney(val, showSign = false) {
    const num = Number(val) || 0;
    const abs = Math.abs(num);
    const str = abs.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
    const sign = num < 0 ? '-' : (showSign && num > 0 ? '+' : '');
    switch (state.currency) {
        case 'EUR': return `${sign}€${str}`;
        case 'GBP': return `${sign}£${str}`;
        case 'PLN': return `${sign}${str} zł`;
        default: return `${sign}$${str}`;
    }
}

function fmtCompact(val) {
    const num = Number(val) || 0;
    const abs = Math.abs(num);
    const sign = num < 0 ? '-' : (num > 0 ? '+' : '');
    const str = abs >= 10000
        ? (abs / 1000).toFixed(1) + 'k'
        : abs.toLocaleString('en-US', { maximumFractionDigits: 0 });
    switch (state.currency) {
        case 'EUR': return `${sign}€${str}`;
        case 'GBP': return `${sign}£${str}`;
        case 'PLN': return `${sign}${str} zł`;
        default: return `${sign}$${str}`;
    }
}

function fmtPct(val, showSign = true) {
    const num = Number(val) || 0;
    const sign = showSign && num > 0 ? '+' : '';
    return `${sign}${num.toFixed(2)}%`;
}

function showToast(msg) {
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => {
        el.style.opacity = '0';
        el.style.transition = 'opacity 0.2s';
        setTimeout(() => el.remove(), 200);
    }, 2600);
}

// ====================================================================
// FINANCIAL CALCULATIONS
// ====================================================================
function computeMetrics() {
    return computePortfolioMetrics(state);
}

// ====================================================================
// NAVIGATION & SIDEBAR
// ====================================================================
function switchView(view) {
    activeView = view;
    Object.keys(VIEW_META).forEach(v => {
        document.getElementById(`view-${v}`).classList.toggle('hidden', v !== view);
    });
    document.querySelectorAll('.nav-item').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.view === view);
    });
    document.getElementById('header-title').textContent = VIEW_META[view].title;
    document.getElementById('header-subtitle').textContent = VIEW_META[view].sub;
    toggleMobileSidebar(false);
    renderAll();
}

function toggleMobileSidebar(open) {
    document.getElementById('sidebar').classList.toggle('open', open);
    document.getElementById('sidebar-overlay').classList.toggle('open', open);
}

function setCurrency(curr) {
    state.currency = curr;
    saveState();
    renderAll();
}

function setChartMode(mode) {
    chartMode = mode;
    document.querySelectorAll('[data-chart]').forEach(b => {
        b.classList.toggle('active', b.dataset.chart === mode);
    });
    renderMainChart();
}

function setTradeOutcomeFilter(val) {
    tradeOutcomeFilter = val;
    document.querySelectorAll('[data-outcome]').forEach(b => {
        b.classList.toggle('active', b.dataset.outcome === val);
    });
    renderTrades();
}

// ====================================================================
// MASTER RENDER
// ====================================================================
function renderAll() {
    document.querySelectorAll('.currency-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.curr === state.currency);
    });
    document.getElementById('badge-positions').textContent = state.positions.length;
    document.getElementById('badge-trades').textContent = state.trades.length;

    renderOverview();
    renderPositions();
    renderTrades();
    renderCalendar();
    renderCapital();
}

// ====================================================================
// VIEW 1: OVERVIEW
// ====================================================================
function renderOverview() {
    const m = computeMetrics();

    document.getElementById('kpi-equity').textContent = fmtMoney(m.netEquity);
    document.getElementById('kpi-equity-sub').textContent = `Open Value: ${fmtMoney(m.openValue)}`;

    document.getElementById('kpi-deposited').textContent = fmtMoney(m.netDeposited);
    document.getElementById('kpi-deposited-sub').textContent = `${state.deposits.length} cash flow${state.deposits.length === 1 ? '' : 's'}`;

    const realEl = document.getElementById('kpi-realized');
    realEl.textContent = fmtMoney(m.realizedPnL, true);
    realEl.className = `kpi-val ${m.realizedPnL > 0 ? 'pos' : m.realizedPnL < 0 ? 'neg' : ''}`;

    const roiEl = document.getElementById('kpi-roi');
    roiEl.textContent = `${fmtPct(m.roi)} ROI`;
    roiEl.className = m.roi > 0 ? 'pos' : m.roi < 0 ? 'neg' : '';

    document.getElementById('kpi-unrealized').textContent = `Unrealized: ${fmtMoney(m.unrealizedPnL, true)}`;

    document.getElementById('kpi-cash').textContent = fmtMoney(m.availableCash);
    document.getElementById('kpi-cash-pct').textContent = `${m.cashPct.toFixed(1)}% of Net Equity`;

    document.getElementById('perf-winrate').textContent = `${m.winRate.toFixed(1)}%`;
    document.getElementById('perf-pf').textContent = m.profitFactor;
    document.getElementById('perf-avgwin').textContent = fmtMoney(m.avgWin, m.avgWin > 0);
    document.getElementById('perf-avgloss').textContent = fmtMoney(m.avgLoss);
    document.getElementById('perf-exposure').textContent = `${m.openExposure.toFixed(1)}%`;

    renderMainChart();
    renderOverviewCompactLists();
}

function renderMainChart() {
    const container = document.getElementById('main-chart-container');
    const headerVal = document.getElementById('chart-header-val');

    // Build time series
    const series = [];
    if (chartMode === 'pnl') {
        if (state.trades.length === 0) {
            headerVal.textContent = fmtMoney(0);
            headerVal.className = 'mono muted';
            container.innerHTML = `
                <div class="empty-state" style="padding-top: 64px;">
                    <div class="empty-title">No closed trades logged yet</div>
                    <div class="empty-desc">Log your first closed trade or load demo data to visualize your cumulative realized P&amp;L.</div>
                    <div style="display:flex; gap:8px; margin-top:4px;">
                        <button class="btn btn-secondary btn-sm" data-action="open-trade-modal">+ Log Trade</button>
                        <button class="btn btn-ghost btn-sm" data-action="load-demo-short">Load Demo Data</button>
                    </div>
                </div>`;
            return;
        }
        const byDate = new Map();
        [...state.trades].sort((a, b) => a.closeDate.localeCompare(b.closeDate)).forEach(t => {
            const pnl = Number(t.exitAmount) - Number(t.entryAmount);
            byDate.set(t.closeDate, (byDate.get(t.closeDate) || 0) + pnl);
        });
        let cum = 0;
        series.push({ date: 'Start', value: 0 });
        byDate.forEach((pnl, date) => {
            cum += pnl;
            series.push({ date, value: cum });
        });
    } else {
        // Equity Curve: combine deposits/withdrawals + realized trade P&L chronologically
        const events = [];
        state.deposits.forEach(d => {
            events.push({ date: d.date, delta: d.type === 'withdrawal' ? -Number(d.amount) : Number(d.amount) });
        });
        state.trades.forEach(t => {
            events.push({ date: t.closeDate, delta: Number(t.exitAmount) - Number(t.entryAmount) });
        });
        if (events.length === 0) {
            headerVal.textContent = fmtMoney(0);
            headerVal.className = 'mono muted';
            container.innerHTML = `
                <div class="empty-state" style="padding-top: 64px;">
                    <div class="empty-title">No equity history available</div>
                    <div class="empty-desc">Add a capital deposit or log trades to track your account equity curve over time.</div>
                    <button class="btn btn-secondary btn-sm" data-action="open-capital-modal">+ Add Cash Flow</button>
                </div>`;
            return;
        }
        const byDate = new Map();
        events.sort((a, b) => a.date.localeCompare(b.date)).forEach(e => {
            byDate.set(e.date, (byDate.get(e.date) || 0) + e.delta);
        });
        let eq = 0;
        series.push({ date: 'Start', value: 0 });
        byDate.forEach((delta, date) => {
            eq += delta;
            series.push({ date, value: eq });
        });
    }

    const lastVal = series[series.length - 1].value;
    headerVal.textContent = fmtMoney(lastVal, chartMode === 'pnl');
    headerVal.className = `mono ${chartMode === 'pnl' ? (lastVal > 0 ? 'pos' : lastVal < 0 ? 'neg' : '') : ''}`;

    const W = 900, H = 240;
    const padL = 64, padR = 16, padT = 18, padB = 28;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const vals = series.map(p => p.value);
    let minV = Math.min(0, ...vals);
    let maxV = Math.max(0, ...vals);
    if (minV === maxV) { minV -= 100; maxV += 100; }
    const padRange = (maxV - minV) * 0.08;
    minV -= padRange;
    maxV += padRange;
    const range = maxV - minV;

    const getX = i => padL + (i / Math.max(1, series.length - 1)) * plotW;
    const getY = v => padT + ((maxV - v) / range) * plotH;

    const lineColor = chartMode === 'pnl' ? (lastVal >= 0 ? '#10b981' : '#ef4444') : '#f4f4f6';
    const areaColor = chartMode === 'pnl'
        ? (lastVal >= 0 ? 'rgba(16, 185, 129, 0.08)' : 'rgba(239, 68, 68, 0.08)')
        : 'rgba(244, 244, 246, 0.05)';

    const lineD = series.map((p, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(p.value).toFixed(1)}`).join(' ');
    const zeroY = getY(0);
    const baseY = Math.min(H - padB, Math.max(padT, zeroY));
    const areaD = `${lineD} L ${getX(series.length - 1).toFixed(1)} ${baseY.toFixed(1)} L ${getX(0).toFixed(1)} ${baseY.toFixed(1)} Z`;

    // Y-axis ticks (4 levels)
    const yTicks = [maxV, maxV - range * 0.33, maxV - range * 0.66, minV];
    const yGridHtml = yTicks.map(v => {
        const y = getY(v).toFixed(1);
        return `
            <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#18181f" stroke-width="1"/>
            <text x="${padL - 8}" y="${Number(y) + 3}" fill="#5b5b66" font-size="10" font-family="JetBrains Mono" text-anchor="end">${fmtCompact(v)}</text>
        `;
    }).join('');

    const zeroLineHtml = (0 >= minV && 0 <= maxV)
        ? `<line x1="${padL}" y1="${zeroY.toFixed(1)}" x2="${W - padR}" y2="${zeroY.toFixed(1)}" stroke="#32323c" stroke-dasharray="3,3" stroke-width="1"/>`
        : '';

    // X-axis labels (up to 5 evenly spaced)
    const xIndices = new Set([0, series.length - 1]);
    if (series.length > 4) {
        xIndices.add(Math.floor(series.length * 0.33));
        xIndices.add(Math.floor(series.length * 0.66));
    }
    const xLabelsHtml = [...xIndices].map(idx => {
        const x = getX(idx).toFixed(1);
        const anchor = idx === 0 ? 'start' : idx === series.length - 1 ? 'end' : 'middle';
        return `<text x="${x}" y="${H - 6}" fill="#5b5b66" font-size="10" font-family="JetBrains Mono" text-anchor="${anchor}">${series[idx].date}</text>`;
    }).join('');

    container.innerHTML = `
        <svg class="chart-svg" id="main-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
            ${yGridHtml}
            ${zeroLineHtml}
            <path d="${areaD}" fill="${areaColor}"/>
            <path d="${lineD}" fill="none" stroke="${lineColor}" stroke-width="1.75" vector-effect="non-scaling-stroke"/>
            <line id="chart-crosshair" x1="0" y1="${padT}" x2="0" y2="${H - padB}" stroke="#32323c" stroke-dasharray="2,2" stroke-width="1" style="display:none;"/>
            <circle id="chart-dot" cx="0" cy="0" r="4" fill="#060608" stroke="${lineColor}" stroke-width="2" style="display:none;"/>
            ${xLabelsHtml}
        </svg>
        <div id="main-chart-tooltip" class="chart-tooltip hidden"></div>
    `;

    const svg = document.getElementById('main-svg');
    const crosshair = document.getElementById('chart-crosshair');
    const dot = document.getElementById('chart-dot');
    const tooltip = document.getElementById('main-chart-tooltip');

    svg.addEventListener('mousemove', (e) => {
        const rect = svg.getBoundingClientRect();
        const relX = ((e.clientX - rect.left) / rect.width) * W;
        const ratio = Math.max(0, Math.min(1, (relX - padL) / plotW));
        const idx = Math.round(ratio * (series.length - 1));
        const pt = series[idx];
        const cx = getX(idx);
        const cy = getY(pt.value);

        crosshair.setAttribute('x1', cx);
        crosshair.setAttribute('x2', cx);
        crosshair.style.display = 'block';
        dot.setAttribute('cx', cx);
        dot.setAttribute('cy', cy);
        dot.style.display = 'block';

        const valCls = chartMode === 'pnl' ? (pt.value > 0 ? 'pos' : pt.value < 0 ? 'neg' : '') : '';
        tooltip.innerHTML = `<div class="muted">${pt.date}</div><div class="${valCls}" style="font-weight:600;">${fmtMoney(pt.value, chartMode === 'pnl')}</div>`;
        tooltip.style.left = `${(cx / W) * rect.width}px`;
        tooltip.style.top = `${(cy / H) * rect.height}px`;
        tooltip.classList.remove('hidden');
    });

    svg.addEventListener('mouseleave', () => {
        crosshair.style.display = 'none';
        dot.style.display = 'none';
        tooltip.classList.add('hidden');
    });
}

function renderOverviewCompactLists() {
    const posWrap = document.getElementById('overview-positions-wrap');
    if (state.positions.length === 0) {
        posWrap.innerHTML = `
            <div class="empty-state">
                <div class="empty-title">No open positions</div>
                <div class="empty-desc">Open a position to track active exposure and mark-to-market P&amp;L.</div>
                <button class="btn btn-secondary btn-sm" data-action="open-position-modal">+ Open Position</button>
            </div>`;
    } else {
        const rows = state.positions.slice(0, 5).map(p => {
            const pnl = Number(p.currentValue) - Number(p.entryAmount);
            const cls = pnl > 0 ? 'pos' : pnl < 0 ? 'neg' : 'muted';
            return `
                <tr>
                    <td><span class="ticker">${esc(p.ticker)}</span> <span class="pill" style="margin-left:4px;">${esc(p.category)}</span></td>
                    <td class="num muted">${fmtMoney(p.entryAmount)}</td>
                    <td class="num">${fmtMoney(p.currentValue)}</td>
                    <td class="num ${cls}">${fmtMoney(pnl, true)}</td>
                </tr>`;
        }).join('');
        posWrap.innerHTML = `
            <div class="table-wrap">
                <table>
                    <thead><tr><th>Ticker</th><th class="num">Invested</th><th class="num">Market Value</th><th class="num">Unrealized P&amp;L</th></tr></thead>
                    <tbody>${rows}</tbody>
                </table>
            </div>`;
    }

    const trWrap = document.getElementById('overview-trades-wrap');
    if (state.trades.length === 0) {
        trWrap.innerHTML = `
            <div class="empty-state">
                <div class="empty-title">No closed trades</div>
                <div class="empty-desc">Closed trades appear here and automatically update your daily P&amp;L calendar.</div>
                <button class="btn btn-secondary btn-sm" data-action="open-trade-modal">+ Log Trade</button>
            </div>`;
    } else {
        const recent = [...state.trades].sort((a, b) => b.closeDate.localeCompare(a.closeDate)).slice(0, 5);
        const rows = recent.map(t => {
            const pnl = Number(t.exitAmount) - Number(t.entryAmount);
            const cls = pnl > 0 ? 'pos' : pnl < 0 ? 'neg' : 'muted';
            return `
                <tr>
                    <td class="mono muted">${t.closeDate}</td>
                    <td><span class="ticker">${esc(t.ticker)}</span></td>
                    <td class="num muted">${fmtMoney(t.entryAmount)} &rarr; ${fmtMoney(t.exitAmount)}</td>
                    <td class="num ${cls}" style="font-weight:600;">${fmtMoney(pnl, true)}</td>
                </tr>`;
        }).join('');
        trWrap.innerHTML = `
            <div class="table-wrap">
                <table>
                    <thead><tr><th>Date</th><th>Ticker</th><th class="num">Entry &rarr; Exit</th><th class="num">Net P&amp;L</th></tr></thead>
                    <tbody>${rows}</tbody>
                </table>
            </div>`;
    }
}

// ====================================================================
// VIEW 2: POSITIONS
// ====================================================================
function renderPositions() {
    const cat = document.getElementById('pos-cat-filter').value;
    const tbody = document.getElementById('positions-tbody');
    const list = state.positions.filter(p => cat === 'ALL' || p.category === cat);

    if (list.length === 0) {
        tbody.innerHTML = `
            <tr><td colspan="8">
                <div class="empty-state">
                    <div class="empty-title">No open positions found</div>
                    <div class="empty-desc">Click "+ Open Position" to add a holding with your entry thesis.</div>
                    <button class="btn btn-secondary btn-sm" data-action="open-position-modal">+ Open Position</button>
                </div>
            </td></tr>`;
        return;
    }

    tbody.innerHTML = list.map(p => {
        const pnl = Number(p.currentValue) - Number(p.entryAmount);
        const pct = Number(p.entryAmount) > 0 ? (pnl / Number(p.entryAmount)) * 100 : 0;
        const cls = pnl > 0 ? 'pos' : pnl < 0 ? 'neg' : 'muted';
        return `
            <tr>
                <td><span class="ticker">${esc(p.ticker)}</span></td>
                <td><span class="pill">${esc(p.category)}</span></td>
                <td class="mono muted">${p.openDate}</td>
                <td class="num">${fmtMoney(p.entryAmount)}</td>
                <td class="num">
                    <span class="editable-val" title="Click to update market value" data-action="edit-position-val" data-id="${esc(p.id)}">${fmtMoney(p.currentValue)}</span>
                </td>
                <td class="num ${cls}">
                    <div>${fmtMoney(pnl, true)}</div>
                    <div style="font-size:10px;">${fmtPct(pct)}</div>
                </td>
                <td class="muted" style="max-width: 280px; font-size: 12px;">${esc(p.thesis) || '<span class="dim">—</span>'}</td>
                <td class="num">
                    <div class="row-actions">
                        <button class="btn btn-secondary btn-xs" data-action="close-position" data-id="${esc(p.id)}">Close</button>
                        <button class="btn btn-ghost btn-xs" data-action="edit-position" data-id="${esc(p.id)}">Edit</button>
                        <button class="btn btn-ghost btn-xs neg" data-action="delete-position" data-id="${esc(p.id)}">Del</button>
                    </div>
                </td>
            </tr>`;
    }).join('');
}

// ====================================================================
// VIEW 3: TRADES
// ====================================================================
function toggleExpandTrade(id) {
    expandedTradeId = expandedTradeId === id ? null : id;
    renderTrades();
}

function renderTrades() {
    const q = document.getElementById('trades-search').value.trim().toLowerCase();
    const tag = document.getElementById('trades-tag-filter').value;
    const tbody = document.getElementById('trades-tbody');

    const list = [...state.trades]
        .sort((a, b) => b.closeDate.localeCompare(a.closeDate))
        .filter(t => {
            const pnl = Number(t.exitAmount) - Number(t.entryAmount);
            if (tradeOutcomeFilter === 'WIN' && pnl <= 0) return false;
            if (tradeOutcomeFilter === 'LOSS' && pnl >= 0) return false;
            if (tag !== 'ALL' && t.tag !== tag) return false;
            if (q) {
                const hay = `${t.ticker} ${t.thesis || ''} ${t.review || ''} ${t.tag || ''}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });

    if (list.length === 0) {
        tbody.innerHTML = `
            <tr><td colspan="8">
                <div class="empty-state">
                    <div class="empty-title">No closed trades matching criteria</div>
                    <div class="empty-desc">Log a closed trade directly or close an open position to build your trade journal.</div>
                    <button class="btn btn-secondary btn-sm" data-action="open-trade-modal">+ Log Trade</button>
                </div>
            </td></tr>`;
        return;
    }

    let html = '';
    list.forEach(t => {
        const pnl = Number(t.exitAmount) - Number(t.entryAmount);
        const pct = Number(t.entryAmount) > 0 ? (pnl / Number(t.entryAmount)) * 100 : 0;
        const cls = pnl > 0 ? 'pos' : pnl < 0 ? 'neg' : 'muted';
        const sideCls = t.side === 'SHORT' ? 'pill-short' : 'pill-long';

        html += `
            <tr class="trade-row-clickable" data-action="toggle-trade" data-id="${esc(t.id)}">
                <td class="mono">${t.closeDate}</td>
                <td>
                    <span class="ticker">${esc(t.ticker)}</span>
                    <span class="pill ${sideCls}" style="margin-left:6px;">${esc(t.side || 'LONG')}</span>
                </td>
                <td class="mono muted">${t.openDate || t.closeDate}</td>
                <td class="num muted">${fmtMoney(t.entryAmount)} &rarr; <span style="color:var(--text-primary);">${fmtMoney(t.exitAmount)}</span></td>
                <td class="num ${cls}" style="font-weight:600;">${fmtMoney(pnl, true)}</td>
                <td class="num ${cls}">${fmtPct(pct)}</td>
                <td><span class="pill">${esc(t.tag || 'Disciplined')}</span></td>
                <td class="num" data-stop-row="true">
                    <div class="row-actions">
                        <button class="btn btn-ghost btn-xs" data-action="edit-trade" data-id="${esc(t.id)}">Edit</button>
                        <button class="btn btn-ghost btn-xs neg" data-action="delete-trade" data-id="${esc(t.id)}">Del</button>
                    </div>
                </td>
            </tr>`;

        if (expandedTradeId === t.id) {
            html += `
                <tr class="trade-expand-row">
                    <td colspan="8">
                        <div class="trade-expand-grid">
                            <div class="expand-box">
                                <div class="label-xs" style="margin-bottom:6px;">Entry Thesis</div>
                                <div class="muted" style="font-size:12px;">${esc(t.thesis) || 'No entry thesis recorded.'}</div>
                            </div>
                            <div class="expand-box">
                                <div class="label-xs" style="margin-bottom:6px;">Post-Trade Review</div>
                                <div class="muted" style="font-size:12px;">${esc(t.review) || 'No post-trade review recorded.'}</div>
                            </div>
                        </div>
                    </td>
                </tr>`;
        }
    });

    tbody.innerHTML = html;
}

// ====================================================================
// VIEW 4: P&L CALENDAR
// ====================================================================
function changeMonth(delta) {
    calDate = new Date(calDate.getFullYear(), calDate.getMonth() + delta, 1);
    renderCalendar();
}

function goToday() {
    const now = new Date();
    calDate = new Date(now.getFullYear(), now.getMonth(), 1);
    selectedDateStr = toISODate(now);
    renderCalendar();
}

function selectCalDay(dateStr) {
    selectedDateStr = dateStr;
    renderCalendar();
}

function renderCalendar() {
    const y = calDate.getFullYear();
    const m = calDate.getMonth();
    document.getElementById('cal-month-label').textContent = `${MONTHS[m]} ${y}`;

    const prefix = `${y}-${String(m + 1).padStart(2, '0')}-`;
    const byDate = {};
    let monthPnL = 0;
    let monthTrades = 0;

    state.trades.forEach(t => {
        const pnl = Number(t.exitAmount) - Number(t.entryAmount);
        if (!byDate[t.closeDate]) byDate[t.closeDate] = { pnl: 0, count: 0 };
        byDate[t.closeDate].pnl += pnl;
        byDate[t.closeDate].count += 1;

        if (t.closeDate.startsWith(prefix)) {
            monthPnL += pnl;
            monthTrades += 1;
        }
    });

    // Monthly KPIs
    let tradingDays = 0, winDays = 0, lossDays = 0;
    let bestDay = null, worstDay = null;
    Object.entries(byDate).forEach(([date, info]) => {
        if (!date.startsWith(prefix)) return;
        tradingDays++;
        if (info.pnl > 0) winDays++;
        else if (info.pnl < 0) lossDays++;
        if (bestDay === null || info.pnl > bestDay) bestDay = info.pnl;
        if (worstDay === null || info.pnl < worstDay) worstDay = info.pnl;
    });

    const mPnlEl = document.getElementById('cal-kpi-pnl');
    mPnlEl.textContent = fmtMoney(monthPnL, true);
    mPnlEl.className = `kpi-val ${monthPnL > 0 ? 'pos' : monthPnL < 0 ? 'neg' : ''}`;
    document.getElementById('cal-kpi-days').textContent = tradingDays;
    document.getElementById('cal-kpi-wl').textContent = `${winDays}W / ${lossDays}L`;
    document.getElementById('cal-kpi-best').textContent = bestDay !== null && bestDay > 0 ? fmtMoney(bestDay, true) : '—';
    document.getElementById('cal-kpi-worst').textContent = worstDay !== null && worstDay < 0 ? fmtMoney(worstDay, true) : '—';
    document.getElementById('cal-trade-count').textContent = `${monthTrades} trade${monthTrades === 1 ? '' : 's'}`;

    // Grid cells
    const firstDay = new Date(y, m, 1);
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const startOffset = (firstDay.getDay() + 6) % 7; // MON=0..SUN=6
    const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;
    const todayStr = toISODate(new Date());

    let html = '';
    let weekPnL = 0, weekCount = 0, weekNum = 1;

    for (let i = 0; i < totalCells; i++) {
        const dayNum = i - startOffset + 1;
        if (dayNum < 1 || dayNum > daysInMonth) {
            html += `<div class="cal-cell empty"></div>`;
        } else {
            const dateStr = `${y}-${String(m + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
            const info = byDate[dateStr];
            let cls = 'cal-cell';
            if (dateStr === todayStr) cls += ' today';
            if (dateStr === selectedDateStr) cls += ' selected';

            let pnlHtml = '';
            let countHtml = '';
            if (info) {
                weekPnL += info.pnl;
                weekCount += info.count;
                if (info.pnl > 0) cls += ' day-pos';
                else if (info.pnl < 0) cls += ' day-neg';
                const pCls = info.pnl > 0 ? 'pos' : info.pnl < 0 ? 'neg' : 'muted';
                pnlHtml = `<div class="cal-day-pnl ${pCls}">${fmtCompact(info.pnl)}</div>`;
                countHtml = `<span class="cal-day-count">${info.count} trade${info.count === 1 ? '' : 's'}</span>`;
            }

            html += `
                <div class="${cls}" data-action="select-cal-day" data-date="${esc(dateStr)}">
                    <div class="cal-day-top">
                        <span class="cal-day-num">${dayNum}</span>
                        ${countHtml}
                    </div>
                    ${pnlHtml}
                </div>`;
        }

        if ((i + 1) % 7 === 0) {
            const wCls = weekPnL > 0 ? 'pos' : weekPnL < 0 ? 'neg' : 'dim';
            html += `
                <div class="cal-week-cell">
                    <span class="cal-week-lbl">W${weekNum}</span>
                    <span class="cal-week-val ${wCls}">${weekCount > 0 ? fmtCompact(weekPnL) : '—'}</span>
                    <span class="cal-day-count">${weekCount > 0 ? `${weekCount} tr.` : ''}</span>
                </div>`;
            weekPnL = 0;
            weekCount = 0;
            weekNum++;
        }
    }

    document.getElementById('cal-days-grid').innerHTML = html;
    renderCalendarDayBreakdown();
}

function renderCalendarDayBreakdown() {
    document.getElementById('cal-selected-date').textContent = selectedDateStr;
    document.getElementById('cal-add-btn').textContent = `+ Log Trade on ${selectedDateStr}`;

    const dayTrades = state.trades.filter(t => t.closeDate === selectedDateStr);
    const daySum = dayTrades.reduce((a, t) => a + (Number(t.exitAmount) - Number(t.entryAmount)), 0);
    const pnlEl = document.getElementById('cal-selected-pnl');

    if (dayTrades.length > 0) {
        pnlEl.textContent = fmtMoney(daySum, true);
        pnlEl.className = `mono ${daySum > 0 ? 'pos' : daySum < 0 ? 'neg' : 'muted'}`;
    } else {
        pnlEl.textContent = '';
    }

    const wrap = document.getElementById('cal-day-trades');
    if (dayTrades.length === 0) {
        wrap.innerHTML = `<div class="muted" style="font-size: 12px; margin-top: 10px;">No closed trades on ${selectedDateStr}.</div>`;
        return;
    }

    wrap.innerHTML = dayTrades.map(t => {
        const pnl = Number(t.exitAmount) - Number(t.entryAmount);
        const pct = Number(t.entryAmount) > 0 ? (pnl / Number(t.entryAmount)) * 100 : 0;
        const cls = pnl > 0 ? 'pos' : pnl < 0 ? 'neg' : 'muted';
        return `
            <div class="day-trade-card">
                <div style="min-width:0;">
                    <div style="display:flex; align-items:center; gap:8px; margin-bottom:4px; flex-wrap:wrap;">
                        <span class="ticker">${esc(t.ticker)}</span>
                        <span class="pill ${t.side === 'SHORT' ? 'pill-short' : 'pill-long'}">${esc(t.side || 'LONG')}</span>
                        <span class="pill">${esc(t.tag || 'Disciplined')}</span>
                        <span class="mono muted" style="font-size:11px;">${fmtMoney(t.entryAmount)} &rarr; ${fmtMoney(t.exitAmount)}</span>
                    </div>
                    ${t.thesis ? `<div class="muted" style="font-size:12px;"><strong>Thesis:</strong> ${esc(t.thesis)}</div>` : ''}
                    ${t.review ? `<div class="dim" style="font-size:12px; margin-top:2px;"><strong>Review:</strong> ${esc(t.review)}</div>` : ''}
                </div>
                <div style="text-align:right; flex-shrink:0;">
                    <div class="mono ${cls}" style="font-weight:600;">${fmtMoney(pnl, true)}</div>
                    <div class="mono ${cls}" style="font-size:11px;">${fmtPct(pct)}</div>
                </div>
            </div>`;
    }).join('');
}

// ====================================================================
// VIEW 5: CAPITAL & DATA
// ====================================================================
function renderCapital() {
    const m = computeMetrics();
    document.getElementById('cap-total-dep').textContent = fmtMoney(m.totalDeposits);
    document.getElementById('cap-total-wd').textContent = fmtMoney(m.totalWithdrawals);
    document.getElementById('cap-net-dep').textContent = fmtMoney(m.netDeposited);
    document.getElementById('cap-avail-cash').textContent = fmtMoney(m.availableCash);

    const tbody = document.getElementById('capital-tbody');
    const list = [...state.deposits].sort((a, b) => b.date.localeCompare(a.date));

    if (list.length === 0) {
        tbody.innerHTML = `
            <tr><td colspan="5">
                <div class="empty-state">
                    <div class="empty-title">No cash flows recorded</div>
                    <div class="empty-desc">Add your initial capital deposit to establish available cash and ROI baseline.</div>
                    <button class="btn btn-secondary btn-sm" data-action="open-capital-modal">+ Add Cash Flow</button>
                </div>
            </td></tr>`;
        return;
    }

    tbody.innerHTML = list.map(d => {
        const isDep = d.type !== 'withdrawal';
        return `
            <tr>
                <td class="mono muted">${d.date}</td>
                <td><span class="pill ${isDep ? 'pill-long' : 'pill-short'}">${isDep ? 'DEPOSIT' : 'WITHDRAWAL'}</span></td>
                <td class="muted">${esc(d.note) || '—'}</td>
                <td class="num ${isDep ? 'pos' : 'neg'}">${isDep ? '+' : '-'}${fmtMoney(d.amount)}</td>
                <td class="num">
                    <div class="row-actions">
                        <button class="btn btn-ghost btn-xs" data-action="edit-capital" data-id="${esc(d.id)}">Edit</button>
                        <button class="btn btn-ghost btn-xs neg" data-action="delete-capital" data-id="${esc(d.id)}">Del</button>
                    </div>
                </td>
            </tr>`;
    }).join('');
}

// ====================================================================
// MODALS & CRUD
// ====================================================================
function openModal(id) { document.getElementById(id).classList.remove('hidden'); }
function closeModal(id) { document.getElementById(id).classList.add('hidden'); }

// --- POSITIONS ---
function openPositionModal(id = null, focusCurrent = false) {
    const form = document.getElementById('form-position');
    form.reset();
    document.getElementById('pos-id').value = '';
    document.getElementById('pos-date').value = toISODate(new Date());
    document.getElementById('pos-deduct').checked = true;

    if (id) {
        const p = state.positions.find(x => x.id === id);
        if (!p) return;
        document.getElementById('pos-modal-title').textContent = `Edit Position — ${p.ticker}`;
        document.getElementById('pos-id').value = p.id;
        document.getElementById('pos-ticker').value = p.ticker;
        document.getElementById('pos-category').value = p.category;
        document.getElementById('pos-date').value = p.openDate;
        document.getElementById('pos-entry').value = p.entryAmount;
        document.getElementById('pos-current').value = p.currentValue;
        document.getElementById('pos-deduct').checked = p.deductCash !== false;
        document.getElementById('pos-thesis').value = p.thesis || '';
    } else {
        document.getElementById('pos-modal-title').textContent = 'Open Position';
    }

    openModal('modal-position');
    if (focusCurrent) setTimeout(() => document.getElementById('pos-current').focus(), 40);
}

function savePosition(e) {
    e.preventDefault();
    const id = document.getElementById('pos-id').value;
    const entryAmount = parseFloat(document.getElementById('pos-entry').value);
    const rawCurr = document.getElementById('pos-current').value;
    const currentValue = rawCurr === '' ? entryAmount : parseFloat(rawCurr);

    const pos = {
        id: id || 'pos_' + Date.now(),
        ticker: document.getElementById('pos-ticker').value.trim().toUpperCase(),
        category: document.getElementById('pos-category').value,
        openDate: document.getElementById('pos-date').value,
        entryAmount,
        currentValue,
        deductCash: document.getElementById('pos-deduct').checked,
        thesis: document.getElementById('pos-thesis').value.trim()
    };

    if (id) {
        const idx = state.positions.findIndex(p => p.id === id);
        if (idx !== -1) state.positions[idx] = pos;
        showToast(`Updated position ${pos.ticker}.`);
    } else {
        state.positions.push(pos);
        showToast(`Opened position ${pos.ticker}.`);
    }
    saveState();
    closeModal('modal-position');
    renderAll();
}

function deletePosition(id) {
    state.positions = state.positions.filter(p => p.id !== id);
    saveState();
    renderAll();
    showToast('Position deleted.');
}

// --- CLOSE POSITION ---
function openClosePositionModal(id) {
    const p = state.positions.find(x => x.id === id);
    if (!p) return;
    document.getElementById('form-close-pos').reset();
    document.getElementById('close-pos-id').value = p.id;
    document.getElementById('close-pos-title').textContent = `Close Position — ${p.ticker}`;
    document.getElementById('close-pos-entry-lbl').textContent = fmtMoney(p.entryAmount);
    document.getElementById('close-pos-date').value = toISODate(new Date());
    document.getElementById('close-pos-exit').value = p.currentValue;

    const tLbl = document.getElementById('close-pos-thesis-lbl');
    if (p.thesis) {
        tLbl.textContent = `Entry Thesis: ${p.thesis}`;
        tLbl.classList.remove('hidden');
    } else {
        tLbl.classList.add('hidden');
    }

    updateClosePosPreview();
    openModal('modal-close-pos');
    setTimeout(() => document.getElementById('close-pos-exit').focus(), 40);
}

function updateClosePosPreview() {
    const id = document.getElementById('close-pos-id').value;
    const p = state.positions.find(x => x.id === id);
    const el = document.getElementById('close-pos-pnl-preview');
    if (!p) return;
    const exitAmt = parseFloat(document.getElementById('close-pos-exit').value);
    if (isNaN(exitAmt)) {
        el.textContent = '—';
        el.className = 'muted';
        return;
    }
    const pnl = exitAmt - Number(p.entryAmount);
    const pct = Number(p.entryAmount) > 0 ? (pnl / Number(p.entryAmount)) * 100 : 0;
    el.textContent = `${fmtMoney(pnl, true)} (${fmtPct(pct)})`;
    el.className = pnl > 0 ? 'pos' : pnl < 0 ? 'neg' : 'muted';
}

function confirmClosePosition(e) {
    e.preventDefault();
    const id = document.getElementById('close-pos-id').value;
    const p = state.positions.find(x => x.id === id);
    if (!p) return;

    const closeDate = document.getElementById('close-pos-date').value;
    const exitAmount = parseFloat(document.getElementById('close-pos-exit').value);

    state.trades.push({
        id: 'tr_' + Date.now(),
        ticker: p.ticker,
        side: 'LONG',
        category: p.category,
        openDate: p.openDate,
        closeDate,
        entryAmount: Number(p.entryAmount),
        exitAmount,
        tag: document.getElementById('close-pos-tag').value,
        thesis: p.thesis || '',
        review: document.getElementById('close-pos-review').value.trim()
    });

    state.positions = state.positions.filter(x => x.id !== id);
    selectedDateStr = closeDate;
    saveState();
    closeModal('modal-close-pos');
    renderAll();
    showToast(`Closed ${p.ticker} and logged to Trades.`);
}

// --- TRADES ---
function openTradeModal(id = null, presetDate = null) {
    const form = document.getElementById('form-trade');
    form.reset();
    const today = presetDate || toISODate(new Date());
    document.getElementById('trade-id').value = '';
    document.getElementById('trade-open-date').value = today;
    document.getElementById('trade-close-date').value = today;

    if (id) {
        const t = state.trades.find(x => x.id === id);
        if (!t) return;
        document.getElementById('trade-modal-title').textContent = `Edit Trade — ${t.ticker}`;
        document.getElementById('trade-id').value = t.id;
        document.getElementById('trade-ticker').value = t.ticker;
        document.getElementById('trade-side').value = t.side || 'LONG';
        document.getElementById('trade-category').value = t.category || 'Equities';
        document.getElementById('trade-open-date').value = t.openDate || t.closeDate;
        document.getElementById('trade-close-date').value = t.closeDate;
        document.getElementById('trade-entry').value = t.entryAmount;
        document.getElementById('trade-exit').value = t.exitAmount;
        document.getElementById('trade-tag').value = t.tag || 'Disciplined';
        document.getElementById('trade-thesis').value = t.thesis || '';
        document.getElementById('trade-review').value = t.review || '';
    } else {
        document.getElementById('trade-modal-title').textContent = 'Log Closed Trade';
    }

    updateTradeLivePreview();
    openModal('modal-trade');
}

function updateTradeLivePreview() {
    const entry = parseFloat(document.getElementById('trade-entry').value) || 0;
    const exit = parseFloat(document.getElementById('trade-exit').value);
    const el = document.getElementById('trade-pnl-preview');
    if (!entry || isNaN(exit)) {
        el.textContent = `${fmtMoney(0)} (0.00%)`;
        el.className = 'muted';
        return;
    }
    const pnl = exit - entry;
    const pct = (pnl / entry) * 100;
    el.textContent = `${fmtMoney(pnl, true)} (${fmtPct(pct)})`;
    el.className = pnl > 0 ? 'pos' : pnl < 0 ? 'neg' : 'muted';
}

function saveTrade(e) {
    e.preventDefault();
    const id = document.getElementById('trade-id').value;
    const closeDate = document.getElementById('trade-close-date').value;
    const trade = {
        id: id || 'tr_' + Date.now(),
        ticker: document.getElementById('trade-ticker').value.trim().toUpperCase(),
        side: document.getElementById('trade-side').value,
        category: document.getElementById('trade-category').value,
        openDate: document.getElementById('trade-open-date').value || closeDate,
        closeDate,
        entryAmount: parseFloat(document.getElementById('trade-entry').value),
        exitAmount: parseFloat(document.getElementById('trade-exit').value),
        tag: document.getElementById('trade-tag').value,
        thesis: document.getElementById('trade-thesis').value.trim(),
        review: document.getElementById('trade-review').value.trim()
    };

    if (id) {
        const idx = state.trades.findIndex(t => t.id === id);
        if (idx !== -1) state.trades[idx] = trade;
        showToast(`Updated trade ${trade.ticker}.`);
    } else {
        state.trades.push(trade);
        selectedDateStr = closeDate;
        showToast(`Logged trade ${trade.ticker}.`);
    }
    saveState();
    closeModal('modal-trade');
    renderAll();
}

function deleteTrade(id) {
    state.trades = state.trades.filter(t => t.id !== id);
    if (expandedTradeId === id) expandedTradeId = null;
    saveState();
    renderAll();
    showToast('Trade deleted.');
}

// --- CAPITAL ---
function openCapitalModal(id = null) {
    const form = document.getElementById('form-capital');
    form.reset();
    document.getElementById('cap-id').value = '';
    document.getElementById('cap-date').value = toISODate(new Date());

    if (id) {
        const d = state.deposits.find(x => x.id === id);
        if (!d) return;
        document.getElementById('cap-modal-title').textContent = 'Edit Cash Flow';
        document.getElementById('cap-id').value = d.id;
        document.getElementById('cap-type').value = d.type || 'deposit';
        document.getElementById('cap-date').value = d.date;
        document.getElementById('cap-amount').value = d.amount;
        document.getElementById('cap-note').value = d.note || '';
    } else {
        document.getElementById('cap-modal-title').textContent = 'Add Cash Flow';
    }
    openModal('modal-capital');
}

function saveCapital(e) {
    e.preventDefault();
    const id = document.getElementById('cap-id').value;
    const entry = {
        id: id || 'dep_' + Date.now(),
        type: document.getElementById('cap-type').value,
        date: document.getElementById('cap-date').value,
        amount: parseFloat(document.getElementById('cap-amount').value),
        note: document.getElementById('cap-note').value.trim()
    };

    if (id) {
        const idx = state.deposits.findIndex(d => d.id === id);
        if (idx !== -1) state.deposits[idx] = entry;
        showToast('Cash flow updated.');
    } else {
        state.deposits.push(entry);
        showToast(entry.type === 'deposit' ? 'Deposit recorded.' : 'Withdrawal recorded.');
    }
    saveState();
    closeModal('modal-capital');
    renderAll();
}

function deleteCapital(id) {
    state.deposits = state.deposits.filter(d => d.id !== id);
    saveState();
    renderAll();
    showToast('Cash flow deleted.');
}

// ====================================================================
// CONFIRMATION, EXPORT, IMPORT, DEMO, RESET
// ====================================================================
function confirmAction(msg, cb) {
    document.getElementById('confirm-msg').textContent = msg;
    confirmCallback = cb;
    openModal('modal-confirm');
}

document.getElementById('confirm-ok-btn').addEventListener('click', () => {
    if (typeof confirmCallback === 'function') confirmCallback();
    confirmCallback = null;
    closeModal('modal-confirm');
});

function exportJSON() {
    const payload = {
        ...state,
        lastUpdated: new Date().toISOString()
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vantage_data.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Exported vantage_data.json.');
}

function importJSON(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
        try {
            const parsed = JSON.parse(String(ev.target.result || ''));
            state = validatePortfolioData(parsed);
            expandedTradeId = null;
            saveState();
            renderAll();
            showToast('Imported portfolio data.');
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'invalid JSON format';
            showToast(`Import rejected: ${msg}`);
        }
        e.target.value = '';
    };
    reader.readAsText(file);
}

function resetToZero() {
    state = JSON.parse(JSON.stringify(EMPTY_STATE));
    expandedTradeId = null;
    saveState();
    renderAll();
    showToast('Portfolio reset to zero.');
}

function loadDemoData() {
    const now = new Date();
    const curY = now.getFullYear();
    const curM = now.getMonth();
    const prev = new Date(curY, curM - 1, 1);
    const prevY = prev.getFullYear();
    const prevM = prev.getMonth();

    const dStr = (y, m, day) => `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

    state = {
        currency: 'USD',
        deposits: [
            { id: 'd1', type: 'deposit', date: dStr(prevY, prevM, 2), amount: 50000, note: 'Initial account funding' },
            { id: 'd2', type: 'deposit', date: dStr(curY, curM, 1), amount: 15000, note: 'Monthly capital allocation' },
            { id: 'd3', type: 'withdrawal', date: dStr(curY, curM, 12), amount: 2500, note: 'Quarterly profit distribution' }
        ],
        positions: [
            {
                id: 'p1', ticker: 'SPY', category: 'ETF', openDate: dStr(prevY, prevM, 4),
                entryAmount: 20000, currentValue: 21180, deductCash: true,
                thesis: 'Core index exposure. Maintaining allocation while breadth remains constructive above 50-DMA.'
            },
            {
                id: 'p2', ticker: 'MSFT', category: 'Equities', openDate: dStr(prevY, prevM, 14),
                entryAmount: 12000, currentValue: 12740, deductCash: true,
                thesis: 'Cloud revenue re-acceleration and disciplined margin expansion. Invalidation below prior quarter base.'
            },
            {
                id: 'p3', ticker: 'GLD', category: 'Commodities', openDate: dStr(curY, curM, 3),
                entryAmount: 8000, currentValue: 8290, deductCash: true,
                thesis: 'Portfolio hedge against real-rate volatility and sovereign fiscal deficits.'
            },
            {
                id: 'p4', ticker: 'AMD', category: 'Equities', openDate: dStr(curY, curM, 10),
                entryAmount: 6500, currentValue: 6180, deductCash: true,
                thesis: 'Mean-reversion entry into data center GPU cycle. Holding defined risk stop.'
            }
        ],
        trades: [
            {
                id: 't1', ticker: 'NVDA', side: 'LONG', category: 'Equities',
                openDate: dStr(prevY, prevM, 5), closeDate: dStr(prevY, prevM, 8),
                entryAmount: 8000, exitAmount: 8920, tag: 'Target Hit',
                thesis: 'Breakout from 3-week tight consolidation on institutional volume.',
                review: 'Clean execution. Scaled out into resistance as planned.'
            },
            {
                id: 't2', ticker: 'TSLA', side: 'SHORT', category: 'Equities',
                openDate: dStr(prevY, prevM, 11), closeDate: dStr(prevY, prevM, 12),
                entryAmount: 5000, exitAmount: 4610, tag: 'Stop Loss',
                thesis: 'Failed rally at weekly supply zone with weak relative strength.',
                review: 'Stopped out quickly on headline squeeze. Respected hard stop.'
            },
            {
                id: 't3', ticker: 'META', side: 'LONG', category: 'Equities',
                openDate: dStr(prevY, prevM, 18), closeDate: dStr(prevY, prevM, 22),
                entryAmount: 7500, exitAmount: 8240, tag: 'Disciplined',
                thesis: 'Post-earnings drift setup following strong ad-impression guidance.',
                review: 'Held through minor intraday pullback without micromanaging.'
            },
            {
                id: 't4', ticker: 'USO', side: 'LONG', category: 'Commodities',
                openDate: dStr(prevY, prevM, 24), closeDate: dStr(prevY, prevM, 26),
                entryAmount: 4500, exitAmount: 4280, tag: 'Thesis Broken',
                thesis: 'Inventory draw catalyst near multi-month support.',
                review: 'Price failed to hold support on high volume; exited early.'
            },
            {
                id: 't5', ticker: 'AAPL', side: 'LONG', category: 'Equities',
                openDate: dStr(curY, curM, 2), closeDate: dStr(curY, curM, 4),
                entryAmount: 9000, exitAmount: 9540, tag: 'Target Hit',
                thesis: 'Relative strength rotation into mega-cap quality.',
                review: 'Hit 2R target cleanly before CPI print.'
            },
            {
                id: 't6', ticker: 'QQQ', side: 'LONG', category: 'ETF',
                openDate: dStr(curY, curM, 4), closeDate: dStr(curY, curM, 4),
                entryAmount: 10000, exitAmount: 10310, tag: 'Disciplined',
                thesis: 'Opening range breakout on broad tech leadership.',
                review: 'Fast intraday momentum; locked in gains before afternoon chop.'
            },
            {
                id: 't7', ticker: 'COIN', side: 'LONG', category: 'Equities',
                openDate: dStr(curY, curM, 7), closeDate: dStr(curY, curM, 9),
                entryAmount: 4000, exitAmount: 3680, tag: 'FOMO',
                thesis: 'Chased extended move after weekend crypto rally.',
                review: 'Poor R:R entry. Do not chase >10% extended daily candles.'
            },
            {
                id: 't8', ticker: 'AMZN', side: 'LONG', category: 'Equities',
                openDate: dStr(curY, curM, 10), closeDate: dStr(curY, curM, 13),
                entryAmount: 8500, exitAmount: 9260, tag: 'Catalyst',
                thesis: 'AWS margin expansion narrative ahead of analyst day.',
                review: 'Strong follow-through. Trailed stop under prior day low.'
            },
            {
                id: 't9', ticker: 'EURUSD', side: 'SHORT', category: 'FX',
                openDate: dStr(curY, curM, 15), closeDate: dStr(curY, curM, 16),
                entryAmount: 6000, exitAmount: 6290, tag: 'Disciplined',
                thesis: 'Rate differential divergence following central bank remarks.',
                review: 'Clean macro execution, low drawdown.'
            },
            {
                id: 't10', ticker: 'PLTR', side: 'LONG', category: 'Equities',
                openDate: dStr(curY, curM, 17), closeDate: dStr(curY, curM, 19),
                entryAmount: 5500, exitAmount: 6120, tag: 'Target Hit',
                thesis: 'High-volume flag breakout in enterprise AI cohort.',
                review: 'Textbook continuation pattern; exited into strength.'
            }
        ]
    };

    calDate = new Date(curY, curM, 1);
    selectedDateStr = dStr(curY, curM, 4);
    saveState();
    renderAll();
    showToast('Demo dataset loaded.');
}

// ====================================================================
// KEYBOARD & INIT
// ====================================================================
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        ['modal-position', 'modal-close-pos', 'modal-trade', 'modal-capital', 'modal-confirm']
            .forEach(closeModal);
        toggleMobileSidebar(false);
    }
});

function initEventListeners() {
    document.getElementById('sidebar-overlay')?.addEventListener('click', () => toggleMobileSidebar(false));
    document.getElementById('import-file')?.addEventListener('change', importJSON);
    document.getElementById('pos-cat-filter')?.addEventListener('change', renderPositions);
    document.getElementById('trades-search')?.addEventListener('input', renderTrades);
    document.getElementById('trades-tag-filter')?.addEventListener('change', renderTrades);
    document.getElementById('close-pos-exit')?.addEventListener('input', updateClosePosPreview);
    document.getElementById('trade-entry')?.addEventListener('input', updateTradeLivePreview);
    document.getElementById('trade-exit')?.addEventListener('input', updateTradeLivePreview);

    document.getElementById('form-position')?.addEventListener('submit', savePosition);
    document.getElementById('form-close-pos')?.addEventListener('submit', confirmClosePosition);
    document.getElementById('form-trade')?.addEventListener('submit', saveTrade);
    document.getElementById('form-capital')?.addEventListener('submit', saveCapital);

    document.addEventListener('click', (event) => {
        const target = event.target;
        if (!(target instanceof Element)) return;

        // Backdrop click closes modal when clicking directly on backdrop
        if (target.hasAttribute('data-backdrop-modal')) {
            closeModal(target.getAttribute('data-backdrop-modal'));
            return;
        }

        const closeBtn = target.closest('[data-close-modal]');
        if (closeBtn) {
            closeModal(closeBtn.getAttribute('data-close-modal'));
            return;
        }

        const submitBtn = target.closest('[data-submit-form]');
        if (submitBtn) {
            const formId = submitBtn.getAttribute('data-submit-form');
            document.getElementById(formId)?.requestSubmit();
            return;
        }

        const navBtn = target.closest('.nav-item[data-view]');
        if (navBtn) {
            switchView(navBtn.getAttribute('data-view'));
            return;
        }

        const currBtn = target.closest('.currency-btn[data-curr]');
        if (currBtn) {
            setCurrency(currBtn.getAttribute('data-curr'));
            return;
        }

        const chartBtn = target.closest('.seg-tab[data-chart]');
        if (chartBtn) {
            setChartMode(chartBtn.getAttribute('data-chart'));
            return;
        }

        const outcomeBtn = target.closest('.seg-tab[data-outcome]');
        if (outcomeBtn) {
            setTradeOutcomeFilter(outcomeBtn.getAttribute('data-outcome'));
            return;
        }

        const actionEl = target.closest('[data-action]');
        if (!actionEl) return;

        // Ignore row-toggle if click originated inside action cell marked data-stop-row
        const action = actionEl.getAttribute('data-action');
        if (action === 'toggle-trade' && target.closest('[data-stop-row]')) {
            return;
        }

        const id = actionEl.getAttribute('data-id');
        switch (action) {
            case 'open-sidebar': toggleMobileSidebar(true); break;
            case 'switch-view': switchView(actionEl.getAttribute('data-view')); break;
            case 'export-json': exportJSON(); break;
            case 'trigger-import': document.getElementById('import-file')?.click(); break;
            case 'load-demo':
                confirmAction('Load realistic demo data? Current local data will be replaced.', loadDemoData);
                break;
            case 'load-demo-short':
                confirmAction('Load realistic demo data?', loadDemoData);
                break;
            case 'reset-zero':
                confirmAction('Reset entire portfolio to zero? This cannot be undone.', resetToZero);
                break;
            case 'open-trade-modal': openTradeModal(); break;
            case 'open-position-modal': openPositionModal(); break;
            case 'open-capital-modal': openCapitalModal(); break;
            case 'prev-month': changeMonth(-1); break;
            case 'next-month': changeMonth(1); break;
            case 'cal-today': goToday(); break;
            case 'cal-add-trade': openTradeModal(null, selectedDateStr); break;
            case 'edit-position-val': if (id) openPositionModal(id, true); break;
            case 'close-position': if (id) openClosePositionModal(id); break;
            case 'edit-position': if (id) openPositionModal(id); break;
            case 'delete-position': {
                const pos = state.positions.find((p) => p.id === id);
                if (pos) {
                    confirmAction(`Delete open position ${pos.ticker}?`, () => deletePosition(pos.id));
                }
                break;
            }
            case 'toggle-trade': if (id) toggleExpandTrade(id); break;
            case 'edit-trade': if (id) openTradeModal(id); break;
            case 'delete-trade': {
                const tr = state.trades.find((t) => t.id === id);
                if (tr) {
                    confirmAction(`Delete trade ${tr.ticker} from journal?`, () => deleteTrade(tr.id));
                }
                break;
            }
            case 'select-cal-day': {
                const dateStr = actionEl.getAttribute('data-date');
                if (dateStr) selectCalDay(dateStr);
                break;
            }
            case 'edit-capital': if (id) openCapitalModal(id); break;
            case 'delete-capital':
                if (id) confirmAction('Delete this cash flow entry?', () => deleteCapital(id));
                break;
            default: break;
        }
    });
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        initEventListeners();
        renderAll();
    });
} else {
    initEventListeners();
    renderAll();
}
