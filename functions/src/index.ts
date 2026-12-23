import { onRequest } from 'firebase-functions/v2/https';
import { onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { logger } from 'firebase-functions/v2';
import * as admin from 'firebase-admin';
import * as cors from 'cors';
import * as express from 'express';
import Stripe from 'stripe';
import * as dotenv from 'dotenv';
import * as nodemailer from 'nodemailer';

// Load environment variables from .env file
dotenv.config();

// Initialize Firebase Admin
admin.initializeApp();

// Initialize SMTP Transporter
let smtpTransporter: nodemailer.Transporter | null = null;
try {
  const smtpHost = process.env.SMTP_HOST;
  const smtpPort = process.env.SMTP_PORT;
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;
  
  if (smtpHost && smtpPort && smtpUser && smtpPass) {
    logger.info('SMTP Configuration:', {
      host: smtpHost,
      port: smtpPort,
      user: smtpUser,
      passLength: smtpPass.length
    });
    
    smtpTransporter = nodemailer.createTransport({
      host: smtpHost,
      port: parseInt(smtpPort),
      secure: parseInt(smtpPort) === 465, // true for 465, false for other ports
      requireTLS: true,
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
      tls: {
        rejectUnauthorized: false // Allow self-signed certificates
      }
    });
    logger.info('✅ SMTP transporter initialized successfully');
  } else {
    logger.warn('❌ SMTP configuration incomplete. Email functions will be disabled.', {
      hasHost: !!smtpHost,
      hasPort: !!smtpPort,
      hasUser: !!smtpUser,
      hasPass: !!smtpPass
    });
  }
} catch (error) {
  logger.warn('❌ Failed to initialize SMTP transporter:', error);
}

// Initialize Stripe
let stripe: Stripe | null = null;
try {
  const stripeSecretKey = process.env.STRIPE_SECRET_KEY || '';
  if (stripeSecretKey) {
    stripe = new Stripe(stripeSecretKey, {
      apiVersion: '2025-02-24.acacia',
    });
    logger.info('✅ Stripe initialized successfully');
  } else {
    logger.warn('❌ Stripe configuration not found. Stripe functions will be disabled.');
  }
} catch (error) {
  logger.warn('❌ Failed to initialize Stripe:', error);
}

const db = admin.firestore();

// Helper function to read local template file
async function readLocalTemplate(templateName: string): Promise<string> {
  try {
    const fs = await import('fs');
    const path = await import('path');
    const templatePath = path.join(__dirname, 'templates', templateName);
    return fs.readFileSync(templatePath, 'utf8');
  } catch (error) {
    logger.error(`Failed to read local template ${templateName}:`, error);
    throw error;
  }
}

// Helper function to strip HTML and create clean text version
function htmlToText(html: string): string {
  // Remove script and style elements
  let text = html.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '');
  text = text.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '');
  
  // Convert common HTML entities
  text = text.replace(/&nbsp;/g, ' ');
  text = text.replace(/&amp;/g, '&');
  text = text.replace(/&lt;/g, '<');
  text = text.replace(/&gt;/g, '>');
  text = text.replace(/&quot;/g, '"');
  text = text.replace(/&#39;/g, "'");
  
  // Convert line breaks
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<\/p>/gi, '\n\n');
  text = text.replace(/<\/div>/gi, '\n');
  text = text.replace(/<\/h[1-6]>/gi, '\n\n');
  
  // Remove all remaining HTML tags
  text = text.replace(/<[^>]+>/g, '');
  
  // Clean up whitespace
  text = text.replace(/\n\s*\n\s*\n/g, '\n\n');
  text = text.replace(/[ \t]+/g, ' ');
  text = text.trim();
  
  return text;
}

// Helper function to send email via SMTP
async function sendEmailViaSMTP(options: {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
  from?: string;
  cc?: string | string[];
  attachments?: Array<{
    filename: string;
    content: string;
    encoding?: string;
  }>;
  unsubscribeUrl?: string;
}): Promise<{ success: boolean; messageId?: string; error?: string }> {
  if (!smtpTransporter) {
    return { success: false, error: 'SMTP not configured' };
  }

  try {
    // Generate proper text version
    const textVersion = options.text || htmlToText(options.html);
    
    // Format from address with display name
    const fromEmail = options.from || process.env.SMTP_USER || 'christina@awani.earth';
    const fromDisplayName = 'Christina Hillegass - Awani';
    const formattedFrom = `${fromDisplayName} <${fromEmail}>`;
    
    // Generate Message-ID
    const messageId = `<${Date.now()}-${Math.random().toString(36).substring(2, 15)}@awani.earth>`;
    
    // Build unsubscribe URL if not provided
    const unsubscribeUrl = options.unsubscribeUrl || 
      (typeof options.to === 'string' 
        ? `https://awani.earth/unsubscribe?email=${encodeURIComponent(options.to)}`
        : 'https://awani.earth/unsubscribe');
    
    const mailOptions: any = {
      from: formattedFrom,
      to: Array.isArray(options.to) ? options.to.join(', ') : options.to,
      subject: options.subject,
      html: options.html,
      text: textVersion,
      replyTo: options.replyTo || fromEmail,
      messageId: messageId,
      headers: {
        // List-Unsubscribe headers (RFC 2369 and RFC 8058) - Required for CAN-SPAM compliance
        'List-Unsubscribe': `<${unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        // Precedence header for bulk emails (helps with filtering)
        'Precedence': 'bulk',
        // X-Mailer header (identifies sending system)
        'X-Mailer': 'Awani Newsletter System',
        // X-Entity-Ref-ID for tracking (unique per message)
        'X-Entity-Ref-ID': messageId,
        // Return-Path (should match from address for better deliverability)
        'Return-Path': fromEmail,
      },
      attachments: options.attachments?.map(att => ({
        filename: att.filename,
        content: att.content,
        encoding: att.encoding || 'base64'
      }))
    };
    
    // Add CC if provided
    if (options.cc) {
      mailOptions.cc = Array.isArray(options.cc) ? options.cc.join(', ') : options.cc;
    }

    const result = await smtpTransporter.sendMail(mailOptions);
    
    logger.info('SMTP email sent successfully', {
      messageId: result.messageId,
      to: options.to,
      subject: options.subject
    });

    return { success: true, messageId: result.messageId };
  } catch (error) {
    logger.error('Error sending email via SMTP:', {
      message: error instanceof Error ? error.message : 'Unknown error',
      code: (error as any)?.code,
      response: (error as any)?.response,
      responseCode: (error as any)?.responseCode,
      command: (error as any)?.command
    });
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Unknown error' 
    };
  }
}

interface ContactFormData {
  name: string;
  email: string;
  company?: string;
  projectType?: string;
  message: string;
  subscribeToNewsletter?: boolean;
}

interface ScheduleCallData {
  clientName: string;
  clientEmail: string;
  clientPhone?: string;
  startTime: string; // ISO string
  endTime: string; // ISO string
  timezone: string;
  notes?: string;
  meetingType?: string;
  paymentMethod?: 'stripe' | 'other';
  serviceName?: string;
  serviceAmount?: number;
  company?: string;
  source?: 'contact_form' | 'payment_page';
}

interface PaymentIntentData {
  amount: number;
  currency?: string;
  metadata?: Record<string, string>;
  paymentConfig: {
    type: 'one-time' | 'recurring-weekly' | 'recurring-monthly' | 'recurring-yearly';
    category: 'professional-services' | 'subscription-content' | 'course-package' | 'consultation';
    amount: number;
    currency: string;
    name: string;
    description: string;
    interval?: 'week' | 'month' | 'year';
    intervalCount?: number;
    stripePriceId?: string;
    metadata?: Record<string, string>;
    successUrl?: string;
    cancelUrl?: string;
  };
}

interface ShoppingBagItem {
  id: string;
  categoryName: string;
  productName: string;
  price: number;
  priceDisplay: string;
  quantity: number;
  size: string;
  image?: string;
  description?: string;
  categoryDescription?: string;
  sku?: string;
  addedAt?: number;
}

interface CheckoutSessionData {
  paymentConfig: {
    type: 'one-time' | 'recurring-weekly' | 'recurring-monthly' | 'recurring-yearly';
    category: 'professional-services' | 'subscription-content' | 'course-package' | 'consultation' | 'shopping-bag';
    amount: number;
    currency: string;
    name: string;
    description: string;
    interval?: 'week' | 'month' | 'year';
    intervalCount?: number;
    stripePriceId?: string;
    metadata?: Record<string, string>;
    successUrl?: string;
    cancelUrl?: string;
  };
  customerEmail?: string;
  customerName?: string;
  successUrl: string;
  cancelUrl: string;
}

interface SubscriptionData {
  customerId: string;
  priceId: string;
  metadata?: Record<string, string>;
}

interface StripeCustomer {
  customerId: string;
  userId: string;
  email: string;
  createdAt: admin.firestore.Timestamp;
}

interface PaymentLog {
  type: 'payment_intent' | 'checkout_session' | 'subscription';
  stripePaymentIntentId?: string;
  stripeSessionId?: string;
  stripeSubscriptionId?: string;
  userEmail?: string;
  userId?: string;
  amount?: number;
  currency?: string;
  status?: string;
  createdAt: admin.firestore.Timestamp;
  metadata?: Record<string, any>;
}


// Create Express app with proper middleware
const app = express();
app.use(express.json());
app.use(cors({ 
  origin: ['https://awani.web.app', 'https://awani.earth', 'http://localhost:5173'],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']
}));

app.post('/', async (req, res) => {
  // Set CORS headers for contact form
  const allowedOrigins = ['https://awani.web.app', 'https://awani.earth', 'http://localhost:5173'];
  const origin = req.headers.origin;
  
  if (origin && allowedOrigins.includes(origin)) {
    res.set('Access-Control-Allow-Origin', origin);
  }
  res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
  res.set('Access-Control-Allow-Credentials', 'true');
  
  try {
    const data: ContactFormData = req.body;

      // Validate required fields
      if (!data.name || !data.email || !data.message) {
        res.status(400).json({ error: 'Missing required fields' });
        return;
      }

      // Validate email format
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(data.email)) {
        res.status(400).json({ error: 'Invalid email format' });
        return;
      }

      // Create email content
      const emailContent = `
        <h2>New Contact Form Submission</h2>
        <p><strong>Name:</strong> ${data.name}</p>
        <p><strong>Email:</strong> ${data.email}</p>
        <p><strong>Message:</strong></p>
        <p>${data.message.replace(/\n/g, '<br>')}</p>
        
        <hr>
        <p><em>This message was sent from the Awani contact form.</em></p>
      `;

      // Validate required environment variables
      if (!process.env.CONTACT_EMAIL) {
        throw new Error('CONTACT_EMAIL environment variable is required');
      }

      // Send email via SMTP
      const emailResult = await sendEmailViaSMTP({
        to: process.env.CONTACT_EMAIL,
        subject: `New Contact Form Submission from ${data.name}`,
        html: emailContent,
        text: emailContent.replace(/<[^>]*>/g, ''), // Strip HTML for text version
        replyTo: data.email,
        from: process.env.SMTP_USER || 'noreply@awani.earth'
      });
      
      if (emailResult.success) {
        logger.info('Email sent successfully', {
          messageId: emailResult.messageId,
          from: data.email,
          name: data.name
        });

        // Handle newsletter subscription if checkbox was checked
        if (data.subscribeToNewsletter) {
          try {
            await db.collection('newsletterSubscriptions').doc(data.email).set({
              email: data.email,
              fullName: data.name,
              source: 'contact_form',
              status: 'subscribed',
              subscribedAt: admin.firestore.FieldValue.serverTimestamp(),
              lastActivity: admin.firestore.FieldValue.serverTimestamp(),
              ipAddress: req.ip || 'unknown',
              userAgent: req.headers['user-agent'] || 'unknown',
              preferences: {
                weeklyUpdates: true,
                productUpdates: true,
                marketingEmails: true
              }
            }, { merge: true });

            logger.info('Newsletter subscription added', {
              email: data.email,
              name: data.name,
              source: 'contact_form'
            });
          } catch (subscriptionError) {
            // Log the error but don't fail the contact form submission
            logger.error('Failed to add newsletter subscription:', subscriptionError);
          }
        }

        res.status(200).json({
          success: true,
          message: 'Email sent successfully',
          messageId: emailResult.messageId
        });
      } else {
        logger.error('Failed to send contact form email:', emailResult.error);
        res.status(500).json({ error: 'Failed to send email' });
      }

  } catch (error) {
    logger.error('Error sending email', error);
    res.status(500).json({ error: 'Failed to send email' });
  }
});

// Schedule Call Cloud Function
export const scheduleCall = onRequest(async (req, res) => {
  // Set CORS headers
  const allowedOrigins = ['https://awani.web.app', 'https://awani.earth', 'http://localhost:5173'];
  const origin = req.headers.origin;
  
  if (origin && allowedOrigins.includes(origin)) {
    res.set('Access-Control-Allow-Origin', origin);
  }
  res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
  res.set('Access-Control-Allow-Credentials', 'true');
  
  if (req.method === 'OPTIONS') {
    res.status(204).send();
    return;
  }

  try {
    const data: ScheduleCallData = req.body;

    logger.info('Schedule call request received', {
      clientName: data.clientName,
      clientEmail: data.clientEmail,
      startTime: data.startTime,
      endTime: data.endTime,
      timezone: data.timezone,
      meetingType: data.meetingType,
      paymentMethod: data.paymentMethod,
      serviceName: data.serviceName,
      serviceAmount: data.serviceAmount,
      company: data.company
    });

    // Validate required fields
    if (!data.clientName || !data.clientEmail || !data.startTime || !data.endTime) {
      res.status(400).json({ error: 'Missing required fields' });
      return;
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(data.clientEmail)) {
      res.status(400).json({ error: 'Invalid email format' });
      return;
    }

    // Validate time format and parse the ISO strings - these represent UTC moments
    let startDate = new Date(data.startTime);
    let endDate = new Date(data.endTime);
    
    if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
      res.status(400).json({ error: 'Invalid date format' });
      return;
    }
    
    // The client-side timezone handling in availabilityService.ts now correctly creates
    // Date objects in the admin's timezone, so no server-side correction is needed.
    // The startDate and endDate are UTC moments that will display correctly in any timezone.

    if (startDate >= endDate) {
      res.status(400).json({ error: 'Start time must be before end time' });
      return;
    }

    // Check for conflicts with existing bookings
    // Get all active calls and check for overlaps manually for more precise control
    const activeCallsSnapshot = await db.collection('scheduledCalls')
      .where('status', 'in', ['scheduled', 'confirmed'])
      .get();

    logger.info('Conflict check', {
      startTime: startDate.toISOString(),
      endTime: endDate.toISOString(),
      totalActiveCalls: activeCallsSnapshot.size,
      activeCallsData: activeCallsSnapshot.docs.map(doc => ({
        id: doc.id,
        startTime: doc.data().startTime?.toDate()?.toISOString(),
        endTime: doc.data().endTime?.toDate()?.toISOString(),
        status: doc.data().status
      }))
    });

    // Check for actual time overlaps
    const conflictingCalls = activeCallsSnapshot.docs.filter(doc => {
      const callData = doc.data();
      const existingStart = callData.startTime?.toDate();
      const existingEnd = callData.endTime?.toDate();
      
      if (!existingStart || !existingEnd) {
        logger.warn('Invalid call data found', { callId: doc.id, callData });
        return false;
      }
      
      // Check if there's any overlap between the time ranges
      // Two time ranges overlap if: start1 < end2 && start2 < end1
      const hasOverlap = startDate < existingEnd && existingStart < endDate;
      
      if (hasOverlap) {
        logger.info('Overlap detected', {
          existingCallId: doc.id,
          existingStart: existingStart.toISOString(),
          existingEnd: existingEnd.toISOString(),
          requestedStart: startDate.toISOString(),
          requestedEnd: endDate.toISOString()
        });
      }
      
      return hasOverlap;
    });

    if (conflictingCalls.length > 0) {
      logger.warn('Time slot conflict detected', {
        conflictingCallIds: conflictingCalls.map(doc => doc.id),
        requestedStart: startDate.toISOString(),
        requestedEnd: endDate.toISOString()
      });
      res.status(409).json({ error: 'Time slot is no longer available' });
      return;
    }

    // Create the scheduled call document
    const callData = {
      clientName: data.clientName,
      clientEmail: data.clientEmail,
      clientPhone: data.clientPhone || '',
      startTime: admin.firestore.Timestamp.fromDate(startDate),
      endTime: admin.firestore.Timestamp.fromDate(endDate),
      timezone: data.timezone || 'America/New_York',
      notes: data.notes || '',
      meetingType: data.meetingType || 'Consultation',
      paymentMethod: data.paymentMethod || 'other',
      serviceName: data.serviceName || '',
      serviceAmount: data.serviceAmount || 0,
      company: data.company || '',
      status: 'scheduled',
      source: data.paymentMethod === 'stripe' ? 'payment_page' : 'contact_form',
      meetingLink: 'https://us06web.zoom.us/j/5737490020?pwd=Q5LDZgWjsQasR8zM1xoglsiKvRYCTL.1',
      meetingId: '573 749 0020',
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    };

    // Save to Firestore
    const callRef = await db.collection('scheduledCalls').add(callData);
    const callId = callRef.id;

    // Generate calendar event data
    const calendarEvent = generateCalendarEvent(data, startDate, endDate);
    
    // Create email content
    const adminEmailContent = generateAdminNotificationEmail(data, startDate, endDate, callId);

    // Send confirmation email to client
    const clientEmailContent = generateClientConfirmationEmail(data, startDate, endDate, callId);
    
    const clientEmailResult = await sendEmailViaSMTP({
      to: data.clientEmail,
      subject: `${data.serviceName ? data.serviceName : 'Appointment'} Scheduled - ${formatDate(startDate, data.timezone)} at ${formatTime(startDate, data.timezone)}`,
      html: clientEmailContent.html,
      text: clientEmailContent.text,
      replyTo: process.env.CONTACT_EMAIL || 'christina@awani.earth',
      from: process.env.SMTP_USER || 'noreply@awani.earth',
      attachments: [{
        filename: 'appointment-invite.ics',
        content: Buffer.from(calendarEvent.ics).toString('base64'),
        encoding: 'base64'
      }]
    });

    if (clientEmailResult.success) {
      logger.info('Client confirmation email sent', {
        callId,
        clientMessageId: clientEmailResult.messageId,
        clientEmail: data.clientEmail,
        clientName: data.clientName
      });
    } else {
      logger.error('Failed to send client confirmation email:', {
        callId,
        error: clientEmailResult.error,
        clientEmail: data.clientEmail,
        clientName: data.clientName
      });
    }

    // Send notification email to admin
    if (process.env.CONTACT_EMAIL) {
      const adminEmailResult = await sendEmailViaSMTP({
        to: process.env.CONTACT_EMAIL || 'christina@awani.earth',
        subject: `New ${data.serviceName ? data.serviceName : 'Call'} Scheduled - ${data.clientName} - ${formatDate(startDate, data.timezone)}`,
        html: adminEmailContent.html,
        text: adminEmailContent.text,
        replyTo: data.clientEmail,
        from: process.env.SMTP_USER || 'noreply@awani.earth',
        attachments: [{
          filename: 'call-invite.ics',
          content: Buffer.from(calendarEvent.ics).toString('base64'),
          encoding: 'base64'
        }]
      });

      if (adminEmailResult.success) {
        logger.info('Call scheduled and admin email sent', {
          callId,
          adminMessageId: adminEmailResult.messageId,
          clientEmail: data.clientEmail,
          clientName: data.clientName
        });
      } else {
        logger.error('Call scheduled but failed to send admin email:', {
          callId,
          error: adminEmailResult.error,
          clientEmail: data.clientEmail,
          clientName: data.clientName
        });
      }
    } else {
      logger.warn('No admin email configured, call scheduled but no notification sent', {
        callId,
        clientEmail: data.clientEmail,
        clientName: data.clientName
      });
    }

    res.status(200).json({
      success: true,
      message: 'Call scheduled successfully',
      callId: callId
    });

  } catch (error) {
    logger.error('Error scheduling call', error);
    res.status(500).json({ error: 'Failed to schedule call' });
  }
});

// Helper functions for calendar and email generation
function generateCalendarEvent(data: ScheduleCallData, startDate: Date, endDate: Date) {
  const uid = `call-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  const now = new Date();
  
  // Build comprehensive description with meeting details
  const descriptionParts = [
    `${toTitleCase(data.serviceName || 'Awani Session')} with Christina Hillegass`,
    '',
    '🔗 JOIN ZOOM MEETING:',
    'https://us06web.zoom.us/j/5737490020?pwd=Q5LDZgWjsQasR8zM1xoglsiKvRYCTL.1',
    '',
    'Meeting ID: 573 749 0020',
    'Passcode: Available in the link above',
    '',
    '📋 SESSION DETAILS:',
    `Service: ${toTitleCase(data.serviceName || 'Awani Session')}`,
    `Duration: 30 minutes`,
    `Client: ${toTitleCase(data.clientName)}`,
    `Email: ${data.clientEmail}`,
  ];

  if (data.clientPhone) {
    descriptionParts.push(`Phone: ${data.clientPhone}`);
  }

  if (data.serviceAmount && data.serviceAmount > 0) {
    descriptionParts.push(`Investment: $${(data.serviceAmount / 100).toFixed(2)}`);
  }

  if (data.notes) {
    descriptionParts.push('', '📝 YOUR NOTES:', data.notes);
  }

  descriptionParts.push(
    '',
    '💡 PREPARATION TIPS:',
    '• Find a quiet, comfortable space',
    '• Have a glass of water nearby',
    '• Test your audio/video before the session',
    '• Arrive 5 minutes early',
    '',
    '❓ QUESTIONS?',
    'Email: christina@awani.earth',
    'Website: awani.earth',
    '',
    'Looking forward to your healing journey! 🌟'
  );

  const description = descriptionParts.join('\\n');
  
  const ics = [
    'BEGIN:VCALENDAR',
    'ORGANIZER;CN=Christina Hillegass:mailto:christina@awani.earth',
    'VERSION:2.0',
    'PRODID:-//Awani//Call Scheduling//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:REQUEST',
    'BEGIN:VEVENT',
    `UID:${uid}@awani.earth`,
    `DTSTAMP:${formatDateToICS(now)}`,
    `DTSTART:${formatDateToICS(startDate)}`,
    `DTEND:${formatDateToICS(endDate)}`,
    `SUMMARY:${toTitleCase(data.serviceName || 'Awani Session')} - ${toTitleCase(data.clientName)}`,
    `DESCRIPTION:${description}`,
    'LOCATION:Zoom Meeting - https://us06web.zoom.us/j/5737490020?pwd=Q5LDZgWjsQasR8zM1xoglsiKvRYCTL.1',
    'STATUS:CONFIRMED',
    'SEQUENCE:0',
    'BEGIN:VALARM',
    'TRIGGER:-PT15M',
    'ACTION:DISPLAY',
    'DESCRIPTION:Reminder: Your Awani session starts in 15 minutes',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n');

  return { ics, uid };
}

function formatDateToICS(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
}

function toTitleCase(str: string): string {
  return str.toLowerCase().split(' ').map(word => {
    return word.charAt(0).toUpperCase() + word.slice(1);
  }).join(' ');
}

function formatDate(date: Date, timezone: string = 'America/New_York'): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: timezone
  }).format(date);
}

function formatTime(date: Date, timezone: string = 'America/New_York'): string {
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: timezone
  }).format(date);
}

function generateClientConfirmationEmail(data: ScheduleCallData, startDate: Date, endDate: Date, callId: string) {
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>Appointment Scheduled Confirmation</title>
      <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: #810603; color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }
        .content { background: #f9fafb; padding: 30px; border-radius: 0 0 8px 8px; }
        .details { background: white; padding: 20px; border-radius: 8px; margin: 20px 0; }
        .footer { text-align: center; margin-top: 30px; color: #666; font-size: 14px; }
        .payment-info { background: #f0f9ff; border-left: 4px solid #0ea5e9; padding: 15px; margin: 20px 0; }
        .payment-pending { background: #fef3c7; border-left: 4px solid #f59e0b; padding: 15px; margin: 20px 0; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Appointment Scheduled Successfully!</h1>
          <p>Your ${toTitleCase(data.serviceName || 'session')} has been confirmed</p>
        </div>
        
        <div class="content">
          <p>Hi ${toTitleCase(data.clientName)},</p>
          
          <p>Thank you for scheduling with Awani. Here are your appointment details:</p>
          
          <div class="details">
            <h3>Appointment Details</h3>
            <p><strong>Service:</strong> ${toTitleCase(data.serviceName || 'Awani Session')}</p>
            <p><strong>Date:</strong> ${formatDate(startDate, data.timezone)}</p>
            <p><strong>Time:</strong> ${formatTime(startDate, data.timezone)} - ${formatTime(endDate, data.timezone)}</p>
            <p><strong>Duration:</strong> 30 minutes</p>
            <p><strong>Format:</strong> Video Call (Zoom)</p>
            <p><strong>Timezone:</strong> ${data.timezone}</p>
          </div>

          <div class="details" style="background: #f0f9ff; border-left: 4px solid #0ea5e9;">
            <h3>🔗 Join Your Zoom Meeting</h3>
            <p style="font-size: 16px; margin: 15px 0;">
              <a href="https://us06web.zoom.us/j/5737490020?pwd=Q5LDZgWjsQasR8zM1xoglsiKvRYCTL.1" 
                 style="background: #810603; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block; font-weight: bold;">
                Click to Join Zoom Meeting
              </a>
            </p>
            <p style="margin-top: 15px;"><strong>Meeting ID:</strong> 573 749 0020</p>
            <p><strong>Meeting Link:</strong> <a href="https://us06web.zoom.us/j/5737490020?pwd=Q5LDZgWjsQasR8zM1xoglsiKvRYCTL.1">https://us06web.zoom.us/j/5737490020?pwd=Q5LDZgWjsQasR8zM1xoglsiKvRYCTL.1</a></p>
            <p style="margin-top: 15px; font-size: 14px; color: #666;">
              <em>💡 Tip: Test your audio and video before the session. Arrive 5 minutes early to ensure a smooth start.</em>
            </p>
          </div>

          ${data.paymentMethod === 'stripe' ? `
            <div class="payment-info">
              <h3>✅ Payment Confirmed</h3>
              <p>Your payment has been successfully processed. You're all set for your appointment!</p>
              ${data.serviceAmount ? `<p><strong>Amount Paid:</strong> $${(data.serviceAmount / 100).toFixed(2)}</p>` : ''}
            </div>
          ` : data.paymentMethod === 'other' ? `
            <div class="payment-pending">
              <h3>📋 Payment Arrangement Needed</h3>
              <p>Your appointment is confirmed! Please arrange payment via one of these methods:</p>
              <ul>
                <li>Cash (at appointment)</li>
                <li>Zelle</li>
                <li>PayPal</li>
                <li>Venmo</li>
                <li>Wise</li>
              </ul>
              ${data.serviceAmount ? `<p><strong>Amount:</strong> $${(data.serviceAmount / 100).toFixed(2)}</p>` : ''}
              <p><em>We'll contact you to confirm payment details.</em></p>
            </div>
          ` : ''}
          
          <p>I've attached a calendar invitation (.ics file) to this email. Please add this to your calendar to ensure you don't miss your appointment.</p>
          
          ${data.notes ? `
            <div class="details">
              <h3>Your Notes</h3>
              <p>${data.notes}</p>
            </div>
          ` : ''}
          
          <p>If you need to reschedule or have any questions, please don't hesitate to reach out to me directly.</p>
          
          <p>Looking forward to working with you!</p>
          
          <p>Best regards,<br>Christina Hillegass<br><em>Awani</em></p>
        </div>
        
        <div class="footer">
          <p>This appointment was scheduled through awani.earth</p>
          <p>Booking ID: ${callId}</p>
          <p>Questions? Reply to this email or contact christina@awani.earth</p>
        </div>
      </div>
    </body>
    </html>
  `;

  const text = `
Appointment Scheduled Successfully!

Hi ${toTitleCase(data.clientName)},

Thank you for scheduling with Awani. Here are your appointment details:

Appointment Details:
- Service: ${toTitleCase(data.serviceName || 'Awani Session')}
- Date: ${formatDate(startDate, data.timezone)}
- Time: ${formatTime(startDate, data.timezone)} - ${formatTime(endDate, data.timezone)}
- Duration: 30 minutes
- Format: Video Call (Zoom)
- Timezone: ${data.timezone}

🔗 JOIN YOUR ZOOM MEETING:
Meeting Link: https://us06web.zoom.us/j/5737490020?pwd=Q5LDZgWjsQasR8zM1xoglsiKvRYCTL.1
Meeting ID: 573 749 0020

💡 Tip: Test your audio and video before the session. Arrive 5 minutes early to ensure a smooth start.

${data.paymentMethod === 'stripe' ? `
✅ Payment Confirmed
Your payment has been successfully processed. You're all set for your appointment!
${data.serviceAmount ? `- Amount Paid: $${(data.serviceAmount / 100).toFixed(2)}` : ''}
` : data.paymentMethod === 'other' ? `
📋 Payment Arrangement Needed
Your appointment is confirmed! Please arrange payment via:
- Cash (at appointment)
- Zelle
- PayPal
- Venmo
- Wise
${data.serviceAmount ? `- Amount: $${(data.serviceAmount / 100).toFixed(2)}` : ''}
We'll contact you to confirm payment details.
` : ''}

${data.notes ? `Your Notes:\n${data.notes}\n` : ''}

I've attached a calendar invitation (.ics file) to this email. Please add this to your calendar.

If you need to reschedule or have any questions, please don't hesitate to reach out.

Looking forward to working with you!

Best regards,
Christina Hillegass
Awani

---
This appointment was scheduled through awani.earth
Booking ID: ${callId}
Questions? Reply to this email or contact christina@awani.earth
  `.trim();

  return { html, text };
}

function generateAdminNotificationEmail(data: ScheduleCallData, startDate: Date, endDate: Date, callId: string) {
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>New Call Scheduled</title>
      <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: #10b981; color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }
        .content { background: #f9fafb; padding: 30px; border-radius: 0 0 8px 8px; }
        .details { background: white; padding: 20px; border-radius: 8px; margin: 20px 0; }
        .footer { text-align: center; margin-top: 30px; color: #666; font-size: 14px; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>New Call Scheduled!</h1>
          <p>A client has booked a consultation call</p>
        </div>
        
        <div class="content">
          <div class="details">
            <h3>Call Details</h3>
            <p><strong>Service:</strong> ${toTitleCase(data.serviceName || data.meetingType || 'Consultation')}</p>
            <p><strong>Date:</strong> ${formatDate(startDate, data.timezone)}</p>
            <p><strong>Time:</strong> ${formatTime(startDate, data.timezone)} - ${formatTime(endDate, data.timezone)}</p>
            <p><strong>Timezone:</strong> ${data.timezone}</p>
            <p><strong>Duration:</strong> 30 minutes</p>
          </div>

          <div class="details" style="background: #f0f9ff; border-left: 4px solid #0ea5e9;">
            <h3>🔗 Zoom Meeting Link</h3>
            <p><strong>Meeting Link:</strong> <a href="https://us06web.zoom.us/j/5737490020?pwd=Q5LDZgWjsQasR8zM1xoglsiKvRYCTL.1">https://us06web.zoom.us/j/5737490020?pwd=Q5LDZgWjsQasR8zM1xoglsiKvRYCTL.1</a></p>
            <p><strong>Meeting ID:</strong> 573 749 0020</p>
            <p style="font-size: 14px; color: #666;"><em>This link has been included in the client's confirmation email and calendar invitation.</em></p>
          </div>
          
          <div class="details">
            <h3>Client Information</h3>
            <p><strong>Name:</strong> ${toTitleCase(data.clientName)}</p>
            <p><strong>Email:</strong> ${data.clientEmail}</p>
            ${data.clientPhone ? `<p><strong>Phone:</strong> ${data.clientPhone}</p>` : ''}
            ${data.company ? `<p><strong>Company:</strong> ${data.company}</p>` : ''}
          </div>
          
          ${data.paymentMethod && data.paymentMethod === 'other' ? `
            <div class="details">
              <h3>Payment Information</h3>
              <p><strong>Payment Method:</strong> Other (to be arranged)</p>
              ${data.serviceName ? `<p><strong>Service:</strong> ${toTitleCase(data.serviceName)}</p>` : ''}
              ${data.serviceAmount ? `<p><strong>Amount:</strong> $${(data.serviceAmount / 100).toFixed(2)}</p>` : ''}
              <p><em>Payment needs to be arranged via Cash, Zelle, Venmo, Wise, or PayPal</em></p>
            </div>
          ` : data.paymentMethod && data.paymentMethod === 'stripe' ? `
            <div class="details">
              <h3>Payment Information</h3>
              <p><strong>Payment Method:</strong> Stripe (Payment Completed)</p>
              ${data.serviceName ? `<p><strong>Service:</strong> ${toTitleCase(data.serviceName)}</p>` : ''}
              ${data.serviceAmount ? `<p><strong>Amount:</strong> $${(data.serviceAmount / 100).toFixed(2)}</p>` : ''}
              <p><strong>Status:</strong> ✅ Paid and Confirmed</p>
            </div>
          ` : ''}
          
          ${data.notes ? `
            <div class="details">
              <h3>Client Notes</h3>
              <p>${data.notes}</p>
            </div>
          ` : ''}
          
          <p>The calendar invitation has been created and sent to the client.</p>
          
          <p>Booking ID: ${callId}</p>
        </div>
        
        <div class="footer">
          <p>This booking was made through ${data.source === 'payment_page' ? 'the payment page' : 'the contact form'} on awani.earth</p>
        </div>
      </div>
    </body>
    </html>
  `;

  const text = `
New Call Scheduled!

A client has booked a consultation call.

Call Details:
- Service: ${toTitleCase(data.serviceName || data.meetingType || 'Consultation')}
- Date: ${formatDate(startDate, data.timezone)}
- Time: ${formatTime(startDate, data.timezone)} - ${formatTime(endDate, data.timezone)}
- Timezone: ${data.timezone}
- Duration: 30 minutes

🔗 ZOOM MEETING:
Meeting Link: https://us06web.zoom.us/j/5737490020?pwd=Q5LDZgWjsQasR8zM1xoglsiKvRYCTL.1
Meeting ID: 573 749 0020

Client Information:
- Name: ${toTitleCase(data.clientName)}
- Email: ${data.clientEmail}
${data.clientPhone ? `- Phone: ${data.clientPhone}` : ''}
${data.company ? `- Company: ${data.company}` : ''}

${data.notes ? `Client Notes:\n${data.notes}\n` : ''}

${data.paymentMethod && data.paymentMethod === 'other' ? `
Payment Information:
- Payment Method: Other (to be arranged)
${data.serviceName ? `- Service: ${toTitleCase(data.serviceName)}` : ''}
${data.serviceAmount ? `- Amount: $${(data.serviceAmount / 100).toFixed(2)}` : ''}
- Payment needs to be arranged via Cash, Zelle, Venmo, Wise, or PayPal
` : data.paymentMethod && data.paymentMethod === 'stripe' ? `
Payment Information:
- Payment Method: Stripe (Payment Completed)
${data.serviceName ? `- Service: ${toTitleCase(data.serviceName)}` : ''}
${data.serviceAmount ? `- Amount: $${(data.serviceAmount / 100).toFixed(2)}` : ''}
- Status: ✅ Paid and Confirmed
` : ''}

The calendar invitation has been created and sent to the client.

Booking ID: ${callId}

---
This booking was made through ${data.source === 'payment_page' ? 'the payment page' : 'the contact form'} on awani.earth
  `.trim();

  return { html, text };
}

function generateShoppingBagOrderConfirmationEmail(
  customerName: string,
  customerEmail: string,
  items: ShoppingBagItem[],
  totalAmount: number,
  orderId: string,
  sessionId: string
) {
  const totalDisplay = `$${(totalAmount / 100).toFixed(2)}`;
  
  // Generate itemized list HTML
  const itemsHtml = items.map(item => {
    const itemTotal = (item.price * item.quantity) / 100;
    return `
      <tr style="border-bottom: 1px solid #e5e7eb;">
        <td style="padding: 16px 0; vertical-align: top;">
          <strong style="color: #3b1a4b;">${item.categoryName} - ${item.productName}</strong>
          ${item.size ? `<br><span style="color: #6b7280; font-size: 14px;">Size: ${item.size}</span>` : ''}
        </td>
        <td style="padding: 16px 0; text-align: center; color: #6b7280;">${item.quantity}</td>
        <td style="padding: 16px 0; text-align: right; color: #3b1a4b; font-weight: 500;">$${itemTotal.toFixed(2)}</td>
      </tr>
    `;
  }).join('');

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>Order Confirmation - Awani</title>
      <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: #810603; color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }
        .content { background: #f9fafb; padding: 30px; border-radius: 0 0 8px 8px; }
        .order-details { background: white; padding: 20px; border-radius: 8px; margin: 20px 0; }
        .items-table { width: 100%; border-collapse: collapse; margin: 20px 0; }
        .items-table th { text-align: left; padding: 12px 0; border-bottom: 2px solid #3b1a4b; color: #3b1a4b; font-weight: 600; }
        .items-table th:last-child { text-align: right; }
        .items-table th:nth-child(2) { text-align: center; }
        .total-row { border-top: 2px solid #3b1a4b; font-weight: 600; font-size: 18px; }
        .total-row td { padding: 16px 0; color: #3b1a4b; }
        .total-row td:last-child { text-align: right; }
        .footer { text-align: center; margin-top: 30px; color: #666; font-size: 14px; }
        .success-badge { background: #10b981; color: white; padding: 8px 16px; border-radius: 6px; display: inline-block; margin-bottom: 20px; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Order Confirmed!</h1>
          <p>Thank you for your purchase</p>
        </div>
        
        <div class="content">
          <div class="success-badge">✅ Payment Successful</div>
          
          <p>Hi ${toTitleCase(customerName)},</p>
          
          <p>Thank you for your order from Awani! We've received your payment and your order is being processed.</p>
          
          <div class="order-details">
            <h3>Order Details</h3>
            <p><strong>Order ID:</strong> ${orderId}</p>
            <p><strong>Transaction ID:</strong> ${sessionId}</p>
            
            <table class="items-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Qty</th>
                  <th>Price</th>
                </tr>
              </thead>
              <tbody>
                ${itemsHtml}
                <tr class="total-row">
                  <td colspan="2"><strong>Total</strong></td>
                  <td><strong>${totalDisplay}</strong></td>
                </tr>
              </tbody>
            </table>
          </div>
          
          <div class="order-details" style="margin-top: 30px; background: #f5f0e8; border-left: 4px solid #AF702D;">
            <h3 style="margin-top: 0; color: #574a3d;">Delivery & Care Instructions</h3>
            <p><strong>Delivery:</strong> Your custom piece will be delivered within 2-4 weeks. Each garment is made to order by artisans in the Sacred Valley of Peru.</p>
            <p><strong>Care Instructions:</strong></p>
            <ul style="margin: 10px 0; padding-left: 20px;">
              <li><strong>Hand wash only.</strong> Use cool to lukewarm water with natural shampoo (no bleach, no softeners).</li>
              <li>Gently submerge and swirl. Do not rub, stretch, or wring.</li>
              <li>Lay flat on a towel to air dry. Avoid direct sun.</li>
              <li>Alpaca rarely needs washing—just air out between wears.</li>
            </ul>
            <p style="color: #8b5a3c; font-weight: 600; margin-top: 15px;">⚠️ Critical: Never put these garments through a washing machine—they will be ruined.</p>
          </div>
          
          <p>If you have any questions about your order, please don't hesitate to reach out.</p>
          
          <p>Best regards,<br>Christina Hillegass<br><em>Awani</em></p>
        </div>
        
        <div class="footer">
          <p>This order was placed through awani.earth</p>
          <p>Questions? Reply to this email or contact christina@awani.earth</p>
        </div>
      </div>
    </body>
    </html>
  `;

  const text = `
Order Confirmed!

Hi ${toTitleCase(customerName)},

Thank you for your order from Awani! We've received your payment and your order is being processed.

Order Details:
- Order ID: ${orderId}
- Transaction ID: ${sessionId}

Items Ordered:
${items.map(item => {
  const itemTotal = (item.price * item.quantity) / 100;
  return `- ${item.categoryName} - ${item.productName}${item.size ? ` (Size: ${item.size})` : ''} x${item.quantity} = $${itemTotal.toFixed(2)}`;
}).join('\n')}

Total: ${totalDisplay}

DELIVERY & CARE INSTRUCTIONS:

Delivery: Your custom piece will be delivered within 2-4 weeks. Each garment is made to order by artisans in the Sacred Valley of Peru.

Care Instructions:
- Hand wash only. Use cool to lukewarm water with natural shampoo (no bleach, no softeners).
- Gently submerge and swirl. Do not rub, stretch, or wring.
- Lay flat on a towel to air dry. Avoid direct sun.
- Alpaca rarely needs washing—just air out between wears.

⚠️ Critical: Never put these garments through a washing machine—they will be ruined.

If you have any questions about your order, please don't hesitate to reach out.

Best regards,
Christina Hillegass
Awani

---
This order was placed through awani.earth
Questions? Reply to this email or contact christina@awani.earth
  `.trim();

  return { html, text };
}

function generateShoppingBagAdminNotificationEmail(
  customerName: string,
  customerEmail: string,
  items: ShoppingBagItem[],
  totalAmount: number,
  orderId: string,
  sessionId: string
) {
  const totalDisplay = `$${(totalAmount / 100).toFixed(2)}`;
  
  // Generate itemized list HTML
  const itemsHtml = items.map(item => {
    const itemTotal = (item.price * item.quantity) / 100;
    return `
      <tr style="border-bottom: 1px solid #e5e7eb;">
        <td style="padding: 16px 0; vertical-align: top;">
          <strong style="color: #3b1a4b;">${item.categoryName} - ${item.productName}</strong>
          ${item.size ? `<br><span style="color: #6b7280; font-size: 14px;">Size: ${item.size}</span>` : ''}
        </td>
        <td style="padding: 16px 0; text-align: center; color: #6b7280;">${item.quantity}</td>
        <td style="padding: 16px 0; text-align: right; color: #3b1a4b; font-weight: 500;">$${itemTotal.toFixed(2)}</td>
      </tr>
    `;
  }).join('');

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>New Order - Awani</title>
      <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: #10b981; color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }
        .content { background: #f9fafb; padding: 30px; border-radius: 0 0 8px 8px; }
        .order-details { background: white; padding: 20px; border-radius: 8px; margin: 20px 0; }
        .items-table { width: 100%; border-collapse: collapse; margin: 20px 0; }
        .items-table th { text-align: left; padding: 12px 0; border-bottom: 2px solid #10b981; color: #10b981; font-weight: 600; }
        .items-table th:last-child { text-align: right; }
        .items-table th:nth-child(2) { text-align: center; }
        .total-row { border-top: 2px solid #10b981; font-weight: 600; font-size: 18px; }
        .total-row td { padding: 16px 0; color: #10b981; }
        .total-row td:last-child { text-align: right; }
        .footer { text-align: center; margin-top: 30px; color: #666; font-size: 14px; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>New Order Received!</h1>
          <p>A customer has placed an order</p>
        </div>
        
        <div class="content">
          <div class="order-details">
            <h3>Customer Information</h3>
            <p><strong>Name:</strong> ${toTitleCase(customerName)}</p>
            <p><strong>Email:</strong> ${customerEmail}</p>
            
            <h3 style="margin-top: 24px;">Order Details</h3>
            <p><strong>Order ID:</strong> ${orderId}</p>
            <p><strong>Transaction ID:</strong> ${sessionId}</p>
            
            <table class="items-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Qty</th>
                  <th>Price</th>
                </tr>
              </thead>
              <tbody>
                ${itemsHtml}
                <tr class="total-row">
                  <td colspan="2"><strong>Total</strong></td>
                  <td><strong>${totalDisplay}</strong></td>
                </tr>
              </tbody>
            </table>
          </div>
          
          <p>This order was placed through the Awani shopping bag checkout.</p>
        </div>
        
        <div class="footer">
          <p>Order notification from awani.earth</p>
        </div>
      </div>
    </body>
    </html>
  `;

  const text = `
New Order Received!

A customer has placed an order.

Customer Information:
- Name: ${toTitleCase(customerName)}
- Email: ${customerEmail}

Order Details:
- Order ID: ${orderId}
- Transaction ID: ${sessionId}

Items Ordered:
${items.map(item => {
  const itemTotal = (item.price * item.quantity) / 100;
  return `- ${item.categoryName} - ${item.productName}${item.size ? ` (Size: ${item.size})` : ''} x${item.quantity} = $${itemTotal.toFixed(2)}`;
}).join('\n')}

Total: ${totalDisplay}

This order was placed through the Awani shopping bag checkout.

---
Order notification from awani.earth
  `.trim();

  return { html, text };
}

// Send Appointment Email (for admin-created appointments)
export const sendAppointmentEmail = onCall(async (request) => {
  try {
    // Verify authentication
    if (!request.auth) {
      throw new Error('Unauthorized: Must be authenticated');
    }

    const {
      appointmentId,
      title,
      description,
      startTime,
      endTime,
      attendeeName,
      attendeeEmail,
      timezone = 'America/Managua'
    } = request.data;

    // Validate required fields
    if (!attendeeEmail || !title || !startTime || !endTime) {
      throw new Error('Missing required fields: attendeeEmail, title, startTime, endTime');
    }

    logger.info('Sending appointment email', {
      appointmentId,
      attendeeEmail,
      title
    });

    // Convert to Date objects if they're strings
    const startDate = typeof startTime === 'string' ? new Date(startTime) : startTime.toDate();
    const endDate = typeof endTime === 'string' ? new Date(endTime) : endTime.toDate();

    // Generate ICS file
    const appointmentData = {
      clientName: attendeeName || 'Client',
      clientEmail: attendeeEmail,
      serviceName: title,
      notes: description || '',
      meetingType: 'consultation',
      timezone: timezone,
      startTime: startDate,
      endTime: endDate
    } as any;
    
    const { ics } = generateCalendarEvent(appointmentData, startDate, endDate);
    
    // Generate email content
    const emailContent = generateClientConfirmationEmail(
      appointmentData,
      startDate,
      endDate,
      appointmentId || `apt-${Date.now()}`
    );

    // Send email with ICS attachment
    const emailResult = await sendEmailViaSMTP({
      to: attendeeEmail,
      subject: `Appointment Confirmed: ${title}`,
      html: emailContent.html,
      text: emailContent.text,
      from: process.env.SMTP_USER || 'noreply@awani.earth',
      replyTo: 'christina@awani.earth',
      attachments: [{
        filename: 'appointment.ics',
        content: ics
      }]
    });

    if (!emailResult.success) {
      throw new Error(`Failed to send email: ${emailResult.error}`);
    }

    logger.info('Appointment email sent successfully', {
      messageId: emailResult.messageId,
      to: attendeeEmail
    });

    return {
      success: true,
      messageId: emailResult.messageId,
      message: 'Appointment email sent successfully'
    };
  } catch (error) {
    logger.error('Error sending appointment email:', error);
    throw new Error(`Failed to send appointment email: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
});

// Newsletter Subscription Function
export const subscribeToNewsletter = onCall(async (request) => {
  try {
    const { email, source = 'website' } = request.data;

    if (!email) {
      throw new Error('Email is required');
    }

    const emailNormalized = email.trim().toLowerCase();
    
    // Check if already subscribed
    const existingDoc = await db.collection('newsletterSubscriptions').doc(emailNormalized.replaceAll('/', '_')).get();
    
    if (existingDoc.exists && existingDoc.data()?.status === 'subscribed') {
      return {
        success: false,
        message: 'Email is already subscribed to the newsletter',
        alreadySubscribed: true
      };
    }
    
    // Create newsletter subscription document
    const subscriptionData = {
      email: emailNormalized,
      status: 'subscribed',
      source: source,
      preferences: {
        weeklyUpdates: true,
        productUpdates: true,
        marketingEmails: true
      },
      ipAddress: request.rawRequest.ip || 'unknown',
      userAgent: request.rawRequest.get('User-Agent') || 'unknown',
      subscribedAt: admin.firestore.FieldValue.serverTimestamp(),
      lastActivity: admin.firestore.FieldValue.serverTimestamp()
    };
    
    // Save to Firestore
    await db.collection('newsletterSubscriptions').doc(emailNormalized.replaceAll('/', '_')).set(subscriptionData);
    
    logger.info('Newsletter subscription created', { email: emailNormalized, source });
    
    // Send welcome email
    try {
      await sendWelcomeEmailInternal(emailNormalized);
      logger.info('Welcome email sent successfully', { email: emailNormalized });
    } catch (welcomeEmailError) {
      logger.error('Failed to send welcome email, but subscription was successful', {
        email: emailNormalized,
        error: welcomeEmailError instanceof Error ? welcomeEmailError.message : 'Unknown error'
      });
      // Don't fail the subscription if welcome email fails
    }
    
    return {
      success: true,
      message: 'Successfully subscribed to newsletter',
      email: emailNormalized
    };
    
  } catch (error) {
    logger.error('Error subscribing to newsletter', error);
    throw new Error('Failed to subscribe to newsletter');
  }
});


export const getNewsletterStatus = onCall(async (request) => {
  try {
    const { email } = request.data;

    if (!email) {
      throw new Error('Email is required');
    }
    
    const emailNormalized = email.trim().toLowerCase();
    const docRef = db.collection('newsletterSubscriptions').doc(emailNormalized.replaceAll('/', '_'));
    const doc = await docRef.get();
    
    if (!doc.exists) {
      return {
        subscribed: false,
        status: 'not_found'
      };
    }
    
    const data = doc.data();
    return {
      subscribed: data?.status === 'subscribed',
      status: data?.status || 'unknown',
      source: data?.source,
      subscribedAt: data?.subscribedAt
    };
    
  } catch (error) {
    logger.error('Error getting newsletter status', error);
    throw new Error('Failed to get newsletter status');
  }
});

export const unsubscribeFromNewsletter = onCall(async (request) => {
  try {
    const { email } = request.data;

    if (!email) {
      throw new Error('Email is required');
    }
    
    const emailNormalized = email.trim().toLowerCase();
    const docRef = db.collection('newsletterSubscriptions').doc(emailNormalized.replaceAll('/', '_'));
    
    // Check if subscription exists
    const doc = await docRef.get();
    if (!doc.exists) {
      throw new Error('Email address not found in our newsletter subscription list');
    }

    const subscriptionData = doc.data();
    if (subscriptionData?.status === 'unsubscribed') {
      return {
        success: true,
        message: 'Email was already unsubscribed from newsletter',
        email: emailNormalized,
        alreadyUnsubscribed: true
      };
    }
    
    // Update status to unsubscribed
    await docRef.update({
      status: 'unsubscribed',
      unsubscribedAt: admin.firestore.FieldValue.serverTimestamp()
    });
    
    // Update user document if exists
    const userQuery = await db.collection('users').where('email', '==', emailNormalized).get();
    if (!userQuery.empty) {
      const userDoc = userQuery.docs[0];
      await userDoc.ref.update({
        subscribed: false,
        unsubscribedAt: admin.firestore.FieldValue.serverTimestamp()
      });
    }

    logger.info('Newsletter unsubscription processed', { email: emailNormalized });
    
    return {
      success: true,
      message: 'Successfully unsubscribed from newsletter',
      email: emailNormalized
    };
    
  } catch (error) {
    logger.error('Error unsubscribing from newsletter', error);
    throw new Error('Failed to unsubscribe from newsletter');
  }
});

// HTTP endpoint for unsubscribe (for frontend use)
export const unsubscribeHttp = onRequest(async (req, res) => {
  // Set CORS headers
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type');

  // Handle preflight request
  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ success: false, error: 'Method not allowed' });
    return;
  }

  try {
    const { email } = req.body;

    if (!email) {
      res.status(400).json({ 
        success: false, 
        error: 'Email is required' 
      });
      return;
    }

    const emailNormalized = email.trim().toLowerCase();
    const docRef = db.collection('newsletterSubscriptions').doc(emailNormalized.replaceAll('/', '_'));
    
    // Check if subscription exists
    const doc = await docRef.get();
    if (!doc.exists) {
      res.status(404).json({ 
        success: false, 
        error: 'Email address not found in our newsletter subscription list' 
      });
      return;
    }

    const subscriptionData = doc.data();
    if (subscriptionData?.status === 'unsubscribed') {
      res.status(200).json({
        success: true,
        message: 'Email was already unsubscribed from newsletter',
        email: emailNormalized,
        alreadyUnsubscribed: true
      });
      return;
    }
    
    // Update status to unsubscribed
    await docRef.update({
      status: 'unsubscribed',
      unsubscribedAt: admin.firestore.FieldValue.serverTimestamp()
    });
    
    // Update user document if exists
    const userQuery = await db.collection('users').where('email', '==', emailNormalized).get();
    if (!userQuery.empty) {
      const userDoc = userQuery.docs[0];
      await userDoc.ref.update({
        subscribed: false,
        unsubscribedAt: admin.firestore.FieldValue.serverTimestamp()
      });
    }

    logger.info('Newsletter unsubscription processed via HTTP', { email: emailNormalized });
    
    res.status(200).json({
      success: true,
      message: 'Successfully unsubscribed from newsletter',
      email: emailNormalized
    });

  } catch (error) {
    logger.error('Error unsubscribing from newsletter via HTTP:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to unsubscribe from newsletter' 
    });
  }
});

// Stripe Payment Intent
export const createPaymentIntent = onRequest(async (req, res) => {
  // Set CORS headers
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Stripe-Signature');
  
  if (req.method === 'OPTIONS') {
    res.status(204).send();
    return;
  }
  if (!stripe) {
    logger.warn('Stripe not configured, returning mock response for testing');
    // Return a mock response for testing when Stripe is not configured
    res.json({ 
      clientSecret: 'mock_client_secret_pi_mock_payment_intent_id_secret_mock',
      paymentConfig: req.body.paymentConfig,
      paymentIntentId: 'pi_mock_payment_intent_id'
    });
    return;
  }
  
  const { amount, currency = 'usd', metadata = {}, paymentConfig }: PaymentIntentData = req.body;
  
  if (!amount || amount <= 0) {
    res.status(400).json({ error: 'Valid amount is required.' });
    return;
  }
  
  if (!paymentConfig) {
    res.status(400).json({ error: 'Payment configuration is required.' });
    return;
  }
  
  try {
    // Enhanced metadata with payment config
    const enhancedMetadata = {
      ...metadata,
      paymentType: paymentConfig.type,
      paymentCategory: paymentConfig.category,
      paymentName: paymentConfig.name,
      paymentDescription: paymentConfig.description,
    };
    
    const paymentIntent = await stripe.paymentIntents.create({
      amount,
      currency,
      metadata: enhancedMetadata,
      automatic_payment_methods: { enabled: true },
    });
    
    // Log payment attempt
    const paymentLog: PaymentLog = {
      type: 'payment_intent',
      stripePaymentIntentId: paymentIntent.id,
      userEmail: metadata.email || undefined,
      userId: metadata.userId || undefined,
      amount,
      currency,
      status: 'created',
      createdAt: admin.firestore.Timestamp.now(),
      metadata: enhancedMetadata,
    };
    
    await db.collection('stripePayments').add(paymentLog);
    
    res.json({ 
      clientSecret: paymentIntent.client_secret,
      paymentConfig,
      paymentIntentId: paymentIntent.id
    });
  } catch (error) {
    logger.error('Error creating payment intent:', error);
    res.status(500).json({ error: 'Failed to create payment intent' });
  }
});

// Stripe Checkout Session
export const createCheckoutSession = onRequest(async (req, res) => {
  // Set CORS headers
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Stripe-Signature');
  
  if (req.method === 'OPTIONS') {
    res.status(204).send();
    return;
  }
  
  if (!stripe) {
    logger.warn('Stripe not configured, returning mock response for testing');
    // Return a mock response for testing when Stripe is not configured
    res.json({ 
      sessionId: 'mock_session_id',
      url: `${req.body.successUrl}?mock=true&session_id=mock_session_id`,
      paymentConfig: req.body.paymentConfig,
      isRecurring: req.body.paymentConfig?.type?.startsWith('recurring') || false
    });
    return;
  }
  
  const { paymentConfig, customerEmail, successUrl, cancelUrl }: CheckoutSessionData = req.body;
  
  if (!paymentConfig || !successUrl || !cancelUrl) {
    res.status(400).json({ error: 'Missing required fields.' });
    return;
  }
  
  try {
    // Determine if this is a one-time payment or subscription
    const isRecurring = paymentConfig.type.startsWith('recurring');
    
    const sessionConfig: any = {
      payment_method_types: ['card'],
      mode: isRecurring ? 'subscription' : 'payment',
      success_url: successUrl,
      cancel_url: cancelUrl,
      metadata: {
        paymentType: paymentConfig.type,
        paymentCategory: paymentConfig.category,
        paymentName: paymentConfig.name,
        paymentDescription: paymentConfig.description,
        // Include all metadata from paymentConfig (including shopping bag items)
        ...(paymentConfig.metadata || {}),
      },
    };
    
    // Add customer information if provided
    if (customerEmail) {
      sessionConfig.customer_email = customerEmail;
    }
    
    // Note: customerName is not supported by Stripe checkout sessions
    // Customer name will be collected by Stripe during checkout
    
    if (isRecurring) {
      // For recurring payments, use price ID if available, otherwise create price data
      if (paymentConfig.stripePriceId) {
        sessionConfig.line_items = [
          {
            price: paymentConfig.stripePriceId,
            quantity: 1,
          },
        ];
      } else {
        sessionConfig.line_items = [
          {
            price_data: {
              currency: paymentConfig.currency,
              product_data: {
                name: paymentConfig.name,
                description: paymentConfig.description,
              },
              unit_amount: paymentConfig.amount,
              recurring: {
                interval: paymentConfig.interval || 'month',
                interval_count: paymentConfig.intervalCount || 1,
              },
            },
            quantity: 1,
          },
        ];
      }
    } else {
      // For one-time payments
      sessionConfig.line_items = [
        {
          price_data: {
            currency: paymentConfig.currency,
            product_data: {
              name: paymentConfig.name,
              description: paymentConfig.description,
            },
            unit_amount: paymentConfig.amount,
          },
          quantity: 1,
        },
      ];
      
      // Enable shipping address collection for shopping bag orders (physical products)
      // Shopping bag orders are identified by checkoutType in metadata
      if (paymentConfig.metadata?.checkoutType === 'shopping-bag') {
        sessionConfig.shipping_address_collection = {
          allowed_countries: ['US', 'CA', 'MX', 'GB', 'AU', 'DE', 'FR', 'IT', 'ES', 'NL', 'BE', 'CH', 'AT', 'SE', 'NO', 'DK', 'FI', 'PL', 'PT', 'IE', 'NZ', 'JP', 'KR', 'SG', 'HK', 'NI'],
        };
        // Also store customer name in metadata if provided (for shopping bag orders)
        if (req.body.customerName) {
          sessionConfig.metadata = {
            ...sessionConfig.metadata,
            customerName: req.body.customerName,
          };
        }
      }
    }
    
    const session = await stripe.checkout.sessions.create(sessionConfig);
    
    // Log payment attempt
    const paymentLog: PaymentLog = {
      type: isRecurring ? 'subscription' : 'checkout_session',
      stripeSessionId: session.id,
      amount: paymentConfig.amount,
      currency: paymentConfig.currency,
      status: 'created',
      createdAt: admin.firestore.Timestamp.now(),
      metadata: {
        paymentType: paymentConfig.type,
        paymentCategory: paymentConfig.category,
        paymentName: paymentConfig.name,
        sessionId: session.id,
      },
    };
    
    // Only include userEmail if provided
    if (customerEmail) {
      paymentLog.userEmail = customerEmail;
    }
    
    await db.collection('stripePayments').add(paymentLog);
    
    res.json({ 
      sessionId: session.id, 
      url: session.url,
      paymentConfig,
      isRecurring
    });
  } catch (error) {
    logger.error('Error creating checkout session:', error);
    res.status(500).json({ error: 'Failed to create checkout session' });
  }
});

// Stripe Webhook
export const stripeWebhook = onRequest(async (req, res) => {
  if (!stripe) {
    res.status(500).send('Stripe not configured');
    return;
  }
  
  const sig = req.headers['stripe-signature'] as string;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET || '';
  
  if (!webhookSecret) {
    res.status(500).send('Webhook secret not configured');
    return;
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(req.rawBody, sig, webhookSecret);
    logger.info('Webhook received:', { type: event.type, id: (event.data.object as any)?.id });
  } catch (err) {
    logger.error('Webhook signature verification failed:', err);
    res.status(400).send(`Webhook Error: ${err}`);
    return;
  }

  try {
    // Handle one-time payment success (for founding member payments and course purchases)
    if (event.type === 'payment_intent.succeeded') {
      const paymentIntent = event.data.object as Stripe.PaymentIntent;
      logger.info('Processing payment intent success:', paymentIntent.id);
      
      // Check if this is a founding member payment
      if (paymentIntent.metadata?.type === 'lifetime' || paymentIntent.metadata?.plan?.includes('Founding Member')) {
        const customerId = paymentIntent.customer as string;
        
        // Look up user by customer ID
        const customerSnap = await db.collection('stripeCustomers').where('customerId', '==', customerId).get();
        if (!customerSnap.empty) {
          const userId = customerSnap.docs[0].id;
          // Find user doc by uid field and update by email (doc ID)
          const userQuery = await db.collection('users').where('uid', '==', userId).get();
          if (!userQuery.empty) {
            const userDoc = userQuery.docs[0];
            await db.collection('users').doc(userDoc.id).update({
              foundingMember: true,
              subscribed: true,
              subscriptionType: 'lifetime',
              lastPayment: {
                method: 'stripe-lifetime',
                courseId: 'founding_member',
                details: {
                  paymentIntentId: paymentIntent.id,
                  amount: paymentIntent.amount,
                  currency: paymentIntent.currency
                },
                timestamp: admin.firestore.FieldValue.serverTimestamp()
              },
              updatedAt: admin.firestore.FieldValue.serverTimestamp()
            });
          }
        }
      }
      
      // Check if this is a course purchase
      if (paymentIntent.metadata?.type === 'course_purchase' || paymentIntent.metadata?.courseId) {
        const customerId = paymentIntent.customer as string;
        const courseId = paymentIntent.metadata?.courseId;
        
        if (courseId) {
          // Look up user by customer ID
          const customerSnap = await db.collection('stripeCustomers').where('customerId', '==', customerId).get();
          if (!customerSnap.empty) {
            const userId = customerSnap.docs[0].id;
            // Find user doc by uid field and update by email (doc ID)
            const userQuery = await db.collection('users').where('uid', '==', userId).get();
            if (!userQuery.empty) {
              const userDoc = userQuery.docs[0];
              const userData = userDoc.data();
              const purchasedCourses = userData.purchasedCourses || [];
              
              if (!purchasedCourses.includes(courseId)) {
                purchasedCourses.push(courseId);
              }
              
              await db.collection('users').doc(userDoc.id).update({
                purchasedCourses: purchasedCourses,
                lastPayment: {
                  method: 'stripe-course',
                  courseId: courseId,
                  details: {
                    paymentIntentId: paymentIntent.id,
                    amount: paymentIntent.amount,
                    currency: paymentIntent.currency
                  },
                  timestamp: admin.firestore.FieldValue.serverTimestamp()
                },
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
              });
            }
          }
        }
      }
      
      // Update payment log
      await db.collection('stripePayments').where('stripePaymentIntentId', '==', paymentIntent.id).get().then(snapshot => {
        snapshot.docs.forEach(doc => {
          doc.ref.update({ status: 'succeeded' });
        });
      });
    }

    // Handle checkout session completion (for course purchases and appointment bookings via checkout)
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session;
      logger.info('Processing checkout session completion:', session.id);
      
      // Check if this is an appointment booking with payment
      if (session.metadata?.appointmentDate && session.metadata?.appointmentEndDate) {
        logger.info('Processing appointment booking from Stripe payment:', session.id);
        
        try {
          // Extract appointment details from session metadata
          const appointmentData = {
            clientName: session.metadata?.customerName || session.customer_details?.name || 'Unknown',
            clientEmail: session.customer_details?.email || session.customer_email || '',
            clientPhone: '',
            startTime: session.metadata.appointmentDate,
            endTime: session.metadata.appointmentEndDate,
            timezone: session.metadata.timezone || 'America/New_York',
            notes: `Payment completed via Stripe (Session: ${session.id}). Service: ${session.metadata?.serviceName || 'Awani Session'}. Company: ${session.metadata?.company || 'N/A'}`,
            meetingType: 'session',
            paymentMethod: 'stripe' as const,
            serviceName: session.metadata?.serviceName || 'Awani Session',
            serviceAmount: session.amount_total || 0,
            company: session.metadata?.company || ''
          };

          // Validate appointment times
          const startDate = new Date(appointmentData.startTime);
          const endDate = new Date(appointmentData.endTime);
          
          if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
            logger.error('Invalid appointment date format in Stripe metadata:', {
              sessionId: session.id,
              appointmentDate: session.metadata.appointmentDate,
              appointmentEndDate: session.metadata.appointmentEndDate
            });
          } else if (startDate >= endDate) {
            logger.error('Invalid appointment time range in Stripe metadata:', {
              sessionId: session.id,
              startDate: startDate.toISOString(),
              endDate: endDate.toISOString()
            });
          } else {
            // Check for conflicts with existing bookings
            const activeCallsSnapshot = await db.collection('scheduledCalls')
              .where('status', 'in', ['scheduled', 'confirmed'])
              .get();

            const conflictingCalls = activeCallsSnapshot.docs.filter(doc => {
              const callData = doc.data();
              const existingStart = callData.startTime?.toDate();
              const existingEnd = callData.endTime?.toDate();
              
              if (!existingStart || !existingEnd) return false;
              
              // Check for time overlap
              return startDate < existingEnd && existingStart < endDate;
            });

            if (conflictingCalls.length > 0) {
              logger.warn('Time slot conflict detected for Stripe payment booking:', {
                sessionId: session.id,
                conflictingCallIds: conflictingCalls.map(doc => doc.id),
                requestedStart: startDate.toISOString(),
                requestedEnd: endDate.toISOString()
              });
            } else {
              // Create the scheduled call document
              const callData = {
                clientName: appointmentData.clientName,
                clientEmail: appointmentData.clientEmail,
                clientPhone: appointmentData.clientPhone,
                startTime: admin.firestore.Timestamp.fromDate(startDate),
                endTime: admin.firestore.Timestamp.fromDate(endDate),
                timezone: appointmentData.timezone,
                notes: appointmentData.notes,
                meetingType: appointmentData.meetingType,
                paymentMethod: appointmentData.paymentMethod,
                serviceName: appointmentData.serviceName,
                serviceAmount: appointmentData.serviceAmount,
                company: appointmentData.company,
                status: 'scheduled',
                source: 'payment_page',
                stripeSessionId: session.id,
                stripePaymentStatus: 'completed',
                meetingLink: 'https://us06web.zoom.us/j/5737490020?pwd=Q5LDZgWjsQasR8zM1xoglsiKvRYCTL.1',
                meetingId: '573 749 0020',
                createdAt: admin.firestore.FieldValue.serverTimestamp(),
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
              };

              // Save to Firestore
              const callRef = await db.collection('scheduledCalls').add(callData);
              const callId = callRef.id;

              // Generate calendar event and emails
              const calendarEvent = generateCalendarEvent(appointmentData, startDate, endDate);
              const adminEmailContent = generateAdminNotificationEmail(appointmentData, startDate, endDate, callId);
              const clientEmailContent = generateClientConfirmationEmail(appointmentData, startDate, endDate, callId);

              // Send confirmation email to client
              const clientEmailResult = await sendEmailViaSMTP({
                to: appointmentData.clientEmail,
                subject: `${appointmentData.serviceName} Scheduled (Payment Confirmed) - ${formatDate(startDate, appointmentData.timezone)} at ${formatTime(startDate, appointmentData.timezone)}`,
                html: clientEmailContent.html,
                text: clientEmailContent.text,
                replyTo: process.env.CONTACT_EMAIL || 'christina@awani.earth',
                from: process.env.SMTP_USER || 'noreply@awani.earth',
                attachments: [{
                  filename: 'appointment-invite.ics',
                  content: Buffer.from(calendarEvent.ics).toString('base64'),
                  encoding: 'base64'
                }]
              });

              if (clientEmailResult.success) {
                logger.info('Client confirmation email sent for Stripe payment:', {
                  sessionId: session.id,
                  callId,
                  clientMessageId: clientEmailResult.messageId,
                  clientEmail: appointmentData.clientEmail,
                  clientName: appointmentData.clientName
                });
              } else {
                logger.error('Failed to send client confirmation email for Stripe payment:', {
                  sessionId: session.id,
                  callId,
                  error: clientEmailResult.error,
                  clientEmail: appointmentData.clientEmail
                });
              }

              // Send notification email to admin
              if (process.env.CONTACT_EMAIL) {
                const adminEmailResult = await sendEmailViaSMTP({
                  to: process.env.CONTACT_EMAIL || 'christina@awani.earth',
                  subject: `New ${appointmentData.serviceName} Scheduled (Paid) - ${appointmentData.clientName} - ${formatDate(startDate, appointmentData.timezone)}`,
                  html: adminEmailContent.html,
                  text: adminEmailContent.text,
                  replyTo: appointmentData.clientEmail,
                  from: process.env.SMTP_USER || 'noreply@awani.earth',
                  attachments: [{
                    filename: 'call-invite.ics',
                    content: Buffer.from(calendarEvent.ics).toString('base64'),
                    encoding: 'base64'
                  }]
                });

                if (adminEmailResult.success) {
                  logger.info('Appointment booking created from Stripe payment:', {
                    sessionId: session.id,
                    callId,
                    adminMessageId: adminEmailResult.messageId,
                    clientEmail: appointmentData.clientEmail,
                    clientName: appointmentData.clientName
                  });
                } else {
                  logger.error('Appointment booking created but failed to send admin email:', {
                    sessionId: session.id,
                    callId,
                    error: adminEmailResult.error
                  });
                }
              }

              logger.info('Successfully created appointment booking from Stripe payment:', {
                sessionId: session.id,
                callId,
                clientEmail: appointmentData.clientEmail,
                clientName: appointmentData.clientName,
                appointmentDate: startDate.toISOString()
              });
            }
          }
        } catch (appointmentError) {
          logger.error('Error creating appointment booking from Stripe payment:', {
            sessionId: session.id,
            error: appointmentError instanceof Error ? appointmentError.message : 'Unknown error'
          });
        }
      }
      
      // Check if this is a shopping bag order
      if (session.metadata?.checkoutType === 'shopping-bag') {
        logger.info('Processing shopping bag order from Stripe payment:', session.id);
        
        try {
          // Extract customer information - prioritize Stripe checkout details, fallback to metadata
          const customerName = session.customer_details?.name || session.metadata?.customerName || 'Customer';
          const customerEmail = session.customer_details?.email || session.customer_email || '';
          
          // Extract shipping address - check both Stripe shipping details and metadata
          let shippingAddress: {
            street?: string;
            city?: string;
            state?: string;
            zip?: string;
            country?: string;
            line1?: string;
            line2?: string;
            postal_code?: string;
          } = {};
          
          // First, try to get from Stripe shipping details (if collected by Stripe)
          if (session.shipping_details?.address) {
            shippingAddress = {
              street: session.shipping_details.address.line1 || '',
              city: session.shipping_details.address.city || '',
              state: session.shipping_details.address.state || '',
              zip: session.shipping_details.address.postal_code || '',
              country: session.shipping_details.address.country || '',
              line1: session.shipping_details.address.line1 || '',
              line2: session.shipping_details.address.line2 || '',
              postal_code: session.shipping_details.address.postal_code || ''
            };
          }
          
          // Override with metadata if available (from our form)
          if (session.metadata?.shippingStreet || session.metadata?.shippingCity) {
            shippingAddress = {
              street: session.metadata.shippingStreet || '',
              city: session.metadata.shippingCity || '',
              state: session.metadata.shippingState || '',
              zip: session.metadata.shippingZip || '',
              country: session.metadata.shippingCountry || '',
              line1: session.metadata.shippingStreet || '',
              line2: '',
              postal_code: session.metadata.shippingZip || ''
            };
          }
          
          if (!customerEmail) {
            logger.error('Shopping bag order missing customer email:', {
              sessionId: session.id
            });
          } else {
            // Parse items from metadata - ensure all item details are captured
            let items: ShoppingBagItem[] = [];
            try {
              const itemsJson = session.metadata?.items;
              if (itemsJson) {
                items = JSON.parse(itemsJson) as ShoppingBagItem[];
                
                // Validate and log each item to ensure all data is present
                items.forEach((item, index) => {
                  if (!item.id || !item.categoryName || !item.productName) {
                    logger.warn('Shopping bag item missing required fields:', {
                      sessionId: session.id,
                      itemIndex: index,
                      item: item
                    });
                  }
                });
                
                logger.info('Parsed shopping bag items:', {
                  sessionId: session.id,
                  itemCount: items.length,
                  items: items.map(item => ({
                    id: item.id,
                    categoryName: item.categoryName,
                    productName: item.productName,
                    size: item.size,
                    quantity: item.quantity,
                    price: item.price,
                    priceDisplay: item.priceDisplay,
                    hasDescription: !!item.description,
                    hasCategoryDescription: !!item.categoryDescription,
                    hasImage: !!item.image
                  }))
                });
              } else {
                logger.error('Shopping bag order missing items metadata:', {
                  sessionId: session.id
                });
              }
            } catch (parseError) {
              logger.error('Failed to parse shopping bag items from metadata:', {
                sessionId: session.id,
                error: parseError instanceof Error ? parseError.message : 'Unknown error',
                itemsJson: session.metadata?.items
              });
            }
            
            // Validate that we have items before creating order
            if (items.length === 0) {
              logger.error('Shopping bag order has no items:', {
                sessionId: session.id,
                customerEmail
              });
              throw new Error('Order must contain at least one item');
            }
            
            const totalAmount = session.amount_total || 0;
            const orderId = `order-${Date.now()}-${session.id.substring(0, 8)}`;
            
            // Create order document in Firestore with complete customer, shipping, and itemized order information
            const orderData = {
              orderId,
              sessionId: session.id,
              customerName,
              customerEmail,
              shippingAddress: {
                street: shippingAddress.street || shippingAddress.line1 || '',
                city: shippingAddress.city || '',
                state: shippingAddress.state || '',
                zip: shippingAddress.zip || shippingAddress.postal_code || '',
                country: shippingAddress.country || '',
                line1: shippingAddress.line1 || shippingAddress.street || '',
                line2: shippingAddress.line2 || '',
                postal_code: shippingAddress.postal_code || shippingAddress.zip || ''
              },
              // Store complete itemized order data with all item details including SKU
              items: items.map(item => ({
                id: item.id,
                sku: item.sku || '', // Product SKU for inventory tracking
                categoryName: item.categoryName,
                productName: item.productName,
                size: item.size,
                quantity: item.quantity,
                price: item.price,
                priceDisplay: item.priceDisplay,
                image: item.image || '',
                description: item.description || '',
                categoryDescription: item.categoryDescription || '',
                addedAt: item.addedAt || Date.now(),
                // Calculate line total for each item
                lineTotal: item.price * item.quantity,
                lineTotalDisplay: `$${((item.price * item.quantity) / 100).toFixed(2)}`
              })),
              itemCount: items.length,
              totalItems: items.reduce((sum, item) => sum + item.quantity, 0),
              totalAmount,
              currency: session.currency || 'usd',
              status: 'paid',
              paymentStatus: session.payment_status,
              createdAt: admin.firestore.FieldValue.serverTimestamp(),
              updatedAt: admin.firestore.FieldValue.serverTimestamp()
            };
            
            await db.collection('orders').doc(orderId).set(orderData);
            
            logger.info('Order document created with complete itemized data:', {
              orderId,
              sessionId: session.id,
              itemCount: items.length,
              totalItems: orderData.totalItems,
              totalAmount,
              customerName,
              customerEmail,
              hasShippingAddress: !!(shippingAddress.street || shippingAddress.line1),
              itemsSummary: items.map(item => ({
                categoryName: item.categoryName,
                productName: item.productName,
                size: item.size,
                quantity: item.quantity,
                price: item.priceDisplay
              }))
            });
            
            // Generate and send order confirmation email to customer
            const customerEmailContent = generateShoppingBagOrderConfirmationEmail(
              customerName,
              customerEmail,
              items,
              totalAmount,
              orderId,
              session.id
            );
            
            const customerEmailResult = await sendEmailViaSMTP({
              to: customerEmail,
              subject: `Order Confirmation - ${orderId}`,
              html: customerEmailContent.html,
              text: customerEmailContent.text,
              replyTo: process.env.CONTACT_EMAIL || 'christina@awani.earth',
              from: process.env.SMTP_USER || 'noreply@awani.earth'
            });
            
            if (customerEmailResult.success) {
              logger.info('Order confirmation email sent to customer:', {
                orderId,
                sessionId: session.id,
                customerMessageId: customerEmailResult.messageId,
                customerEmail
              });
            } else {
              logger.error('Failed to send order confirmation email:', {
                orderId,
                sessionId: session.id,
                error: customerEmailResult.error,
                customerEmail
              });
            }
            
            // Send notification email to admin
            if (process.env.CONTACT_EMAIL) {
              const adminEmailContent = generateShoppingBagAdminNotificationEmail(
                customerName,
                customerEmail,
                items,
                totalAmount,
                orderId,
                session.id
              );
              
              const adminEmailResult = await sendEmailViaSMTP({
                to: process.env.CONTACT_EMAIL || 'christina@awani.earth',
                subject: `New Order Received - ${orderId} - ${totalAmount / 100}`,
                html: adminEmailContent.html,
                text: adminEmailContent.text,
                replyTo: customerEmail,
                from: process.env.SMTP_USER || 'noreply@awani.earth'
              });
              
              if (adminEmailResult.success) {
                logger.info('Order notification email sent to admin:', {
                  orderId,
                  sessionId: session.id,
                  adminMessageId: adminEmailResult.messageId
                });
              } else {
                logger.error('Failed to send order notification email to admin:', {
                  orderId,
                  sessionId: session.id,
                  error: adminEmailResult.error
                });
              }
            }
            
            logger.info('Successfully processed shopping bag order:', {
              orderId,
              sessionId: session.id,
              customerEmail,
              itemCount: items.length,
              totalAmount
            });
          }
        } catch (shoppingBagError) {
          logger.error('Error processing shopping bag order:', {
            sessionId: session.id,
            error: shoppingBagError instanceof Error ? shoppingBagError.message : 'Unknown error'
          });
        }
      }
      
      // Check if this is a course purchase
      if (session.metadata?.type === 'course_purchase' || session.metadata?.courseId) {
        const customerId = session.customer as string;
        const courseId = session.metadata?.courseId;
        
        if (courseId && customerId) {
          // Look up user by customer ID
          const customerSnap = await db.collection('stripeCustomers').where('customerId', '==', customerId).get();
          if (!customerSnap.empty) {
            const userId = customerSnap.docs[0].id;
            // Find user doc by uid field and update by email (doc ID)
            const userQuery = await db.collection('users').where('uid', '==', userId).get();
            if (!userQuery.empty) {
              const userDoc = userQuery.docs[0];
              const userData = userDoc.data();
              const purchasedCourses = userData.purchasedCourses || [];
              
              if (!purchasedCourses.includes(courseId)) {
                purchasedCourses.push(courseId);
              }
              
              await db.collection('users').doc(userDoc.id).update({
                purchasedCourses: purchasedCourses,
                lastPayment: {
                  method: 'stripe-checkout',
                  courseId: courseId,
                  details: {
                    sessionId: session.id,
                    amount: session.amount_total,
                    currency: session.currency
                  },
                  timestamp: admin.firestore.FieldValue.serverTimestamp()
                },
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
              });
            }
          }
        }
      }
      
      // Update payment log
      await db.collection('stripePayments').where('stripeSessionId', '==', session.id).get().then(snapshot => {
        snapshot.docs.forEach(doc => {
          doc.ref.update({ status: 'completed' });
        });
      });
    }

    // Handle subscription events
    if (event.type === 'customer.subscription.created') {
      const subscription = event.data.object as Stripe.Subscription;
      logger.info('Processing subscription created:', subscription.id);
      
      const customerId = subscription.customer as string;
      const customerSnap = await db.collection('stripeCustomers').where('customerId', '==', customerId).get();
      
      if (!customerSnap.empty) {
        const userId = customerSnap.docs[0].id;
        const userQuery = await db.collection('users').where('uid', '==', userId).get();
        
        if (!userQuery.empty) {
          const userDoc = userQuery.docs[0];
          await db.collection('users').doc(userDoc.id).update({
            subscribed: true,
            subscriptionType: 'recurring',
            stripeSubscriptionId: subscription.id,
            subscriptionStatus: subscription.status,
            subscriptionCurrentPeriodEnd: admin.firestore.Timestamp.fromDate(new Date(subscription.current_period_end * 1000)),
            lastPayment: {
              method: 'stripe-subscription',
              details: {
                subscriptionId: subscription.id,
                amount: subscription.items.data[0]?.price?.unit_amount || 0,
                currency: subscription.currency
              },
              timestamp: admin.firestore.FieldValue.serverTimestamp()
            },
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
          });
        }
      }
    }

    if (event.type === 'customer.subscription.updated') {
      const subscription = event.data.object as Stripe.Subscription;
      logger.info('Processing subscription updated:', subscription.id);
      
      const customerId = subscription.customer as string;
      const customerSnap = await db.collection('stripeCustomers').where('customerId', '==', customerId).get();
      
      if (!customerSnap.empty) {
        const userId = customerSnap.docs[0].id;
        const userQuery = await db.collection('users').where('uid', '==', userId).get();
        
        if (!userQuery.empty) {
          const userDoc = userQuery.docs[0];
          await db.collection('users').doc(userDoc.id).update({
            subscriptionStatus: subscription.status,
            subscriptionCurrentPeriodEnd: admin.firestore.Timestamp.fromDate(new Date(subscription.current_period_end * 1000)),
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
          });
        }
      }
    }

    if (event.type === 'customer.subscription.deleted') {
      const subscription = event.data.object as Stripe.Subscription;
      logger.info('Processing subscription deleted:', subscription.id);
      
      const customerId = subscription.customer as string;
      const customerSnap = await db.collection('stripeCustomers').where('customerId', '==', customerId).get();
      
      if (!customerSnap.empty) {
        const userId = customerSnap.docs[0].id;
        const userQuery = await db.collection('users').where('uid', '==', userId).get();
        
        if (!userQuery.empty) {
          const userDoc = userQuery.docs[0];
          await db.collection('users').doc(userDoc.id).update({
            subscribed: false,
            subscriptionType: null,
            subscriptionStatus: 'canceled',
            subscriptionCanceledAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
          });
        }
      }
    }

    res.status(200).json({ received: true });
  } catch (error) {
    logger.error('Error processing webhook:', error);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

// Create Stripe Customer
export const createStripeCustomer = onCall(async (request) => {
  if (!stripe) {
    throw new Error('Stripe is not configured');
  }

  try {
    const { userId, email, name } = request.data;

    if (!userId || !email) {
      throw new Error('User ID and email are required');
    }

    // Check if customer already exists
    const existingCustomer = await db.collection('stripeCustomers').doc(userId).get();
    if (existingCustomer.exists) {
      return {
        success: true,
        customerId: existingCustomer.data()?.customerId,
        alreadyExists: true
      };
    }

    // Create customer in Stripe
    const customer = await stripe.customers.create({
      email,
      name,
      metadata: {
        userId,
        source: 'firebase_functions'
      }
    });

    // Save customer reference in Firestore
    const customerData: StripeCustomer = {
      customerId: customer.id,
      userId,
      email,
      createdAt: admin.firestore.Timestamp.now()
    };

    await db.collection('stripeCustomers').doc(userId).set(customerData);

    logger.info('Stripe customer created', { userId, customerId: customer.id });

    return {
      success: true,
      customerId: customer.id
    };

  } catch (error) {
    logger.error('Error creating Stripe customer:', error);
    throw new Error('Failed to create Stripe customer');
  }
});

// Create Subscription
export const createSubscription = onRequest(async (req, res) => {
  // Set CORS headers
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Stripe-Signature');
  
  if (req.method === 'OPTIONS') {
    res.status(204).send();
    return;
  }
  
  if (!stripe) {
    res.status(500).json({ error: 'Stripe is not configured.' });
    return;
  }

  try {
    const { customerId, priceId, metadata = {} }: SubscriptionData = req.body;

    if (!customerId || !priceId) {
      res.status(400).json({ error: 'Customer ID and price ID are required.' });
      return;
    }

    const subscription = await stripe.subscriptions.create({
      customer: customerId,
      items: [{ price: priceId }],
      metadata,
      expand: ['latest_invoice.payment_intent'],
    });

    // Log subscription creation
    const paymentLog: PaymentLog = {
      type: 'subscription',
      stripeSubscriptionId: subscription.id,
      status: subscription.status,
      createdAt: admin.firestore.Timestamp.now(),
      metadata: { customerId, priceId, ...metadata },
    };

    await db.collection('stripePayments').add(paymentLog);

    res.json({ subscriptionId: subscription.id, status: subscription.status });

  } catch (error) {
    logger.error('Error creating subscription:', error);
    res.status(500).json({ error: 'Failed to create subscription' });
  }
});

// Cancel Subscription
export const cancelSubscription = onRequest(async (req, res) => {
  // Set CORS headers
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Stripe-Signature');
  
  if (req.method === 'OPTIONS') {
    res.status(204).send();
    return;
  }
  
  if (!stripe) {
    res.status(500).json({ error: 'Stripe is not configured.' });
    return;
  }

  try {
    const { subscriptionId } = req.body;

    if (!subscriptionId) {
      res.status(400).json({ error: 'Subscription ID is required.' });
      return;
    }

    const subscription = await stripe.subscriptions.cancel(subscriptionId);

    // Update payment log
    await db.collection('stripePayments').where('stripeSubscriptionId', '==', subscriptionId).get().then(snapshot => {
      snapshot.docs.forEach(doc => {
        doc.ref.update({ status: 'canceled' });
      });
    });

    res.json({ subscriptionId: subscription.id, status: subscription.status });

  } catch (error) {
    logger.error('Error canceling subscription:', error);
    res.status(500).json({ error: 'Failed to cancel subscription' });
  }
});

// Get Subscription Status
export const getSubscriptionStatus = onCall(async (request) => {
  if (!stripe) {
    throw new Error('Stripe is not configured');
  }

  try {
    const { userId } = request.data;

    if (!userId) {
      throw new Error('User ID is required');
    }

    // Get user data
    const userQuery = await db.collection('users').where('uid', '==', userId).get();
    
    if (userQuery.empty) {
      return {
        subscribed: false,
        subscriptionType: null,
        status: 'not_found'
      };
    }

    const userDoc = userQuery.docs[0];
    const userData = userDoc.data();

    return {
      subscribed: userData.subscribed || false,
      subscriptionType: userData.subscriptionType || null,
      subscriptionStatus: userData.subscriptionStatus || null,
      subscriptionCurrentPeriodEnd: userData.subscriptionCurrentPeriodEnd || null,
      foundingMember: userData.foundingMember || false,
      purchasedCourses: userData.purchasedCourses || []
    };

  } catch (error) {
    logger.error('Error getting subscription status:', error);
    throw new Error('Failed to get subscription status');
  }
});

// Get Checkout Session Details
export const getCheckoutSession = onRequest(async (req, res) => {
  // Set CORS headers
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  
  if (req.method === 'OPTIONS') {
    res.status(204).send();
    return;
  }
  
  if (!stripe) {
    res.status(500).json({ error: 'Stripe is not configured' });
    return;
  }

  try {
    const { sessionId } = req.body;

    if (!sessionId) {
      res.status(400).json({ error: 'Session ID is required' });
      return;
    }

    // Retrieve the checkout session from Stripe
    const session = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ['line_items', 'payment_intent']
    });

    // Format the response
    const sessionDetails = {
      id: session.id,
      status: session.status,
      amount: session.amount_total,
      currency: session.currency,
      customerEmail: session.customer_email,
      paymentStatus: session.payment_status,
      metadata: session.metadata,
      lineItems: session.line_items?.data.map(item => ({
        description: item.description,
        amount: item.amount_total,
        quantity: item.quantity
      }))
    };

    logger.info('Retrieved checkout session:', { sessionId, status: session.status });

    res.json(sessionDetails);

  } catch (error) {
    logger.error('Error retrieving checkout session:', error);
    res.status(500).json({ 
      error: 'Failed to retrieve checkout session',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});


// 404 Handler Cloud Function
export const handle404 = onRequest(async (req, res) => {
  // Set CORS headers
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
  
  if (req.method === 'OPTIONS') {
    res.status(204).send();
    return;
  }

  try {
    // Read the 404.html file from the hosting directory
    const fs = require('fs');
    const path = require('path');
    
    // Try to read the 404.html file from the dist directory
    const distPath = path.resolve(__dirname, '../../dist/404.html');
    
    if (fs.existsSync(distPath)) {
      const htmlContent = fs.readFileSync(distPath, 'utf8');
      
      // Set proper headers for 404 response
      res.status(404).set({
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, max-age=300', // Cache for 5 minutes
        'X-Robots-Tag': 'noindex, nofollow'
      });
      
      res.send(htmlContent);
    } else {
      // Fallback 404 response if file doesn't exist
      res.status(404).set({
        'Content-Type': 'text/html; charset=utf-8',
        'X-Robots-Tag': 'noindex, nofollow'
      }).send(`
        <!DOCTYPE html>
        <html lang="en">
        <head>
          <meta charset="UTF-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>404 - Page Not Found | Awani</title>
          <meta name="description" content="The page you're looking for doesn't exist. Browse our Awani services or contact Christina for sound healing and energy work sessions.">
          <meta name="robots" content="noindex,nofollow">
        </head>
        <body>
          <div id="root"></div>
          <h1>404 - Page Not Found</h1>
          <p>The page you're looking for doesn't exist.</p>
          <a href="/">Go back to home</a>
        </body>
        </html>
      `);
    }
  } catch (error) {
    logger.error('Error serving 404 page:', error);
    
    // Fallback error response
    res.status(500).set({
      'Content-Type': 'text/html; charset=utf-8'
    }).send(`
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Server Error | Awani</title>
        <meta name="robots" content="noindex,nofollow">
      </head>
      <body>
        <h1>Server Error</h1>
        <p>Something went wrong. Please try again later.</p>
        <p><a href="/">Return to Home</a></p>
      </body>
      </html>
    `);
  }
});

// Weekly Newsletter Function
export const sendWeeklyNewsletter = onSchedule({
  schedule: '0 8 1 * *', // Every Monday at 9 AM UTC
  memory: '1GiB',
  timeoutSeconds: 540,
}, async (event) => {
  try {
    logger.info('Weekly newsletter function triggered');

    // Get all subscribed users
    const subscribersSnapshot = await db.collection('newsletterSubscriptions')
      .where('status', '==', 'subscribed')
      .get();

    if (subscribersSnapshot.empty) {
      logger.info('No subscribers found for newsletter');
      return;
    }

    logger.info(`Found ${subscribersSnapshot.size} subscribers`);

    let templateContent: string;
    try {
      // Try to load local template first
      templateContent = await readLocalTemplate('weekly-newsletter.html');
      logger.info('Newsletter template loaded from local file');
    } catch (error) {
      logger.error('Failed to load local newsletter template:', error);
      
      // Fallback: use a simple default template
      templateContent = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <title>Awani Weekly Newsletter</title>
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 1000px; margin: 0 auto; padding: 20px; }
            .header { background: #810603; color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }
            .content { background: #f9fafb; padding: 30px; border-radius: 0 0 8px 8px; }
            .footer { text-align: center; margin-top: 30px; color: #666; font-size: 14px; }
          </style>
        </head>
        <body>
          <div class="header">
            <h1>Weekly Tech Insights</h1>
            <p>Awani</p>
          </div>
          <div class="content">
            <h2>This Week's Newsletter</h2>
            <p>Welcome to your weekly dose of tech insights and business strategy!</p>
            <p>Best regards,<br>Alex Finger</p>
          </div>
          <div class="footer">
            <p>This email was sent to {{email}} because you subscribed to the Awani newsletter.</p>
            <p>If you no longer wish to receive these emails, you can <a href="{{unsubscribe_url}}">unsubscribe here</a>.</p>
          </div>
        </body>
        </html>
      `;
    }

    // Send newsletter to each subscriber
    const results = [];
    let successCount = 0;
    let errorCount = 0;

    for (const doc of subscribersSnapshot.docs) {
      const subscriberData = doc.data();
      const email = subscriberData.email;
      
      if (!email) {
        logger.warn('Subscriber document missing email:', doc.id);
        errorCount++;
        continue;
      }

      try {
        // Format the date for the newsletter
        const now = new Date();
        const formattedDate = now.toLocaleDateString('en-US', {
          weekday: 'long',
          year: 'numeric',
          month: 'long',
          day: 'numeric'
        });

        // Replace template variables
        const personalizedContent = templateContent
          .replace(/\{\{email\}\}/g, email)
          .replace(/\{\{date\}\}/g, formattedDate)
          .replace(/\{\{unsubscribe_url\}\}/g, `https://awani.earth/unsubscribe?email=${encodeURIComponent(email)}`);

        // Send email via SMTP
        const emailResult = await sendEmailViaSMTP({
          to: email,
          subject: 'Weekly Sound Healing Insights - Awani',
          html: personalizedContent,
          replyTo: 'christina@awani.earth',
          from: process.env.SMTP_USER || 'christina@awani.earth',
          unsubscribeUrl: `https://awani.earth/unsubscribe?email=${encodeURIComponent(email)}`
        });

        if (emailResult.success) {
          successCount++;
        } else {
          errorCount++;
          logger.error(`Failed to send newsletter to ${email}:`, emailResult.error);
        }

        results.push({
          email,
          success: emailResult.success,
          messageId: emailResult.messageId,
          error: emailResult.error
        });

        // Add a small delay to avoid overwhelming the SMTP server
        await new Promise(resolve => setTimeout(resolve, 50));

      } catch (error) {
        errorCount++;
        logger.error(`Error sending newsletter to ${email}:`, error);
        results.push({
          email,
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error'
        });
      }
    }

    // Log newsletter send results
    const newsletterLog = {
      sentAt: admin.firestore.FieldValue.serverTimestamp(),
      totalSubscribers: subscribersSnapshot.size,
      successCount,
      errorCount,
      results: results.slice(0, 10), // Store first 10 results to avoid document size limits
      templateSource: 'local'
    };

    await db.collection('newsletterLogs').add(newsletterLog);

    logger.info('Weekly newsletter completed', {
      totalSubscribers: subscribersSnapshot.size,
      successCount,
      errorCount
    });

  } catch (error) {
    logger.error('Error in weekly newsletter function:', error);
    throw error; // Re-throw for proper error handling in scheduled functions
  }
});

// Internal function to send welcome email (used by subscribeToNewsletter)
async function sendWelcomeEmailInternal(email: string) {
  let templateContent: string;
  try {
    // Try to load local template first
    templateContent = await readLocalTemplate('welcome-email.html');
    logger.info('Welcome email template loaded from local file');
  } catch (error) {
    logger.error('Failed to load local welcome email template:', error);
    
    // Fallback: use a simple default template
    templateContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>Welcome to Awani</title>
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 1000px; margin: 0 auto; padding: 20px; }
          .header { background: #810603; color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }
          .content { background: #f9fafb; padding: 30px; border-radius: 0 0 8px 8px; }
          .footer { text-align: center; margin-top: 30px; color: #666; font-size: 14px; }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>Welcome to Awani!</h1>
          <p>Your journey into healing sound starts here</p>
        </div>
        <div class="content">
          <h2>🎉 You're In!</h2>
          <p>Thank you for joining the Awani newsletter! I'm thrilled to have you as part of our community.</p>
          <p>Best regards,<br>Christina Hillegass</p>
        </div>
        <div class="footer">
          <p>This email was sent to {{email}} because you subscribed to the Awani newsletter.</p>
          <p>If you no longer wish to receive these emails, you can <a href="{{unsubscribe_url}}">unsubscribe here</a>.</p>
        </div>
      </body>
      </html>
    `;
  }

  // Format the date for the welcome email
  const now = new Date();
  const formattedDate = now.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });

  // Replace template variables
  const personalizedContent = templateContent
    .replace(/\{\{email\}\}/g, email)
    .replace(/\{\{date\}\}/g, formattedDate)
    .replace(/\{\{unsubscribe_url\}\}/g, `https://awani.earth/unsubscribe?email=${encodeURIComponent(email)}`);

  // Send welcome email via SMTP
  const emailResult = await sendEmailViaSMTP({
    to: email,
    subject: 'Welcome to Awani - Your Sound Healing Journey Begins',
    html: personalizedContent,
    replyTo: 'christina@awani.earth',
    from: process.env.SMTP_USER || 'christina@awani.earth',
    unsubscribeUrl: `https://awani.earth/unsubscribe?email=${encodeURIComponent(email)}`
  });

  if (!emailResult.success) {
    throw new Error(emailResult.error || 'Failed to send welcome email');
  }

  return emailResult;
}

// Welcome Email Function for New Subscribers (public callable function)
export const sendWelcomeEmail = onCall(async (request) => {
  try {
    const { email } = request.data;

    if (!email) {
      throw new Error('Email is required');
    }

    const emailNormalized = email.trim().toLowerCase();
    const result = await sendWelcomeEmailInternal(emailNormalized);

    return {
      success: true,
      message: 'Welcome email sent successfully',
      messageId: result.messageId
    };

  } catch (error) {
    logger.error('Error sending welcome email:', error);
    throw new Error('Failed to send welcome email');
  }
});

// Export the Express app as a Firebase 2nd gen function
export const sendContactEmailHttp = onRequest(app);

// Product Migration Function
export const migrateProductsToFirestore = onRequest(async (req, res) => {
  // Set CORS headers
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  
  if (req.method === 'OPTIONS') {
    res.status(204).send();
    return;
  }

  // Retired (2026-12-23). The old default token is public in this repo, so
  // there is no fallback: without a long MIGRATION_TOKEN set on the function,
  // every call is refused. The function is due to be deleted from Firebase.
  const expected = process.env.MIGRATION_TOKEN ?? '';
  const authToken = req.headers.authorization ?? '';
  if (expected.length < 32 || expected === 'migration-secret-token' || authToken !== `Bearer ${expected}`) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  try {
    logger.info('Starting product migration to Firestore');

    // Product data from homepage
    const productsData = [
      {
        name: 'Poncho',
        category: 'Ponchos and Kimonos',
        montageImage: '/images/ponchos.jpg',
        description: 'Handcrafted ponchos in pure Peruvian alpaca wool. Each piece is unique, with natural variations that tell the story of the fiber and the artisan who wove it. Available in various styles and natural colors.',
        sizes: ['One Size'],
        features: [
          'Pure alpaca, zero synthetics',
          'Handcrafted in Sacred Valley',
          'One-of-a-kind pieces',
          'Untreated and undyed',
          'Biodegradable by design',
          'Natural color variations'
        ],
        variants: [
          { image: '/images/poncho1.jpg', price: '$324' },
          { image: '/images/poncho2.jpg', price: '$324' },
          { image: '/images/poncho3.jpg', price: '$324' },
          { image: '/images/poncho4.jpg', price: '$324' }
        ],
        popular: true,
        displayOrder: 1
      },
      {
        name: 'Kimono',
        category: 'Ponchos and Kimonos',
        montageImage: '/images/kimonos.jpg',
        description: 'Exceptional kimono pieces featuring rare shalina weavings. Each is entirely unique, showcasing traditional Peruvian weaving techniques passed down through generations. These are collector pieces.',
        sizes: ['One Size'],
        features: [
          'Rare shalina weavings',
          'Entirely one-of-a-kind',
          'Traditional techniques',
          'Sacred Valley craftsmanship',
          'Limited availability',
          'Contact for details'
        ],
        variants: [
          { image: '/images/kimono1.jpg', price: '$360' },
          { image: '/images/kimono2.jpg', price: '$360' },
          { image: '/images/kimono3.jpg', price: '$360' },
          { image: '/images/kimono4.jpg', price: '$360' }
        ],
        popular: false,
        displayOrder: 2
      },
      {
        name: 'Pants',
        category: 'Pants and Accessories',
        montageImage: '/images/pants.jpg',
        description: 'Handcrafted alpaca wool pants in three styles. Unfortunately, these pants only come in approximately medium size (waist 28-31). Each pair is one-of-a-kind, crafted with the same reverence for natural materials.',
        sizes: ['Medium (Waist 28-31)'],
        features: [
          'Three styles available',
          'Pure alpaca wool',
          'Handcrafted in Peru',
          'Limited sizes (waist 28-31)',
          'One-of-a-kind',
          'Contact for availability'
        ],
        variants: [
          { image: '/images/pants1.jpg', price: '$150' },
          { image: '/images/pants2.jpg', price: '$150' },
          { image: '/images/pants3.jpg', price: '$150' },
          { image: '/images/pants4.jpg', price: '$150' }
        ],
        popular: false,
        displayOrder: 3
      },
      {
        name: 'Leather',
        category: 'Pants and Accessories',
        montageImage: '/images/leathers.jpg',
        description: 'Beautiful hand-stitched leatherwork by a local Peruvian artisan. Holsters and bags that carry the same reverence for natural materials and traditional craftsmanship. Various styles available.',
        sizes: ['One Size'],
        features: [
          'Hand-stitched leather',
          'Local Peruvian artisan',
          'Traditional craftsmanship',
          'Various styles available',
          'Contact for pictures',
          'Supporting local craft'
        ],
        variants: [
          { image: '/images/leather-front.jpg', price: '$150' },
          { image: '/images/leather-front2.jpg', price: '$150' },
          { image: '/images/leather-front-brown.jpg', price: '$150' },
          { image: '/images/leather-back-brown.jpg', price: '$150' }
        ],
        popular: false,
        displayOrder: 4
      }
    ];

    const results = [];

    for (const productData of productsData) {
      // Generate base SKU
      const baseSku = `AWANI-${productData.name.toUpperCase().replace(/\s+/g, '-')}`;
      
      // Calculate base price (lowest variant price)
      const prices = productData.variants.map(v => parseInt(v.price.replace('$', '')));
      const basePrice = Math.min(...prices);
      
      // Create product variants with SKUs
      const variants = productData.variants.map((variant, index) => {
        const variantSku = `${baseSku}-V${index + 1}`;
        const priceInCents = parseInt(variant.price.replace('$', '')) * 100;
        
        return {
          id: `variant-${Date.now()}-${index}`,
          sku: variantSku,
          image: variant.image,
          price: priceInCents,
          priceDisplay: variant.price,
          isAvailable: true,
          variantName: `${productData.name} - Option ${index + 1}`,
          createdAt: admin.firestore.Timestamp.now(),
          updatedAt: admin.firestore.Timestamp.now(),
        };
      });

      // Create product document
      const productDoc = {
        sku: baseSku,
        name: productData.name,
        category: productData.category,
        montageImage: productData.montageImage,
        description: productData.description,
        categoryDescription: productData.description,
        sizes: productData.sizes,
        features: productData.features,
        variants: variants,
        price: basePrice * 100, // Base price in cents
        priceDisplay: `$${basePrice}`,
        priceRange: prices.length > 0 && Math.min(...prices) !== Math.max(...prices)
          ? `$${Math.min(...prices)} - $${Math.max(...prices)}`
          : `$${basePrice}`,
        isActive: true,
        isPopular: productData.popular || false,
        displayOrder: productData.displayOrder,
        tags: [
          productData.name.toLowerCase(),
          productData.category.toLowerCase(),
          'alpaca',
          'handcrafted',
          'peru',
          'sustainable',
          'natural'
        ],
        metadata: {
          material: productData.name === 'Leather' ? 'Hand-stitched Leather' : 'Pure Alpaca Wool',
          origin: 'Sacred Valley, Peru',
          careInstructions: 'Hand wash only. Use cool to lukewarm water with natural shampoo. Lay flat to air dry.',
        },
        createdAt: admin.firestore.Timestamp.now(),
        updatedAt: admin.firestore.Timestamp.now(),
      };

      // Add to Firestore
      const docRef = await db.collection('products').add(productDoc);
      results.push({
        productId: docRef.id,
        name: productData.name,
        sku: baseSku,
        variantCount: variants.length,
        variantSkus: variants.map(v => v.sku)
      });

      logger.info('Product migrated', {
        productId: docRef.id,
        name: productData.name,
        sku: baseSku,
        variantCount: variants.length
      });
    }

    logger.info('Product migration completed', {
      totalProducts: results.length,
      totalVariants: results.reduce((sum, r) => sum + r.variantCount, 0)
    });

    res.status(200).json({
      success: true,
      message: 'Products migrated successfully',
      results: results,
      summary: {
        totalProducts: results.length,
        totalVariants: results.reduce((sum, r) => sum + r.variantCount, 0)
      }
    });
  } catch (error) {
    logger.error('Error migrating products:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});