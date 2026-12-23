/**
 * bhavishyasingla.com — Email sign-up and contact form backend (Google Apps Script)
 *
 * Lives in the "bhavishyasingla.com" Google Sheet (Extensions → Apps Script).
 * Deployed as a Web App: Execute as "Me", access "Anyone".
 *
 * When someone subscribes from the website it:
 *   1. refuses anything that did not come from the form on a real page, plus honeypot and rate limits
 *   2. adds a row with Status "Waiting" and sends one short "confirm your email" message
 *   3. only when they press Confirm: Status becomes "Subscribed", they get the thank-you,
 *      and Bhavishya gets the "new subscriber" notification
 * Only write to people whose Status is "Subscribed".
 *
 * When someone sends the contact form (/contact) it:
 *   1. validates the message and ignores bots (same honeypot, its own rate limit)
 *   2. adds a row to the "Messages" sheet (created the first time)
 *   3. emails the message to Bhavishya, with Reply-To set to the sender
 * A contact message never adds anyone to the subscriber list.
 *
 * To unsubscribe someone, set their Status cell to "Unsubscribed".
 * This file is a copy kept in the repo (scripts/newsletter/Code.gs); the live one is in Apps Script.
 */

const CONFIG = {
  OWNER_EMAIL: 'bhavishyasingla2005@gmail.com',
  OWNER_NAME: 'Bhavishya Singla',
  SITE_URL: 'https://bhavishyasingla.com',
  AVATAR_URL: 'https://bhavishyasingla.com/favicon-192x192.png',
  SHEET_NAME: 'Sheet1',
  NEWSLETTER_URL: 'https://www.linkedin.com/newsletters/ai-this-week-7353859555715436544/',
  LINKEDIN_URL: 'https://www.linkedin.com/in/bhavishyasingla1/',
  X_URL: 'https://x.com/Bhavishyas_1',
  YOUTUBE_URL: 'https://www.youtube.com/@bhavishyasingla1',
  // This web app's own address (Deploy → Manage deployments), used in the confirm link
  EXEC_URL: 'https://script.google.com/macros/s/AKfycbwGv1Vq2Wi0bUmpwCdOrQcVWdPYd2tRq0pKvw7HiwLeBc44mbHoGf1x_ARYcBNIpk-4/exec',
  MAX_SIGNUPS_PER_MINUTE: 5,
  MAX_WAITING_PER_DAY: 30, // Gmail lets a script email 100 people a day; this keeps room for contact messages
  CONFIRM_DAYS: 7,
  MESSAGES_SHEET_NAME: 'Messages',
  MAX_MESSAGES_PER_MINUTE: 10,
  CONTACT_TOPICS: ['Work together', 'Something I built', 'Writing or videos', 'Just saying hi']
};

const HEADERS = ['Subscribed at', 'Email', 'Signed up from', 'Status', 'Notes'];
const MESSAGE_HEADERS = ['Received at', 'Name', 'Email', 'Topic', 'Message', 'Sent from'];

/* ───────────────────────── web endpoints ───────────────────────── */

function doPost(e) {
  try {
    const data = parseBody_(e);

    if (data.type === 'confirm') return confirmSubscriber_(data.token);

    // Bots fill every field; people never see this one
    if (data.company) return json_({ ok: true, status: data.type === 'contact' ? 'sent' : 'subscribed' });

    // The site's form always says which page it is on. The December 2026 bots never did.
    if (!isRealPage_(data.source, data.type)) return json_({ ok: false, error: 'use_the_form_on_the_site' });

    if (data.type === 'contact') return handleContact_(data);

    const email = String(data.email || '').trim().toLowerCase();
    if (!isValidEmail_(email)) return json_({ ok: false, error: 'invalid_email' });

    const source = sanitizeSource_(data.source);

    if (isRateLimited_(email)) return json_({ ok: false, error: 'rate_limited' });

    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const result = addWaiting_(email, source);
      if (result.token) {
        try {
          sendConfirm_(email, result.token);
        } catch (err) {
          getSheet_().getRange(result.row, 5).setValue(''); // not sent, so let them try again
          throw err;
        }
      }
      if (result.status === 'rate_limited') return json_({ ok: false, error: 'rate_limited' });
      return json_({ ok: true, status: result.status });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: 'server_error' });
  }
}

function doGet(e) {
  const token = e && e.parameter && e.parameter.confirm;
  // The link only opens a page with a button: mail scanners open links by themselves, but don't press buttons
  if (token) return confirmPage_(String(token));
  return json_({ ok: true, service: 'bhavishyasingla.com newsletter', contact: true });
}

/* ───────────────────────── contact form ───────────────────────── */

function handleContact_(data) {
  const email = String(data.email || '').trim().toLowerCase();
  if (!isValidEmail_(email)) return json_({ ok: false, error: 'invalid_email' });

  const name = clean_(data.name, 100);
  const message = String(data.message || '').replace(/\r\n/g, '\n').trim().slice(0, 4000);
  if (!name || message.length < 10) return json_({ ok: false, error: 'invalid_message' });

  const topic = CONFIG.CONTACT_TOPICS.indexOf(String(data.topic)) > -1 ? String(data.topic) : 'Just saying hi';
  const source = sanitizeSource_(data.source);

  if (isContactRateLimited_(email)) return json_({ ok: false, error: 'rate_limited' });

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    // A leading apostrophe stops Sheets from running a message that starts with "=" as a formula
    getMessagesSheet_().appendRow([new Date(), safeCell_(name), email, topic, safeCell_(message), source]);
  } finally {
    lock.releaseLock();
  }

  const when = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'd MMM yyyy, h:mm a') + ' IST';
  MailApp.sendEmail({
    to: CONFIG.OWNER_EMAIL,
    replyTo: email,
    subject: '[' + topic + '] ' + name + ' wrote to you',
    body: [message, '', '— ' + name + ' <' + email + '>', 'Topic: ' + topic, 'Sent from: ' + source, 'When: ' + when, '', 'Reply to this email to answer them.'].join('\n'),
    htmlBody: contactHtml_(name, email, topic, message, source, when),
    name: name + ' via bhavishyasingla.com'
  });

  return json_({ ok: true, status: 'sent' });
}

function getMessagesSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(CONFIG.MESSAGES_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(CONFIG.MESSAGES_SHEET_NAME);
    sheet.appendRow(MESSAGE_HEADERS);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function isContactRateLimited_(email) {
  const cache = CacheService.getScriptCache();
  const perEmail = 'c:' + email;
  if (cache.get(perEmail)) return true;
  cache.put(perEmail, '1', 60);

  const minuteKey = 'cm:' + Math.floor(Date.now() / 60000);
  const count = Number(cache.get(minuteKey) || 0) + 1;
  cache.put(minuteKey, String(count), 120);
  return count > CONFIG.MAX_MESSAGES_PER_MINUTE;
}

function clean_(value, max) {
  return String(value || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
}

function safeCell_(value) {
  return /^[=+\-@]/.test(value) ? "'" + value : value;
}

function contactHtml_(name, email, topic, message, source, when) {
  const row = function (label, value) {
    return (
      '<tr><td style="padding:12px 0;border-bottom:1px solid ' + LINE + ';font:600 10px/1.4 ' + FONT + ';letter-spacing:0.16em;text-transform:uppercase;color:' + MUTED + ';width:120px;">' + label + '</td>' +
      '<td style="padding:12px 0;border-bottom:1px solid ' + LINE + ';font:500 15px/1.4 ' + FONT + ';color:' + INK + ';word-break:break-word;">' + value + '</td></tr>'
    );
  };
  const inner =
    '<tr><td style="padding:32px 36px 8px;">' +
    '<div style="display:inline-block;padding:3px 7px;margin-bottom:16px;background:' + NEON + ';font:700 10px/1.4 ' + FONT + ';letter-spacing:0.16em;text-transform:uppercase;color:#fff;">' + escape_(topic) + '</div>' +
    '<h1 style="margin:0 0 20px;font:800 26px/1.15 ' + FONT + ';letter-spacing:-0.02em;color:' + INK + ';">' + escape_(name) + ' wrote to you</h1>' +
    '<div style="margin:0 0 24px;padding:18px 20px;border-left:3px solid ' + NEON + ';background:' + BG + ';font:400 16px/1.7 ' + FONT + ';color:#27272a;white-space:pre-wrap;word-break:break-word;">' + escape_(message) + '</div>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0">' +
    row('From', escape_(name)) +
    row('Email', '<a href="mailto:' + escape_(email) + '" style="color:' + INK + ';">' + escape_(email) + '</a>') +
    row('Sent from', escape_(source)) +
    row('When', escape_(when)) +
    '</table></td></tr>' +
    '<tr><td style="padding:20px 36px 32px;">' +
    '<a href="mailto:' + escape_(email) + '?subject=' + encodeURIComponent('Re: ' + topic) + '" style="display:inline-block;padding:13px 18px;background:' + INK + ';color:#fff;font:600 12px/1 ' + FONT + ';letter-spacing:0.14em;text-transform:uppercase;text-decoration:none;">Reply to ' + escape_(name.split(' ')[0]) + ' &rarr;</a>' +
    '</td></tr>';
  return shell_(inner, message.slice(0, 120));
}

/* ───────────────────────── sheet ───────────────────────── */

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(CONFIG.SHEET_NAME) || ss.getSheets()[0];
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
  }
  return sheet;
}

/**
 * Finds or adds the address. Returns { status, token?, row? }; a token means "send the confirm email".
 * Notes holds "confirm <token> <time sent>" until the person confirms.
 */
function addWaiting_(email, source) {
  const sheet = getSheet_();
  const last = sheet.getLastRow();
  const rows = last > 1 ? sheet.getRange(2, 2, last - 1, 4).getValues() : []; // Email, Source, Status, Notes
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
  let row = 0;
  let sentToday = 0;

  for (let i = 0; i < rows.length; i++) {
    const pending = readPending_(rows[i][3]);
    const recent = pending && pending.sentAt > dayAgo;
    if (recent) sentToday++;
    if (!row && String(rows[i][0]).trim().toLowerCase() === email) {
      if (String(rows[i][2]).toLowerCase() === 'subscribed') return { status: 'already_subscribed' };
      if (recent) return { status: 'confirm_sent' }; // never more than one confirm email a day
      row = i + 2;
    }
  }
  if (sentToday >= CONFIG.MAX_WAITING_PER_DAY) return { status: 'rate_limited' };

  const token = Utilities.getUuid();
  const note = 'confirm ' + token + ' ' + Date.now();
  if (row) {
    sheet.getRange(row, 5).setValue(note); // Status stays as it was (for example "Unsubscribed") until they confirm
  } else {
    sheet.appendRow([new Date(), email, source, 'Waiting', note]);
    row = sheet.getLastRow();
  }
  return { status: 'confirm_sent', token: token, row: row };
}

function readPending_(note) {
  const m = /^confirm ([0-9a-f-]{36}) (\d+)$/.exec(String(note || ''));
  return m && { token: m[1], sentAt: Number(m[2]) };
}

function confirmSubscriber_(token) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  let person = null;
  try {
    const sheet = getSheet_();
    const last = sheet.getLastRow();
    const rows = last > 1 ? sheet.getRange(2, 2, last - 1, 4).getValues() : [];
    const oldest = Date.now() - CONFIG.CONFIRM_DAYS * 24 * 60 * 60 * 1000;
    for (let i = 0; i < rows.length; i++) {
      const pending = readPending_(rows[i][3]);
      if (pending && pending.token === String(token) && pending.sentAt > oldest) {
        sheet.getRange(i + 2, 4).setValue('Subscribed');
        sheet.getRange(i + 2, 5).setValue('Confirmed ' + new Date().toISOString().slice(0, 10));
        person = { email: String(rows[i][0]), source: String(rows[i][1]) };
        break;
      }
    }
  } finally {
    lock.releaseLock();
  }
  if (!person) return page_('This link has expired', 'It was already used, or it is more than ' + CONFIG.CONFIRM_DAYS + ' days old. If you are not on the list yet, please sign up again on the site.');

  // They are on the list now, so a failed email must not look like a failed sign-up
  try {
    sendThankYou_(person.email);
    notifyOwner_(person.email, person.source);
  } catch (err) {
    console.error(err);
  }
  return page_('You\u2019re in. Thank you!', 'I will only write when there is something worth your time.');
}

function subscriberCount_() {
  const sheet = getSheet_();
  const last = sheet.getLastRow();
  if (last < 2) return 0;
  return sheet
    .getRange(2, 4, last - 1, 1)
    .getValues()
    .filter((r) => String(r[0]).toLowerCase() === 'subscribed').length;
}

/* ───────────────────────── emails ───────────────────────── */

function sendConfirm_(email, token) {
  const link = CONFIG.EXEC_URL + '?confirm=' + token;
  const inner =
    '<tr><td style="padding:36px;">' +
    '<h1 style="margin:0 0 20px;font:800 28px/1.15 ' + FONT + ';color:' + INK + ';">One tap to confirm</h1>' +
    '<p style="margin:0 0 24px;font:400 16px/1.7 ' + FONT + ';color:#27272a;">Someone entered this address on bhavishyasingla.com. If it was you, please confirm and you are on the list.</p>' +
    '<a href="' + link + '" style="display:inline-block;padding:13px 18px;background:' + INK + ';color:#fff;font:600 14px/1 ' + FONT + ';text-decoration:none;">Confirm my email</a>' +
    '<p style="margin:24px 0 0;font:400 14px/1.6 ' + FONT + ';color:' + MUTED + ';">Not you? Ignore this email. You are not on the list.</p>' +
    '</td></tr>';
  MailApp.sendEmail({
    to: email,
    subject: 'Please confirm your email',
    body: 'Someone entered this address on bhavishyasingla.com.\n\nIf it was you, confirm here:\n' + link + '\n\nNot you? Ignore this email. You are not on the list.\n\nBhavishya Singla',
    htmlBody: shell_(inner, 'If it was you, tap to confirm. If not, ignore this email.'),
    name: CONFIG.OWNER_NAME,
    replyTo: CONFIG.OWNER_EMAIL
  });
}

function sendThankYou_(email) {
  const subject = 'Thank you for subscribing, from Bhavishya';
  const text = [
    'Hi,',
    '',
    "Thank you so much for subscribing. It genuinely means a lot that you'd let me into your inbox.",
    '',
    "My promise: no spam, ever. I'll only write when there's something worth your time, like a new article, a guide, a project I've shipped, or a GitHub repository I think you'll love.",
    '',
    "If you ever want to stop hearing from me, just reply to this email and I'll take you off the list. No hard feelings.",
    '',
    'While you wait for the next one:',
    'Articles: ' + CONFIG.SITE_URL + '/articles/',
    'AI This Week (weekly on LinkedIn): ' + CONFIG.NEWSLETTER_URL,
    '',
    'Thanks again,',
    'Bhavishya Singla',
    CONFIG.SITE_URL
  ].join('\n');

  MailApp.sendEmail({
    to: email,
    subject: subject,
    body: text,
    htmlBody: thankYouHtml_(),
    name: CONFIG.OWNER_NAME,
    replyTo: CONFIG.OWNER_EMAIL
  });
}

function notifyOwner_(email, source) {
  const total = subscriberCount_();
  const sheetUrl = SpreadsheetApp.getActiveSpreadsheet().getUrl();
  const when = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'd MMM yyyy, h:mm a') + ' IST';

  MailApp.sendEmail({
    to: CONFIG.OWNER_EMAIL,
    subject: 'New subscriber: ' + email,
    body: [
      'New subscriber on bhavishyasingla.com',
      '',
      'Email: ' + email,
      'Signed up from: ' + source,
      'When: ' + when,
      'Total subscribers: ' + total,
      '',
      'Sheet: ' + sheetUrl
    ].join('\n'),
    htmlBody: ownerHtml_(email, source, when, total, sheetUrl),
    name: 'bhavishyasingla.com'
  });
}

/* ───────────────────────── email templates ───────────────────────── */

const INK = '#0c0c0e';
const MUTED = '#6b6b73';
const LINE = '#e4e4e7';
const BG = '#f2f2f4';
const NEON = '#1f3dff'; // brand accent (electric blue), white text on top
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

function shell_(inner, preheader) {
  return (
    '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="color-scheme" content="light only"></head>' +
    '<body style="margin:0;padding:0;background:' + BG + ';">' +
    '<div style="display:none;max-height:0;overflow:hidden;opacity:0;">' + escape_(preheader) + '</div>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:' + BG + ';">' +
    '<tr><td align="center" style="padding:40px 16px;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid ' + LINE + ';">' +
    inner +
    '</table>' +
    '<p style="margin:20px 0 0;font:500 11px/1.6 ' + FONT + ';letter-spacing:0.12em;text-transform:uppercase;color:#a1a1aa;">' +
    '<a href="' + CONFIG.SITE_URL + '" style="color:#a1a1aa;text-decoration:none;">bhavishyasingla.com</a></p>' +
    '</td></tr></table></body></html>'
  );
}

function thankYouHtml_() {
  const p = 'margin:0 0 18px;font:400 16px/1.7 ' + FONT + ';color:#27272a;';
  const button = function (href, label, dark) {
    return (
      '<a href="' + href + '" style="display:inline-block;margin:0 8px 8px 0;padding:13px 18px;' +
      'font:600 12px/1 ' + FONT + ';letter-spacing:0.14em;text-transform:uppercase;text-decoration:none;' +
      (dark ? 'background:' + INK + ';color:#ffffff;border:1px solid ' + INK + ';' : 'background:#ffffff;color:' + INK + ';border:1px solid ' + INK + ';') +
      '">' + label + ' &rarr;</a>'
    );
  };
  const social = function (href, label) {
    return '<a href="' + href + '" style="color:' + MUTED + ';text-decoration:none;margin-right:18px;">' + label + '</a>';
  };

  const inner =
    // Header: avatar + wordmark
    '<tr><td style="padding:32px 36px 0;">' +
    '<table role="presentation" cellpadding="0" cellspacing="0"><tr>' +
    '<td style="vertical-align:middle;"><img src="' + CONFIG.AVATAR_URL + '" width="56" height="56" alt="Bhavishya" style="display:block;border-radius:50%;"></td>' +
    '<td style="vertical-align:middle;padding-left:14px;font:700 12px/1.3 ' + FONT + ';letter-spacing:0.16em;text-transform:uppercase;color:' + INK + ';">Bhavishya Singla' +
    '<div style="font:500 10px/1.6 ' + FONT + ';letter-spacing:0.2em;color:' + MUTED + ';">AI &middot; Technology &middot; Creativity</div></td>' +
    '</tr></table></td></tr>' +
    // Headline
    '<tr><td style="padding:36px 36px 8px;">' +
    '<div style="display:inline-block;padding:3px 7px;margin-bottom:16px;background:' + NEON + ';font:700 10px/1.4 ' + FONT + ';letter-spacing:0.16em;text-transform:uppercase;color:#fff;">You&rsquo;re in</div>' +
    '<h1 style="margin:0 0 24px;font:800 34px/1.05 ' + FONT + ';letter-spacing:-0.03em;color:' + INK + ';">Thank you so much.</h1>' +
    '<p style="' + p + '">Hi,</p>' +
    '<p style="' + p + '">Thank you for subscribing. It genuinely means a lot that you&rsquo;d let me into your inbox.</p>' +
    '<p style="' + p + '"><strong style="color:' + INK + ';">My promise: no spam, ever.</strong> I&rsquo;ll only write when there&rsquo;s something worth your time, like a new article, a guide, a project I&rsquo;ve shipped, or a GitHub repository I think you&rsquo;ll love.</p>' +
    '<p style="' + p + '">If you ever want to stop hearing from me, <strong style="color:' + INK + ';">just reply to this email</strong> and I&rsquo;ll take you off the list. No hard feelings.</p>' +
    '</td></tr>' +
    // Buttons
    '<tr><td style="padding:8px 36px 28px;">' +
    button(CONFIG.SITE_URL + '/articles/', 'Read the articles', true) +
    button(CONFIG.NEWSLETTER_URL, 'AI This Week', false) +
    '</td></tr>' +
    // Sign-off
    '<tr><td style="padding:0 36px 32px;">' +
    '<p style="margin:0;font:400 16px/1.7 ' + FONT + ';color:#27272a;">Thanks again,</p>' +
    '<p style="margin:4px 0 0;font:700 18px/1.4 ' + FONT + ';letter-spacing:-0.01em;color:' + INK + ';">Bhavishya Singla</p>' +
    '</td></tr>' +
    // Footer
    '<tr><td style="padding:20px 36px;border-top:1px solid ' + LINE + ';font:600 11px/1.8 ' + FONT + ';letter-spacing:0.12em;text-transform:uppercase;">' +
    social(CONFIG.LINKEDIN_URL, 'LinkedIn') + social(CONFIG.X_URL, 'X') + social(CONFIG.YOUTUBE_URL, 'YouTube') +
    '</td></tr>';

  return shell_(inner, 'No spam, ever. Only the important updates, and you can opt out by replying.');
}

function ownerHtml_(email, source, when, total, sheetUrl) {
  const row = function (label, value) {
    return (
      '<tr><td style="padding:12px 0;border-bottom:1px solid ' + LINE + ';font:600 10px/1.4 ' + FONT + ';letter-spacing:0.16em;text-transform:uppercase;color:' + MUTED + ';width:140px;">' + label + '</td>' +
      '<td style="padding:12px 0;border-bottom:1px solid ' + LINE + ';font:500 15px/1.4 ' + FONT + ';color:' + INK + ';">' + value + '</td></tr>'
    );
  };
  const inner =
    '<tr><td style="padding:32px 36px 8px;">' +
    '<div style="display:inline-block;padding:3px 7px;margin-bottom:16px;background:' + NEON + ';font:700 10px/1.4 ' + FONT + ';letter-spacing:0.16em;text-transform:uppercase;color:#fff;">New subscriber</div>' +
    '<h1 style="margin:0 0 8px;font:800 26px/1.15 ' + FONT + ';letter-spacing:-0.02em;color:' + INK + ';word-break:break-all;">' + escape_(email) + '</h1>' +
    '<p style="margin:0 0 20px;font:400 14px/1.6 ' + FONT + ';color:' + MUTED + ';">confirmed their email and joined your list.</p>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0">' +
    row('Signed up from', escape_(source)) +
    row('When', escape_(when)) +
    row('Total subscribers', String(total)) +
    '</table></td></tr>' +
    '<tr><td style="padding:20px 36px 32px;">' +
    '<a href="' + sheetUrl + '" style="display:inline-block;padding:13px 18px;background:' + INK + ';color:#fff;font:600 12px/1 ' + FONT + ';letter-spacing:0.14em;text-transform:uppercase;text-decoration:none;">Open the sheet &rarr;</a>' +
    '</td></tr>';
  return shell_(inner, email + ' subscribed from ' + source);
}

/* ───────────────────────── confirm page ───────────────────────── */

function confirmPage_(token) {
  return page_(
    'Confirm your email',
    'Press the button to join the list.',
    '<form method="post" target="_top" action="' + CONFIG.EXEC_URL + '">' +
      '<input type="hidden" name="type" value="confirm"><input type="hidden" name="token" value="' + escape_(token) + '">' +
      '<button style="padding:14px 20px;border:0;background:' + INK + ';color:#fff;font:600 16px/1 ' + FONT + ';cursor:pointer;">Yes, add me</button></form>'
  );
}

function page_(title, text, extra) {
  return HtmlService.createHtmlOutput(
    '<div style="max-width:440px;margin:12vh auto;padding:0 20px;font:400 17px/1.6 ' + FONT + ';color:' + INK + ';">' +
      '<h1 style="font:800 30px/1.15 ' + FONT + ';">' + escape_(title) + '</h1><p>' + escape_(text) + '</p>' + (extra || '') +
      '<p><a target="_top" style="color:' + INK + ';" href="' + CONFIG.SITE_URL + '/articles/">Back to bhavishyasingla.com</a></p></div>'
  )
    .setTitle(title)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/* ───────────────────────── helpers ───────────────────────── */

/** The sign-up box is on /articles/ and every article; the contact form is on /contact. */
function isRealPage_(source, type) {
  const page = type === 'contact' ? /^\/contact(\.html|\/)?$/ : /^\/articles(\/[a-z0-9-]*(\.html|\/)?)?$/;
  const s = String(source || '');
  return s.indexOf(CONFIG.SITE_URL + '/') === 0 && page.test(s.slice(CONFIG.SITE_URL.length));
}

function parseBody_(e) {
  if (!e) return {};
  if (e.postData && e.postData.contents) {
    try {
      return JSON.parse(e.postData.contents);
    } catch (err) {
      /* fall through to form parameters */
    }
  }
  return e.parameter || {};
}

function isValidEmail_(email) {
  return email.length <= 254 && /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[a-z]{2,}$/i.test(email);
}

function sanitizeSource_(source) {
  const s = String(source || '').trim();
  if (!s) return CONFIG.SITE_URL;
  // Only record pages on this site
  if (s.indexOf(CONFIG.SITE_URL) === 0 || s.charAt(0) === '/') return s.slice(0, 300);
  if (/^https?:\/\/(localhost|127\.0\.0\.1)/.test(s)) return s.slice(0, 300);
  return 'unknown';
}

function isRateLimited_(email) {
  const cache = CacheService.getScriptCache();
  const perEmail = 'e:' + email;
  if (cache.get(perEmail)) return true;
  cache.put(perEmail, '1', 60);

  const minuteKey = 'm:' + Math.floor(Date.now() / 60000);
  const count = Number(cache.get(minuteKey) || 0) + 1;
  cache.put(minuteKey, String(count), 120);
  return count > CONFIG.MAX_SIGNUPS_PER_MINUTE;
}

function escape_(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ───────────────────────── manual tools (run from the editor) ───────────────────────── */

/** Run once from the editor to grant permissions and preview the emails in your own inbox. */
function sendTestEmails() {
  sendConfirm_(CONFIG.OWNER_EMAIL, 'preview-only');
  sendThankYou_(CONFIG.OWNER_EMAIL);
  notifyOwner_('test-subscriber@example.com', CONFIG.SITE_URL + '/articles/ (test)');
}

/** Run from the editor to preview a contact-form message in your own inbox (also creates the Messages sheet). */
function sendTestContact() {
  handleContact_({
    type: 'contact',
    name: 'Test Visitor',
    email: 'test-visitor@example.com',
    topic: 'Work together',
    message: 'This is a test message from the contact form on bhavishyasingla.com.\nSecond line, to check line breaks.',
    source: CONFIG.SITE_URL + '/contact'
  });
}
