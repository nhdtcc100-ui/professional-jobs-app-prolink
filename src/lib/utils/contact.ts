const INTERNAL_EMAIL_DOMAINS = [
  '@prolink.internal',
  '@prolink.phone',
  '@prolink.demo',
  '@prolink.app',
];

export const isInternalPlaceholderEmail = (rawEmail?: string | null): boolean => {
  const email = (rawEmail || '').trim().toLowerCase();
  if (!email || !email.includes('@')) return true;
  if (email.startsWith('phone_') && email.endsWith('@prolink.app')) return true;
  return INTERNAL_EMAIL_DOMAINS.some((domain) => email.endsWith(domain));
};

export const getRealContactEmail = (rawEmail?: string | null): string => {
  const email = (rawEmail || '').trim();
  if (!email || isInternalPlaceholderEmail(email)) return '';
  return email;
};

export const normalizeIraqiPhone = (raw: string): string => {
  let d = (raw || '').replace(/\D/g, '');
  if (d.startsWith('00964')) d = d.slice(2);
  else if (d.startsWith('0')) d = '964' + d.slice(1);
  else if (d.startsWith('7') && d.length === 10) d = '964' + d;
  return d;
};

export const whatsappUrl = (phone: string): string =>
  `https://wa.me/${normalizeIraqiPhone(phone)}`;

export const telUrl = (phone: string): string =>
  `tel:+${normalizeIraqiPhone(phone)}`;

export const mailtoUrl = (email: string, subject?: string): string => {
  const clean = getRealContactEmail(email);
  if (!clean) return '';
  const query = subject ? `?subject=${encodeURIComponent(subject)}` : '';
  return `mailto:${clean}${query}`;
};

export interface ContactMenuDetail {
  phone?: string;
  email?: string;
  name?: string;
  website?: string;
  cvUrl?: string;
}

export const hasAnyContactChannel = (detail: ContactMenuDetail): boolean => {
  const hasPhone = Boolean(normalizeIraqiPhone(detail.phone || ''));
  const hasEmail = Boolean(getRealContactEmail(detail.email));
  const hasWebsite = Boolean((detail.website || '').trim());
  const hasCv = Boolean((detail.cvUrl || '').trim());
  return hasPhone || hasEmail || hasWebsite || hasCv;
};

export const openContactMenu = (detail: ContactMenuDetail): void => {
  window.dispatchEvent(new CustomEvent<ContactMenuDetail>('prolink:contact-menu', { detail }));
};
