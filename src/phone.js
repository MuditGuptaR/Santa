export function normalizePhone(raw) {
  if (typeof raw !== 'string' && typeof raw !== 'number') {
    return { ok: false, error: 'Enter a valid 10-digit phone number.' };
  }
  let digits = String(raw).trim().replace(/\D+/g, '');

  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  if (!/^\d{10}$/.test(digits)) {
    return { ok: false, error: 'Enter a valid 10-digit phone number.' };
  }
  return { ok: true, phone: digits };
}
