'use client';

import {
  BANK_USSD_CONFIG_MAP,
  buildSharedUssdDialUri,
} from '@/lib/bank-ussd-configs';

export type DashenTransferChannel = 'dashen' | 'other_banks' | 'other_wallets' | 'phone_number';

export interface DashenBankItem {
  id: string;
  name: string;
  image: string;
}

export interface DashenWalletItem {
  id: string;
  name: string;
  image: string;
}

export interface DashenSavedReceiver {
  id: string;
  accountNumber: string;
  accountName: string;
  bankId?: string;
  bankName?: string;
  walletId?: string;
  walletName?: string;
}

export interface DashenTransactionItem {
  id: string;
  title: string;
  date: string;
  amount: string | number;
  type: 'credit' | 'debit';
  ref?: string;
  account?: string;
  receiverName?: string;
  orderId?: string;
  status?: string;
  debitAccountType?: string;
  creditAccountType?: string;
  bank?: string;
  reason?: string;
  budget?: string;
  serviceCharge?: string | number;
  vat?: string | number;
  totalCharges?: string | number;
  totalPaidAmount?: string | number;
}

export interface DashenUssdProfile {
  id: string;
  label: string;
  template: string;
  isDefault?: boolean;
}

export const DASHEN_DEFAULT_INTERNAL_USSD: DashenUssdProfile = {
  id: 'default-dashen-ussd',
  label: 'Dashen *847# (Default)',
  template: '*847# -> 1 -> {account}',
  isDefault: true,
};

export const DASHEN_DEFAULT_PHONE_USSD: DashenUssdProfile = {
  id: 'default-dashen-phone-ussd',
  label: 'Phone *847# (Default)',
  template: '*847# -> 1 -> {account}',
  isDefault: true,
};

export const DASHEN_DEFAULT_WALLET_USSD: DashenUssdProfile = {
  id: 'default-dashen-wallet-ussd',
  label: 'Telebirr *127# / M-PESA *733# (Auto)',
  template: '*127# / *733# -> {account}',
  isDefault: true,
};

export const DASHEN_DEFAULT_BANK_USSD: DashenUssdProfile = {
  id: 'default-dashen-bank-ussd',
  label: 'Other Banks *733# (M-PESA Auto)',
  template: '*733# -> {bank} -> {account}',
  isDefault: true,
};

export const DASHEN_CBE847_BANK_USSD: DashenUssdProfile = {
  id: 'cbe847-dashen-bank-ussd',
  label: 'CBEBirr *847# (Other Banks)',
  template: '*847# -> 2 -> 3 -> {bank} -> {account}',
  isDefault: false,
};

export const DASHEN_BUDGETS = [
  { id: 1, name: 'House', amount: '10,000 ETB', img: '/dashen-assets/House.png' },
  { id: 2, name: 'Loan', amount: '5,000 ETB', img: '/dashen-assets/Loan.png' },
  { id: 3, name: 'Groceries', amount: '2,000 ETB', img: '/dashen-assets/Grocerry.png' },
  { id: 4, name: 'Food', amount: '6,000 ETB', img: '/dashen-assets/Food.png' },
  { id: 5, name: 'Transport', amount: '1,500 ETB', img: '/dashen-assets/Transport.png' },
  { id: 6, name: 'Other', amount: '1,000 ETB', img: '/dashen-assets/Transport%20(1).png' },
];

export const DASHEN_BANKS: DashenBankItem[] = [
  { id: 'cbe', name: 'Commercial Bank of Ethiopia', image: '/dashen-assets/CommercialB.png' },
  { id: 'awash', name: 'Awash International Bank', image: '/dashen-assets/AwashB.png' },
  { id: 'abyssinia', name: 'Bank of Abyssinia', image: '/dashen-assets/AbyssiniaB.png' },
  { id: 'amhara', name: 'Amhara Bank', image: '/dashen-assets/AmharaB.png' },
  { id: 'zemen', name: 'Zemen Bank', image: '/dashen-assets/ZemenB.png' },
  { id: 'dashen', name: 'Dashen Bank', image: '/dashen-assets/DashenB.png' },
  { id: 'abay', name: 'Abay Bank', image: '/assets/banks/bank_abay.png' },
  { id: 'addis_intl', name: 'Addis International Bank', image: '/assets/banks/bank_addis_international.png' },
  { id: 'ahadu', name: 'Ahadu Bank', image: '/assets/banks/bank_ahadu.png' },
  { id: 'berhan', name: 'Berhan International Bank', image: '/assets/banks/bank_berhan.png' },
  { id: 'bunna', name: 'Bunna International Bank', image: '/assets/banks/bank_bunna.png' },
  { id: 'cooperative_oromia', name: 'Cooperative Bank of Oromia', image: '/assets/banks/bank_cooperative_oromia.png' },
  { id: 'debub_global', name: 'Debub Global Bank', image: '/assets/banks/bank_debub_global.png' },
  { id: 'enat', name: 'Enat Bank', image: '/assets/banks/bank_enat.png' },
  { id: 'gada', name: 'Gada Bank', image: '/assets/banks/bank_gada.png' },
  { id: 'goh_betoch', name: 'Goh Betoch', image: '/assets/banks/bank_goh_betoch.png' },
  { id: 'hibret', name: 'Hibret Bank', image: '/assets/banks/bank_hibret.png' },
  { id: 'hijira', name: 'Hijira Bank', image: '/assets/banks/bank_hijira.png' },
  { id: 'lion', name: 'Lion Bank', image: '/assets/banks/bank_lion.png' },
  { id: 'nib', name: 'Nib International Bank', image: '/assets/banks/bank_nib.png' },
  { id: 'nisr_microfinance', name: 'Nisr Micro Finance', image: '/assets/banks/bank_nisr_microfinance.png' },
  { id: 'omo', name: 'Omo Bank', image: '/assets/banks/bank_omo.png' },
  { id: 'oromia', name: 'Oromia Bank', image: '/assets/banks/bank_oromia.png' },
  { id: 'rammis', name: 'Rammis Bank', image: '/assets/banks/bank_rammis.png' },
  { id: 'sahal', name: 'Sahal Bank', image: '/assets/banks/bank_sahal.png' },
  { id: 'sidama', name: 'Sidama Bank', image: '/assets/banks/bank_sidama.png' },
  { id: 'siinqee', name: 'Siinqee Bank', image: '/assets/banks/bank_siinqee.png' },
  { id: 'siket', name: 'Siket Bank', image: '/assets/banks/bank_siket.png' },
  { id: 'tsedey', name: 'Tsedey Bank', image: '/assets/banks/bank_tsedey.png' },
  { id: 'tsehay', name: 'Tsehay Bank', image: '/assets/banks/bank_tsehay.png' },
  { id: 'wegagen', name: 'Wegagen Bank', image: '/assets/banks/bank_wegagen.png' },
  { id: 'zamzam', name: 'ZamZam Bank', image: '/assets/banks/bank_zamzam.png' },
];

export const DASHEN_WALLETS: DashenWalletItem[] = [
  { id: 'wallet_telebirr', name: 'TELEBIRR', image: '/assets/wallets/wallet_telebirr.png' },
  { id: 'wallet_mpesa', name: 'MPESA', image: '/assets/wallets/wallet_mpesa.png' },
  { id: 'wallet_coopay_ebirr', name: 'Coopay E-Birr', image: '/assets/wallets/wallet_coopay_ebirr.png' },
  { id: 'wallet_ahadu_ebirr', name: 'Ahadu E-Birr', image: '/assets/wallets/wallet_ahadu_ebirr.png' },
  { id: 'wallet_nib_ebirr', name: 'NIB EBIRR', image: '/assets/wallets/wallet_nib_ebirr.png' },
  { id: 'wallet_wegagen_ebirr', name: 'Wegagen E-Birr', image: '/assets/wallets/wallet_wegagen_ebirr.png' },
  { id: 'wallet_kacha_dfs', name: 'Kacha DFS', image: '/assets/wallets/wallet_kacha_dfs.png' },
  { id: 'wallet_yaya', name: 'Yaya Wallet', image: '/assets/wallets/wallet_yaya.png' },
  { id: 'wallet_halal_pay', name: 'Halal Pay', image: '/assets/wallets/wallet_halal_pay.png' },
  { id: 'wallet_sahay_pay', name: 'SAHAY PAY', image: '/assets/wallets/wallet_sahay_pay.png' },
  { id: 'wallet_hcash', name: 'H-CASH', image: '/assets/wallets/wallet_hcash.png' },
  { id: 'wallet_vitabirr', name: 'VitaBirr Financial Services SC', image: '/assets/wallets/wallet_vitabirr.png' },
  { id: 'wallet_nisir', name: 'Nisir Micro Finance', image: '/assets/wallets/wallet_nisir.png' },
  { id: 'wallet_vision_fund', name: 'Vision Fund MF', image: '/assets/wallets/wallet_vision_fund.png' },
  { id: 'wallet_decsi', name: 'DECSI-Microfinance', image: '/assets/wallets/wallet_decsi.png' },
  { id: 'wallet_amigos_saccos', name: 'Amigos SACCOS Ltd', image: '/assets/wallets/wallet_amigos_saccos.png' },
  { id: 'wallet_kaafi_mf', name: 'KAAFI Micro Finance', image: '/assets/wallets/wallet_kaafi_mf.png' },
  { id: 'wallet_rays_mf', name: 'Rays Micro Finance', image: '/assets/wallets/wallet_rays_mf.png' },
  { id: 'wallet_metemamen_mfi', name: 'Metemamen MFI', image: '/assets/wallets/wallet_metemamen_mfi.png' },
  { id: 'wallet_dire_mf', name: 'DIRE Micro Finance', image: '/assets/wallets/wallet_dire_mf.png' },
  { id: 'wallet_sahal_mfi', name: 'Sahal MFI', image: '/assets/wallets/wallet_sahal_mfi.png' },
  { id: 'wallet_digaf_mf', name: 'Digaf Micro Credit Provider S.C', image: '/assets/wallets/wallet_digaf_mf.png' },
  { id: 'wallet_one_mf', name: 'One Micro Finance', image: '/assets/wallets/wallet_one_mf.png' },
  { id: 'wallet_dedebit_mfi', name: 'Dedebit MFI', image: '/assets/wallets/wallet_dedebit_mfi.png' },
  { id: 'wallet_yehulu_saccos', name: 'Yehulu SACCOS', image: '/assets/wallets/wallet_yehulu_saccos.png' },
];

export function sanitizeDashenReceiverName(rawName: string): string {
  const cleaned = String(rawName || '')
    .replace(/\b99\s*(?:ቀጣይ(?:\s*ገጽ)?|Next(?:\s*Page)?).*$/i, '')
    .replace(
      /(?:^|\s)(?:ይላኩ|ለ?መላክ|ለ?ማውጣት|ያረጋግጡ|ያስገቡ|እርግጠኛ(?:\s*ነዎት)?|1\s*[.):\-]?\s*(?:ok|yes|confirm|continue|ቀጥል|አዎ|እሺ)|0\s*[.):\-]?\s*(?:cancel|abort|no|ሰርዝ|አቋርጥ|አይ))(?:\s|$).*$/i,
      ''
    )
    .replace(/\s+/g, ' ')
    .trim()
    .replace(
      /^(?:የኢትዮጵያ\s*ንግድ\s*ባንክ\s*(?:ወደ|ለ)?|Commercial\s*Bank\s*of\s*Ethiopia\s*(?:to|for)?|CBE\s*Birr\s*(?:to|ወደ|ለ)?|CBEBirr\s*(?:to|ወደ|ለ)?|CBE\s*(?:to|ወደ|ለ)?|ወደ|ለ|To|For)\s*[:\-–—]?\s*/i,
      ''
    )
    .replace(/^[\s.:,;\-–—()?!]+|[\s.:,;\-–—()?!]+$/g, '')
    .trim();
  if (!cleaned || cleaned.length < 2) return '';
  if (!/[A-Za-z\u1200-\u137F]/.test(cleaned)) return '';
  if (
    /(?:^|\s)(?:መላክ|ለመላክ|ይላኩ|ላክ|ማውጣት|ለማውጣት|ያስገቡ|ያረጋግጡ|እርግጠኛ|ነዎት|እባክዎ|ይምረጡ|ቀጥል|ቀጣይ|አቋርጥ|ሰርዝ|ለመሰረዝ|ለመመለስ|ይቅር|ዝጋ|አዎ|አይ|እሺ|ወደ|ለ|ብር|ገንዘብ|ሂሳብ|ሒሳብ|አካውንት|ቁጥር|ስልክ|ሞባይል|ተቀባይ|ተቀባዩ|ባለቤት|መጠን|ፒን|ሚስጥር|ባንክ|ሲቢኢ|ሲቢኢብር|ቴሌብር|ይጠብቁ|ስህተት|ይቅርታ|ክፍያ)(?:\s|$)/.test(
      cleaned
    )
  ) {
    return '';
  }
  const lower = cleaned.toLowerCase();
  if (/^cbe\s*customer$/i.test(cleaned) || /^dashen\s*customer$/i.test(cleaned)) return '';
  if (
    lower === 'to' ||
    lower === 'for' ||
    lower === 'cbe' ||
    lower === 'send' ||
    lower === 'transfer' ||
    lower === 'confirm' ||
    lower === 'cancel' ||
    lower.includes('bank account') ||
    lower.includes('accountname') ||
    lower.includes('account name') ||
    lower.includes('account number')
  ) {
    return '';
  }
  return cleaned;
}

export function generateDashenTxRef(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const dd = String(now.getDate()).padStart(2, '0');
  return `FT${yy}${dd}DS${suffix}`.slice(0, 12);
}

export function calculateDashenTransferFees(amount: number, isExternal: boolean): {
  serviceCharge: number;
  taxAmount: number;
  totalCharges: number;
  totalDeductions: number;
} {
  const val = Math.max(0, Number.isFinite(amount) ? amount : 0);
  if (!isExternal || val <= 0) {
    return {
      serviceCharge: 0,
      taxAmount: 0,
      totalCharges: 0,
      totalDeductions: val,
    };
  }
  const serviceCharge = Number(Math.max(1, val * 0.005).toFixed(2));
  const taxAmount = Number((serviceCharge * 0.15).toFixed(2));
  const totalCharges = Number((serviceCharge + taxAmount).toFixed(2));
  const totalDeductions = Number((val + totalCharges).toFixed(2));
  return { serviceCharge, taxAmount, totalCharges, totalDeductions };
}

export function formatDashenAmount(num: number): string {
  const val = typeof num === 'number' && !isNaN(num) ? num : 0;
  return val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatDashenUssdDialUri(
  template: string,
  account: string,
  amount: string,
  isDefault?: boolean,
  mode: 'cbe_account' | 'phone_number' | 'other_banks' | 'other_wallets' = 'cbe_account',
  entityId?: string
): string {
  return buildSharedUssdDialUri(template, account, amount, isDefault, mode, entityId);
}

export function formatDashenUssdPreview(
  template: string,
  isDefault?: boolean,
  mode: 'cbe_account' | 'phone_number' | 'other_banks' | 'other_wallets' = 'cbe_account',
  entityId?: string
): string {
  if (mode === 'other_banks' && isDefault) {
    const cfg = entityId ? BANK_USSD_CONFIG_MAP[entityId] : undefined;
    if (cfg?.mpesaSupported) return cfg.defaultTemplate;
    return '*733# -> Send Money -> Other Bank';
  }
  if (mode === 'other_wallets' && isDefault) {
    return entityId === 'wallet_mpesa'
      ? '*733# -> Send to M-PESA -> Phone'
      : '*127# -> Send Money -> Telebirr Phone';
  }
  return template || '*847# -> {account}';
}
