import { describe, expect, it } from 'vitest';
import { checkContact, contactEmail, escapeHtml } from '../src/contact.js';

const good = { name: 'Ana Quispe', email: 'ana@example.com', message: 'Hello, is the kimono lined?' };

describe('contact form checks', () => {
  it('accepts a normal message', () => {
    expect(checkContact(good)).toEqual({ kind: 'ok', input: good });
  });

  it('reports each bad field', () => {
    const r = checkContact({ name: 'A', email: 'nope', message: 'short' });
    expect(r.kind).toBe('invalid');
    if (r.kind === 'invalid') expect(Object.keys(r.errors).sort()).toEqual(['email', 'message', 'name']);
  });

  it('handles a missing or odd body', () => {
    expect(checkContact(undefined).kind).toBe('invalid');
    expect(checkContact({ name: 5, email: [], message: {} }).kind).toBe('invalid');
  });

  it('enforces length limits', () => {
    expect(checkContact({ ...good, name: 'x'.repeat(101) }).kind).toBe('invalid');
    expect(checkContact({ ...good, message: 'x'.repeat(5001) }).kind).toBe('invalid');
    expect(checkContact({ ...good, email: `${'a'.repeat(250)}@ex.com` }).kind).toBe('invalid');
  });

  it('drops messages that fill the hidden field', () => {
    expect(checkContact({ ...good, website: 'http://spam.example' })).toEqual({ kind: 'spam' });
  });

  it('keeps the name on one line so it cannot add email headers', () => {
    const r = checkContact({ ...good, name: 'Ana\r\nBcc: victim@example.com' });
    expect(r.kind).toBe('ok');
    if (r.kind === 'ok') expect(r.input.name).toBe('Ana Bcc: victim@example.com');
  });

  it('refuses addresses with line breaks or extra recipients', () => {
    expect(checkContact({ ...good, email: 'ana@example.com\r\nBcc: x@y.com' }).kind).toBe('invalid');
    expect(checkContact({ ...good, email: 'ana@example.com, x@y.com' }).kind).toBe('invalid');
  });
});

describe('contact email', () => {
  it('escapes everything the visitor typed in the HTML', () => {
    const mail = contactEmail(
      { name: '<b>Boss</b>', email: 'a@example.com', message: '<a href="https://evil.example">Pay here</a> & <script>x</script>' },
      'inbox@example.com',
      'AWANI <hello@example.com>',
    );
    expect(mail.html).not.toMatch(/<a href|<script|<b>Boss/);
    expect(mail.html).toContain('&lt;a href=&quot;https://evil.example&quot;&gt;');
    expect(mail.to).toBe('inbox@example.com');
    expect(mail.from).toBe('AWANI <hello@example.com>');
    expect(mail.replyTo).toBe('a@example.com');
  });

  it('has no em dashes in what people read', () => {
    const mail = contactEmail(good, 'inbox@example.com', 'AWANI <hello@example.com>');
    expect(mail.text + mail.html + mail.subject).not.toContain('—');
  });

  it('escapes quotes and ampersands', () => {
    expect(escapeHtml(`"'&<>`)).toBe('&quot;&#39;&amp;&lt;&gt;');
  });
});
