import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

interface ReceiverEvent {
  account: string;
  name: string;
  amount?: string;
  rawText?: string;
  timestamp: number;
}

// In-memory store for recent receiver events (retained for 10 minutes)
const receiverStore: Map<string, ReceiverEvent> = new Map();
let latestEvent: ReceiverEvent | null = null;

function isInvalidUssdReceiverName(candidate: string): boolean {
  const s = (candidate || '').replace(/\s+/g, ' ').trim();
  if (s.length < 2) return true;
  if (!/[A-Za-z\u1200-\u137F]/.test(s)) return true;
  if (
    /(?:^|\s)(?:መላክ|ለመላክ|ይላኩ|ላክ|ማውጣት|ለማውጣት|ያስገቡ|ያረጋግጡ|እርግጠኛ|ነዎት|እባክዎ|ይምረጡ|ቀጥል|ቀጣይ|አቋርጥ|ሰርዝ|ለመሰረዝ|ለመመለስ|ይቅር|ዝጋ|አዎ|አይ|እሺ|ወደ|ለ|ብር|ገንዘብ|ሂሳብ|ሒሳብ|አካውንት|ቁጥር|ስልክ|ሞባይል|ተቀባይ|ተቀባዩ|ባለቤት|መጠን|ፒን|ሚስጥር|ባንክ|ሲቢኢ|ሲቢኢብር|ቴሌብር|ይጠብቁ|ስህተት|ይቅርታ|ክፍያ)(?:\s|$)/.test(
      s
    )
  ) {
    return true;
  }
  const lower = s.toLowerCase();
  if (
    lower === 'to' ||
    lower === 'for' ||
    lower === 'from' ||
    lower === 'cbe' ||
    lower === 'cbebirr' ||
    lower === 'cbe birr' ||
    lower === 'telebirr' ||
    lower === 'mpesa' ||
    lower === 'm-pesa' ||
    lower === 'send' ||
    lower === 'transfer' ||
    lower === 'confirm' ||
    lower === 'cancel' ||
    lower === 'abort' ||
    lower === 'continue' ||
    lower === 'ok' ||
    lower === 'yes' ||
    lower === 'no' ||
    lower === 'next' ||
    lower === 'back' ||
    lower === 'reply' ||
    lower === 'close' ||
    lower === 'dismiss' ||
    lower === 'amount' ||
    lower === 'pin' ||
    lower === 'account' ||
    lower === 'phone' ||
    lower === 'mobile' ||
    lower === 'receiver' ||
    lower === 'recipient' ||
    lower === 'customer' ||
    lower === 'bank' ||
    lower === 'wallet' ||
    lower === 'fee' ||
    lower === 'birr' ||
    lower === 'etb'
  ) {
    return true;
  }
  if (
    lower.includes('bank account') ||
    lower.includes('accountname') ||
    lower.includes('account name') ||
    lower.includes('account number') ||
    lower.includes('phone number') ||
    lower.includes('mobile number') ||
    lower.includes('enter amount') ||
    lower.includes('enter pin') ||
    lower.includes('send money') ||
    lower.includes('transfer to') ||
    lower.includes('transfering to') ||
    lower.includes('transferring to') ||
    lower.includes('other bank') ||
    lower.includes('cbe account') ||
    lower.includes('condominium loan') ||
    lower.includes('service charge') ||
    lower.includes('transaction fee') ||
    lower.includes('please confirm') ||
    lower.includes('next page') ||
    lower.includes('ussd code') ||
    lower.includes('select bank')
  ) {
    return true;
  }
  return false;
}

function sanitizeAccountNamePrefix(raw: string): string {
  let s = (raw || '')
    .replace(/\b99\s*(?:ቀጣይ(?:\s*ገጽ)?|Next(?:\s*Page)?).*$/i, '')
    .replace(
      /(?:^|\s)(?:ይላኩ|ለ?መላክ|ለ?ማውጣት|ያረጋግጡ|ያስገቡ|እርግጠኛ(?:\s*ነዎት)?|1\s*[.):\-]?\s*(?:ok|yes|confirm|continue|ቀጥል|አዎ|እሺ)|0\s*[.):\-]?\s*(?:cancel|abort|no|ሰርዝ|አቋርጥ|አይ))(?:\s|$).*$/i,
      ''
    )
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return '';
  s = s
    .replace(
      /^(?:የኢትዮጵያ\s*ንግድ\s*ባንክ\s*(?:ወደ|ለ)?|Commercial\s*Bank\s*of\s*Ethiopia\s*(?:to|for)?|CBE\s*Birr\s*(?:to|ወደ|ለ)?|CBEBirr\s*(?:to|ወደ|ለ)?|CBE\s*(?:to|ወደ|ለ)|ወደ|ለ|To|For)\s*[:\-–—]?\s*/i,
      ''
    )
    .replace(/^[\s.:,;\-–—()?!]+|[\s.:,;\-–—()?!]+$/g, '')
    .trim();
  if (isInvalidUssdReceiverName(s)) {
    return '';
  }
  return s;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));

    // Support flexible field names from MacroDroid HTTP Post Action
    const name = (
      body.name ||
      body.receiverName ||
      body.fullName ||
      body.recipient ||
      body.customerName ||
      ''
    ).trim();

    let account = (
      body.account ||
      body.accountNumber ||
      body.receiverAccount ||
      body.phone ||
      body.phoneNumber ||
      body.acc ||
      ''
    ).replace(/\D/g, '');

    const amount = (body.amount || body.amt || '').toString().trim();
    const rawText = (body.text || body.message || body.ussdText || '').trim();

    if (!name && !rawText) {
      return NextResponse.json(
        { success: false, error: 'Recipient name or ussdText is required' },
        { status: 400 }
      );
    }

    // Extract receiver name from CBEBirr (*847#), Safaricom M-PESA (*733#), or Telebirr (*127#) USSD text
    let resolvedName = sanitizeAccountNamePrefix(name);
    if (!resolvedName && rawText) {
      const hasTelebirrConfirm =
        /(?:^|\r?\n|\s)(?:ለ|To)\s+(?:\+?251|0)?\d{9,16}\s*[-–—:(]?\s*[A-Za-z\u1200-\u137F]/i.test(
          rawText
        );

      const isTelebirrMenuScreen =
        !hasTelebirrConfirm &&
        (/2\s*\.?\s*ገንዘብ\s*መላክ/i.test(rawText) ||
          /ወደ\s*ቴሌብር/i.test(rawText) ||
          /የተቀባዩ?\s*ቁጥር/i.test(rawText) ||
          /ስልክ\s*ቁጥር/i.test(rawText) ||
          /ሚስጥር\s*ቁጥር/i.test(rawText) ||
          /ፋይናንሺያል/i.test(rawText) ||
          /ዋና\s*ማውጫ/i.test(rawText));

      const candidates: Array<string | undefined> = [
        rawText.match(
          /(?:To\s*Account\s*Name|Account\s*(?:Name|Holder(?:\s*Name)?)|Holder(?:'s)?\s*Name|Receiver(?:'s)?\s*Name|Recipient(?:'s)?\s*Name|Customer\s*Name|Beneficiary(?:\s*Name)?|Owner(?:'s)?\s*Name|Full\s*Name|(?<=^|\r?\n|\s)Name|(?<=^|\r?\n|\s)Receiver|የሂሳብ\s*ባለቤት(?:\s*ስም)?|የሒሳብ\s*ባለቤት(?:\s*ስም)?|የባለቤቱ?\s*ስም|የተቀባዩ?\s*ስም|የደንበኛ\s*ስም|የሂሳብ\s*ስም|የሒሳብ\s*ስም|የአካውንት\s*ስም|ስም|ተቀባይ)(?:\s*[:\-]\s*|\s+(?=[A-Za-z\u1200-\u137F]))([A-Za-z\u1200-\u137F\s.'&/-]+?)(?=\s*(?:\r?\n|Bank\s*Account|Account(?:\s*(?:Number|No\.?)|\s*[:\-])|AccountNo|Acc\.?\s*No\.?|Bank\s*[:\-]|Branch\s*[:\-]|Mobile\s*(?:No\.?|Number)|Phone\s*(?:Number|No\.?)|Enter|Amount|Deposit|Transfer|Send|Fee|Service|Charge|Commission|Total|Cancel|1\s*[.):\-]?\s*OK|0\s*[.):\-]?\s*Cancel|1\s*[.):\-]?\s*ቀጥል|0\s*[.):\-]?\s*አቋርጥ|1\s*[.):\-]?\s*አዎ|0\s*[.):\-]?\s*ሰርዝ|ቀጥል|አቋርጥ|ላክ|ይቅር|የሂሳብ|የሒሳብ|ስልክ|ቁጥር|መጠን|ብር|የአገልግሎት|ክፍያ|ጠቅላላ|$))/i
        )?.[1],
        rawText.match(
          /transfer(?:r?ing)?\s+to\s+([A-Za-z\u1200-\u137F][A-Za-z\u1200-\u137F\s.'-]{1,80}?)(?=\s*(?:Account(?:\s*(?:Number|No\.?))?\s*:?\s*[A-Za-z0-9]{4,24}|\(\s*[A-Za-z0-9]{4,24}\s*\)|Amount\s*:|Birr|ETB|Fee|\r?\n))/i
        )?.[1],
        rawText.match(
          /(?:transfer(?:r?ing)?\s+to|ወደ|ለ|to)\s+(?:(?:CBE\s*)?(?:Bank\s*)?Account\s*(?:Number|No\.?)?\s*[:\-]?\s*)?(?=\d*\d)\d{8,18}\s*(?:[-–—:,(\[\s]+)\s*([A-Za-z\u1200-\u137F][A-Za-z\u1200-\u137F\s.'-]{1,80}?)(?=\s*(?:\)|\]|\r?\n|1\s*[.):\-]?\s*(?:ok|yes|confirm|continue|ቀጥል|አዎ|እሺ)|0\s*[.):\-]?\s*(?:cancel|አቋርጥ|ሰርዝ)|Enter|Amount|Birr|ETB|Fee|Service|Charge|ብር|ለ?መላክ|ያረጋግጡ|$))/i
        )?.[1],
        rawText.match(
          /(?:ወደ|ለ)\s+([A-Za-z\u1200-\u137F][A-Za-z\u1200-\u137F\s.'-]{1,80}?)\s+(?:የ?ሂሳብ|የ?ሒሳብ|አካውንት)\s*ቁጥር\s*[A-Za-z0-9]{4,24}/i
        )?.[1],
        !isTelebirrMenuScreen
          ? rawText.match(
              /(?:^|\r?\n|\s)(?:ለ|To)\s+(?:\+?251|0)?\d{9,16}\s*[-–—:(]?\s*([A-Za-z\u1200-\u137F][A-Za-z\u1200-\u137F\s.'-]{1,80}?)(?=\s*(?:\)|\r?\n|እባክዎ|ያረጋግጡ|ለ?መላክ|1\.?\s*አዎ|0\.?\s*ሰርዝ|Please\s+confirm|1\.?\s*Yes|0\.?\s*Cancel|Cancel|Send|OK|Reply|ላክ|ይቅር|\d+(?:\.\d+)?\s*(?:ብር|Birr|ETB)|$))/i
            )?.[1]
          : undefined,
        rawText.match(
          /(?:ቁጥር|account(?:\s*number)?|acc\.?\s*no\.?)\s*:?\s*[A-Za-z0-9]{4,24}\s*[-–—−\u2010-\u2015]\s*([A-Za-z\u1200-\u137F][A-Za-z\u1200-\u137F\s.'-]{1,80}?)(?=\s*(?:99\s*(?:ቀጣይ|Next)|ይላኩ|1\.?\s*(?:ያረጋግጡ|Confirm)|2\.?\s*የአካውንት|0\.?\s*(?:ለመሰረዝ|Cancel)|00\s*ለመመለስ|Cancel|Send|OK|Reply|ላክ|ይቅር|\r?\n\s*(?:99|1\.|0\.|00|Cancel|Send)|$))/i
        )?.[1],
        rawText.match(
          /\b(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{4,24}\s*[-–—−\u2010-\u2015]\s*([A-Za-z\u1200-\u137F][A-Za-z\u1200-\u137F\s.'-]{1,80}?)(?=\s*(?:99\s*(?:ቀጣይ|Next)|ይላኩ|1\.?\s*(?:ያረጋግጡ|Confirm)|2\.?\s*የአካውንት|0\.?\s*(?:ለመሰረዝ|Cancel)|00\s*ለመመለስ|Cancel|Send|OK|Reply|ላክ|ይቅር|$))/i
        )?.[1],
        rawText.match(
          /\d+(?:\.\d+)?\s*(?:ብር|Br\.?|Birr|ETB)\s+(?:ለ\s+|ወደ\s+|to\s+|for\s+)(?!\d+(?:\s|$))(?!መላክ(?:\s|$))(?!ማውጣት(?:\s|$))([A-Za-z\u1200-\u137F][A-Za-z\u1200-\u137F\s.'-]{1,80}?)(?=\s*(?:ይላኩ|ለ?መላክ|ያረጋግጡ|እርግጠኛ|\(|ስ\.?\s*ቁ\.?|ስልክ|ቁጥር|(?:\+?251|0)?\d{7,16}|send\b|Fee|Service|Charge|የአገልግሎት|ክፍያ|99\s*(?:ቀጣይ|Next)|1\s*[.):\-]?\s*(?:ቀጥል|ok|yes|continue|confirm|አዎ|እሺ)|0\s*[.):\-]?\s*(?:አቋርጥ|ሰርዝ|cancel)|\r?\n|$))/i
        )?.[1],
        rawText.match(
          /(?:ገንዘብ\s*ለመላክ\s*ያረጋግጡ[^\r\n]*?)?(?:ብር|Br\.?|Birr|ETB)\s+(?:ለ|ወደ|to|for)\s*[:\-]?\s+([A-Za-z\u1200-\u137F][A-Za-z\u1200-\u137F\s.'-]{1,80}?)(?=\s*(?:[,(]|ስ\.?\s*ቁ\.?|ስልክ|ቁጥር|Account|(?:\+?251|0)?\d{7,16}|tel(?:ephone)?|phone|mobile|Fee|Service|Charge|Commission|Total|የአገልግሎት|ክፍያ|ጠቅላላ|\d+(?:\.\d+)?\s*(?:ብር|Birr|ETB)|ለ?መላክ|ያረጋግጡ|እርግጠኛ|ይፈልጋሉ|\?|1\s*[.):\-]?\s*(?:ቀጥል|ok|yes|continue|confirm|አዎ|እሺ)|0\s*[.):\-]?\s*(?:አቋርጥ|ሰርዝ|cancel)|\r?\n|$))/i
        )?.[1],
        rawText.match(
          /(?:ብር|Br\.?|Birr|ETB)?\s*(?:ለ|ወደ|to|for)\s*[:\-]?\s*(?:\+?251|0)(?:7|9)\d{8}\s*[-–—:,(\[\s]*([A-Za-z\u1200-\u137F][A-Za-z\u1200-\u137F\s.'-]{1,80}?)(?=\s*(?:\)|\]|\r?\n|Fee|Service|Charge|የአገልግሎት|ክፍያ|ለ?መላክ|ያረጋግጡ|እርግጠኛ|1\s*[.):\-]?\s*(?:ቀጥል|ok|yes|continue|confirm|አዎ|እሺ)|0\s*[.):\-]?\s*(?:አቋርጥ|ሰርዝ|cancel)|Confirm|Continue|Cancel|$))/i
        )?.[1],
        rawText.match(
          /(?:^|\r?\n|\s)(?:ገንዘብ\s*ለመላክ\s*ያረጋግጡ[^\r\n]*?\s+)?(?:ለ|ወደ|to|for)\s*[:\-]?\s+([A-Za-z\u1200-\u137F][A-Za-z\u1200-\u137F\s.'-]{1,80}?)(?=\s*(?:\(\s*(?:\+?251|0)?\d{7,16}\s*\)|,?\s*\d{9,16}\b|\d+(?:\.\d+)?\s*(?:ብር|Br\.?|Birr|ETB)))/i
        )?.[1],
        !isTelebirrMenuScreen && !/^\s*1(?:\s*[.):\-]\s*|\s+)[A-Za-z\u1200-\u137F]/m.test(rawText)
          ? rawText.match(/(?:Transfer\s+to|ወደ|ለ)\s+([A-Za-z\u1200-\u137F\s.'-]+?)(?:\?|\.|\r?\n|\s*\d:|$)/i)?.[1]
          : undefined,
        rawText.match(/\b([A-Z]{3,15}\s+[A-Z]{3,15}(?:\s+[A-Z]{3,15})?)\b/)?.[1],
      ];

      for (const candRaw of candidates) {
        if (!candRaw) continue;
        const candidate = sanitizeAccountNamePrefix(candRaw);
        if (candidate) {
          resolvedName = candidate;
          break;
        }
      }
    }

    if (!account && rawText) {
      const accMatch = rawText.match(
        /(?:Bank\s*Account|Mobile\s*No|Phone|ቁጥር|Account(?:\s*Number)?)\s*:?\s*(\d{9,16})/i
      );
      if (accMatch && accMatch[1]) {
        account = accMatch[1];
      }
    }

    if (!resolvedName) {
      return NextResponse.json({
        success: false,
        ignored: true,
        message: 'No valid receiver name extracted from USSD text',
      });
    }

    const event: ReceiverEvent = {
      account,
      name: resolvedName,
      amount,
      rawText,
      timestamp: Date.now(),
    };

    latestEvent = event;
    if (account) {
      receiverStore.set(account, event);
    }

    return NextResponse.json({
      success: true,
      message: `Receiver name [${resolvedName}] received and broadcasted successfully`,
      data: event,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to process receiver webhook' },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const account = (searchParams.get('account') || '').replace(/\D/g, '');
  const clear = searchParams.get('clear') === 'true';

  let found: ReceiverEvent | null = null;

  if (account && receiverStore.has(account)) {
    found = receiverStore.get(account)!;
    if (clear) receiverStore.delete(account);
  } else if (account && account.length >= 9) {
    const tail9 = account.slice(-9);
    for (const [k, ev] of receiverStore.entries()) {
      if (k.length >= 9 && k.slice(-9) === tail9) {
        found = ev;
        if (clear) receiverStore.delete(k);
        break;
      }
    }
  }
  if (!found && latestEvent && Date.now() - latestEvent.timestamp < 300000) {
    const latestAcc = (latestEvent.account || '').replace(/\D/g, '');
    const accountMatches =
      !account ||
      !latestAcc ||
      latestAcc === account ||
      (account.length >= 9 && latestAcc.length >= 9 && latestAcc.slice(-9) === account.slice(-9));
    if (accountMatches) {
      found = latestEvent;
      if (clear) latestEvent = null;
    }
  }

  return NextResponse.json({
    success: true,
    hasReceiver: !!found,
    event: found,
  });
}
