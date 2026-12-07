const API = 'https://api.dhan.co';
const SCRIP_MASTER_URL = 'https://images.dhan.co/api-data/api-scrip-master.csv';

let scripCache = null;
let scripCacheAt = 0;
const SCRIP_TTL_MS = 6 * 60 * 60 * 1000;

async function loadScripMap() {
  if (scripCache && Date.now() - scripCacheAt < SCRIP_TTL_MS) return scripCache;
  const res = await fetch(SCRIP_MASTER_URL, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`Dhan scrip master ${res.status}`);
  const text = await res.text();
  const lines = text.split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) throw new Error('Dhan scrip master empty');

  const header = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
  const idx = (name) => header.findIndex((h) => h.toLowerCase() === name.toLowerCase());
  const iSym = idx('SEM_TRADING_SYMBOL') >= 0 ? idx('SEM_TRADING_SYMBOL') : idx('SYMBOL_NAME');
  const iId = idx('SEM_SMST_SECURITY_ID') >= 0 ? idx('SEM_SMST_SECURITY_ID') : idx('SECURITY_ID');
  const iExch = idx('SEM_EXM_EXCH_ID') >= 0 ? idx('SEM_EXM_EXCH_ID') : idx('EXCH_ID');
  const iSeg = idx('SEM_SEGMENT') >= 0 ? idx('SEM_SEGMENT') : idx('SEGMENT');
  const iInst = idx('SEM_INSTRUMENT_NAME') >= 0 ? idx('SEM_INSTRUMENT_NAME') : idx('INSTRUMENT');

  const map = new Map();
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const exch = String(cols[iExch] || '').toUpperCase();
    const seg = String(cols[iSeg] || '').toUpperCase();
    const inst = String(cols[iInst] || '').toUpperCase();
    if (!exch.includes('NSE') && exch !== 'NSE') continue;
    if (seg && !seg.includes('E') && seg !== 'EQ' && !seg.includes('CASH')) {
      // keep EQ / E / CASH-like; skip FUT/OPT when clearly marked
      if (inst.includes('FUT') || inst.includes('OPT')) continue;
    }
    if (inst && (inst.includes('FUT') || inst.includes('OPT') || inst.includes('INDEX'))) {
      // still allow INDEX for NIFTY later via dedicated IDs if present
      if (!inst.includes('EQ') && !inst.includes('ES') && !inst.includes('INDEX')) continue;
    }
    const sym = String(cols[iSym] || '')
      .toUpperCase()
      .replace(/-EQ$/, '')
      .replace(/\s+/g, '');
    const sid = Number(cols[iId]);
    if (!sym || !Number.isFinite(sid)) continue;
    if (!map.has(sym)) map.set(sym, sid);
  }

  scripCache = map;
  scripCacheAt = Date.now();
  return map;
}

export function createDhanAdapter({ session, secrets } = {}) {
  const clientId = String(session?.clientId || secrets?.clientId || '').trim();
  const accessToken = String(session?.accessToken || secrets?.accessToken || '').trim();

  async function post(path, body) {
    if (!clientId || !accessToken) {
      throw new Error('Dhan session incomplete. Reconnect Dhan in BYOK.');
    }
    const res = await fetch(`${API}${path}`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'access-token': accessToken,
        'client-id': clientId
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || data.error || `Dhan ${res.status}`);
    }
    return data;
  }

  return {
    id: 'dhan',
    label: 'Dhan',

    async init() {
      if (!clientId || !accessToken) {
        throw new Error('Dhan BYOK session missing clientId/accessToken.');
      }
      // Warm scrip map in background — failures are non-fatal until first quote
      loadScripMap().catch(() => {});
    },

    async getQuotes(symbols = []) {
      const map = await loadScripMap();
      const ids = [];
      const idToSymbol = new Map();

      for (const symbol of symbols.slice(0, 40)) {
        const raw = String(symbol).toUpperCase();
        const key = raw.replace(/\s+/g, '');
        if (key === 'NIFTY50' || key === 'NIFTY') continue;
        const sid = map.get(key) || map.get(raw);
        if (!sid) continue;
        ids.push(sid);
        idToSymbol.set(String(sid), raw);
      }
      if (!ids.length) return [];

      const body = await post('/v2/marketfeed/ltp', { NSE_EQ: ids });
      const data = body?.data || body || {};
      const nse = data.NSE_EQ || data['NSE_EQ'] || {};
      const ticks = [];

      for (const [sid, row] of Object.entries(nse)) {
        const ltp = Number(row?.last_price || row?.LTP || row?.ltp || 0);
        if (!ltp) continue;
        const sym = idToSymbol.get(String(sid)) || sid;
        const open = Number(row?.open || row?.OHLC?.open || ltp);
        ticks.push({
          symbol: sym,
          currentPrice: ltp,
          open,
          high: Number(row?.high || row?.OHLC?.high || ltp),
          low: Number(row?.low || row?.OHLC?.low || ltp),
          close: ltp,
          change: Number((((ltp - open) / (open || 1)) * 100).toFixed(2)),
          volume: Number(row?.volume || 0),
          source: 'dhan'
        });
      }
      return ticks;
    },

    async fetchHistoricalCandles(_symbol, _opts = {}) {
      return [];
    }
  };
}
