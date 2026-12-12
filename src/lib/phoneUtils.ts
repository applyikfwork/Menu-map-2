/**
 * Phone & WhatsApp Validation, Normalization, and Formatting Utilities for Menu Maps
 * - Detects and filters synthetic/placeholder numbers (e.g. +919811000001, formulaic 11 40XX 0YYY)
 * - Distinguishes Delhi 011 landlines (call-only) from WhatsApp-capable mobile numbers
 * - Properly handles 10-digit numbers starting with 91 (e.g. 9136xxxxxx -> 919136xxxxxx) and 0-prefixed inputs
 */

export interface ResolvedVenueContact {
  callPhone: string;
  callHref: string | null;
  whatsappDigits: string | null;
  whatsappPhoneDisplay: string;
  hasVerifiedCall: boolean;
  hasVerifiedWhatsApp: boolean;
  isLandlineOnly: boolean;
}

const KNOWN_DUMMY_NUMBERS = new Set([
  '9811054321',
  '9876543210',
  '9811812345',
  '9871123450',
  '1126681234',
  '1234567890',
]);

/**
 * Returns true when a phone number matches known batch generator placeholders or dummy sequences.
 */
export function isSyntheticPlaceholderPhone(raw?: string | null): boolean {
  if (!raw) return false;
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length < 7) return true;

  // Sequential dummy WhatsApp block (+919811000001 .. +919811000999)
  if (/^(?:91|0)?9811000\d{3}$/.test(digits)) {
    return true;
  }

  // Formulaic Delhi landline block (+91 11 4XXX YYYY where YYYY === XXX * 7 or XXX * 9)
  const landlineMatch = digits.match(/^(?:91|0)?114(\d{3})(\d{4})$/);
  if (landlineMatch) {
    const a = parseInt(landlineMatch[1], 10);
    const b = parseInt(landlineMatch[2], 10);
    if (a > 0 && (a * 7 === b || a * 9 === b)) {
      return true;
    }
  }

  // Strip country code 91 or leading 0 to check 10-digit body
  const tail10 = digits.length > 10 ? digits.slice(-10) : digits;
  if (KNOWN_DUMMY_NUMBERS.has(tail10) || KNOWN_DUMMY_NUMBERS.has(digits)) {
    return true;
  }

  // Repeated digit runs like 9999999999
  if (/(\d)\1{6,}/.test(digits)) {
    return true;
  }

  return false;
}

/**
 * Returns true for Delhi 011 / +91 11 landline numbers (valid for tel:, invalid for wa.me WhatsApp).
 */
export function isLandlinePhone(raw?: string | null): boolean {
  if (!raw) return false;
  const digits = String(raw).replace(/\D/g, '');
  if (/^(?:91|0)?11\d{6,8}$/.test(digits)) return true;
  // Local 8-digit landline without STD code
  if (/^[246]\d{7}$/.test(digits)) return true;
  return false;
}

/**
 * Extracts normalized WhatsApp digits (e.g. '917042294297') or returns null if invalid/placeholder/landline.
 */
export function formatWhatsAppDigits(raw?: string | null): string | null {
  if (!raw || isSyntheticPlaceholderPhone(raw) || isLandlinePhone(raw)) {
    return null;
  }

  let digits = String(raw).replace(/\D/g, '');
  // Strip leading 0 on 11-digit Indian mobile input (09811441122 -> 9811441122)
  if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  // 10-digit Indian mobile -> always prepend 91 (even if mobile starts with 91!)
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    return `91${digits}`;
  }

  // 12-digit 91 + Indian mobile
  if (digits.length === 12 && /^91[6-9]\d{9}$/.test(digits)) {
    return digits;
  }

  if (digits.length >= 10 && digits.length <= 15) {
    return digits;
  }

  return null;
}

/**
 * Formats a phone number cleanly for display, or returns '' if missing/placeholder.
 */
export function formatDisplayPhone(raw?: string | null): string {
  if (!raw || isSyntheticPlaceholderPhone(raw)) return '';
  let digits = String(raw).replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  if (digits.length === 12 && /^91[6-9]\d{9}$/.test(digits)) {
    const local = digits.slice(2);
    return `+91 ${local.slice(0, 5)} ${local.slice(5)}`;
  }
  if (/^9111\d{8}$/.test(digits)) {
    return `+91 11 ${digits.slice(4, 8)} ${digits.slice(8)}`;
  }
  return String(raw).trim();
}

export function getSafeTelHref(raw?: string | null): string | null {
  if (!raw || isSyntheticPlaceholderPhone(raw)) return null;
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length < 7) return null;
  if (digits.length === 10) return `tel:+91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `tel:+91${digits.slice(1)}`;
  return `tel:+${digits}`;
}

export function getSafeWhatsAppHref(raw?: string | null, message?: string): string | null {
  const waDigits = formatWhatsAppDigits(raw);
  if (!waDigits) return null;
  if (message) {
    return `https://wa.me/${waDigits}?text=${encodeURIComponent(message)}`;
  }
  return `https://wa.me/${waDigits}`;
}

/**
 * Resolves verified Call and WhatsApp contact channels for a restaurant,
 * never falling back to synthetic/placeholder numbers or routing 011 landlines to wa.me.
 */
export function resolveRestaurantContact(restaurant?: {
  phone?: string | null;
  whatsapp_number?: string | null;
} | null): ResolvedVenueContact {
  if (!restaurant) {
    return {
      callPhone: '',
      callHref: null,
      whatsappDigits: null,
      whatsappPhoneDisplay: '',
      hasVerifiedCall: false,
      hasVerifiedWhatsApp: false,
      isLandlineOnly: false,
    };
  }

  const validPhone = !isSyntheticPlaceholderPhone(restaurant.phone) ? (restaurant.phone || '').trim() : '';
  const validWa = !isSyntheticPlaceholderPhone(restaurant.whatsapp_number)
    ? (restaurant.whatsapp_number || '').trim()
    : '';

  const bestCallRaw = validPhone || validWa;
  const callHref = getSafeTelHref(bestCallRaw);
  const callPhone = formatDisplayPhone(bestCallRaw);

  // WhatsApp must be a mobile-capable number (never a landline)
  const waDigits = formatWhatsAppDigits(validWa) || formatWhatsAppDigits(validPhone);
  const whatsappPhoneDisplay = waDigits ? formatDisplayPhone(waDigits) : '';

  return {
    callPhone,
    callHref,
    whatsappDigits: waDigits,
    whatsappPhoneDisplay,
    hasVerifiedCall: Boolean(callHref),
    hasVerifiedWhatsApp: Boolean(waDigits),
    isLandlineOnly: Boolean(callHref && !waDigits),
  };
}
