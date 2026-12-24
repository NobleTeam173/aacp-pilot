// Builds the `env` object that worker.js expects from Cloudflare bindings.
// On AWS every binding becomes a plain process.env variable.
import { DB } from './db-shim.js';
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';

// Career Navigator email via Amazon SES in Canada (Central). Credentials come from the
// ECS task role (aacp-api-task-role, ses:SendEmail on the domain identity only).
let sesClient = null;
async function sendEmailCanada({ from, to, subject, text, html, replyTo }) {
  sesClient ||= new SESv2Client({ region: 'ca-central-1' });
  const body = {};
  if (text) body.Text = { Data: text, Charset: 'UTF-8' };
  if (html) body.Html = { Data: html, Charset: 'UTF-8' };
  const r = await sesClient.send(new SendEmailCommand({
    FromEmailAddress: from,
    Destination: { ToAddresses: Array.isArray(to) ? to : [to] },
    ...(replyTo ? { ReplyToAddresses: [replyTo] } : {}),
    Content: { Simple: { Subject: { Data: subject, Charset: 'UTF-8' }, Body: body } },
  }));
  return r.MessageId;
}

export function buildEnv() {
  return {
    DB,
    // Static files are served by CloudFront on AWS — requests for assets
    // never reach this server. Return 404 for any fallthrough.
    ASSETS: {
      fetch: () => new Response('Not Found', { status: 404 }),
    },
    ANTHROPIC_API_KEY:            process.env.ANTHROPIC_API_KEY,
    RESEND_API_KEY:               process.env.RESEND_API_KEY,
    // Set SES_CANADA=off to send everything through Resend again.
    SEND_EMAIL_CANADA:            process.env.SES_CANADA === 'off' ? null : sendEmailCanada,
    EMAIL_CANADA_ONLY:            process.env.EMAIL_CANADA_ONLY,
    // Career Navigator email summaries: stay OFF until the privacy policy update is approved.
    NAVIGATOR_NOTIFY_EMAIL:       process.env.NAVIGATOR_NOTIFY_EMAIL === 'on' ? 'on' : 'off',
    AACP_ADMIN_EMAIL:             process.env.AACP_ADMIN_EMAIL,
    AACP_SUPER_ADMIN_EMAIL:       process.env.AACP_SUPER_ADMIN_EMAIL,
    AACP_SUPER_ADMIN_PASSWORD:    process.env.AACP_SUPER_ADMIN_PASSWORD,
    AACP_ACCESS_TOKEN_SECRET:     process.env.AACP_ACCESS_TOKEN_SECRET,
    AACP_REFRESH_TOKEN_SECRET:    process.env.AACP_REFRESH_TOKEN_SECRET,
    AACP_AUTH_TEST_MODE:          process.env.AACP_AUTH_TEST_MODE,
    AACP_PUBLIC_ORIGIN:           process.env.AACP_PUBLIC_ORIGIN,
    // Career Navigator consent records are stored only here (AWS ca-central-1 RDS).
    // The Cloudflare Worker reaches /auth/navigator-consent/* with this shared key.
    CONSENT_STORE_ROLE:           'store',
    CONSENT_STORE_KEY:            process.env.CONSENT_STORE_KEY,
    // Career Navigator payments (served from AWS Canada); unset until Stripe goes live.
    STRIPE_SECRET_KEY:                process.env.STRIPE_SECRET_KEY,
    STRIPE_NAVIGATOR_PRICE_STUDENT:   process.env.STRIPE_NAVIGATOR_PRICE_STUDENT,
    STRIPE_NAVIGATOR_PRICE_STUDENT_MONTHLY: process.env.STRIPE_NAVIGATOR_PRICE_STUDENT_MONTHLY,
    STRIPE_NAVIGATOR_PRICE_INVITED:   process.env.STRIPE_NAVIGATOR_PRICE_INVITED,
    STRIPE_NAVIGATOR_PRICE_ADVISOR:   process.env.STRIPE_NAVIGATOR_PRICE_ADVISOR,
    STRIPE_NAVIGATOR_WEBHOOK_SECRET:  process.env.STRIPE_NAVIGATOR_WEBHOOK_SECRET,
    // Publishable key (pk_test_… / pk_live_…) is served to the page, so test → live is a config change only.
    STRIPE_PUBLISHABLE_KEY:           process.env.STRIPE_PUBLISHABLE_KEY,
    // While test keys are in use, only these Career Navigator accounts (comma-separated emails) may open checkout.
    STRIPE_TEST_ALLOWED_EMAILS:       process.env.STRIPE_TEST_ALLOWED_EMAILS,
  };
}
