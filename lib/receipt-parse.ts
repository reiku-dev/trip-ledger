// Turns the text read off a receipt into a store name, a total and the items on it.
// Tuned for Philippine receipts (₱, "AMOUNT DUE", 10% service charge, VAT lines), but works on most.

export interface ParsedReceipt { merchant: string; total: number | null; items: { name: string; amt: number }[]; service: number }

const AMT = /(?:₱|PHP|Php|P)?\s*(-?\d{1,3}(?:[,\s]\d{3})+(?:[.,]\d{2})|-?\d+[.,]\d{2})\s*[A-Z]{0,2}\s*$/;
const num = (s: string) => parseFloat(s.replace(/\s/g, '').replace(/,(?=\d{3}\b)/g, '').replace(',', '.'));
const SKIP = /\b(sub\s*-?total|vat|vatable|exempt|zero[\s-]*rated|tax|change|cash|tender|card|gcash|maya|paymaya|visa|master|discount|senior|pwd|sc\/pwd|qty|items?\s*sold|no\.?\s*of|balance|rounding|amount\s*paid|points?|reward|tin\b|min\b|sn\b|or\s*#|invoice|table|pax|server|cashier|guest|date|time)\b/i;
const TOTAL = /(grand\s*total|total\s*amount\s*due|amount\s*due|total\s*due|total\s*sales?|net\s*total|total\s*bill|\btotal\b)/i;
const SERVICE = /(service\s*charge|svc\.?\s*chg|svc\b|s\.\s*c\.)/i;
const HEADER = /(official\s*receipt|sales\s*invoice|vat\s*reg|non[\s-]*vat|tin[:\s]|min[:\s]|serial|permit|accred|address|tel\.?|contact|www\.|\.com|operated\s*by)/i;

export function parseReceipt(text: string): ParsedReceipt {
  const lines = text.split(/\r?\n/).map(l => l.replace(/\s{2,}/g, ' ').trim()).filter(Boolean);
  const merchant = (lines.find(l => /[A-Za-z]{3,}/.test(l) && !HEADER.test(l) && (l.match(/\d/g) || []).length < 4) || '').replace(/[^\w&'.\- ]+/g, '').trim().slice(0, 40);

  let total: number | null = null, totalIdx = -1, rank = 0, service = 0;
  lines.forEach((l, i) => {
    const m = l.match(AMT);
    if (!m) return;
    const v = num(m[1]);
    if (SERVICE.test(l) && v > 0) { service = v; return; }
    if (!TOTAL.test(l) || /sub\s*-?total|total\s*(qty|items?|discount|vat)/i.test(l)) return;
    const r = /grand|amount\s*due|total\s*due|total\s*amount/i.test(l) ? 3 : /net|bill|sales/i.test(l) ? 2 : 1;
    if (r > rank || (r === rank && v > (total ?? 0))) { total = v; totalIdx = i; rank = r; }
  });
  if (total === null) {
    const all = lines.map(l => l.match(AMT)).filter(Boolean).map(m => num(m![1])).filter(v => v > 0 && v < 1e6);
    if (all.length) total = Math.max(...all);
  }

  const items: { name: string; amt: number }[] = [];
  const end = totalIdx >= 0 ? totalIdx : lines.length;
  for (let i = 0; i < end; i++) {
    const l = lines[i];
    const m = l.match(AMT);
    if (!m || SKIP.test(l) || TOTAL.test(l) || SERVICE.test(l) || HEADER.test(l)) continue;
    const v = num(m[1]);
    let name = l.slice(0, m.index).replace(/^\s*\d+\s*[xX@]?\s+/, '').replace(/\s+\d+(?:\.\d+)?\s*[xX@]\s*[\d.,]+\s*$/, '').replace(/[^\w&'()./\- ]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!/[A-Za-z]{2,}/.test(name) || !(v > 0)) continue;
    const qty = l.match(/^\s*(\d+)\s*[xX@]?\s+/);
    if (qty && +qty[1] > 1 && +qty[1] < 50) name = `${name} ×${qty[1]}`;
    items.push({ name: name.slice(0, 60), amt: Math.round(v * 100) / 100 });
  }
  // Drop the item list if it obviously doesn't belong to this total.
  const sum = items.reduce((a, b) => a + b.amt, 0);
  const ok = total !== null && items.length >= 2 && sum <= (total as number) * 1.02 && sum >= (total as number) * 0.6;
  return { merchant, total, items: ok ? items : [], service: ok ? service : 0 };
}
