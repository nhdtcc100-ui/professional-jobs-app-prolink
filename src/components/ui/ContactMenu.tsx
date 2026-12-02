import React, { useEffect, useState } from 'react';
import { Phone, MessageCircle, Mail, Copy, Check, Link2, X, FileText } from 'lucide-react';
import {
  ContactMenuDetail,
  getRealContactEmail,
  hasAnyContactChannel,
  mailtoUrl,
  normalizeIraqiPhone,
  telUrl,
  whatsappUrl,
} from '../../lib/utils/contact';
import { shareCvFile } from '../../lib/utils/cv';

export function ContactMenu({ detail, onClose }: { detail: ContactMenuDetail; onClose: () => void }) {
  const [copiedField, setCopiedField] = useState<'phone' | 'email' | null>(null);
  const [sharingCv, setSharingCv] = useState(false);
  const [cvError, setCvError] = useState('');

  const phone = (detail.phone || '').trim();
  const normalized = normalizeIraqiPhone(phone);
  const email = getRealContactEmail(detail.email);
  const website = (detail.website || '').trim();
  const cvUrl = (detail.cvUrl || '').trim();

  const hasPhone = Boolean(normalized);
  const hasEmail = Boolean(email);
  const hasBothPhoneAndEmail = hasPhone && hasEmail;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const copyText = async (value: string, field: 'phone' | 'email') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1500);
    } catch {}
  };

  const openWebsite = () => {
    const url = /^https?:\/\//i.test(website) ? website : `https://${website}`;
    window.open(url, '_blank', 'noopener');
  };

  const shareCv = async () => {
    if (!cvUrl || sharingCv) return;
    setSharingCv(true);
    setCvError('');
    try {
      await shareCvFile(cvUrl, detail.name || 'applicant');
    } catch (e: any) {
      if (e?.name !== 'AbortError') setCvError(e?.message || 'تعذر إرسال السيرة الذاتية');
    } finally {
      setSharingCv(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[1200] flex items-end sm:items-center justify-center" dir="rtl">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full sm:max-w-sm bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl shadow-2xl p-5 pb-7 sm:pb-5 animate-[slideUp_.2s_ease-out]">
        <div className="flex items-center justify-between mb-1">
          <h3 className="font-extrabold text-slate-800 dark:text-slate-100 text-base">
            {detail.name ? `التواصل مع ${detail.name}` : 'خيارات التواصل'}
          </h3>
          <button onClick={onClose} className="p-1.5 rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="إغلاق">
            <X size={18} />
          </button>
        </div>

        {(phone || email) && (
          <div className="mb-4 space-y-0.5">
            {phone && <p className="text-xs text-slate-500 dark:text-slate-400 font-mono" dir="ltr">{phone}</p>}
            {email && <p className="text-xs text-blue-600 dark:text-blue-400 font-mono truncate" dir="ltr">{email}</p>}
            {hasBothPhoneAndEmail && (
              <p className="text-[11px] font-bold text-slate-400 pt-1">اختر وسيلة التواصل المناسبة لك:</p>
            )}
          </div>
        )}

        <div className="grid gap-2.5">
          {hasPhone && (
            <>
              <a
                href={whatsappUrl(phone)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 w-full px-4 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white font-bold transition-colors"
              >
                <MessageCircle size={20} />
                مراسلة عبر واتساب
              </a>
              <a
                href={telUrl(phone)}
                className="flex items-center gap-3 w-full px-4 py-3 rounded-2xl bg-[#0a66c2] hover:bg-[#004182] text-white font-bold transition-colors"
              >
                <Phone size={20} />
                اتصال هاتفي مباشر
              </a>
            </>
          )}

          {hasEmail && (
            <a
              href={mailtoUrl(email, detail.name ? `تواصل مهني عبر منصة عمل - ${detail.name}` : 'تواصل عبر منصة عمل')}
              className="flex items-center gap-3 w-full px-4 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold transition-colors"
            >
              <Mail size={20} />
              مراسلة عبر البريد الإلكتروني
            </a>
          )}

          {hasPhone && (
            <button
              type="button"
              onClick={() => copyText(phone, 'phone')}
              className="flex items-center gap-3 w-full px-4 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold transition-colors cursor-pointer"
            >
              {copiedField === 'phone' ? <Check size={20} className="text-emerald-500" /> : <Copy size={20} />}
              {copiedField === 'phone' ? 'تم نسخ رقم الهاتف' : 'نسخ رقم الهاتف'}
            </button>
          )}

          {hasEmail && (
            <button
              type="button"
              onClick={() => copyText(email, 'email')}
              className="flex items-center gap-3 w-full px-4 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold transition-colors cursor-pointer"
            >
              {copiedField === 'email' ? <Check size={20} className="text-emerald-500" /> : <Copy size={20} />}
              {copiedField === 'email' ? 'تم نسخ البريد الإلكتروني' : 'نسخ البريد الإلكتروني'}
            </button>
          )}

          {website && (
            <button
              type="button"
              onClick={openWebsite}
              className="flex items-center gap-3 w-full px-4 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold transition-colors cursor-pointer"
            >
              <Link2 size={20} />
              الرابط المنشور (موقع / لينكدإن)
            </button>
          )}

          {cvUrl && (
            <>
              <button
                type="button"
                onClick={shareCv}
                disabled={sharingCv}
                className="flex items-center gap-3 w-full px-4 py-3 rounded-2xl bg-violet-500 hover:bg-violet-600 disabled:opacity-60 text-white font-bold transition-colors cursor-pointer"
              >
                <FileText size={20} />
                {sharingCv ? 'جاري تجهيز السيرة...' : 'إرسال السيرة الذاتية (CV) كملف'}
              </button>
              {cvError && <p className="text-xs text-red-500 font-bold text-center">{cvError}</p>}
            </>
          )}

          {!hasPhone && !hasEmail && !website && !cvUrl && (
            <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-3">لا تتوفر بيانات تواصل لهذا المستخدم</p>
          )}
        </div>
      </div>
    </div>
  );
}

export function ContactMenuHost() {
  const [detail, setDetail] = useState<ContactMenuDetail | null>(null);

  useEffect(() => {
    const onOpen = (e: Event) => {
      const d = (e as CustomEvent<ContactMenuDetail>).detail;
      if (d && hasAnyContactChannel(d)) setDetail(d);
    };
    window.addEventListener('prolink:contact-menu', onOpen);
    return () => window.removeEventListener('prolink:contact-menu', onOpen);
  }, []);

  if (!detail) return null;
  return <ContactMenu detail={detail} onClose={() => setDetail(null)} />;
}
