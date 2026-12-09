import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { writeFileSync } from 'node:fs';
import { normalize } from '../lib/ledger';
import { tripWorkbook } from '../lib/trip-xlsx';
import { excelDate, sheetName } from '../lib/xlsx';

const T = normalize({ id: 't', name: 'Japan <Tokyo> & "Osaka"', members: ['Rey', 'Ronna', 'Jed/Kim'], cur: 'JPY', rate: 0.37, view: 'PHP',
  expenses: [{ id: 'e1', desc: 'Ramen & gyoza', amt: 3000, cur: 'JPY', paid: 'Rey', split: ['Rey', 'Ronna', 'Jed/Kim'], at: Date.UTC(2026, 11, 20, 4) }],
  payments: [{ id: 'p1', from: 'Ronna', to: 'Rey', amt: 370, cur: 'PHP', at: Date.UTC(2026, 11, 21, 4) }] } as never);

describe('Excel export', () => {
  it('makes a valid workbook with summary, expenses, payments and one sheet per person', () => {
    const bytes = tripWorkbook(T);
    if (process.env.XLSX_OUT) writeFileSync(process.env.XLSX_OUT, bytes);
    const z = unzipSync(bytes);
    const wb = strFromU8(z['xl/workbook.xml']);
    expect([...wb.matchAll(/name="([^"]+)"/g)].map(m => m[1])).toEqual(['Summary', 'Expenses', 'Payments', 'Rey', 'Ronna', 'Jed Kim']);
    const exp = strFromU8(z['xl/worksheets/sheet2.xml']);
    expect(exp).toContain('Ramen &amp; gyoza');
    expect(exp).toContain(`<v>${excelDate('2026-12-20')}</v>`);
    expect(strFromU8(z['xl/worksheets/sheet1.xml'])).toContain('Japan &lt;Tokyo&gt; &amp; &quot;Osaka&quot;');
  });
  it('dates and sheet names follow Excel rules', () => {
    expect(excelDate('1970-01-01')).toBe(25569);
    expect(sheetName('a/b:c?d*e[f]g'.repeat(5)).length).toBeLessThanOrEqual(31);
  });
});
