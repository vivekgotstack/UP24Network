import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { deploymentDirectory, properties, root } from './lib/deployment.mjs';

const layout = await readFile(new URL('../backend/src/main/resources/mail/layout.html', import.meta.url), 'utf8');
const destination = new URL('../.local/newsletter-templates/', import.meta.url);
const deployment = properties(join(deploymentDirectory, 'deployment.env'));
const frontend = properties(join(root, 'frontend/.env.production'));
const siteUrl = new URL(process.env.SITE_URL || frontend.SITE_URL || deployment.SITE_URL || 'https://themorningexpres.com');
if (siteUrl.protocol !== 'https:' || siteUrl.username || siteUrl.password) {
  throw new Error('Set SITE_URL to the public HTTPS website.');
}
const site = siteUrl.origin;
const confirmationToken = '{{ params.DOIurl }}';
const confirmationSubject = 'Confirm your subscription | The Morning Express';
const [action, ...extraArgs] = process.argv.slice(2);
if (extraArgs.length || (action && !['--create-confirmation', '--sync-confirmation'].includes(action))) {
  throw new Error('Use --create-confirmation for a new Brevo template or --sync-confirmation to update the configured template.');
}

function button(href, label) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0">
    <tr><td bgcolor="#082669" style="border-radius:6px;text-align:center;">
      <a href="${href}" style="display:inline-block;border:1px solid #082669;border-radius:6px;color:#ffffff;padding:12px 20px;text-decoration:none;font-weight:bold;">${label}</a>
    </td></tr>
  </table>`;
}

function render(title, preview, body, footer = '') {
  const slots = { title, preview, body, site, footer };
  return layout.replace(/\[\[([a-z]+)]]/g, (_, name) => slots[name]);
}

const confirmation = render(
  'Confirm your newsletter subscription',
  'One click to start receiving selected stories from Lucknow and across Uttar Pradesh.',
  `<p style="margin:0 0 16px;">Confirm your email to receive selected reporting from Lucknow, Uttar Pradesh, and across India.</p>
   <p lang="hi" style="margin:0 0 20px;">न्यूज़लेटर पाने के लिए नीचे दिए बटन से अपनी सदस्यता की पुष्टि करें।</p>
   ${button(confirmationToken, 'Confirm subscription')}
   <p style="margin:24px 0 0;padding-top:16px;border-top:1px solid #d8e1ed;color:#4c5c73;font-size:14px;">If you didn’t request this newsletter, you can ignore this email.</p>`,
);
const campaign = render(
  'The Morning Express newsletter',
  'The latest reporting from Lucknow and across Uttar Pradesh.',
  `<!-- Replace this introduction and add the edition's headlines and links here. -->
   <p style="margin:0 0 16px;">Read the latest reporting from Lucknow, across Uttar Pradesh and beyond.</p>
   ${button(`${site}/latest`, 'Read the latest news')}`,
  '<br><a href="{{ unsubscribe }}" style="color:#294471;text-decoration:underline;">Unsubscribe</a>',
);

await mkdir(destination, { recursive: true });
await Promise.all([
  writeFile(new URL('confirmation.html', destination), confirmation),
  writeFile(new URL('campaign.html', destination), campaign),
]);
console.log('Newsletter templates exported to .local/newsletter-templates/.');

if (action) {
  const environment = properties(join(root, 'backend/.env'));
  const apiKey = (process.env.BREVO_API_KEY ?? environment.BREVO_API_KEY ?? '').trim();
  const templateId = (process.env.NEWSLETTER_DOI_TEMPLATE_ID ?? environment.NEWSLETTER_DOI_TEMPLATE_ID ?? '').trim();
  if (!apiKey) throw new Error('Set BREVO_API_KEY in backend/.env.');

  async function brevo(method, path, body) {
    const response = await fetch(`https://api.brevo.com/v3/smtp/templates${path}`, {
      method,
      headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`Brevo template request failed (HTTP ${response.status}).`);
    return response.status === 204 ? null : response.json();
  }

  const design = { subject: confirmationSubject, htmlContent: confirmation, tag: 'optin', isActive: true };
  if (action === '--create-confirmation') {
    if (templateId && templateId !== '0') throw new Error('NEWSLETTER_DOI_TEMPLATE_ID is already set. Use --sync-confirmation.');
    const sender = (process.env.BREVO_SENDER_EMAIL ?? environment.BREVO_SENDER_EMAIL ?? '').trim();
    if (!sender) throw new Error('Set BREVO_SENDER_EMAIL to a verified Brevo sender in backend/.env.');
    const created = await brevo('POST', '', {
      ...design,
      templateName: 'The Morning Express — Newsletter confirmation',
      sender: { email: sender, name: 'The Morning Express' },
    });
    const id = created?.id;
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Brevo did not return a template ID.');
    console.log(`Set NEWSLETTER_DOI_TEMPLATE_ID=${id} in backend/.env.`);
    await verifyTemplate(id);
  } else {
    if (!/^[1-9][0-9]*$/.test(templateId)) throw new Error('Set NEWSLETTER_DOI_TEMPLATE_ID in backend/.env.');
    const current = await brevo('GET', `/${templateId}`);
    if (current?.doiTemplate !== true && current?.tag !== 'optin'
        && !/\{\{\s*(?:doubleoptin|params\.DOIurl)\s*\}\}/i.test(current?.htmlContent ?? '')) {
      throw new Error('The configured template is not a Brevo double opt-in template. Check NEWSLETTER_DOI_TEMPLATE_ID.');
    }
    await brevo('PUT', `/${templateId}`, design);
    await verifyTemplate(templateId);
  }

  async function verifyTemplate(id) {
    const template = await brevo('GET', `/${id}`);
    if (template?.isActive !== true || template.doiTemplate === false
        || !/\{\{\s*params\.DOIurl\s*\}\}/.test(template.htmlContent ?? '')
        || !template.htmlContent?.includes(`${site}/brand/the-morning-express-hindi.png`)) {
      throw new Error('Brevo did not return an active double opt-in template with the expected logo and confirmation link.');
    }
    console.log(`Brevo confirmation template ${id} is active and branded.`);
  }
}
