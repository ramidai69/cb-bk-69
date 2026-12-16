export function numberToWords(num: number): string {
  if (isNaN(num) || num <= 0) return 'Zero';
  const ones = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function convertChunk(n: number): string {
    if (n === 0) return '';
    if (n < 20) return ones[n];
    if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 !== 0 ? ' ' + ones[n % 10] : '');
    return ones[Math.floor(n / 100)] + ' Hundred' + (n % 100 !== 0 ? ' ' + convertChunk(n % 100) : '');
  }

  const intPart = Math.floor(num);
  if (intPart === 0) return 'Zero';

  const thousands = ['', 'Thousand', 'Million', 'Billion'];
  let chunkIdx = 0;
  let temp = intPart;
  const parts: string[] = [];

  while (temp > 0) {
    const chunk = temp % 1000;
    if (chunk !== 0) {
      const chunkStr = convertChunk(chunk);
      const label = thousands[chunkIdx];
      parts.unshift(label ? `${chunkStr} ${label}` : chunkStr);
    }
    temp = Math.floor(temp / 1000);
    chunkIdx++;
  }

  return parts.join(' ');
}

/**
 * Formats ONLY the actual transferred principal amount in words (excluding transaction fees & VAT).
 */
export function amountToWords(num: number): string {
  const safeNum = isNaN(num) || num < 0 ? 0 : num;
  const intPart = Math.floor(safeNum);
  const centsPart = Math.round((safeNum - intPart) * 100);
  const intWords = numberToWords(intPart);
  const centsWords = centsPart > 0 ? numberToWords(centsPart) : 'zero';
  return `${intWords} ETB and ${centsWords} Cents .`;
}

/**
 * Word-wraps receipt field values cleanly without breaking mid-word when possible.
 */
export function wrapReceiptLines(text: string, maxCharsPerLine: number, maxLines = 2): string[] {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxCharsPerLine || maxLines <= 1) return [clean];

  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].join(' ');
        lines.push(rest);
        return lines;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Formats receipt transaction date in authentic CBEBirr format: YYYY-MM-DD HH:MM
 */
export function formatReceiptDateDisplay(raw?: string): string {
  const str = String(raw || '').trim();
  if (!str || str === '-') return '-';

  const ymdMatch = str.match(/^(\d{4})[-/](\d{2})[-/](\d{2})(?:\s+(\d{2}):(\d{2})(?::\d{2})?)?/);
  if (ymdMatch) {
    const [, yyyy, mm, dd, hh = '00', min = '00'] = ymdMatch;
    return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
  }

  const dmyMatch = str.match(/^(\d{2})[-/](\d{2})[-/](\d{4})(?:\s+(\d{2}):(\d{2})(?::\d{2})?)?/);
  if (dmyMatch) {
    const [, dd, mm, yyyy, hh = '00', min = '00'] = dmyMatch;
    return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
  }

  const d = new Date(str);
  if (isNaN(d.getTime())) return str;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

