import { NextRequest, NextResponse } from 'next/server';
import { isValidServerDeviceId, smsStore } from '@/lib/sms-store';
import {
  formatCbeDateTime,
  formatCbeShortDateTime,
  formatCbeAmount,
  generateCbeDlTxnId,
  buildOfficialReceiptUrl,
  buildCbeSmsText,
} from '@/lib/sms-webhook';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const targetDeviceId = String(body.deviceId || req.headers.get('x-device-id') || '').trim();
    if (!isValidServerDeviceId(targetDeviceId)) {
      return NextResponse.json(
        { success: false, error: 'Valid scoped deviceId is required' },
        { status: 400 }
      );
    }

    let bank = body.bank || body.bankName || 'CBEBirr';
    if (bank === 'All Banks' || bank.toLowerCase().includes('cbe')) {
      bank = 'CBEBirr';
    }
    const fullName = (body.fullName || 'Customer').trim();
    const amount = formatCbeAmount(body.amount || 20.0);
    const balance = formatCbeAmount(body.balance !== undefined ? body.balance : 500.0);
    const recipient = body.recipient || body.receiverName || 'CBE Customer';
    const recipientAccount = body.recipientAccount || body.receiverAccount || '';
    const senderPhone = body.userPhone || body.phone || '';
    const isWrongPin = !!body.isWrongPin;
    const isDeposit = !!body.isDeposit;
    const lang: 'en' | 'am' = body.lang === 'am' ? 'am' : 'en';
    const txnId = isWrongPin
      ? ''
      : body.txnId
        ? String(body.txnId).toUpperCase()
        : body.reference
          ? String(body.reference).toUpperCase()
          : generateCbeDlTxnId();
    const dateTimeStr = formatCbeDateTime(body.date);
    const shortDateTimeStr = formatCbeShortDateTime(body.date);

    const destBank =
      body.destBank ||
      (!/^(all banks|cbebirr|cbe birr|cbe)$/i.test(String(bank).trim()) ? String(bank).trim() : undefined);
    const isPhoneRec = String(recipientAccount).startsWith('09') || String(recipientAccount).startsWith('07');
    const transferLabel =
      (body.transferLabel && String(body.transferLabel).trim()) || destBank || (isPhoneRec ? 'CBEBirr' : 'CBE');
    const reasonText =
      body.reason ||
      (isWrongPin
        ? 'Invalid PIN attempt'
        : isDeposit
          ? 'Deposit to CBE Birr'
          : destBank || isPhoneRec
            ? 'Customer transfer to other banks via IPS'
            : 'Customer transfer to CBE account');

    const serviceCharge = body.serviceCharge ? String(body.serviceCharge) : undefined;
    const vat = body.vat ? String(body.vat) : undefined;
    const totalPaid = body.totalPaid ? String(body.totalPaid) : undefined;

    let receiptUrl = isWrongPin ? '' : body.receiptUrl;
    if (!receiptUrl && !isWrongPin) {
      receiptUrl = buildOfficialReceiptUrl(
        txnId,
        senderPhone,
        amount,
        recipient,
        fullName,
        recipientAccount,
        dateTimeStr,
        reasonText,
        destBank,
        serviceCharge,
        vat,
        totalPaid
      );
    }

    let text = body.text;
    if (!text) {
      text = buildCbeSmsText({
        fullName,
        amount,
        receiverAccount: recipientAccount,
        receiverName: recipient,
        dateTimeStr,
        shortDateTimeStr,
        txnId,
        ftRef: body.ftRef,
        balance,
        receiptUrl,
        isDeposit,
        isWrongPin,
        lang,
        userPhone: senderPhone,
        transferLabel,
        bank: destBank,
        serviceCharge,
        vat,
      });
    }

    const created = await smsStore.addMessageAsync({
      sender: bank,
      senderName: bank,
      conversationId: bank,
      text,
      amount: isWrongPin ? '0.00' : amount,
      balance: isWrongPin ? '' : balance,
      recipient: isWrongPin ? '' : recipient,
      recipientAccount: isWrongPin ? '' : recipientAccount,
      fullName,
      userPhone: senderPhone || undefined,
      serviceCharge: isWrongPin ? undefined : serviceCharge,
      vat: isWrongPin ? undefined : vat,
      totalPaid: isWrongPin ? undefined : totalPaid,
      txnId,
      reference: body.reference || txnId,
      receiptUrl,
      deviceId: targetDeviceId,
      isBank: true,
      bankName: bank,
      destBank,
      transferLabel,
      reason: reasonText,
      isDeposit,
    });

    return NextResponse.json({
      success: true,
      message: 'Transaction SMS created and saved',
      sms: created,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Error processing transaction SMS' }, { status: 500 });
  }
}
