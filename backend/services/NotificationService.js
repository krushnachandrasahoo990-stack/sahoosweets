const Notification = require('../models/Notification');
const { storeState } = require('../config/db');
const { normalizeUserKey } = require('../utils/authUtils');

let nodemailer = null;
try {
  nodemailer = require('nodemailer');
} catch {
  console.warn('[NotificationService] nodemailer not loaded.');
}

class NotificationService {
  getSmtpTransporter() {
    if (!nodemailer) return { error: 'EMAIL_MODULE_MISSING', message: 'Email module (nodemailer) is not installed on the server.' };

    const rawSenderName = process.env.OTP_SENDER_NAME || process.env.FROM_NAME || process.env.SENDER_NAME || 'Sahoo Sweets';
    const senderName = String(rawSenderName).replace(/^["']|["']$/g, '').trim() || 'Sahoo Sweets';

    let smtpHost = process.env.SMTP_HOST || 'smtp-relay.brevo.com';
    const smtpPort = Number(process.env.SMTP_PORT) || 587;
    const isSecure = process.env.SMTP_SECURE !== undefined
      ? (process.env.SMTP_SECURE === 'true' || process.env.SMTP_SECURE === true)
      : (smtpPort === 465);

    const smtpUser = process.env.SMTP_USER || process.env.EMAIL_USER;
    const smtpPass = process.env.SMTP_PASS || process.env.EMAIL_PASS;

    if (smtpPass && smtpPass.length === 16 && /^[a-z]+$/.test(smtpPass) && (!process.env.SMTP_HOST || process.env.SMTP_HOST.includes('gmail'))) {
      smtpHost = 'smtp.gmail.com';
    }

    const rawFromEmail = process.env.OTP_FROM_EMAIL || process.env.MAIL_FROM || process.env.SMTP_USER || 'noreply@sahoosweets.in';
    const emailMatch = String(rawFromEmail).match(/<([^>]+)>/);
    const fromEmail = (emailMatch ? emailMatch[1] : rawFromEmail).replace(/^["']|["']$/g, '').trim();
    const fromHeader = `"${senderName}" <${fromEmail}>`;

    if (!smtpUser || !smtpPass) {
      return {
        error: 'EMAIL_CONFIG_MISSING',
        message: smtpHost.includes('brevo')
          ? 'Brevo SMTP service is not configured on the server. Please add your Brevo SMTP login (SMTP_USER) and Brevo SMTP key (SMTP_PASS) in backend/.env.'
          : 'Email SMTP service is not configured on the server. Please check your SMTP_USER and SMTP_PASS in backend/.env.'
      };
    }

    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: isSecure,
      auth: { user: smtpUser, pass: smtpPass },
      family: 4, // Prevent IPv6 DNS hang on cloud containers like Render
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      tls: { rejectUnauthorized: false }
    });

    return { transporter, fromHeader, fromEmail, senderName, smtpHost };
  }

  async sendViaBrevoHttpsApi({ apiKey, senderName, fromEmail, toEmail, subject, htmlContent, textContent }) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'accept': 'application/json',
          'api-key': apiKey,
          'content-type': 'application/json'
        },
        body: JSON.stringify({
          sender: { name: senderName, email: fromEmail },
          to: [{ email: toEmail }],
          subject,
          htmlContent,
          textContent
        }),
        signal: controller.signal
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || `Brevo HTTPS API returned status ${response.status}`);
      }
      return data;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async sendEmailOtp(email, otp, type = 'Login') {
    const rawSenderName = process.env.OTP_SENDER_NAME || process.env.FROM_NAME || process.env.SENDER_NAME || 'Sahoo Sweets';
    const senderName = String(rawSenderName).replace(/^["']|["']$/g, '').trim() || 'Sahoo Sweets';
    const rawFromEmail = process.env.OTP_FROM_EMAIL || process.env.MAIL_FROM || process.env.SMTP_USER || 'noreply@sahoosweets.in';
    const emailMatch = String(rawFromEmail).match(/<([^>]+)>/);
    const fromEmail = (emailMatch ? emailMatch[1] : rawFromEmail).replace(/^["']|["']$/g, '').trim();
    const subject = 'Your Sahoo Sweets Login OTP';

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head><meta charset="utf-8"><title>Your Sahoo Sweets Login OTP</title></head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8f6f0; margin: 0; padding: 24px;">
        <div style="max-width: 520px; margin: 0 auto; background-color: #ffffff; border: 2px solid #BBAB47; border-radius: 20px; padding: 32px; box-shadow: 0 4px 20px rgba(0,0,0,0.08);">
          <div style="text-align: center; border-bottom: 2px dashed #f2c983; padding-bottom: 20px; margin-bottom: 24px;">
            <h1 style="color: #1a1a1a; margin: 0; font-size: 26px; font-weight: 900; letter-spacing: 1px;">SAHOO SWEETS</h1>
            <p style="color: #8c7625; margin: 6px 0 0; font-size: 13px; font-weight: 700;">Traditional Sweets & Snacks Delivery • Nagapur, Gop, Puri</p>
          </div>
          <p style="font-size: 15px; color: #333333; line-height: 1.5; margin-bottom: 12px;">Hello,</p>
          <p style="font-size: 14px; color: #555555; line-height: 1.5; margin-bottom: 20px;">
            Use the following 6-digit One-Time Password (OTP) to complete your <strong>${type}</strong> for <strong>Sahoo Sweets</strong>. This verification code is valid for <strong>5 minutes</strong>.
          </p>
          <div style="background-color: #fcf9eb; border: 2px solid #BBAB47; border-radius: 14px; padding: 22px; text-align: center; margin-bottom: 24px;">
            <div style="font-size: 12px; font-weight: 800; color: #8c7625; text-transform: uppercase; letter-spacing: 2px; margin-bottom: 6px;">Your Login OTP Code</div>
            <span style="font-size: 36px; font-weight: 900; letter-spacing: 10px; color: #1a1a1a; font-family: monospace; display: inline-block;">${otp}</span>
            <div style="font-size: 11px; color: #777777; margin-top: 8px;">Valid for 5 minutes only</div>
          </div>
          <p style="font-size: 11px; color: #888888; line-height: 1.4; margin-bottom: 20px;">
            * If you don't see this email in your inbox, please check your <strong>Spam or Junk folder</strong> and mark it as safe.
          </p>
          <div style="border-top: 1px solid #eeeeee; padding-top: 18px; text-align: center;">
            <p style="font-size: 12px; font-weight: 800; color: #333333; margin: 0 0 4px;">Sahoo Sweets • Nagapur, Near Punjab National Bank, Gop, Puri</p>
            <p style="font-size: 11px; color: #999999; margin: 0;">Delivery Helpline: +91 8763332962 • noreply@sahoosweets.in</p>
          </div>
        </div>
      </body>
      </html>
    `;

    const textContent = `SAHOO SWEETS - LOGIN OTP\n\nYour 6-digit verification code is: ${otp}\n\nThis OTP is valid for 5 minutes.\nSahoo Sweets, Nagapur, Near Punjab National Bank, Gop, Puri\nDelivery Helpline: +91 8763332962 • noreply@sahoosweets.in`;

    // Option 1: Brevo HTTPS Transactional Email API (Port 443 — immune to Render/cloud SMTP port blocks)
    const rawBrevoKey = process.env.BREVO_API_KEY || (String(process.env.SMTP_PASS || '').trim().startsWith('xkeysib-') ? process.env.SMTP_PASS : '');
    const brevoApiKey = String(rawBrevoKey || '').trim();
    if (brevoApiKey) {
      const candidateSenders = [fromEmail];
      const smtpUser = String(process.env.SMTP_USER || '').trim();
      if (smtpUser && smtpUser.includes('@') && !smtpUser.endsWith('@smtp-brevo.com') && smtpUser !== fromEmail) {
        candidateSenders.push(smtpUser);
      }
      let lastApiErr = null;
      for (const senderEmail of candidateSenders) {
        try {
          const apiRes = await this.sendViaBrevoHttpsApi({
            apiKey: brevoApiKey,
            senderName,
            fromEmail: senderEmail,
            toEmail: email,
            subject,
            htmlContent,
            textContent
          });
          return {
            success: true,
            provider: 'brevo-https-api',
            id: apiRes.messageId || 'brevo-api',
            message: `OTP sent under "${senderName}" to ${email}. Please check your Inbox and Spam/Junk folder.`
          };
        } catch (apiErr) {
          lastApiErr = apiErr;
          console.warn(`[Brevo HTTPS API Warning] sender=${senderEmail}:`, apiErr.message);
        }
      }

      // Do NOT fall through silently to blocked Render SMTP port 587 if BREVO_API_KEY was explicitly provided
      if (process.env.BREVO_API_KEY) {
        return {
          success: false,
          code: 'BREVO_API_FAILED',
          message: `Brevo API delivery failed: ${lastApiErr?.message || 'Check BREVO_API_KEY and verify OTP_FROM_EMAIL in Brevo Senders.'}`
        };
      }
    }

    // Option 2: Nodemailer SMTP (with strict 10s-15s timeouts so cloud requests never hang)
    const config = this.getSmtpTransporter();
    if (config.error) {
      return { success: false, code: config.error, message: config.message };
    }

    const { transporter, fromHeader, smtpHost } = config;

    try {
      const info = await transporter.sendMail({
        from: fromHeader,
        to: email,
        subject,
        text: textContent,
        html: htmlContent
      });
      const isGmail = smtpHost.includes('gmail');
      return {
        success: true,
        provider: isGmail ? 'gmail-smtp' : 'brevo-smtp',
        id: info.messageId,
        message: `OTP sent under "${senderName}" to ${email}. Please check your Inbox and Spam/Junk folder.`
      };
    } catch (err) {
      console.error('[Email Gateway Error]:', err);
      const isTimeoutErr = /timeout|ETIMEDOUT|ECONNREFUSED|ENETUNREACH/i.test(err.message || '');
      return {
        success: false,
        code: 'EMAIL_SEND_FAILED',
        message: isTimeoutErr
          ? `Email SMTP port connection timed out on server (${smtpHost}). On Render cloud hosting, set BREVO_API_KEY (HTTPS port 443) or use a password-verified login.`
          : `SMTP Email delivery failed: ${err.message || 'Authentication error'}. Please check your SMTP_USER and SMTP_PASS in backend/.env.`
      };
    }
  }

  async sendSmsOtp(phoneNumber, otp) {
    const twilioSid = process.env.TWILIO_SID;
    const twilioAuthToken = process.env.TWILIO_AUTH_TOKEN;
    const twilioPhone = process.env.TWILIO_PHONE;

    if (twilioSid && twilioAuthToken && twilioPhone) {
      try {
        const auth = Buffer.from(`${twilioSid}:${twilioAuthToken}`).toString('base64');
        const bodyParams = new URLSearchParams({
          To: `+91${phoneNumber}`,
          From: twilioPhone,
          Body: `Your Sahoo Sweets verification code is ${otp}. Valid for 5 minutes.`
        });
        const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`, {
          method: 'POST',
          headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: bodyParams.toString()
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Twilio SMS failed');
        return { success: true, provider: 'twilio', message: `OTP sent via SMS to mobile: +91 ${phoneNumber}.` };
      } catch (err) {
        return { success: false, code: 'SMS_SEND_FAILED', canSwitchToEmail: true, message: `Twilio SMS failed: ${err.message}. Please switch to Email OTP.` };
      }
    }

    const smsApiKey = process.env.FAST2SMS_API_KEY || process.env.SMS_API_KEY;
    if (smsApiKey) {
      try {
        const fast2SmsRoute = (process.env.FAST2SMS_ROUTE || 'otp').toLowerCase();
        const payload = fast2SmsRoute === 'q'
          ? { route: 'q', message: `Your Sahoo Sweets verification code is ${otp}. Valid for 5 minutes.`, language: 'english', flash: 0, numbers: phoneNumber }
          : { route: 'otp', variables_values: otp, numbers: phoneNumber };
        const response = await fetch('https://www.fast2sms.com/dev/bulkV2', {
          method: 'POST',
          headers: { authorization: smsApiKey, 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await response.json();
        if (!response.ok || !data.return) throw new Error(data.message || 'Fast2SMS failed');
        return { success: true, provider: 'fast2sms', message: `OTP sent via SMS to mobile: +91 ${phoneNumber}.` };
      } catch (err) {
        return { success: false, code: 'SMS_SEND_FAILED', canSwitchToEmail: true, message: `Fast2SMS failed: ${err.message}. Please switch to Email OTP.` };
      }
    }

    if (process.env.MSG91_AUTH_KEY) {
      try {
        const url = `https://control.msg91.com/api/v5/otp?template_id=${process.env.MSG91_TEMPLATE_ID}&mobile=91${phoneNumber}&authkey=${process.env.MSG91_AUTH_KEY}&otp=${otp}`;
        const response = await fetch(url, { method: 'POST' });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'MSG91 failed');
        return { success: true, provider: 'msg91', message: `OTP sent via SMS to mobile: +91 ${phoneNumber}.` };
      } catch (err) {
        return { success: false, code: 'SMS_SEND_FAILED', canSwitchToEmail: true, message: `MSG91 SMS failed: ${err.message}. Please switch to Email OTP.` };
      }
    }

    return {
      success: false,
      code: 'SMS_GATEWAY_NOT_CONFIGURED',
      canSwitchToEmail: true,
      message: 'Mobile SMS gateway is not configured on the server. Please switch to Email OTP (which sends directly under "Sahoo Sweets") to receive your verification code.'
    };
  }

  async createInAppNotification({ userIdentifier, orderId = '', type = 'ORDER_UPDATE', title, message, channel = 'in-app' }) {
    const key = normalizeUserKey(userIdentifier) || '8763332962';
    const notif = {
      id: `NTF-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      userIdentifier: key,
      orderId,
      type,
      channel,
      title,
      message,
      isRead: false,
      createdAt: new Date()
    };

    if (storeState.isDbConnected) {
      try {
        return await Notification.create(notif);
      } catch (err) {
        console.warn('[Notification DB Warning]:', err.message);
      }
    }

    storeState.notifications.unshift(notif);
    if (storeState.notifications.length > 200) storeState.notifications.pop();
    return notif;
  }

  async notifyOrderConfirmed(order) {
    const fulfillmentNote = order.orderFulfillmentType === 'Pickup'
      ? `Ready for store pickup at ${order.outletAddress}`
      : `Delivering to ${order.address}`;
    const timingNote = order.orderTimingType === 'Scheduled'
      ? `Scheduled: ${order.scheduledSlotLabel}`
      : `Est. ${order.estimatedMinutes || 25} mins`;

    const title = `Order #${order.id} Confirmed!`;
    const message = `${order.items} (₹${order.grandTotal ?? order.total}) • ${fulfillmentNote} • ${timingNote}`;

    await this.createInAppNotification({
      userIdentifier: order.userIdentifier,
      orderId: order.id,
      type: 'ORDER_CONFIRMED',
      channel: order.customerEmail ? 'both' : 'in-app',
      title,
      message
    });

    // Best-effort email confirmation when email exists & SMTP is configured
    if (order.customerEmail && order.customerEmail.includes('@')) {
      const config = this.getSmtpTransporter();
      if (!config.error) {
        config.transporter.sendMail({
          from: config.fromHeader,
          to: order.customerEmail,
          subject: `Sahoo Sweets Order Confirmed • #${order.id}`,
          text: `Thank you for ordering from ${order.outletName || 'Sahoo Sweets'}!\nOrder #${order.id}\nItems: ${order.items}\nTotal: ₹${order.grandTotal ?? order.total}\nType: ${order.orderFulfillmentType} (${order.orderTimingType})\n${fulfillmentNote}\nHelpline: +91 8763332962`
        }).catch((err) => console.warn('[Order Confirmation Email Skipped]:', err.message));
      }
    }
  }

  async notifyOrderStatusChange(order) {
    await this.createInAppNotification({
      userIdentifier: order.userIdentifier,
      orderId: order.id,
      type: 'ORDER_STATUS',
      title: `Order #${order.id}: ${order.status}`,
      message: order.status === 'Delivered'
        ? `Your order #${order.id} has been delivered (${order.deliveryTimeliness || 'On Time'}). Rate your sweets!`
        : `Status updated to "${order.status}" for order #${order.id}.`
    });
  }

  async getNotificationsForUser(userIdentifier) {
    const key = normalizeUserKey(userIdentifier);
    if (!key) return [];
    if (storeState.isDbConnected) {
      return await Notification.find({ userIdentifier: key }).sort({ createdAt: -1 }).limit(30).lean();
    }
    return storeState.notifications.filter((n) => n.userIdentifier === key).slice(0, 30);
  }

  async markAsRead(notificationId) {
    if (storeState.isDbConnected) {
      return await Notification.findOneAndUpdate({ id: notificationId }, { isRead: true }, { new: true });
    }
    const found = storeState.notifications.find((n) => n.id === notificationId);
    if (found) found.isRead = true;
    return found;
  }
}

module.exports = new NotificationService();
