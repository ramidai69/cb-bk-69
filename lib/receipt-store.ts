import fs from 'fs';
import {
  fsGetDocument,
  fsListCollection,
  fsSetDocument,
  isFirestoreServerConfigured,
} from './firestore-admin';

export interface StoredReceipt {
  ref: string;
  amt: string;
  date: string;
  rec: string;
  name: string;
  user: string;
  acc: string;
  reason: string;
  bank?: string;
  status?: string;
  orderId?: string;
  serviceCharge?: string;
  vat?: string;
  totalCharges?: string;
  totalPaidAmount?: string;
  brand?: 'cbebirr' | 'dashen';
}

/**
 * Exact URL & parameters decoded verbatim from the untouched original PNG QR codes
 * (public/assets/cbe_authentic_receipt_qr_exact.png, public/screens/receipt_page.png,
 * and public/screens/official_receipt_hq.png).
 */
export const ORIGINAL_QR_URL = 'https://cbepay1.cbe.com.et/aureceipt';
export const ORIGINAL_QR_TID = 'DJM51SKYIQ3';
export const ORIGINAL_QR_PH = '';

const LATEST_KEY = '__LATEST__';
const STORAGE_FILE = '/tmp/cbe_receipts.json';
const RECEIPTS_COLLECTION = 'receipts';
const SYSTEM_OWNER_ID = 'system_owner';

// In-memory cache (starts completely clean with zero hardcoded personal seeds)
const memoryStore = new Map<string, StoredReceipt>();
let lastLoadedMtime = 0;

// Default fallback for any unknown reference
export const DEFAULT_RECEIPT: StoredReceipt = {
  ref: '',
  amt: '0.00',
  date: '',
  rec: '',
  name: '',
  user: 'CBEBirr Customer',
  acc: '',
  reason: 'Wallet Transfer',
  status: 'Completed',
  orderId: '',
};

const INITIAL_SEEDS: StoredReceipt[] = [];

for (const seed of INITIAL_SEEDS) {
  memoryStore.set(seed.ref, seed);
}

function sanitizeDocId(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_\-]/g, '_')
    .slice(0, 128);
}

function syncFromDisk(): void {
  try {
    if (!fs.existsSync(STORAGE_FILE)) return;
    const stat = fs.statSync(STORAGE_FILE);
    if (stat.mtimeMs <= lastLoadedMtime) return;
    const raw = fs.readFileSync(STORAGE_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    for (const [k, v] of Object.entries(parsed)) {
      memoryStore.set(k, v as StoredReceipt);
    }
    lastLoadedMtime = stat.mtimeMs;
  } catch {
    // ignore
  }
}

syncFromDisk();

/**
 * Extracts a TID / ref from either a raw ID or the full scanned QR URL.
 */
export function extractReceiptRef(input: string): string {
  if (!input) return '';
  const trimmed = input.trim();
  if (trimmed.includes('://') || trimmed.includes('?')) {
    try {
      const urlObj = new URL(
        trimmed.startsWith('http')
          ? trimmed
          : `https://cbepay1.cbe.com.et${trimmed.startsWith('/') ? '' : '/'}${trimmed}`
      );
      return (
        urlObj.searchParams.get('TID') ||
        urlObj.searchParams.get('tid') ||
        urlObj.searchParams.get('ref') ||
        ''
      ).trim();
    } catch {
      // fall through
    }
  }
  return trimmed;
}

function hasRichReceiptFields(r?: StoredReceipt | null): boolean {
  if (!r || !r.ref) return false;
  const amtNum = parseFloat(String(r.amt || '0'));
  return Number.isFinite(amtNum) && amtNum > 0 && Boolean(r.rec || r.name);
}

function mergeReceiptFields(
  existing: StoredReceipt | undefined,
  incoming: StoredReceipt
): StoredReceipt {
  if (!existing || existing.ref.toUpperCase() !== incoming.ref.toUpperCase()) {
    return incoming;
  }
  const incAmtNum = parseFloat(String(incoming.amt || '0'));
  const extAmtNum = parseFloat(String(existing.amt || '0'));
  const keepExistingAmt = !(Number.isFinite(incAmtNum) && incAmtNum > 0) && Number.isFinite(extAmtNum) && extAmtNum > 0;
  const pickStr = (incVal?: string, extVal?: string): string => {
    const inc = String(incVal || '').trim();
    const ext = String(extVal || '').trim();
    return inc || ext;
  };
  const pickUser = (incVal?: string, extVal?: string): string => {
    const inc = String(incVal || '').trim();
    const ext = String(extVal || '').trim();
    const isDefault = (v: string) => !v || /^cbe\s*birr\s*customer$/i.test(v);
    if (!isDefault(inc)) return inc;
    if (!isDefault(ext)) return ext;
    return inc || ext || 'CBEBirr Customer';
  };
  return {
    ref: incoming.ref || existing.ref,
    orderId: pickStr(incoming.orderId, existing.orderId) || incoming.ref,
    amt: keepExistingAmt ? existing.amt : incoming.amt || existing.amt || '0.00',
    date: pickStr(incoming.date, existing.date),
    rec: pickStr(incoming.rec, existing.rec),
    name: pickStr(incoming.name, existing.name),
    user: pickUser(incoming.user, existing.user),
    acc: pickStr(incoming.acc, existing.acc),
    reason: pickStr(incoming.reason, existing.reason) || 'Wallet Transfer',
    bank: pickStr(incoming.bank, existing.bank) || undefined,
    status: pickStr(incoming.status, existing.status) || 'Completed',
    serviceCharge: pickStr(incoming.serviceCharge, existing.serviceCharge) || undefined,
    vat: pickStr(incoming.vat, existing.vat) || undefined,
    totalCharges: pickStr(incoming.totalCharges, existing.totalCharges) || undefined,
    totalPaidAmount: pickStr(incoming.totalPaidAmount, existing.totalPaidAmount) || undefined,
    brand:
      incoming.brand === 'dashen' || existing.brand === 'dashen'
        ? incoming.brand || existing.brand
        : undefined,
  };
}

function cacheReceiptLocally(normalized: StoredReceipt): void {
  const cleanRef = normalized.ref.trim();
  memoryStore.set(cleanRef, normalized);
  memoryStore.set(cleanRef.toUpperCase(), normalized);
  memoryStore.set(cleanRef.toLowerCase(), normalized);
  memoryStore.set(LATEST_KEY, normalized);

  if (normalized.orderId) {
    const oId = normalized.orderId.trim();
    memoryStore.set(oId, normalized);
    memoryStore.set(oId.toUpperCase(), normalized);
  }

  if (cleanRef.length >= 8) {
    const upper = cleanRef.toUpperCase();
    memoryStore.set(upper.slice(-8), normalized);
    memoryStore.set(upper.slice(0, 8), normalized);
  }
  if (cleanRef.toUpperCase().startsWith('FT') && cleanRef.length >= 10) {
    memoryStore.set(cleanRef.slice(2, 10).toUpperCase(), normalized);
  }

  if (memoryStore.size > 600) {
    for (const key of memoryStore.keys()) {
      if (memoryStore.size <= 600) break;
      if (key === LATEST_KEY || key === ORIGINAL_QR_TID) continue;
      memoryStore.delete(key);
    }
  }

  try {
    const obj: Record<string, StoredReceipt> = {};
    for (const [k, v] of memoryStore.entries()) {
      obj[k] = v;
    }
    fs.writeFileSync(STORAGE_FILE, JSON.stringify(obj, null, 2), 'utf-8');
    lastLoadedMtime = fs.statSync(STORAGE_FILE).mtimeMs;
  } catch {
    // ignore
  }
}

function buildFirestoreReceiptRecord(receiptId: string, normalized: StoredReceipt): Record<string, unknown> {
  const now = new Date();
  return {
    receiptId,
    ref: String(normalized.ref || '').slice(0, 64),
    orderId: String(normalized.orderId || normalized.ref || '').slice(0, 64),
    amt: String(normalized.amt || '0.00').slice(0, 32),
    date: String(normalized.date || '').slice(0, 64),
    rec: String(normalized.rec || '').slice(0, 64),
    name: String(normalized.name || '').slice(0, 120),
    user: String(normalized.user || 'CBEBirr Customer').slice(0, 120),
    acc: String(normalized.acc || '').slice(0, 64),
    reason: String(normalized.reason || 'Wallet Transfer').slice(0, 200),
    bank: String(normalized.bank || '').slice(0, 80),
    status: String(normalized.status || 'Completed').slice(0, 32),
    serviceCharge: String(normalized.serviceCharge || '').slice(0, 32),
    vat: String(normalized.vat || '').slice(0, 32),
    totalCharges: String(normalized.totalCharges || '').slice(0, 32),
    totalPaidAmount: String(normalized.totalPaidAmount || '').slice(0, 32),
    ...(normalized.brand ? { brand: normalized.brand } : {}),
    ownerId: SYSTEM_OWNER_ID,
    createdAt: now,
    updatedAt: now,
  };
}

function parseFirestoreReceiptDoc(doc: Record<string, unknown> | null): StoredReceipt | null {
  if (!doc || !doc.ref) return null;
  return {
    ref: String(doc.ref || ''),
    orderId: doc.orderId ? String(doc.orderId) : undefined,
    amt: String(doc.amt || '0.00'),
    date: String(doc.date || ''),
    rec: String(doc.rec || ''),
    name: String(doc.name || ''),
    user: String(doc.user || 'CBEBirr Customer'),
    acc: String(doc.acc || ''),
    reason: String(doc.reason || 'Wallet Transfer'),
    bank: doc.bank ? String(doc.bank) : undefined,
    status: doc.status ? String(doc.status) : 'Completed',
    serviceCharge: doc.serviceCharge ? String(doc.serviceCharge) : undefined,
    vat: doc.vat ? String(doc.vat) : undefined,
    totalCharges: doc.totalCharges ? String(doc.totalCharges) : undefined,
    totalPaidAmount: doc.totalPaidAmount ? String(doc.totalPaidAmount) : undefined,
    brand: doc.brand === 'dashen' ? 'dashen' : doc.brand === 'cbebirr' ? 'cbebirr' : undefined,
  };
}

function buildReceiptLookupKeys(clean: string, isOriginalOrLatest: boolean): string[] {
  if (isOriginalOrLatest) return [LATEST_KEY];
  const keys = new Set<string>();
  const upper = sanitizeDocId(clean);
  if (upper) keys.add(upper);
  if (upper.startsWith('FT') && upper.length >= 10) {
    keys.add(upper.slice(2, 10));
  }
  if (upper.length >= 8) {
    keys.add(upper.slice(-8));
    keys.add(upper.slice(0, 8));
  }
  return Array.from(keys);
}

async function persistReceiptToFirestore(normalized: StoredReceipt): Promise<boolean> {
  if (!isFirestoreServerConfigured()) return false;
  const cleanRef = normalized.ref.trim();
  const keys = new Set<string>();
  const primaryKey = sanitizeDocId(cleanRef);
  if (primaryKey) keys.add(primaryKey);

  if (normalized.orderId) {
    const oKey = sanitizeDocId(normalized.orderId);
    if (oKey) keys.add(oKey);
  }
  const upperRef = sanitizeDocId(cleanRef);
  if (upperRef.startsWith('FT') && upperRef.length >= 10) {
    keys.add(upperRef.slice(2, 10));
  }
  if (upperRef.length >= 8) {
    keys.add(upperRef.slice(0, 8));
  }
  keys.add(LATEST_KEY);

  const keyList = Array.from(keys);
  const results = await Promise.allSettled(
    keyList.map((key) =>
      fsSetDocument(RECEIPTS_COLLECTION, key, buildFirestoreReceiptRecord(key, normalized))
    )
  );
  const primaryIdx = primaryKey ? keyList.indexOf(primaryKey) : 0;
  const primaryRes = primaryIdx >= 0 ? results[primaryIdx] : results[0];
  return Boolean(primaryRes && primaryRes.status === 'fulfilled' && primaryRes.value === true);
}

export function saveReceipt(data: StoredReceipt): void {
  if (!data || !data.ref) return;
  syncFromDisk();

  const cleanRef = data.ref.trim();
  const existing = memoryStore.get(cleanRef) || memoryStore.get(cleanRef.toUpperCase());
  const normalized = mergeReceiptFields(existing, { ...data, ref: cleanRef });
  if (hasRichReceiptFields(existing) && !hasRichReceiptFields(normalized)) return;
  cacheReceiptLocally(normalized);
  void persistReceiptToFirestore(normalized).catch(() => {});
}

export async function saveReceiptAsync(data: StoredReceipt): Promise<boolean> {
  if (!data || !data.ref) return false;
  syncFromDisk();

  const cleanRef = data.ref.trim();
  const existing = memoryStore.get(cleanRef) || memoryStore.get(cleanRef.toUpperCase());
  const normalized = mergeReceiptFields(existing, { ...data, ref: cleanRef });
  if (hasRichReceiptFields(existing) && !hasRichReceiptFields(normalized)) return true;
  cacheReceiptLocally(normalized);
  return await persistReceiptToFirestore(normalized).catch(() => false);
}

export async function saveReceiptIfMissingOrEnrichAsync(data: StoredReceipt): Promise<boolean> {
  if (!data || !data.ref) return false;
  syncFromDisk();

  const cleanRef = data.ref.trim();
  const localExisting = memoryStore.get(cleanRef) || memoryStore.get(cleanRef.toUpperCase());
  let serverExisting: StoredReceipt | undefined = localExisting;

  if (!serverExisting && isFirestoreServerConfigured()) {
    const key = sanitizeDocId(cleanRef);
    if (key) {
      const fsDoc = await fsGetDocument<Record<string, unknown>>(RECEIPTS_COLLECTION, key).catch(() => null);
      const parsed = parseFirestoreReceiptDoc(fsDoc);
      if (parsed) serverExisting = parsed;
    }
  }

  const incomingHasRich = hasRichReceiptFields(data);
  if (hasRichReceiptFields(serverExisting) && serverExisting?.date && serverExisting?.acc && !incomingHasRich) {
    return true;
  }

  // Merge: prefer existing receipt's rich fields when server already has them, enrich any missing fields
  const merged = serverExisting
    ? mergeReceiptFields({ ...data, ref: cleanRef }, serverExisting)
    : { ...data, ref: cleanRef };

  if (
    serverExisting &&
    merged.amt === serverExisting.amt &&
    merged.rec === serverExisting.rec &&
    merged.name === serverExisting.name &&
    merged.date === serverExisting.date &&
    merged.acc === serverExisting.acc &&
    merged.bank === serverExisting.bank &&
    merged.serviceCharge === serverExisting.serviceCharge
  ) {
    cacheReceiptLocally(serverExisting);
    return true;
  }

  cacheReceiptLocally(merged);
  return await persistReceiptToFirestore(merged).catch(() => false);
}

function receiptMatchesRefExact(r: StoredReceipt, upper: string): boolean {
  const rRef = String(r.ref || '').trim().toUpperCase();
  const rOrder = String(r.orderId || '').trim().toUpperCase();
  if (rRef === upper || (rOrder && rOrder === upper)) return true;
  if (rRef.startsWith('FT') && rRef.length >= 10 && rRef.slice(2, 10) === upper) return true;
  if (rRef.length >= 8 && rRef.slice(0, 8) === upper) return true;
  if (upper.startsWith('FT') && upper.length >= 10 && rRef === upper.slice(2, 10)) return true;
  return false;
}

export function getReceipt(ref: string): StoredReceipt {
  syncFromDisk();

  const clean = extractReceiptRef(ref);

  // When scanned from the untouched original PNG QR code (TID=DJM51SKYIQ3),
  // or requesting the latest transaction, return the latest live transaction if saved.
  if (
    !clean ||
    clean.toUpperCase() === ORIGINAL_QR_TID ||
    clean === LATEST_KEY ||
    clean.toLowerCase() === 'latest'
  ) {
    const latest = memoryStore.get(LATEST_KEY);
    if (latest) return latest;
    return memoryStore.get(ORIGINAL_QR_TID) || DEFAULT_RECEIPT;
  }

  if (memoryStore.has(clean)) return memoryStore.get(clean)!;
  const upper = clean.toUpperCase();
  if (memoryStore.has(upper)) return memoryStore.get(upper)!;
  if (upper.startsWith('FT') && upper.length >= 10 && memoryStore.has(upper.slice(2, 10))) {
    return memoryStore.get(upper.slice(2, 10))!;
  }
  if (upper.length >= 8 && memoryStore.has(upper.slice(-8))) {
    return memoryStore.get(upper.slice(-8))!;
  }
  if (upper.length >= 8 && memoryStore.has(upper.slice(0, 8))) {
    return memoryStore.get(upper.slice(0, 8))!;
  }

  // Exact/derived ref match across stored entries (never match arbitrary unrelated substrings)
  for (const [k, v] of memoryStore.entries()) {
    if (k === LATEST_KEY) continue;
    if (receiptMatchesRefExact(v, upper)) {
      return v;
    }
  }

  return { ...DEFAULT_RECEIPT, ref: clean };
}

export function formatIsoToReceiptDate(ms: number): string {
  // Ethiopia Time (Africa/Addis_Ababa, UTC+3) so Vercel UTC containers match user local receipt time
  const eth = new Date((ms || Date.now()) + 3 * 3600_000);
  const DD = String(eth.getUTCDate()).padStart(2, '0');
  const MM = String(eth.getUTCMonth() + 1).padStart(2, '0');
  const YYYY = eth.getUTCFullYear();
  const HH = String(eth.getUTCHours()).padStart(2, '0');
  const mm = String(eth.getUTCMinutes()).padStart(2, '0');
  const ss = String(eth.getUTCSeconds()).padStart(2, '0');
  return `${DD}-${MM}-${YYYY} ${HH}:${mm}:${ss}`;
}

export async function getReceiptAsync(ref: string): Promise<StoredReceipt> {
  const local = getReceipt(ref);
  const clean = extractReceiptRef(ref);
  const isOriginalOrLatest =
    !clean ||
    clean.toUpperCase() === ORIGINAL_QR_TID ||
    clean === LATEST_KEY ||
    clean.toLowerCase() === 'latest';

  const hasRichLocalData =
    Boolean(local.rec) &&
    Boolean(local.date) &&
    Boolean(local.amt) &&
    parseFloat(String(local.amt)) > 0;

  if (hasRichLocalData || !isFirestoreServerConfigured()) {
    return local;
  }

  try {
    const lookupKeys = buildReceiptLookupKeys(clean, isOriginalOrLatest);

    for (const key of lookupKeys) {
      const fsDoc = await fsGetDocument<Record<string, unknown>>(RECEIPTS_COLLECTION, key);
      const parsed = parseFirestoreReceiptDoc(fsDoc);
      if (parsed && parsed.amt && parseFloat(String(parsed.amt)) > 0) {
        cacheReceiptLocally(parsed);
        return parsed;
      }
    }

    const cleanUpper = clean.toUpperCase();

    // Fallback 1: Direct doc lookup in device_transactions, then newest-first ordered scan
    let matchedTx: Record<string, unknown> | null = null;
    if (!isOriginalOrLatest) {
      for (const key of lookupKeys) {
        const directTx = await fsGetDocument<Record<string, unknown>>('device_transactions', key);
        if (directTx && directTx.ref) {
          matchedTx = directTx;
          break;
        }
      }
    }
    if (!matchedTx) {
      const txDocs = await fsListCollection<Record<string, unknown>>(
        'device_transactions',
        200,
        'createdAtMs desc',
        3
      );
      if (txDocs && txDocs.length > 0) {
        matchedTx = isOriginalOrLatest
          ? txDocs.sort((a, b) => Number(b.createdAtMs || 0) - Number(a.createdAtMs || 0))[0]
          : txDocs.find((t) => {
              const tRef = String(t.ref || '').trim().toUpperCase();
              const tId = String(t.txId || '').trim().toUpperCase();
              return (
                tRef === cleanUpper ||
                tId === cleanUpper ||
                (tRef.startsWith('FT') && tRef.length >= 10 && tRef.slice(2, 10) === cleanUpper) ||
                (tRef.length >= 8 && tRef.slice(0, 8) === cleanUpper) ||
                (cleanUpper.startsWith('FT') && cleanUpper.length >= 10 && tRef === cleanUpper.slice(2, 10))
              );
            }) || null;
      }
    }

    if (matchedTx) {
      const amtNum = Number(matchedTx.amount || 0);
      const totalDeducted = Number(matchedTx.totalDeducted || amtNum);
      const extra = Math.max(0, totalDeducted - amtNum);
      const sc = extra > 0 ? +(extra / 1.15).toFixed(2) : 0;
      const vatVal = extra > 0 ? +(extra - sc).toFixed(2) : 0;

      const mapped: StoredReceipt = {
        ref: String(matchedTx.ref || clean || ORIGINAL_QR_TID),
        orderId: String(matchedTx.ref || matchedTx.txId || clean),
        amt: amtNum.toFixed(2),
        date: formatIsoToReceiptDate(Number(matchedTx.createdAtMs || Date.now())),
        rec: String(matchedTx.recipientAccount || ''),
        name: String(matchedTx.recipientName || ''),
        user: String(matchedTx.senderName || 'CBEBirr Customer'),
        acc: String(matchedTx.senderPhone || matchedTx.senderAccount || ''),
        reason: String(matchedTx.reason || 'Wallet Transfer'),
        bank: matchedTx.destBank ? String(matchedTx.destBank) : undefined,
        status: String(matchedTx.status || 'Completed'),
        serviceCharge: sc > 0 ? sc.toFixed(2) : undefined,
        vat: vatVal > 0 ? vatVal.toFixed(2) : undefined,
        totalPaidAmount: totalDeducted > 0 ? totalDeducted.toFixed(2) : undefined,
      };
      cacheReceiptLocally(mapped);
      void persistReceiptToFirestore(mapped).catch(() => {});
      return mapped;
    }

    // Fallback 2: Ordered scan of sms_messages if receipts and device_transactions missed
    const smsDocs = await fsListCollection<Record<string, unknown>>(
      'sms_messages',
      200,
      'createdAtMs desc',
      3
    );
    if (smsDocs && smsDocs.length > 0) {
      const matchedSms = isOriginalOrLatest
        ? smsDocs.find((m) => Boolean(m.isBank && (m.txnId || m.reference)))
        : smsDocs.find((m) => {
            if (!m.isBank) return false;
            const sTxn = String(m.txnId || '').trim().toUpperCase();
            const sRef = String(m.reference || '').trim().toUpperCase();
            return (
              (sTxn && sTxn === cleanUpper) ||
              (sRef && sRef === cleanUpper) ||
              (sRef.startsWith('FT') && sRef.length >= 10 && sRef.slice(2, 10) === cleanUpper) ||
              (cleanUpper.startsWith('FT') && cleanUpper.length >= 10 && sTxn === cleanUpper.slice(2, 10))
            );
          });

      if (matchedSms) {
        let parsedAcc = String(matchedSms.userPhone || '');
        if (!parsedAcc && matchedSms.receiptUrl) {
          try {
            const u = new URL(String(matchedSms.receiptUrl));
            parsedAcc = u.searchParams.get('PH') || u.searchParams.get('acc') || '';
          } catch {}
        }
        const recAcc = String(matchedSms.recipientAccount || '');
        const isPhoneRec = recAcc.startsWith('09') || recAcc.startsWith('07');
        const destBank = matchedSms.destBank ? String(matchedSms.destBank) : undefined;
        const amtNum = parseFloat(String(matchedSms.amount || '0')) || 0;
        const mapped: StoredReceipt = {
          ref: String(matchedSms.reference || matchedSms.txnId || clean || ORIGINAL_QR_TID),
          orderId: String(matchedSms.txnId || matchedSms.reference || clean),
          amt: amtNum.toFixed(2),
          date: formatIsoToReceiptDate(Number(matchedSms.createdAtMs || Date.now())),
          rec: recAcc,
          name: String(matchedSms.recipient || ''),
          user: String(matchedSms.fullName || 'CBEBirr Customer'),
          acc: parsedAcc,
          reason:
            String(matchedSms.reason || '') ||
            (destBank
              ? `Transfer to ${destBank}`
              : isPhoneRec
              ? 'Wallet Transfer'
              : 'Customer transfer to CBE account'),
          bank: destBank,
          status: 'Completed',
          serviceCharge: matchedSms.serviceCharge ? String(matchedSms.serviceCharge) : undefined,
          vat: matchedSms.vat ? String(matchedSms.vat) : undefined,
          totalPaidAmount: matchedSms.totalPaid ? String(matchedSms.totalPaid) : undefined,
        };
        cacheReceiptLocally(mapped);
        void persistReceiptToFirestore(mapped).catch(() => {});
        return mapped;
      }
    }
  } catch {
    // fallback to local
  }

  return local;
}
