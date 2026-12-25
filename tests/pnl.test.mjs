import test from 'node:test';
import assert from 'node:assert/strict';

import {
    buildCumulativePnlSeries,
    buildDailyPnlMap,
    computeMetrics,
    computePositionPnl,
    computeTradePnl
} from '../js/pnl.js';

test('empty portfolio initializes cleanly at zero', () => {
    const m = computeMetrics({ currency: 'USD', positions: [], trades: [], deposits: [] });
    assert.equal(m.netDeposited, 0);
    assert.equal(m.realizedPnL, 0);
    assert.equal(m.unrealizedPnL, 0);
    assert.equal(m.netEquity, 0);
    assert.equal(m.winRate, 0);
    assert.equal(m.profitFactor, '—');
});

test('computes deposits, realized/unrealized P&L, cash, equity, win rate & profit factor', () => {
    const state = {
        currency: 'USD',
        deposits: [
            { id: 'd1', type: 'deposit', date: '2026-11-01', amount: 50000, note: 'Initial' },
            { id: 'd2', type: 'withdrawal', date: '2026-11-03', amount: 5000, note: 'Draw' }
        ],
        positions: [
            { id: 'p1', ticker: 'SPY', entryAmount: 20000, currentValue: 21500, deductCash: true },
            { id: 'p2', ticker: 'GLD', entryAmount: 4000, currentValue: 3800, deductCash: false }
        ],
        trades: [
            { id: 't1', ticker: 'NVDA', closeDate: '2026-11-04', entryAmount: 10000, exitAmount: 12000 },
            { id: 't2', ticker: 'AMD', closeDate: '2026-11-04', entryAmount: 5000, exitAmount: 4500 },
            { id: 't3', ticker: 'MSFT', closeDate: '2026-11-06', entryAmount: 8000, exitAmount: 9000 },
            { id: 't4', ticker: 'AAPL', closeDate: '2026-11-07', entryAmount: 3000, exitAmount: 3000 }
        ]
    };

    const m = computeMetrics(state);
    assert.equal(m.totalDeposits, 50000);
    assert.equal(m.totalWithdrawals, 5000);
    assert.equal(m.netDeposited, 45000);
    assert.equal(m.openCost, 24000);
    assert.equal(m.openValue, 25300);
    assert.equal(m.unrealizedPnL, 1300);
    assert.equal(m.realizedPnL, 2500);
    // Cash = netDeposited (45000) + realized (2500) - deductedOpenCost (20000) = 27500
    assert.equal(m.availableCash, 27500);
    assert.equal(m.netEquity, 27500 + 25300);
    assert.equal(m.wins, 2);
    assert.equal(m.losses, 1);
    assert.ok(Math.abs(m.winRate - (2 / 3) * 100) < 1e-9);
    assert.equal(m.avgWin, 1500);
    assert.equal(m.avgLoss, -500);
    assert.equal(m.profitFactor, '6.00');
});

test('all-winning ledger reports infinite profit factor and accurate daily/cumulative series', () => {
    const trades = [
        { id: 't1', closeDate: '2026-11-05', entryAmount: 1000, exitAmount: 1300 },
        { id: 't2', closeDate: '2026-11-05', entryAmount: 2000, exitAmount: 2200 },
        { id: 't3', closeDate: '2026-11-02', entryAmount: 1000, exitAmount: 1100 }
    ];
    const m = computeMetrics({ positions: [], deposits: [], trades });
    assert.equal(m.profitFactor, '∞');

    const daily = buildDailyPnlMap(trades);
    assert.equal(daily.get('2026-11-05').pnl, 500);
    assert.equal(daily.get('2026-11-05').count, 2);

    const series = buildCumulativePnlSeries(trades);
    assert.deepEqual(
        series.map((s) => [s.date, s.cumulativePnl]),
        [
            ['2026-11-02', 100],
            ['2026-11-05', 600]
        ]
    );
});

test('single trade and position P&L helpers handle zero entry safely', () => {
    assert.deepEqual(computeTradePnl({ entryAmount: 500, exitAmount: 625 }), { pnl: 125, roiPct: 25 });
    assert.deepEqual(computePositionPnl({ entryAmount: 0, currentValue: 100 }), { pnl: 100, roiPct: 0 });
});
