// Sending email. Locally the server prints emails instead of sending them, so
// testing needs no passwords. In production it sends through SMTP, with the
// mail server's certificate strictly checked.

import nodemailer from 'nodemailer';
import type { Config } from './config.js';

export interface MailMessage {
  to: string;
  from: string;
  replyTo?: string;
  subject: string;
  text: string;
  html: string;
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

export function consoleMailer(log: (line: string) => void = console.log): Mailer {
  return {
    async send(m) {
      log(
        [
          '--- email (MAIL_MODE=console, not sent) ---',
          `To: ${m.to}`,
          `From: ${m.from}`,
          ...(m.replyTo ? [`Reply-To: ${m.replyTo}`] : []),
          `Subject: ${m.subject}`,
          '',
          m.text,
          '--- end ---',
        ].join('\n'),
      );
    },
  };
}

export function smtpMailer(smtp: NonNullable<Config['smtp']>): Mailer {
  const transport = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    // On 587 the connection must upgrade to TLS, or nothing is sent.
    requireTLS: !smtp.secure,
    auth: { user: smtp.user, pass: smtp.pass },
    tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  return {
    async send(m) {
      await transport.sendMail(m);
    },
  };
}

export function createMailer(config: Config): Mailer {
  if (config.mailMode === 'smtp' && config.smtp) return smtpMailer(config.smtp);
  return consoleMailer();
}
