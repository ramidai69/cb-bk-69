import { NextRequest, NextResponse } from 'next/server';
import { isValidServerDeviceId, smsStore } from '@/lib/sms-store';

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

    const conversationId = String(body.conversationId || body.recipient || body.sender || body.senderName || 'CBEBirr').trim();
    const sender = String(body.sender || body.senderName || conversationId || 'CBEBirr').trim();
    const text = body.text || body.message || body.body || '';

    if (!text && !body.amount) {
      return NextResponse.json({ success: false, error: 'Text or amount is required' }, { status: 400 });
    }

    const isCbeOrCarrier =
      conversationId.toLowerCase().includes('cbe') ||
      sender.toLowerCase().includes('cbe') ||
      ['127', 'safaricom'].includes(conversationId.toLowerCase());
    const isBank = typeof body.isBank === 'boolean' ? body.isBank : isCbeOrCarrier;

    const newMsg = await smsStore.addMessageAsync({
      id: body.id ? String(body.id) : undefined,
      sender,
      senderName: String(body.senderName || conversationId || sender).trim(),
      conversationId,
      text,
      date: typeof body.date === 'string' && body.date.trim() ? body.date.trim() : undefined,
      timestamp: typeof body.timestamp === 'string' && body.timestamp.trim() ? body.timestamp.trim() : undefined,
      createdAt: typeof body.createdAt === 'number' && Number.isFinite(body.createdAt) ? body.createdAt : undefined,
      status: body.status === 'read' || body.status === 'pending' ? body.status : body.isOutgoing ? 'read' : 'delivered',
      amount: body.amount ? String(body.amount) : undefined,
      balance: body.balance ? String(body.balance) : undefined,
      recipient: body.recipient || body.receiverName,
      recipientAccount: body.recipientAccount || body.receiverAccount,
      fullName: body.fullName || 'Customer',
      txnId: body.txnId,
      receiptUrl: body.receiptUrl,
      deviceId: targetDeviceId,
      isOutgoing: !!body.isOutgoing,
      isBank,
      bankName: body.bankName || (isBank ? sender : undefined),
      isDeposit: body.isDeposit,
    });

    return NextResponse.json({
      success: true,
      message: 'SMS message created successfully',
      sms: newMsg,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Error sending SMS' }, { status: 500 });
  }
}
