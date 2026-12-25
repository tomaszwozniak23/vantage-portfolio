/**
 * Pure portfolio accounting and P&L calculations for VANTAGE.
 * Zero DOM dependencies — shared directly by the UI and Node test suite.
 */

export function computeTradePnl(trade) {
    const entry = Number(trade.entryAmount) || 0;
    const exit = Number(trade.exitAmount) || 0;
    const pnl = exit - entry;
    const roiPct = entry > 0 ? (pnl / entry) * 100 : 0;
    return { pnl, roiPct };
}

export function computePositionPnl(position) {
    const entry = Number(position.entryAmount) || 0;
    const current = Number(position.currentValue) || 0;
    const pnl = current - entry;
    const roiPct = entry > 0 ? (pnl / entry) * 100 : 0;
    return { pnl, roiPct };
}

export function computeMetrics(portfolioState) {
    const deposits = Array.isArray(portfolioState?.deposits) ? portfolioState.deposits : [];
    const positions = Array.isArray(portfolioState?.positions) ? portfolioState.positions : [];
    const trades = Array.isArray(portfolioState?.trades) ? portfolioState.trades : [];

    let totalDeposits = 0;
    let totalWithdrawals = 0;
    for (const d of deposits) {
        const amt = Number(d.amount) || 0;
        if (d.type === 'withdrawal') totalWithdrawals += amt;
        else totalDeposits += amt;
    }
    const netDeposited = totalDeposits - totalWithdrawals;

    let openCost = 0;
    let deductedOpenCost = 0;
    let openValue = 0;
    for (const p of positions) {
        const entry = Number(p.entryAmount) || 0;
        const curr = Number(p.currentValue) || 0;
        openCost += entry;
        if (p.deductCash !== false) deductedOpenCost += entry;
        openValue += curr;
    }
    const unrealizedPnL = openValue - openCost;

    let realizedPnL = 0;
    let wins = 0;
    let losses = 0;
    let grossProfit = 0;
    let grossLoss = 0;

    for (const t of trades) {
        const { pnl } = computeTradePnl(t);
        realizedPnL += pnl;
        if (pnl > 0) {
            wins += 1;
            grossProfit += pnl;
        } else if (pnl < 0) {
            losses += 1;
            grossLoss += Math.abs(pnl);
        }
    }

    const availableCash = netDeposited + realizedPnL - deductedOpenCost;
    const netEquity = availableCash + openValue;
    const roi = netDeposited > 0 ? (realizedPnL / netDeposited) * 100 : 0;
    const cashPct = netEquity > 0 ? (availableCash / netEquity) * 100 : 0;
    const openExposure = netEquity > 0 ? (openValue / netEquity) * 100 : 0;

    const decided = wins + losses;
    const winRate = decided > 0 ? (wins / decided) * 100 : 0;
    const avgWin = wins > 0 ? grossProfit / wins : 0;
    const avgLoss = losses > 0 ? -(grossLoss / losses) : 0;

    let profitFactor = '—';
    if (grossLoss > 0) profitFactor = (grossProfit / grossLoss).toFixed(2);
    else if (grossProfit > 0) profitFactor = '∞';

    return {
        totalDeposits,
        totalWithdrawals,
        netDeposited,
        openCost,
        openValue,
        unrealizedPnL,
        realizedPnL,
        availableCash,
        netEquity,
        roi,
        cashPct,
        openExposure,
        wins,
        losses,
        winRate,
        avgWin,
        avgLoss,
        profitFactor
    };
}

export function buildDailyPnlMap(trades) {
    const map = new Map();
    for (const t of trades || []) {
        const key = t.closeDate;
        if (!key) continue;
        const { pnl } = computeTradePnl(t);
        const cur = map.get(key) || { date: key, pnl: 0, count: 0, wins: 0, losses: 0 };
        cur.pnl += pnl;
        cur.count += 1;
        if (pnl > 0) cur.wins += 1;
        else if (pnl < 0) cur.losses += 1;
        map.set(key, cur);
    }
    return map;
}

export function buildCumulativePnlSeries(trades) {
    const byDate = buildDailyPnlMap(trades);
    const dates = [...byDate.keys()].sort();
    let cumulative = 0;
    return dates.map((date) => {
        const day = byDate.get(date);
        cumulative += day.pnl;
        return { date, dailyPnl: day.pnl, cumulativePnl: cumulative, count: day.count };
    });
}
