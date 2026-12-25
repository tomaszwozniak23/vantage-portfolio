import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { escapeHtml, validatePortfolioData } from '../js/validation.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('rejects XSS payloads injected inside position/trade/deposit IDs', () => {
    const malicious = {
        currency: 'USD',
        positions: [
            {
                id: "p1');alert(document.domain);//",
                ticker: 'SPY',
                category: 'ETF',
                openDate: '2026-11-04',
                entryAmount: 1000,
                currentValue: 1100,
                deductCash: true,
                thesis: 'x'
            }
        ],
        trades: [],
        deposits: []
    };
    assert.throws(() => validatePortfolioData(malicious), /Invalid position id/);
});

test('rejects invalid dates, negative amounts, NaN, unsupported currency, and duplicate IDs', () => {
    const base = () => ({
        currency: 'USD',
        positions: [],
        trades: [
            {
                id: 'tr_1',
                ticker: 'NVDA',
                side: 'LONG',
                category: 'Equities',
                openDate: '2026-11-01',
                closeDate: '2026-11-05',
                entryAmount: 1000,
                exitAmount: 1200,
                tag: 'Target Hit'
            }
        ],
        deposits: []
    });

    assert.doesNotThrow(() => validatePortfolioData(base()));

    const badDate = base();
    badDate.trades[0].closeDate = '2026-02-30';
    assert.throws(() => validatePortfolioData(badDate), /nonexistent calendar date/);

    const badAmt = base();
    badAmt.trades[0].entryAmount = -10;
    assert.throws(() => validatePortfolioData(badAmt), /out of allowed range/);

    const badNaN = base();
    badNaN.trades[0].exitAmount = Number.NaN;
    assert.throws(() => validatePortfolioData(badNaN), /finite number/);

    const badCurr = base();
    badCurr.currency = 'BTC';
    assert.throws(() => validatePortfolioData(badCurr), /Unsupported currency/);

    const dupIds = base();
    dupIds.trades.push({ ...dupIds.trades[0] });
    assert.throws(() => validatePortfolioData(dupIds), /Duplicate trade id/);
});

test('escapeHtml neutralizes HTML tags, quotes, and single quotes', () => {
    const escaped = escapeHtml(`<img src=x onerror="alert('xss')">`);
    assert.ok(!escaped.includes('<') && !escaped.includes('>') && !escaped.includes("'"));
});

test('index.html and js/app.js contain zero inline event handlers (onclick/onchange/oninput/onsubmit)', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const appJs = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');
    const inlineRe = /\bon(click|change|input|submit|keydown|keyup|mouseover|mouseout)\s*=/i;

    assert.equal(inlineRe.test(html), false, 'Found forbidden inline handler in index.html');
    assert.equal(inlineRe.test(appJs), false, 'Found forbidden inline handler in js/app.js');
});

test('repository sample vantage_data.json passes strict schema validation', () => {
    const sample = JSON.parse(fs.readFileSync(path.join(ROOT, 'vantage_data.json'), 'utf8'));
    const validated = validatePortfolioData(sample);
    assert.equal(validated.currency, 'USD');
    assert.equal(validated.positions.length, 1);
    assert.equal(validated.trades.length, 1);
    assert.equal(validated.deposits.length, 1);
});
