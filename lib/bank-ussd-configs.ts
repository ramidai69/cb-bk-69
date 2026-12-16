export interface UssdProfileItem {
  id: string;
  label: string;
  template: string;
  isDefault?: boolean;
}

export interface BankUssdConfig {
  bankId: string;
  mpesaSupported: boolean;
  mpesaMenuNumber: number;
  mpesaPage: number;
  amharicName: string;
  nameHints: string;
  cbe847Supported: boolean;
  cbe847MenuNumber: number;
  cbe847Page: number;
  cbe847MenuPath: string;
  cbe847NameHints: string;
  cbe847DefaultTemplate: string;
  minAccountLength: number;
  maxAccountLength: number;
  sampleAccount: string;
  defaultTemplate: string;
}

export const DEFAULT_CBE_USSD_PROFILE: UssdProfileItem = {
  id: 'ussd-default-cbe',
  label: 'CBEBirr Default (*847*1*2*)',
  template: '*847*1*2*{account}#',
  isDefault: true,
};

export const SAFARICOM_CBE_USSD_PROFILE: UssdProfileItem = {
  id: 'ussd-safaricom-cbe',
  label: 'Safaricom M-PESA (*733*3*1*1*)',
  template: '*733*3*1*1*{account}*{amount}#',
  isDefault: false,
};

export const DEFAULT_PHONE_USSD_PROFILE_CFG: UssdProfileItem = {
  id: 'ussd-default-phone',
  label: 'Send Money Default (*847*1*1*)',
  template: '*847*1*1*{phone}#',
  isDefault: true,
};

export const TELEBIRR_PHONE_USSD_PROFILE_CFG: UssdProfileItem = {
  id: 'ussd-telebirr-phone',
  label: 'Telebirr (*127*2*1*1*)',
  template: '*127*2*1*1*{phone}#',
  isDefault: false,
};

export const DEFAULT_WALLET_USSD_PROFILE_CFG: UssdProfileItem = {
  id: 'ussd-default-wallet',
  label: 'Auto Per-Wallet (*127# / *733#)',
  template: '*127*2*1*1*{phone}#',
  isDefault: true,
};

export const DEFAULT_BANK_USSD_PROFILE_CFG: UssdProfileItem = {
  id: 'ussd-default-bank',
  label: 'Safaricom M-PESA Per-Bank (*733#)',
  template: '*733*3*1*{bankMenu}*{account}*5#',
  isDefault: false,
};

export const CBEBIRR_BANK_USSD_PROFILE_CFG: UssdProfileItem = {
  id: 'ussd-cbebirr-bank',
  label: 'CBEBirr Per-Bank (*847#)',
  template: '*847*1*4*{bankMenuPath}*{account}#',
  isDefault: true,
};

export const BANK_USSD_CONFIGS: BankUssdConfig[] = [
  // Page 1 of *847# (1=Abay, 2=Addis, 3=Ahadu, 4=Amhara, 5=Awash, 6=Abyssinia, 7=Berhan)
  {
    bankId: 'abay',
    mpesaSupported: true,
    mpesaMenuNumber: 9,
    mpesaPage: 2,
    amharicName: 'ዓባይ ባንክ',
    nameHints: 'ዓባይ|አባይ|abay',
    cbe847Supported: true,
    cbe847MenuNumber: 1,
    cbe847Page: 1,
    cbe847MenuPath: '1',
    cbe847NameHints: 'abay|ዓባይ|አባይ',
    cbe847DefaultTemplate: '*847*1*4*1*{account}#',
    minAccountLength: 10,
    maxAccountLength: 18,
    sampleAccount: '1000123456789',
    defaultTemplate: '*733*3*1*99*9*{account}*5#',
  },
  {
    bankId: 'addis_intl',
    mpesaSupported: true,
    mpesaMenuNumber: 14,
    mpesaPage: 3,
    amharicName: 'አዲስ ኢንተርናሽናል ባንክ',
    nameHints: 'አዲስ|addis',
    cbe847Supported: true,
    cbe847MenuNumber: 2,
    cbe847Page: 1,
    cbe847MenuPath: '2',
    cbe847NameHints: 'addis|አዲስ',
    cbe847DefaultTemplate: '*847*1*4*2*{account}#',
    minAccountLength: 9,
    maxAccountLength: 18,
    sampleAccount: '0012345678901',
    defaultTemplate: '*733*3*1*99*99*14*{account}*5#',
  },
  {
    bankId: 'ahadu',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'አሀዱ ባንክ',
    nameHints: 'አሀዱ|አሐዱ|ahadu',
    cbe847Supported: true,
    cbe847MenuNumber: 3,
    cbe847Page: 1,
    cbe847MenuPath: '3',
    cbe847NameHints: 'ahadu|አሀዱ|አሐዱ',
    cbe847DefaultTemplate: '*847*1*4*3*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*3*{account}#',
  },
  {
    bankId: 'amhara',
    mpesaSupported: true,
    mpesaMenuNumber: 4,
    mpesaPage: 1,
    amharicName: 'አማራ ባንክ',
    nameHints: 'አማራ|amhara',
    cbe847Supported: true,
    cbe847MenuNumber: 4,
    cbe847Page: 1,
    cbe847MenuPath: '4',
    cbe847NameHints: 'amhara|አማራ',
    cbe847DefaultTemplate: '*847*1*4*4*{account}#',
    minAccountLength: 10,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*733*3*1*4*{account}*5#',
  },
  {
    bankId: 'awash',
    mpesaSupported: true,
    mpesaMenuNumber: 2,
    mpesaPage: 1,
    amharicName: 'አዋሽ ባንክ',
    nameHints: 'አዋሽ|awash',
    cbe847Supported: true,
    cbe847MenuNumber: 5,
    cbe847Page: 1,
    cbe847MenuPath: '5',
    cbe847NameHints: 'awash|አዋሽ',
    cbe847DefaultTemplate: '*847*1*4*5*{account}#',
    minAccountLength: 10,
    maxAccountLength: 18,
    sampleAccount: '014251536119300',
    defaultTemplate: '*733*3*1*2*{account}*5#',
  },
  {
    bankId: 'abyssinia',
    mpesaSupported: true,
    mpesaMenuNumber: 3,
    mpesaPage: 1,
    amharicName: 'አቢሲኒያ ባንክ',
    nameHints: 'አቢሲኒያ|abyssinia',
    cbe847Supported: true,
    cbe847MenuNumber: 6,
    cbe847Page: 1,
    cbe847MenuPath: '6',
    cbe847NameHints: 'abyssinia|አቢሲኒያ',
    cbe847DefaultTemplate: '*847*1*4*6*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '123456789',
    defaultTemplate: '*733*3*1*3*{account}*5#',
  },
  {
    bankId: 'berhan',
    mpesaSupported: true,
    mpesaMenuNumber: 7,
    mpesaPage: 2,
    amharicName: 'ብርሃን ባንክ',
    nameHints: 'ብርሃን|berhan',
    cbe847Supported: true,
    cbe847MenuNumber: 7,
    cbe847Page: 1,
    cbe847MenuPath: '7',
    cbe847NameHints: 'berhan|ብርሃን|ብርሀን',
    cbe847DefaultTemplate: '*847*1*4*7*{account}#',
    minAccountLength: 10,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*733*3*1*99*7*{account}*5#',
  },
  // Page 2 of *847# (1=Bunna, 2=Cooperative, 3=Dashen, 4=Debub Global, 5=Enat, 6=Geda)
  {
    bankId: 'bunna',
    mpesaSupported: true,
    mpesaMenuNumber: 11,
    mpesaPage: 3,
    amharicName: 'ቡና ባንክ',
    nameHints: 'ቡና|bunna',
    cbe847Supported: true,
    cbe847MenuNumber: 1,
    cbe847Page: 2,
    cbe847MenuPath: '8*1',
    cbe847NameHints: 'bunna|ቡና',
    cbe847DefaultTemplate: '*847*1*4*8*1*{account}#',
    minAccountLength: 10,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*733*3*1*99*99*11*{account}*5#',
  },
  {
    bankId: 'cooperative_oromia',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'የኦሮሚያ ህብረት ስራ ባንክ',
    nameHints: 'cooperative|coop|ህብረት ስራ',
    cbe847Supported: true,
    cbe847MenuNumber: 2,
    cbe847Page: 2,
    cbe847MenuPath: '8*2',
    cbe847NameHints: 'cooperative|coop|ህብረት ስራ',
    cbe847DefaultTemplate: '*847*1*4*8*2*{account}#',
    minAccountLength: 10,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*2*{account}#',
  },
  {
    bankId: 'dashen',
    mpesaSupported: true,
    mpesaMenuNumber: 5,
    mpesaPage: 1,
    amharicName: 'ዳሽን ባንክ',
    nameHints: 'ዳሽን|dashen',
    cbe847Supported: true,
    cbe847MenuNumber: 3,
    cbe847Page: 2,
    cbe847MenuPath: '8*3',
    cbe847NameHints: 'dashen|ዳሽን',
    cbe847DefaultTemplate: '*847*1*4*8*3*{account}#',
    minAccountLength: 10,
    maxAccountLength: 16,
    sampleAccount: '5012345678901',
    defaultTemplate: '*733*3*1*5*{account}*5#',
  },
  {
    bankId: 'debub_global',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'ደቡብ ግሎባል ባንክ',
    nameHints: 'debub|global|ደቡብ',
    cbe847Supported: true,
    cbe847MenuNumber: 4,
    cbe847Page: 2,
    cbe847MenuPath: '8*4',
    cbe847NameHints: 'debub|global|ደቡብ',
    cbe847DefaultTemplate: '*847*1*4*8*4*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*4*{account}#',
  },
  {
    bankId: 'enat',
    mpesaSupported: true,
    mpesaMenuNumber: 13,
    mpesaPage: 3,
    amharicName: 'እናት ባንክ',
    nameHints: 'እናት|enat',
    cbe847Supported: true,
    cbe847MenuNumber: 5,
    cbe847Page: 2,
    cbe847MenuPath: '8*5',
    cbe847NameHints: 'enat|እናት',
    cbe847DefaultTemplate: '*847*1*4*8*5*{account}#',
    minAccountLength: 10,
    maxAccountLength: 18,
    sampleAccount: '0012345678901',
    defaultTemplate: '*733*3*1*99*99*13*{account}*5#',
  },
  {
    bankId: 'gada',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'ገዳ ባንክ',
    nameHints: 'geda|gada|ገዳ',
    cbe847Supported: true,
    cbe847MenuNumber: 6,
    cbe847Page: 2,
    cbe847MenuPath: '8*6',
    cbe847NameHints: 'geda|gada|ገዳ',
    cbe847DefaultTemplate: '*847*1*4*8*6*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*6*{account}#',
  },
  // Page 3 of *847# (1=Goh Betoch, 2=Hibret, 3=Hijira, 4=Nib, 5=Oromia, 6=Lion)
  {
    bankId: 'goh_betoch',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'ጎህ ቤቶች ባንክ',
    nameHints: 'goh betoch|goh|ጎህ',
    cbe847Supported: true,
    cbe847MenuNumber: 1,
    cbe847Page: 3,
    cbe847MenuPath: '8*7*1',
    cbe847NameHints: 'goh betoch|goh|ጎህ',
    cbe847DefaultTemplate: '*847*1*4*8*7*1*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*7*1*{account}#',
  },
  {
    bankId: 'hibret',
    mpesaSupported: true,
    mpesaMenuNumber: 10,
    mpesaPage: 2,
    amharicName: 'ኅብረት ባንክ',
    nameHints: 'ኅብረት|ህብረት|hibret|united',
    cbe847Supported: true,
    cbe847MenuNumber: 2,
    cbe847Page: 3,
    cbe847MenuPath: '8*7*2',
    cbe847NameHints: 'hibret|united|ኅብረት|ህብረት',
    cbe847DefaultTemplate: '*847*1*4*8*7*2*{account}#',
    minAccountLength: 10,
    maxAccountLength: 18,
    sampleAccount: '1000123456789',
    defaultTemplate: '*733*3*1*99*10*{account}*5#',
  },
  {
    bankId: 'hijira',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'ሂጅራ ባንክ',
    nameHints: 'hijira|hijra|ሂጅራ',
    cbe847Supported: true,
    cbe847MenuNumber: 3,
    cbe847Page: 3,
    cbe847MenuPath: '8*7*3',
    cbe847NameHints: 'hijira|hijra|ሂጅራ',
    cbe847DefaultTemplate: '*847*1*4*8*7*3*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*7*3*{account}#',
  },
  {
    bankId: 'nib',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'ንብ ባንክ',
    nameHints: 'nib|ንብ',
    cbe847Supported: true,
    cbe847MenuNumber: 4,
    cbe847Page: 3,
    cbe847MenuPath: '8*7*4',
    cbe847NameHints: 'nib|ንብ',
    cbe847DefaultTemplate: '*847*1*4*8*7*4*{account}#',
    minAccountLength: 10,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*7*4*{account}#',
  },
  {
    bankId: 'oromia',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'ኦሮሚያ ባንክ',
    nameHints: 'oromia bank|oromia|ኦሮሚያ ባንክ',
    cbe847Supported: true,
    cbe847MenuNumber: 5,
    cbe847Page: 3,
    cbe847MenuPath: '8*7*5',
    cbe847NameHints: 'oromia bank|oromia|ኦሮሚያ ባንክ',
    cbe847DefaultTemplate: '*847*1*4*8*7*5*{account}#',
    minAccountLength: 10,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*7*5*{account}#',
  },
  {
    bankId: 'lion',
    mpesaSupported: true,
    mpesaMenuNumber: 8,
    mpesaPage: 2,
    amharicName: 'አንበሳ ባንክ',
    nameHints: 'አንበሳ|lion',
    cbe847Supported: true,
    cbe847MenuNumber: 6,
    cbe847Page: 3,
    cbe847MenuPath: '8*7*6',
    cbe847NameHints: 'lion|anbesa|አንበሳ',
    cbe847DefaultTemplate: '*847*1*4*8*7*6*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '00123456789',
    defaultTemplate: '*733*3*1*99*8*{account}*5#',
  },
  // Page 4 of *847# (1=Tseday, 2=Tsehay, 3=Rammis, 4=Wegagen, 5=Zamzam, 6=Zemen)
  {
    bankId: 'tsedey',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'ጸደይ ባንክ',
    nameHints: 'tseday|tsedey|ጸደይ|ፀደይ',
    cbe847Supported: true,
    cbe847MenuNumber: 1,
    cbe847Page: 4,
    cbe847MenuPath: '8*7*7*1',
    cbe847NameHints: 'tseday|tsedey|ጸደይ|ፀደይ',
    cbe847DefaultTemplate: '*847*1*4*8*7*7*1*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*7*7*1*{account}#',
  },
  {
    bankId: 'tsehay',
    mpesaSupported: true,
    mpesaMenuNumber: 15,
    mpesaPage: 4,
    amharicName: 'ፀሀይ ባንክ',
    nameHints: 'ፀሀይ|ጸሀይ|ፀሐይ|tsehay',
    cbe847Supported: true,
    cbe847MenuNumber: 2,
    cbe847Page: 4,
    cbe847MenuPath: '8*7*7*2',
    cbe847NameHints: 'tsehay|ፀሀይ|ጸሀይ|ፀሐይ',
    cbe847DefaultTemplate: '*847*1*4*8*7*7*2*{account}#',
    minAccountLength: 10,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*733*3*1*99*99*99*15*{account}*5#',
  },
  {
    bankId: 'rammis',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'ራሚስ ባንክ',
    nameHints: 'rammis|ramis|ራሚስ',
    cbe847Supported: true,
    cbe847MenuNumber: 3,
    cbe847Page: 4,
    cbe847MenuPath: '8*7*7*3',
    cbe847NameHints: 'rammis|ramis|ራሚስ',
    cbe847DefaultTemplate: '*847*1*4*8*7*7*3*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*7*7*3*{account}#',
  },
  {
    bankId: 'wegagen',
    mpesaSupported: true,
    mpesaMenuNumber: 6,
    mpesaPage: 2,
    amharicName: 'ወጋገን ባንክ',
    nameHints: 'ወጋገን|wegagen',
    cbe847Supported: true,
    cbe847MenuNumber: 4,
    cbe847Page: 4,
    cbe847MenuPath: '8*7*7*4',
    cbe847NameHints: 'wegagen|ወጋገን',
    cbe847DefaultTemplate: '*847*1*4*8*7*7*4*{account}#',
    minAccountLength: 10,
    maxAccountLength: 16,
    sampleAccount: '0012345678901',
    defaultTemplate: '*733*3*1*99*6*{account}*5#',
  },
  {
    bankId: 'zamzam',
    mpesaSupported: true,
    mpesaMenuNumber: 16,
    mpesaPage: 4,
    amharicName: 'ዘምዘም ባንክ',
    nameHints: 'ዘምዘም|zamzam',
    cbe847Supported: true,
    cbe847MenuNumber: 5,
    cbe847Page: 4,
    cbe847MenuPath: '8*7*7*5',
    cbe847NameHints: 'zamzam|ዘምዘም',
    cbe847DefaultTemplate: '*847*1*4*8*7*7*5*{account}#',
    minAccountLength: 10,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*733*3*1*99*99*99*16*{account}*5#',
  },
  {
    bankId: 'zemen',
    mpesaSupported: true,
    mpesaMenuNumber: 12,
    mpesaPage: 3,
    amharicName: 'ዘመን ባንክ',
    nameHints: 'ዘመን|zemen',
    cbe847Supported: true,
    cbe847MenuNumber: 6,
    cbe847Page: 4,
    cbe847MenuPath: '8*7*7*6',
    cbe847NameHints: 'zemen|ዘመን',
    cbe847DefaultTemplate: '*847*1*4*8*7*7*6*{account}#',
    minAccountLength: 10,
    maxAccountLength: 18,
    sampleAccount: '1032410012345678',
    defaultTemplate: '*733*3*1*99*99*12*{account}*5#',
  },
  // Page 5 of *847# (1=Sahal, 2=Sidama, 3=Siket, [4=Shabelle], 5=Omo)
  {
    bankId: 'sahal',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'ሳሀል ባንክ',
    nameHints: 'sahal|ሳሀል|ሳሃል',
    cbe847Supported: true,
    cbe847MenuNumber: 1,
    cbe847Page: 5,
    cbe847MenuPath: '8*7*7*7*1',
    cbe847NameHints: 'sahal|ሳሀል|ሳሃል',
    cbe847DefaultTemplate: '*847*1*4*8*7*7*7*1*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*7*7*7*1*{account}#',
  },
  {
    bankId: 'sidama',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'ሲዳማ ባንክ',
    nameHints: 'sidama|ሲዳማ',
    cbe847Supported: true,
    cbe847MenuNumber: 2,
    cbe847Page: 5,
    cbe847MenuPath: '8*7*7*7*2',
    cbe847NameHints: 'sidama|ሲዳማ',
    cbe847DefaultTemplate: '*847*1*4*8*7*7*7*2*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*7*7*7*2*{account}#',
  },
  {
    bankId: 'siket',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'ስኬት ባንክ',
    nameHints: 'siket|ስኬት',
    cbe847Supported: true,
    cbe847MenuNumber: 3,
    cbe847Page: 5,
    cbe847MenuPath: '8*7*7*7*3',
    cbe847NameHints: 'siket|ስኬት',
    cbe847DefaultTemplate: '*847*1*4*8*7*7*7*3*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*7*7*7*3*{account}#',
  },
  {
    bankId: 'shabelle',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'ሸበሌ ባንክ',
    nameHints: 'shabelle|shebelle|ሸበሌ',
    cbe847Supported: true,
    cbe847MenuNumber: 4,
    cbe847Page: 5,
    cbe847MenuPath: '8*7*7*7*4',
    cbe847NameHints: 'shabelle|shebelle|ሸበሌ',
    cbe847DefaultTemplate: '*847*1*4*8*7*7*7*4*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*7*7*7*4*{account}#',
  },
  {
    bankId: 'omo',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'ኦሞ ባንክ',
    nameHints: 'omo|ኦሞ',
    cbe847Supported: true,
    cbe847MenuNumber: 5,
    cbe847Page: 5,
    cbe847MenuPath: '8*7*7*7*5',
    cbe847NameHints: 'omo|ኦሞ',
    cbe847DefaultTemplate: '*847*1*4*8*7*7*7*5*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*7*7*7*5*{account}#',
  },
];

export const BANK_USSD_CONFIG_MAP: Record<string, BankUssdConfig> = BANK_USSD_CONFIGS.reduce(
  (acc, item) => {
    acc[item.bankId] = item;
    return acc;
  },
  {} as Record<string, BankUssdConfig>
);

export interface DialerBankOption {
  num: string;
  bankId: string;
  label: string;
}

export const DIALER_BANK_PAGES: {
  page1: DialerBankOption[];
  page2: DialerBankOption[];
  page3: DialerBankOption[];
  page4: DialerBankOption[];
  page5: DialerBankOption[];
} = {
  page1: [
    { num: '1', bankId: 'abay', label: 'Abay Bank' },
    { num: '2', bankId: 'addis_intl', label: 'Addis Bank' },
    { num: '3', bankId: 'ahadu', label: 'Ahadu Bank' },
    { num: '4', bankId: 'amhara', label: 'Amhara Bank' },
    { num: '5', bankId: 'awash', label: 'Awash Bank' },
    { num: '6', bankId: 'abyssinia', label: 'Abyssinia Bank' },
    { num: '7', bankId: 'berhan', label: 'Berhan Bank' },
  ],
  page2: [
    { num: '1', bankId: 'bunna', label: 'Bunna Bank' },
    { num: '2', bankId: 'cooperative_oromia', label: 'Cooperative Bank' },
    { num: '3', bankId: 'dashen', label: 'Dashen Bank' },
    { num: '4', bankId: 'debub_global', label: 'Debub Global Bank' },
    { num: '5', bankId: 'enat', label: 'Enat Bank' },
    { num: '6', bankId: 'gada', label: 'Gada Bank' },
  ],
  page3: [
    { num: '1', bankId: 'goh_betoch', label: 'Goh Betoch Bank' },
    { num: '2', bankId: 'hibret', label: 'Hibret Bank' },
    { num: '3', bankId: 'hijira', label: 'Hijira Bank' },
    { num: '4', bankId: 'nib', label: 'Nib Bank' },
    { num: '5', bankId: 'oromia', label: 'Oromia Bank' },
    { num: '6', bankId: 'lion', label: 'Lion Bank' },
  ],
  page4: [
    { num: '1', bankId: 'tsedey', label: 'Tsedey Bank' },
    { num: '2', bankId: 'tsehay', label: 'Tsehay Bank' },
    { num: '3', bankId: 'rammis', label: 'Rammis Bank' },
    { num: '4', bankId: 'wegagen', label: 'Wegagen Bank' },
    { num: '5', bankId: 'zamzam', label: 'Zamzam Bank' },
    { num: '6', bankId: 'zemen', label: 'Zemen Bank' },
  ],
  page5: [
    { num: '1', bankId: 'sahal', label: 'Sahal Bank' },
    { num: '2', bankId: 'sidama', label: 'Sidama Bank' },
    { num: '3', bankId: 'siket', label: 'Siket Bank' },
    { num: '4', bankId: 'shabelle', label: 'Shabelle Bank' },
    { num: '5', bankId: 'omo', label: 'Omo Bank' },
  ],
};

export function buildSharedUssdDialUri(
  template: string,
  cleanTarget: string,
  cleanAmt: string,
  isDefault?: boolean,
  mode: 'cbe_account' | 'phone_number' | 'other_banks' | 'other_wallets' = 'cbe_account',
  bankId?: string
): string {
  const bankCfg = bankId ? BANK_USSD_CONFIG_MAP[bankId] : undefined;

  if (isDefault) {
    if (mode === 'other_wallets') {
      if (bankId === 'wallet_mpesa') {
        return `tel:*733*99*5*1*${cleanTarget}*5%23`;
      }
      return `tel:*127*2*1*1*${cleanTarget}%23`;
    }
    if (mode === 'other_banks') {
      const menuVal847 = String(bankCfg?.cbe847MenuNumber || 5);
      const path847 = bankCfg?.cbe847MenuPath || menuVal847;
      const tpl = bankCfg?.cbe847DefaultTemplate || '*847*1*4*{bankMenuPath}*{account}#';
      const resolved = tpl
        .replace(/\{bankMenuPath\}|\[bankMenuPath\]/gi, path847)
        .replace(/\{bankMenu\}|\[bankMenu\]|\{menu\}/gi, menuVal847)
        .replace(/\{account\}/gi, cleanTarget);
      return `tel:${resolved.replace(/#/g, '%23')}`;
    }
    const prefix = mode === 'phone_number' ? '*847*1*1*' : '*847*1*2*';
    return cleanAmt
      ? `tel:${prefix}${cleanTarget}*${cleanAmt}%23`
      : `tel:${prefix}${cleanTarget}%23`;
  }

  let raw = (template || '').trim().replace(/^tel:/i, '');
  if (!raw) {
    if (mode === 'other_wallets') {
      if (bankId === 'wallet_mpesa') {
        return `tel:*733*99*5*1*${cleanTarget}*5%23`;
      }
      return `tel:*127*2*1*1*${cleanTarget}%23`;
    }
    if (mode === 'other_banks') {
      const menuVal847 = String(bankCfg?.cbe847MenuNumber || 5);
      const path847 = bankCfg?.cbe847MenuPath || menuVal847;
      const tpl = bankCfg?.cbe847DefaultTemplate || '*847*1*4*{bankMenuPath}*{account}#';
      const resolved = tpl
        .replace(/\{bankMenuPath\}|\[bankMenuPath\]/gi, path847)
        .replace(/\{bankMenu\}|\[bankMenu\]|\{menu\}/gi, menuVal847)
        .replace(/\{account\}/gi, cleanTarget);
      return `tel:${resolved.replace(/#/g, '%23')}`;
    }
    const prefix = mode === 'phone_number' ? '*847*1*1*' : '*847*1*2*';
    return cleanAmt
      ? `tel:${prefix}${cleanTarget}*${cleanAmt}%23`
      : `tel:${prefix}${cleanTarget}%23`;
  }

  raw = raw.replace(/%23/gi, '#').replace(/\s+/g, '');

  if (mode === 'other_banks') {
    const isCbe847Template = /^\*847(?:\*|$|#)/i.test(raw);
    if (isCbe847Template) {
      const menuVal847 = String(bankCfg?.cbe847MenuNumber || 5);
      const path847 = bankCfg?.cbe847MenuPath || menuVal847;
      raw = raw.replace(/\{bankMenuPath\}|\[bankMenuPath\]/gi, path847);
      raw = raw.replace(/\{bankMenu\}|\[bankMenu\]|\{menu\}/gi, menuVal847);
    } else {
      const menuVal = String(bankCfg?.mpesaMenuNumber || 2);
      const pagePrefix =
        bankCfg && bankCfg.mpesaPage > 1
          ? `${Array(bankCfg.mpesaPage - 1).fill('99').join('*')}*${menuVal}`
          : menuVal;
      raw = raw.replace(/\{bankMenuPath\}|\[bankMenuPath\]/gi, pagePrefix);
      raw = raw.replace(/\{bankMenu\}|\[bankMenu\]|\{menu\}/gi, menuVal);
    }
  }

  raw = raw.replace(
    /\{phone(?:_?number)?\}|\[phone(?:_?number)?\]|\{number\}|\[number\]|\{mobile\}|\[mobile\]|\{account(?:_?number)?\}|\[account(?:_?number)?\]|\{acc\}|\[acc\]/gi,
    cleanTarget
  );

  const isSafaricomMpesa = /^\*733(?:\*|$|#)/i.test(raw);
  const resolvedAmt = isSafaricomMpesa ? '5' : cleanAmt || '5';

  raw = raw.replace(
    /\{amount(?:_?birr)?\}|\[amount(?:_?birr)?\]|\{amt\}|\[amt\]/gi,
    resolvedAmt
  );

  if (isSafaricomMpesa) {
    const bodyWithoutHash = raw.replace(/#$/, '');
    const parts = bodyWithoutHash.replace(/^\*/, '').split('*');
    if (parts[0] === '733' && parts.length >= 4 && parts[parts.length - 1] === cleanTarget) {
      raw = `${bodyWithoutHash}*5#`;
    } else if (cleanTarget && parts[0] === '733' && !raw.includes(cleanTarget) && mode === 'other_wallets') {
      raw = `*733*99*5*1*${cleanTarget}*5#`;
    }
  }

  if (cleanTarget && /^\*127(?:\*|$|#)/i.test(raw) && !raw.includes(cleanTarget)) {
    const bodyWithoutHash = raw.replace(/#$/, '');
    raw = `${bodyWithoutHash}*${cleanTarget}#`;
  }

  if (!raw.endsWith('#')) {
    raw = `${raw}#`;
  }

  return `tel:${raw.replace(/#/g, '%23')}`;
}
