// Called after a successful sendMessage. Only retain fields needed to audit a private market brief.
export function privateMarketReceipt(method, request, message, ownerId) {
  if (method !== 'sendMessage' || !ownerId || String(request?.chat_id) !== String(ownerId) ||
      message?.chat?.type !== 'private' || String(message.chat.id) !== String(ownerId) ||
      !Number.isSafeInteger(message.message_id) || message.message_id <= 0 ||
      !Number.isSafeInteger(message.date) || message.date <= 0) return null;

  const session = typeof request.text === 'string' && /^🔔 盤後快報｜(\d{4}-\d{2}-\d{2})\n/u.exec(request.text);
  if (!session) return null;
  return {event: 'private-market-telegram-ack', session: session[1], ok: true,
    message_id: message.message_id, telegram_date: message.date};
}
