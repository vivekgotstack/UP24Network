import { mkdir, readFile, writeFile } from 'node:fs/promises';

const layout = await readFile(new URL('../backend/src/main/resources/mail/layout.html', import.meta.url), 'utf8');
const destination = new URL('../.local/newsletter-templates/', import.meta.url);
const siteUrl = new URL(process.env.SITE_URL || 'https://themorningexpres.com');
if (siteUrl.protocol !== 'https:' || siteUrl.username || siteUrl.password) {
  throw new Error('Set SITE_URL to the public HTTPS website.');
}
const site = siteUrl.origin;

function button(href, label) {
  return `<a href="${href}" style="display:inline-block;background-color:#082669;color:#ffffff;padding:11px 18px;border-radius:6px;text-decoration:none;font-weight:bold;">${label}</a>`;
}

function render(title, preview, body, footer = '') {
  const slots = { title, preview, body, site, footer };
  return layout.replace(/\[\[([a-z]+)]]/g, (_, name) => slots[name]);
}

const confirmation = render(
  'Confirm your newsletter subscription',
  'Confirm your email address to receive The Morning Express newsletter.',
  `<p style="margin:0 0 16px;">Confirm your email address to start receiving The Morning Express newsletter.</p>
   ${button('{{ doubleoptin }}', 'Confirm subscription')}
   <p style="margin:20px 0 0;color:#42526a;font-size:14px;">If you did not sign up, you can ignore this email.</p>`,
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
