import { AppNotification } from '../../types';

const GENERIC_SENDER_NAMES = new Set([
  'مستخدم',
  'ProLink',
  'prolink',
  'مستخدم محادثة',
  'صاحب العمل',
  'جهة التوظيف',
  'حساب التوظيف',
  'مستخدم في المنصة',
]);

export function cleanNotificationSenderName(value?: string | null): string | null {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || GENERIC_SENDER_NAMES.has(trimmed)) return null;
  return trimmed;
}

/**
 * Extracts the best candidate sender/actor user ID from a notification row across
 * frontend inserts (`fromId`/`from_id`), DB triggers (`actor_id`/`sender_id`), and `data`.
 */
export function resolveNotificationSenderId(n: any): string {
  if (!n) return '';
  const data = n.data || {};
  const isApplicantSideNotif = n.type === 'job_application' || n.type === 'application_updated';
  const isEmployerSideNotif =
    n.type === 'application_approved' ||
    n.type === 'application_rejected' ||
    n.type === 'application_pending';

  if (isApplicantSideNotif) {
    return (
      n.fromId ||
      n.from_id ||
      n.actor_id ||
      n.sender_id ||
      data.applicant_id ||
      data.sender_id ||
      data.user_id ||
      ''
    );
  }
  if (isEmployerSideNotif) {
    return (
      n.fromId ||
      n.from_id ||
      n.actor_id ||
      n.sender_id ||
      data.employer_id ||
      data.sender_id ||
      ''
    );
  }
  return (
    n.fromId ||
    n.from_id ||
    n.actor_id ||
    n.sender_id ||
    data.sender_id ||
    data.actor_id ||
    data.user_id ||
    data.applicant_id ||
    data.employer_id ||
    ''
  );
}

/**
 * Normalizes a raw Supabase notification row into the unified `AppNotification` shape,
 * handling trigger schema fields (`actor_id`, `content`, `is_read`) alongside frontend fields.
 */
export function mapRawNotification(n: any, readNotifSet?: Set<any>): AppNotification {
  const data = n?.data || {};
  const fromId = resolveNotificationSenderId(n);
  const fromName =
    cleanNotificationSenderName(n?.from_name) ||
    cleanNotificationSenderName(n?.actor_name) ||
    cleanNotificationSenderName(n?.sender_name) ||
    cleanNotificationSenderName(
      n?.type === 'job_application' || n?.type === 'application_updated'
        ? data.applicant_name || data.sender_name
        : data.sender_name || data.employer_name || data.applicant_name
    ) ||
    '';
  const fromAvatar =
    n?.from_avatar ||
    n?.actor_avatar ||
    data.applicant_avatar ||
    data.sender_avatar ||
    data.employer_avatar ||
    '';

  return {
    id: n.id,
    userId: n.user_id,
    type: n.type,
    fromId,
    fromName,
    fromAvatar,
    targetId: n.target_id,
    read: Boolean(n.read ?? n.is_read) || Boolean(readNotifSet?.has(n.id)),
    title: n.title,
    message: n.message || n.content || '',
    data: n.data,
    timestamp: { toDate: () => new Date(n.created_at || Date.now()) },
  } as any;
}
