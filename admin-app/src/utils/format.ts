import { Language } from '../types';

export function formatTHB(value: number, language: Language = 'th'): string {
  return new Intl.NumberFormat(language === 'th' ? 'th-TH' : 'en-US', {
    style: 'currency', currency: 'THB', maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);
}

export function formatUSD(value: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(Number.isFinite(value) ? value : 0);
}

export function formatNumber(value: number, digits = 0): string {
  return new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Number.isFinite(value) ? value : 0);
}

export function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return `${prefix}_${crypto.randomUUID()}`;
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function makeQuotationNo(): string {
  const date = new Date();
  const y = date.getFullYear().toString().slice(-2);
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `OMG-BH-${y}${m}${d}-${suffix}`;
}

export function formatDate(value: string | Date, language: Language): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat(language === 'th' ? 'th-TH' : 'en-GB', {
    day: 'numeric', month: 'long', year: 'numeric',
  }).format(date);
}

/** Thai currency words. Round to satang once, then read integer digits. */
export function thaiBahtText(amount: number): string {
  const satangTotal = Math.round((amount + Number.EPSILON) * 100);
  if (!Number.isSafeInteger(satangTotal) || satangTotal < 0) return '';
  const digit = ['ศูนย์','หนึ่ง','สอง','สาม','สี่','ห้า','หก','เจ็ด','แปด','เก้า'];
  const place = ['','สิบ','ร้อย','พัน','หมื่น','แสน'];
  function readInteger(n: number, prior = false): string {
    if (n >= 1000000) {
      const high = Math.floor(n / 1000000), low = n % 1000000;
      return readInteger(high, prior) + 'ล้าน' + (low ? readInteger(low, true) : '');
    }
    if (n === 0) return digit[0];
    return String(n).split('').map((s, index, digits) => {
      const d = Number(s), p = digits.length - index - 1;
      if (!d) return '';
      if (p === 0 && d === 1 && (n > 1 || prior)) return 'เอ็ด';
      if (p === 1 && d === 1) return 'สิบ';
      if (p === 1 && d === 2) return 'ยี่สิบ';
      return digit[d] + place[p];
    }).join('');
  }
  const baht = Math.floor(satangTotal / 100), satang = satangTotal % 100;
  return (baht || !satang ? readInteger(baht) + 'บาท' : '') + (satang ? readInteger(satang) + 'สตางค์' : 'ถ้วน');
}
