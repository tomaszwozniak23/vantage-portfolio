/**
 * Schema validation, input sanitization, and HTML escaping for VANTAGE.
 * Prevents XSS, NaN/Infinity corruption, and prototype pollution on JSON import.
 */

export const ALLOWED_CURRENCIES = new Set(['USD', 'EUR', 'PLN', 'GBP']);
export const ALLOWED_SIDES = new Set(['LONG', 'SHORT']);
export const ALLOWED_DEPOSIT_TYPES = new Set(['deposit', 'withdrawal']);
export const MAX_ITEMS_PER_COLLECTION = 10_000;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function isPlainObject(val) {
    if (val === null || typeof val !== 'object' || Array.isArray(val)) return false;
    const proto = Object.getPrototypeOf(val);
    return proto === Object.prototype || proto === null;
}

function requireFiniteNumber(val, fieldName, { min = -Infinity, max = Infinity } = {}) {
    if (typeof val !== 'number' || !Number.isFinite(val)) {
        throw new Error(`Invalid ${fieldName}: expected finite number.`);
    }
    if (val < min || val > max) {
        throw new Error(`Invalid ${fieldName}: out of allowed range.`);
    }
    return val;
}

function sanitizeText(val, maxLen = 500) {
    if (val === undefined || val === null) return '';
    if (typeof val !== 'string') throw new Error('Expected string field.');
    return val.trim().slice(0, maxLen);
}

function requireDate(val, fieldName) {
    if (typeof val !== 'string' || !ISO_DATE_RE.test(val)) {
        throw new Error(`Invalid ${fieldName}: expected YYYY-MM-DD.`);
    }
    const [y, m, d] = val.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) {
        throw new Error(`Invalid ${fieldName}: nonexistent calendar date.`);
    }
    return val;
}

export function sanitizeId(rawId, prefix, index) {
    if (typeof rawId === 'string' && SAFE_ID_RE.test(rawId)) {
        return rawId;
    }
    throw new Error(`Invalid ${prefix} id at index ${index}: only [A-Za-z0-9_-] allowed.`);
}

function validatePosition(item, idx) {
    if (!isPlainObject(item)) throw new Error(`Position #${idx} must be an object.`);
    const ticker = sanitizeText(item.ticker, 24).toUpperCase();
    if (!ticker) throw new Error(`Position #${idx} is missing ticker.`);

    return {
        id: sanitizeId(item.id, 'position', idx),
        ticker,
        category: sanitizeText(item.category || 'Equities', 40) || 'Equities',
        openDate: requireDate(item.openDate, `positions[${idx}].openDate`),
        entryAmount: requireFiniteNumber(Number(item.entryAmount), `positions[${idx}].entryAmount`, { min: 0 }),
        currentValue: requireFiniteNumber(Number(item.currentValue), `positions[${idx}].currentValue`, { min: 0 }),
        deductCash: item.deductCash !== false,
        thesis: sanitizeText(item.thesis, 2000)
    };
}

function validateTrade(item, idx) {
    if (!isPlainObject(item)) throw new Error(`Trade #${idx} must be an object.`);
    const ticker = sanitizeText(item.ticker, 24).toUpperCase();
    if (!ticker) throw new Error(`Trade #${idx} is missing ticker.`);

    const side = typeof item.side === 'string' ? item.side.toUpperCase() : 'LONG';
    if (!ALLOWED_SIDES.has(side)) {
        throw new Error(`Trade #${idx} has invalid side: ${side}.`);
    }

    return {
        id: sanitizeId(item.id, 'trade', idx),
        ticker,
        side,
        category: sanitizeText(item.category || 'Equities', 40) || 'Equities',
        openDate: requireDate(item.openDate, `trades[${idx}].openDate`),
        closeDate: requireDate(item.closeDate, `trades[${idx}].closeDate`),
        entryAmount: requireFiniteNumber(Number(item.entryAmount), `trades[${idx}].entryAmount`, { min: 0 }),
        exitAmount: requireFiniteNumber(Number(item.exitAmount), `trades[${idx}].exitAmount`, { min: 0 }),
        tag: sanitizeText(item.tag || 'Discretionary', 60) || 'Discretionary',
        thesis: sanitizeText(item.thesis, 2000),
        review: sanitizeText(item.review, 2000)
    };
}

function validateDeposit(item, idx) {
    if (!isPlainObject(item)) throw new Error(`Cash flow #${idx} must be an object.`);
    const type = typeof item.type === 'string' ? item.type.toLowerCase() : '';
    if (!ALLOWED_DEPOSIT_TYPES.has(type)) {
        throw new Error(`Cash flow #${idx} has invalid type.`);
    }

    return {
        id: sanitizeId(item.id, 'deposit', idx),
        type,
        date: requireDate(item.date, `deposits[${idx}].date`),
        amount: requireFiniteNumber(Number(item.amount), `deposits[${idx}].amount`, { min: 0.01 }),
        note: sanitizeText(item.note, 300)
    };
}

/**
 * Strictly validates and normalizes a raw parsed portfolio object.
 * Returns a fresh, clean state object or throws an Error describing the violation.
 */
export function validatePortfolioData(raw) {
    if (!isPlainObject(raw)) {
        throw new Error('Root JSON payload must be an object.');
    }
    if (!Array.isArray(raw.positions) || !Array.isArray(raw.trades)) {
        throw new Error('Missing required arrays: positions and trades.');
    }
    const depositsRaw = raw.deposits === undefined ? [] : raw.deposits;
    if (!Array.isArray(depositsRaw)) {
        throw new Error('Field deposits must be an array.');
    }
    if (
        raw.positions.length > MAX_ITEMS_PER_COLLECTION ||
        raw.trades.length > MAX_ITEMS_PER_COLLECTION ||
        depositsRaw.length > MAX_ITEMS_PER_COLLECTION
    ) {
        throw new Error('Import exceeds maximum allowed item count.');
    }

    const currency = typeof raw.currency === 'string' ? raw.currency.toUpperCase() : 'USD';
    if (!ALLOWED_CURRENCIES.has(currency)) {
        throw new Error(`Unsupported currency: ${currency}.`);
    }

    const positions = raw.positions.map((item, idx) => validatePosition(item, idx));
    const trades = raw.trades.map((item, idx) => validateTrade(item, idx));
    const deposits = depositsRaw.map((item, idx) => validateDeposit(item, idx));

    const checkUnique = (arr, label) => {
        const seen = new Set();
        for (const el of arr) {
            if (seen.has(el.id)) throw new Error(`Duplicate ${label} id: ${el.id}`);
            seen.add(el.id);
        }
    };
    checkUnique(positions, 'position');
    checkUnique(trades, 'trade');
    checkUnique(deposits, 'deposit');

    return { currency, positions, trades, deposits };
}
