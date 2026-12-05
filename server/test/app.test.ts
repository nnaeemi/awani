import { describe, expect, it } from 'vitest';
import type { Mailer } from '../src/mailer.js';
import { config, SITE, start } from './helpers.js';

const good = { name: 'Ana Quispe', email: 'ana@example.com', message: 'Hello, is the kimono lined?' };

describe('server', () => {
  it('answers the health check', async () => {
    const { base } = await start();
    const res = await fetch(`${base}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('sends security headers and hides the framework', async () => {
    const { base } = await start();
    const res = await fetch(`${base}/health`);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(res.headers.get('x-powered-by')).toBeNull();
    expect(res.headers.get('strict-transport-security')).toBeNull();
  });

  it('adds HSTS in production', async () => {
    const cfg = config({ NODE_ENV: 'production', ALLOWED_ORIGINS: 'https://awani.earth', MAIL_MODE: 'smtp', SMTP_HOST: 'h', SMTP_USER: 'u', SMTP_PASS: 'p' });
    const { base } = await start({ cfg });
    const res = await fetch(`${base}/health`);
    expect(res.headers.get('strict-transport-security')).toContain('max-age=');
  });

  it('sends a contact message to the inbox', async () => {
    const { post, sent, events } = await start();
    const res = await post(good);
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe(SITE);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: 'inbox@example.com', replyTo: 'ana@example.com' });
    expect(events).toEqual(['contact_sent']);
  });

  it('answers the browser preflight for allowed sites only', async () => {
    const { base } = await start();
    const ok = await fetch(`${base}/contact`, { method: 'OPTIONS', headers: { Origin: SITE, 'Access-Control-Request-Method': 'POST' } });
    expect(ok.status).toBe(204);
    expect(ok.headers.get('access-control-allow-origin')).toBe(SITE);
    const bad = await fetch(`${base}/contact`, { method: 'OPTIONS', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' } });
    expect(bad.status).toBe(403);
    expect(bad.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('refuses other sites and sends nothing', async () => {
    const { post, sent } = await start();
    const res = await post(good, { Origin: 'https://evil.example' });
    expect(res.status).toBe(403);
    expect(sent).toHaveLength(0);
  });

  it('returns field errors for bad input', async () => {
    const { post, sent } = await start();
    const res = await post({ name: '', email: 'x', message: '' });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('invalid');
    expect(Object.keys(body.fields).sort()).toEqual(['email', 'message', 'name']);
    expect(sent).toHaveLength(0);
  });

  it('quietly drops spam bots', async () => {
    const { post, sent, events } = await start();
    const res = await post({ ...good, website: 'spam' });
    expect(res.status).toBe(200);
    expect(sent).toHaveLength(0);
    expect(events).toEqual(['contact_spam_dropped']);
  });

  it('refuses oversized requests', async () => {
    const { post, sent } = await start();
    const res = await post({ ...good, message: 'x'.repeat(20_000) });
    expect(res.status).toBe(413);
    expect(sent).toHaveLength(0);
  });

  it('refuses broken JSON and other content types', async () => {
    const { post } = await start();
    expect((await post('{not json')).status).toBe(400);
    expect((await post('name=a', { 'Content-Type': 'application/x-www-form-urlencoded' })).status).toBe(415);
  });

  it('limits messages per visitor', async () => {
    const { post, sent } = await start({ max: 5 });
    for (let i = 0; i < 5; i++) expect((await post(good)).status).toBe(200);
    const sixth = await post(good);
    expect(sixth.status).toBe(429);
    expect(sent).toHaveLength(5);
  });

  it('reports a failed send instead of pretending it worked', async () => {
    const failing: Mailer = { send: async () => { throw new Error('connection refused'); } };
    const { post, events } = await start({ mailer: failing });
    const res = await post(good);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'send_failed' });
    expect(events).toEqual(['contact_send_failed']);
  });

  it('answers unknown paths with 404', async () => {
    const { base } = await start();
    expect((await fetch(`${base}/nope`)).status).toBe(404);
  });
});
