import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.0';

const TELEGRAM_BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') || '';
const TELEGRAM_SUPPORT_CHAT_ID = Deno.env.get('TELEGRAM_SUPPORT_CHAT_ID') || '';
const NOTIFY_WEBHOOK_SECRET = Deno.env.get('NOTIFY_WEBHOOK_SECRET') || '';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

serve(async (req: Request) => {
  try {
    if (req.method !== 'POST') {
      return new Response('Method not allowed', { status: 405 });
    }

    if (!NOTIFY_WEBHOOK_SECRET) {
      console.error('NOTIFY_WEBHOOK_SECRET is not configured; rejecting notification');
      return new Response('Webhook not configured', { status: 503 });
    }
    if (req.headers.get('X-ProLink-Webhook-Secret') !== NOTIFY_WEBHOOK_SECRET) {
      return new Response('Unauthorized', { status: 401 });
    }
    if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_SUPPORT_CHAT_ID || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      return new Response(JSON.stringify({ error: 'Required secrets missing' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const payload = await req.json();
    const recordId = payload?.record?.id || payload?.new?.id;
    if (!recordId) return new Response('Invalid payload', { status: 400 });

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const { data: message, error: messageError } = await supabase
      .from('support_messages')
      .select('id, sender_id, content, created_at, telegram_message_id')
      .eq('id', recordId)
      .maybeSingle();

    if (messageError || !message?.content || !message.sender_id) {
      return new Response('Message not found', { status: 404 });
    }
    if (message.telegram_message_id) {
      return new Response(JSON.stringify({ success: true, skipped: 'Already notified' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const { data: sender } = await supabase
      .from('profiles')
      .select('name, phone, role, is_admin')
      .eq('id', message.sender_id)
      .maybeSingle();

    if (sender?.is_admin || sender?.role === 'admin' || sender?.role === 'superadmin') {
      return new Response(JSON.stringify({ skipped: 'Admin message' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const userName = sender?.name || 'مستخدم غير معروف';
    const userPhone = sender?.phone || 'بدون هاتف';
    const userRole = sender?.role === 'employer' ? 'صاحب عمل' : 'باحث عن عمل';
    const text = `رسالة دعم فني جديدة عبر ProLink
━━━━━━━━━━━━━━━━━━
المرسل: ${userName} (${userRole})
الهاتف: ${userPhone}
معرف المستخدم: ${message.sender_id}
التوقيت: ${new Date(message.created_at || Date.now()).toLocaleString('ar-IQ')}

نص الاستفسار:
${String(message.content).slice(0, 3000)}
━━━━━━━━━━━━━━━━━━
للرد على المستخدم: قم بالرد مباشرة على هذه الرسالة من تيليجرام.`;

    const tgRes = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: TELEGRAM_SUPPORT_CHAT_ID, text }),
    });
    const tgData = await tgRes.json();

    if (tgData.ok && tgData.result?.message_id) {
      await supabase
        .from('support_messages')
        .update({
          telegram_message_id: tgData.result.message_id,
          telegram_chat_id: tgData.result.chat.id,
        })
        .eq('id', message.id);
    }

    return new Response(JSON.stringify({ success: !!tgData.ok }), {
      headers: { 'Content-Type': 'application/json' },
      status: tgData.ok ? 200 : 502,
    });
  } catch (error: any) {
    console.error('Notify Telegram Error:', error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});
