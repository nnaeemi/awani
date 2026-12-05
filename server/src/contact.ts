// The contact form: check what the visitor sent, then turn it into an email
// to AWANI. Everything the visitor typed is escaped before it goes into the
// email, so nobody can make a message look like it came from somewhere else.

import type { MailMessage } from './mailer.js';

export const LIMITS = {
  name: { min: 2, max: 100 },
  email: { max: 254 },
  message: { min: 10, max: 5000 },
} as const;

/** Hidden field. People never see it; bots that fill every field do. */
export const HONEYPOT_FIELD = 'website';

export interface ContactInput {
  name: string;
  email: string;
  message: string;
}

export type FieldErrors = Partial<Record<keyof ContactInput, string>>;

export type ContactCheck =
  | { kind: 'ok'; input: ContactInput }
  | { kind: 'spam' }
  | { kind: 'invalid'; errors: FieldErrors };

const EMAIL = /^[^\s@<>()",;:\\]+@[^\s@<>()",;:\\]+\.[^\s@<>()",;:\\]{2,}$/;
// Control characters other than tab and newline (those are fine in a message).
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const LINE_BREAKS_AND_CONTROL = /[\u0000-\u001F\u007F\u2028\u2029]+/g;

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** One line of text: no line breaks or control characters, spaces collapsed. */
export function oneLine(value: string): string {
  return value.replace(LINE_BREAKS_AND_CONTROL, ' ').replace(/\s+/g, ' ').trim();
}

export function checkContact(body: unknown): ContactCheck {
  const data = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;

  if (text(data[HONEYPOT_FIELD]).trim() !== '') return { kind: 'spam' };

  const name = oneLine(text(data.name));
  const email = text(data.email).trim();
  const message = text(data.message).replace(/\r\n?/g, '\n').replace(CONTROL, '').trim();

  const errors: FieldErrors = {};
  if (name.length < LIMITS.name.min) errors.name = 'Please enter your name.';
  else if (name.length > LIMITS.name.max) errors.name = `Please keep your name under ${LIMITS.name.max} characters.`;

  if (!email) errors.email = 'Please enter your email address.';
  else if (email.length > LIMITS.email.max || !EMAIL.test(email)) errors.email = 'Please enter a valid email address.';

  if (message.length < LIMITS.message.min) errors.message = `Please write at least ${LIMITS.message.min} characters.`;
  else if (message.length > LIMITS.message.max) errors.message = `Please keep your message under ${LIMITS.message.max} characters.`;

  if (Object.keys(errors).length > 0) return { kind: 'invalid', errors };
  return { kind: 'ok', input: { name, email, message } };
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function contactEmail(input: ContactInput, to: string, from: string): MailMessage {
  const subject = `Website message from ${input.name}`;
  const text = [
    `Name: ${input.name}`,
    `Email: ${input.email}`,
    '',
    input.message,
    '',
    '-- ',
    'Sent from the contact form on awani.earth. Reply to this email to answer.',
  ].join('\n');
  const html = [
    '<div style="font-family: Georgia, serif; font-size: 16px; line-height: 1.5; color: #2b2118;">',
    `<p><strong>Name:</strong> ${escapeHtml(input.name)}<br>`,
    `<strong>Email:</strong> ${escapeHtml(input.email)}</p>`,
    `<p style="white-space: pre-wrap;">${escapeHtml(input.message)}</p>`,
    '<hr style="border: 0; border-top: 1px solid #d8cbb5;">',
    '<p style="font-size: 13px; color: #7a6a58;">Sent from the contact form on awani.earth. Reply to this email to answer.</p>',
    '</div>',
  ].join('\n');
  return { to, from, replyTo: input.email, subject, text, html };
}
