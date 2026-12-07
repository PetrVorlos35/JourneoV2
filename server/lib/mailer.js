import nodemailer from 'nodemailer';
import dotenv from 'dotenv';

dotenv.config();

// Escape user-controlled strings before interpolating them into email HTML.
// Names, trip titles, etc. are attacker-controllable and would otherwise be
// rendered as markup in the recipient's mail client.
function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const transporter = nodemailer.createTransport({
  host: 'smtp.seznam.cz',
  port: 465,
  secure: true, // SSL
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

// Vývoj: e-maily na testovací domény (.test, .invalid) se neposílají přes
// Seznam (vracely by se jako nedoručitelné a kazily reputaci domény), jen
// se vypíšou do konzole API i s ověřovacím kódem, ať jde projít registrace,
// reset hesla a změna e-mailu na dev účtech.
const sendForReal = transporter.sendMail.bind(transporter);
transporter.sendMail = async (options) => {
  const to = String(options?.to || '');
  if (process.env.NODE_ENV !== 'production' && /\.(test|invalid)>?$/i.test(to.trim())) {
    const code = String(options.html || options.text || '').match(/(?<![#\w])\d{6}(?!\w)/)?.[0];
    console.log(`📧 [dev, neodesláno] ${to} · ${options.subject}${code ? ` · kód ${code}` : ''}`);
    return { messageId: 'dev-not-sent' };
  }
  return sendForReal(options);
};

/**
 * Sends a verification code email for registration or password reset.
 * 
 * @param {string} email - The recipient's email address
 * @param {string} code - The 6-digit verification code
 * @param {'REGISTER' | 'RESET'} type - The type of verification
 */
// Patička volitelných upozornění: odkaz, kde si je uživatel vypne.
// Ověřovací kódy ji nemají — chodí vždycky.
const settingsFooter = (appUrl, isCs = true) => `
          <div style="margin-top:8px;font-size:13px;">
            ${isCs ? 'Tato upozornění si můžete vypnout v' : 'You can turn these emails off in'}
            <a href="${appUrl}/dashboard/settings" style="color:#71717a;text-decoration:underline;">${isCs ? 'Nastavení' : 'Settings'}</a>.
          </div>`;

export const sendVerificationCode = async (email, code, type) => {
  const isRegister = type === 'REGISTER';
  
  const subject = isRegister 
    ? 'Potvrzení registrace - Journeo' 
    : 'Obnova hesla - Journeo';

  const title = isRegister 
    ? 'Vítejte v Journeo!' 
    : 'Obnova vašeho hesla';

  const message = isRegister
    ? 'Zadejte prosím níže uvedený kód pro dokončení registrace. Kód platí 15 minut.'
    : 'Pro obnovení hesla zadejte následující kód. Pokud jste o obnovu nežádali, můžete tento e-mail ignorovat.';

  const html = `
    <!DOCTYPE html>
    <html lang="cs">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>${subject}</title>
      <style>
        body {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
          background-color: #f4f4f5;
          margin: 0;
          padding: 0;
          color: #18181b;
        }
        .container {
          max-width: 500px;
          margin: 40px auto;
          background-color: #ffffff;
          border-radius: 12px;
          overflow: hidden;
          box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06);
        }
        .header {
          background-color: #09090b;
          padding: 24px;
          text-align: center;
        }
        .header h1 {
          color: #ffffff;
          margin: 0;
          font-size: 24px;
          font-weight: 600;
          letter-spacing: -0.025em;
        }
        .content {
          padding: 32px 24px;
          text-align: center;
        }
        .content h2 {
          font-size: 20px;
          font-weight: 600;
          margin-top: 0;
          margin-bottom: 16px;
        }
        .content p {
          font-size: 16px;
          line-height: 1.5;
          margin-bottom: 24px;
          color: #52525b;
        }
        .code-box {
          background-color: #f4f4f5;
          border-radius: 8px;
          padding: 20px;
          margin-bottom: 24px;
          letter-spacing: 6px;
          font-size: 36px;
          font-weight: 700;
          color: #09090b;
        }
        .footer {
          text-align: center;
          padding: 24px;
          font-size: 14px;
          color: #a1a1aa;
          background-color: #fafafa;
          border-top: 1px solid #f4f4f5;
        }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Journeo</h1>
        </div>
        <div class="content">
          <h2>${title}</h2>
          <p>${message}</p>
          <div class="code-box">${code}</div>
          <p style="font-size: 14px; color: #71717a;">
            Tento kód zadejte do aplikace.
          </p>
        </div>
        <div class="footer">
          &copy; ${new Date().getFullYear()} Journeo. Všechna práva vyhrazena.
        </div>
      </div>
    </body>
    </html>
  `;

  const mailOptions = {
    from: '"Journeo" <petr@vorlos.eu>',
    to: email,
    subject: subject,
    html: html,
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    console.log('Email odeslán: %s', info.messageId);
    return info;
  } catch (error) {
    console.error('Chyba při odesílání emailu:', error);
    throw error;
  }
};

/**
 * Notifies a user by email that they received a friend request.
 *
 * @param {string} email - The recipient's (addressee's) email address
 * @param {string} requesterName - The name of the person who sent the request
 */
export const sendFriendRequestEmail = async (email, requesterName, friendshipId) => {
  const subject = 'Nová žádost o přátelství - Journeo';
  const appUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
  const friendsUrl = `${appUrl}/dashboard/friends?tab=requests&request=${friendshipId}`;

  const html = `
    <!DOCTYPE html>
    <html lang="cs">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>${subject}</title>
      <style>
        body {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
          background-color: #f4f4f5;
          margin: 0;
          padding: 0;
          color: #18181b;
        }
        .container {
          max-width: 500px;
          margin: 40px auto;
          background-color: #ffffff;
          border-radius: 12px;
          overflow: hidden;
          box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06);
        }
        .header {
          background-color: #09090b;
          padding: 24px;
          text-align: center;
        }
        .header h1 {
          color: #ffffff;
          margin: 0;
          font-size: 24px;
          font-weight: 600;
          letter-spacing: -0.025em;
        }
        .content {
          padding: 32px 24px;
          text-align: center;
        }
        .content h2 {
          font-size: 20px;
          font-weight: 600;
          margin-top: 0;
          margin-bottom: 16px;
        }
        .content p {
          font-size: 16px;
          line-height: 1.5;
          margin-bottom: 24px;
          color: #52525b;
        }
        .button {
          display: inline-block;
          background-color: #09090b;
          color: #ffffff;
          text-decoration: none;
          padding: 14px 28px;
          border-radius: 8px;
          font-size: 16px;
          font-weight: 600;
        }
        .footer {
          text-align: center;
          padding: 24px;
          font-size: 14px;
          color: #a1a1aa;
          background-color: #fafafa;
          border-top: 1px solid #f4f4f5;
        }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Journeo</h1>
        </div>
        <div class="content">
          <h2>Nová žádost o přátelství</h2>
          <p><strong>${escapeHtml(requesterName)}</strong> vám poslal/a žádost o přátelství na Journeo.</p>
          <a href="${friendsUrl}" class="button" style="display:inline-block;background-color:#09090b;color:#ffffff !important;text-decoration:none;padding:14px 28px;border-radius:8px;font-size:16px;font-weight:600;">
            <span style="color:#ffffff;">Zobrazit žádost</span>
          </a>
        </div>
        <div class="footer">
          &copy; ${new Date().getFullYear()} Journeo. Všechna práva vyhrazena.
          ${settingsFooter(appUrl)}
        </div>
      </div>
    </body>
    </html>
  `;

  const mailOptions = {
    from: '"Journeo" <petr@vorlos.eu>',
    to: email,
    subject: subject,
    html: html,
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    console.log('Email odeslán: %s', info.messageId);
    return info;
  } catch (error) {
    console.error('Chyba při odesílání emailu:', error);
    throw error;
  }
};

/**
 * Notifies a user that someone has settled their debt for a shared trip.
 * Content is localized (cs) with an English fallback.
 *
 * @param {string} email - The recipient's (creditor's) email address
 * @param {object} data
 * @param {string} data.payerName   - Name of the person who settled the debt
 * @param {string} data.amountLabel - Pre-formatted amount, e.g. "300 Kč"
 * @param {string} data.tripName    - Name of the trip
 * @param {string} [data.locale]    - 'cs' for Czech, anything else falls back to English
 */
export const sendSettlementEmail = async (email, { payerName, amountLabel, tripName, locale = 'en' }) => {
  const isCs = typeof locale === 'string' && locale.startsWith('cs');
  const appUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
  const budgetUrl = `${appUrl}/dashboard`;

  const subject = isCs ? 'Dluh byl vyrovnán – Journeo' : 'Debt settled – Journeo';
  const heading = isCs ? 'Dluh byl vyrovnán' : 'Debt settled';
  const safePayer = escapeHtml(payerName);
  const safeTrip = escapeHtml(tripName);
  const message = isCs
    ? `Dobrá zpráva! <strong>${safePayer}</strong> vyrovnal/a svůj dluh <strong>${amountLabel}</strong> za výlet <strong>${safeTrip}</strong>.`
    : `Good news! <strong>${safePayer}</strong> has settled their debt of <strong>${amountLabel}</strong> for the trip <strong>${safeTrip}</strong>.`;
  const buttonText = isCs ? 'Zobrazit rozpočet' : 'View budget';

  const html = `
    <!DOCTYPE html>
    <html lang="${isCs ? 'cs' : 'en'}">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>${subject}</title>
      <style>
        body {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
          background-color: #f4f4f5;
          margin: 0;
          padding: 0;
          color: #18181b;
        }
        .container {
          max-width: 500px;
          margin: 40px auto;
          background-color: #ffffff;
          border-radius: 12px;
          overflow: hidden;
          box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06);
        }
        .header {
          background-color: #09090b;
          padding: 24px;
          text-align: center;
        }
        .header h1 {
          color: #ffffff;
          margin: 0;
          font-size: 24px;
          font-weight: 600;
          letter-spacing: -0.025em;
        }
        .content {
          padding: 32px 24px;
          text-align: center;
        }
        .content h2 {
          font-size: 20px;
          font-weight: 600;
          margin-top: 0;
          margin-bottom: 16px;
        }
        .content p {
          font-size: 16px;
          line-height: 1.5;
          margin-bottom: 24px;
          color: #52525b;
        }
        .button {
          display: inline-block;
          background-color: #09090b;
          color: #ffffff;
          text-decoration: none;
          padding: 14px 28px;
          border-radius: 8px;
          font-size: 16px;
          font-weight: 600;
        }
        .footer {
          text-align: center;
          padding: 24px;
          font-size: 14px;
          color: #a1a1aa;
          background-color: #fafafa;
          border-top: 1px solid #f4f4f5;
        }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Journeo</h1>
        </div>
        <div class="content">
          <h2>${heading} 🎉</h2>
          <p>${message}</p>
          <a href="${budgetUrl}" class="button" style="display:inline-block;background-color:#09090b;color:#ffffff !important;text-decoration:none;padding:14px 28px;border-radius:8px;font-size:16px;font-weight:600;">
            <span style="color:#ffffff;">${buttonText}</span>
          </a>
        </div>
        <div class="footer">
          &copy; ${new Date().getFullYear()} Journeo. ${isCs ? 'Všechna práva vyhrazena.' : 'All rights reserved.'}
          ${settingsFooter(appUrl, isCs)}
        </div>
      </div>
    </body>
    </html>
  `;

  const mailOptions = {
    from: '"Journeo" <petr@vorlos.eu>',
    to: email,
    subject: subject,
    html: html,
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    console.log('Settlement email odeslán: %s', info.messageId);
    return info;
  } catch (error) {
    console.error('Chyba při odesílání settlement emailu:', error);
    throw error;
  }
};

export const sendTripTransferredEmail = async (email, { previousOwnerName, tripName, tripId, locale = 'en' }) => {
  const isCs = typeof locale === 'string' && locale.startsWith('cs');
  const appUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
  const tripUrl = `${appUrl}/dashboard/trip/${tripId}`;

  const subject = isCs ? 'Výlet vám byl předán – Journeo' : 'A trip was handed over to you – Journeo';
  const heading = isCs ? 'Nyní jste vlastníkem výletu' : 'You now own this trip';
  const safeOwner = escapeHtml(previousOwnerName);
  const safeTrip = escapeHtml(tripName);
  const message = isCs
    ? `<strong>${safeOwner}</strong> smazal/a svůj účet na Journeo. Výlet <strong>${safeTrip}</strong> vám byl předán, protože jste v něm měli právo úprav. Teď ho vlastníte vy — můžete ho dál sdílet, upravovat i mazat.`
    : `<strong>${safeOwner}</strong> deleted their Journeo account. The trip <strong>${safeTrip}</strong> was handed over to you because you could edit it. You now own it — you can share, edit or delete it.`;
  const buttonText = isCs ? 'Otevřít výlet' : 'Open trip';

  const html = `
    <!DOCTYPE html>
    <html lang="${isCs ? 'cs' : 'en'}">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>${subject}</title>
      <style>
        body {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
          background-color: #f4f4f5;
          margin: 0;
          padding: 0;
          color: #18181b;
        }
        .container {
          max-width: 500px;
          margin: 40px auto;
          background-color: #ffffff;
          border-radius: 12px;
          overflow: hidden;
          box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06);
        }
        .header {
          background-color: #09090b;
          padding: 24px;
          text-align: center;
        }
        .header h1 {
          color: #ffffff;
          margin: 0;
          font-size: 24px;
          font-weight: 600;
          letter-spacing: -0.025em;
        }
        .content {
          padding: 32px 24px;
          text-align: center;
        }
        .content h2 {
          font-size: 20px;
          font-weight: 600;
          margin-top: 0;
          margin-bottom: 16px;
        }
        .content p {
          font-size: 16px;
          line-height: 1.5;
          margin-bottom: 24px;
          color: #52525b;
        }
        .footer {
          text-align: center;
          padding: 24px;
          font-size: 14px;
          color: #a1a1aa;
          background-color: #fafafa;
          border-top: 1px solid #f4f4f5;
        }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Journeo</h1>
        </div>
        <div class="content">
          <h2>${heading}</h2>
          <p>${message}</p>
          <a href="${tripUrl}" class="button" style="display:inline-block;background-color:#09090b;color:#ffffff !important;text-decoration:none;padding:14px 28px;border-radius:8px;font-size:16px;font-weight:600;">
            <span style="color:#ffffff;">${buttonText}</span>
          </a>
        </div>
        <div class="footer">
          &copy; ${new Date().getFullYear()} Journeo. ${isCs ? 'Všechna práva vyhrazena.' : 'All rights reserved.'}
          ${settingsFooter(appUrl, isCs)}
        </div>
      </div>
    </body>
    </html>
  `;

  try {
    const info = await transporter.sendMail({
      from: '"Journeo" <petr@vorlos.eu>',
      to: email,
      subject,
      html,
    });
    console.log('Trip transferred email odeslán: %s', info.messageId);
    return info;
  } catch (error) {
    console.error('Chyba při odesílání trip transferred emailu:', error);
    throw error;
  }
};

// Česká množná čísla: 1 věc, 2–4 věci, 5+ věcí.
const czPlural = (n, one, few, many) => (n === 1 ? one : n >= 2 && n <= 4 ? few : many);

/**
 * Připomínka 3 dny před odjezdem: co ještě zbývá připravit.
 * readiness = { daysTotal, daysPlanned, packingTotal, packingLeft, documents }
 */
export const sendTripReminderEmail = async (email, { firstName, tripName, tripId, daysLeft = 3, readiness, locale = 'cs' }) => {
  const isCs = !String(locale).startsWith('en');
  const appUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
  const tripUrl = `${appUrl}/dashboard/trip/${tripId}?utm_source=email&utm_medium=reminder&utm_campaign=trip_${daysLeft}d`;
  const safeTrip = escapeHtml(tripName);
  const { daysTotal, daysPlanned, packingTotal, packingLeft, documents } = readiness;
  const unplanned = Math.max(0, daysTotal - daysPlanned);

  // Každý řádek: hotovo (✓), nebo co zbývá (•).
  const items = isCs
    ? [
        packingTotal === 0
          ? [false, 'Ještě nemáte seznam na balení']
          : packingLeft > 0
            ? [false, `Zbývá sbalit ${packingLeft} ${czPlural(packingLeft, 'věc', 'věci', 'věcí')}`]
            : [true, 'Máte sbaleno'],
        unplanned > 0
          ? [false, `${unplanned} z ${daysTotal} ${czPlural(daysTotal, 'dne', 'dnů', 'dnů')} ještě nemáte naplánovaných`]
          : [true, 'Program máte na všechny dny'],
        documents === 0
          ? [false, 'Nemáte uložené letenky, ubytování ani odkazy']
          : [true, `${documents} ${czPlural(documents, 'dokument', 'dokumenty', 'dokumentů')} a odkazů máte po ruce`],
      ]
    : [
        packingTotal === 0
          ? [false, 'No packing list yet']
          : packingLeft > 0
            ? [false, `${packingLeft} ${packingLeft === 1 ? 'item' : 'items'} left to pack`]
            : [true, 'All packed'],
        unplanned > 0
          ? [false, `${unplanned} of ${daysTotal} days have no plan yet`]
          : [true, 'Every day has a plan'],
        documents === 0
          ? [false, 'No tickets, bookings or links saved']
          : [true, `${documents} ${documents === 1 ? 'document' : 'documents and links'} at hand`],
      ];
  const allDone = items.every(([done]) => done);

  const subject = isCs ? `Za ${daysLeft} dny: ${tripName} – Journeo` : `${daysLeft} days to go: ${tripName} – Journeo`;
  const greeting = firstName ? (isCs ? 'Dobrý den,' : `Hi ${escapeHtml(firstName)},`) : (isCs ? 'Dobrý den,' : 'Hi,');
  const intro = isCs
    ? `za ${daysLeft} dny vyrážíte na <strong>${safeTrip}</strong>. ${allDone ? 'Všechno máte připravené, užijte si to!' : 'Tohle ještě zbývá:'}`
    : `<strong>${safeTrip}</strong> starts in ${daysLeft} days. ${allDone ? 'You\'re all set, enjoy it!' : 'Here\'s what\'s left:'}`;
  const rows = items
    .map(([done, text]) => `
      <tr>
        <td style="width:28px;padding:6px 0;vertical-align:top;font-size:16px;color:${done ? '#16a34a' : '#155dfc'};">${done ? '✓' : '•'}</td>
        <td style="padding:6px 0;font-size:15px;line-height:1.45;color:${done ? '#71717a' : '#18181b'};">${escapeHtml(text)}</td>
      </tr>`)
    .join('');
  const buttonText = isCs ? 'Otevřít výlet' : 'Open trip';

  const html = `
    <!DOCTYPE html>
    <html lang="${isCs ? 'cs' : 'en'}">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>${escapeHtml(subject)}</title>
    </head>
    <body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;background-color:#f4f4f5;margin:0;padding:0;color:#18181b;">
      <div style="max-width:500px;margin:40px auto;background-color:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 6px -1px rgba(0,0,0,0.1);">
        <div style="background-color:#09090b;padding:24px;text-align:center;">
          <h1 style="color:#ffffff;margin:0;font-size:24px;font-weight:600;letter-spacing:-0.025em;">Journeo</h1>
        </div>
        <div style="padding:32px 24px;">
          <p style="font-size:16px;line-height:1.5;margin:0 0 8px;color:#52525b;">${greeting}</p>
          <p style="font-size:16px;line-height:1.5;margin:0 0 16px;color:#52525b;">${intro}</p>
          <table role="presentation" style="border-collapse:collapse;margin:0 0 24px;">${rows}</table>
          <div style="text-align:center;">
            <a href="${tripUrl}" style="display:inline-block;background-color:#155dfc;color:#ffffff !important;text-decoration:none;padding:14px 28px;border-radius:8px;font-size:16px;font-weight:600;">
              <span style="color:#ffffff;">${buttonText}</span>
            </a>
          </div>
        </div>
        <div style="text-align:center;padding:24px;font-size:14px;color:#a1a1aa;background-color:#fafafa;border-top:1px solid #f4f4f5;">
          &copy; ${new Date().getFullYear()} Journeo. ${isCs ? 'Všechna práva vyhrazena.' : 'All rights reserved.'}
          ${settingsFooter(appUrl, isCs)}
        </div>
      </div>
    </body>
    </html>
  `;

  const info = await transporter.sendMail({
    from: '"Journeo" <petr@vorlos.eu>',
    to: email,
    subject,
    html,
  });
  return info;
};

// ── Změna e-mailu ────────────────────────────────────────────
// Jednoduchá kostra stejného vzhledu jako ostatní e-maily (inline styly,
// ať to vypadá stejně i v klientech, které <style> zahazují).
const simpleEmail = ({ lang, subject, heading, body, code }) => `
    <!DOCTYPE html>
    <html lang="${lang}">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>${subject}</title>
    </head>
    <body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;background-color:#f4f4f5;margin:0;padding:0;color:#18181b;">
      <div style="max-width:500px;margin:40px auto;background-color:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 6px -1px rgba(0,0,0,0.1);">
        <div style="background-color:#09090b;padding:24px;text-align:center;">
          <h1 style="color:#ffffff;margin:0;font-size:24px;font-weight:600;letter-spacing:-0.025em;">Journeo</h1>
        </div>
        <div style="padding:32px 24px;text-align:center;">
          <h2 style="font-size:20px;font-weight:600;margin:0 0 16px;">${heading}</h2>
          ${body}
          ${code ? `<div style="background-color:#f4f4f5;border-radius:8px;padding:20px;margin-bottom:24px;letter-spacing:6px;font-size:36px;font-weight:700;color:#09090b;">${code}</div>` : ''}
        </div>
        <div style="text-align:center;padding:24px;font-size:14px;color:#a1a1aa;background-color:#fafafa;border-top:1px solid #f4f4f5;">
          &copy; ${new Date().getFullYear()} Journeo. ${lang === 'cs' ? 'Všechna práva vyhrazena.' : 'All rights reserved.'}
        </div>
      </div>
    </body>
    </html>
  `;

const paragraph = (text) =>
  `<p style="font-size:16px;line-height:1.5;margin:0 0 24px;color:#52525b;">${text}</p>`;

/**
 * Kód pro potvrzení nové e-mailové adresy. Chodí na NOVOU adresu.
 *
 * @param {string} email - nová adresa
 * @param {string} code - 6místný kód
 * @param {{ minutes: number, locale?: string }} options
 */
export const sendEmailChangeCode = async (email, code, { minutes, locale = 'cs' }) => {
  const isCs = typeof locale === 'string' && locale.startsWith('cs');
  const subject = isCs ? 'Potvrzení nové e-mailové adresy – Journeo' : 'Confirm your new email address – Journeo';
  const html = simpleEmail({
    lang: isCs ? 'cs' : 'en',
    subject,
    heading: isCs ? 'Potvrďte novou adresu' : 'Confirm your new address',
    body: paragraph(isCs
      ? `Někdo (nejspíš vy) chce v Journeo přepnout účet na tuhle adresu. Zadejte kód do aplikace. Platí ${minutes} minut. Pokud jste o změnu nežádali, e-mail ignorujte, nic se nezmění.`
      : `Someone (probably you) wants to switch a Journeo account to this address. Enter the code in the app. It is valid for ${minutes} minutes. If you didn't ask for this, ignore this email and nothing will change.`),
    code,
  });
  try {
    const info = await transporter.sendMail({ from: '"Journeo" <petr@vorlos.eu>', to: email, subject, html });
    console.log('Email change code odeslán: %s', info.messageId);
    return info;
  } catch (error) {
    console.error('Chyba při odesílání kódu pro změnu e-mailu:', error);
    throw error;
  }
};

/**
 * Upozornění na STAROU adresu, že se e-mail účtu změnil. Kdyby změnu
 * neprovedl majitel, ví o ní hned a může se ozvat.
 *
 * @param {string} oldEmail
 * @param {{ newEmail: string, locale?: string }} options
 */
export const sendEmailChangedNotice = async (oldEmail, { newEmail, locale = 'cs' }) => {
  const isCs = typeof locale === 'string' && locale.startsWith('cs');
  const safeNew = escapeHtml(newEmail);
  const subject = isCs ? 'E-mail vašeho účtu byl změněn – Journeo' : 'Your account email was changed – Journeo';
  const html = simpleEmail({
    lang: isCs ? 'cs' : 'en',
    subject,
    heading: isCs ? 'E-mail účtu byl změněn' : 'Your account email was changed',
    body: paragraph(isCs
      ? `Přihlašovací e-mail vašeho účtu Journeo je teď <strong>${safeNew}</strong>. Na tuhle adresu už nebudou chodit kódy ani upozornění. Ostatní zařízení jsme odhlásili.`
      : `Your Journeo sign-in email is now <strong>${safeNew}</strong>. Codes and notifications will no longer be sent to this address. Other devices have been signed out.`)
      + paragraph(isCs
        ? 'Pokud jste to nebyli vy, odpovězte prosím na tento e-mail a účet vám pomůžeme vrátit.'
        : "If this wasn't you, reply to this email and we'll help you get your account back."),
  });
  try {
    const info = await transporter.sendMail({ from: '"Journeo" <petr@vorlos.eu>', to: oldEmail, subject, html });
    console.log('Email changed notice odeslán: %s', info.messageId);
    return info;
  } catch (error) {
    console.error('Chyba při odesílání upozornění na změnu e-mailu:', error);
    throw error;
  }
};
