# TheMorningExpress

TheMorningExpress is a Hindi and English news portal with a private newsroom. Spring Boot and Spring Modulith power the API, Next.js serves the site, and PostgreSQL stores articles and accounts. Docker Compose runs the application, PostgreSQL, Redis, RabbitMQ, and Caddy.

## Run locally

Install JDK 21+, Maven, Node.js 24 with npm, and PostgreSQL. On Windows, run from the repository root.

```powershell
npm --prefix frontend ci
.\scripts\Start-Preview.ps1
```

Open [the local site](http://127.0.0.1:3000). Spring Boot listens on port 8080. Preview uses sample articles and an isolated database schema on port 55432. Read the sample logins in `backend/.local/preview-login.txt` and the local sign-in code in `backend/.local/preview-mailbox/latest-message.txt`. Use `./scripts/Backend.ps1 Restart -Profile default` to switch back to editorial data.

Use `.\scripts\Start-OptimizedPreview.ps1` for a production-mode local preview. It runs outside the Next.js build directory so you can rebuild while the preview is open. Use `.\scripts\Stop-Preview.ps1` to stop the frontend and Spring Boot.

## Private configuration

Put production secrets in **`backend/.env`** using unquoted `KEY=value` lines. On a fresh checkout, the preview launcher creates this file. To add any missing service fields to an existing file, run `./scripts/Initialize-ServiceEnvironment.ps1` and `./scripts/Initialize-MediaEnvironment.ps1`.

| Backend keys | Value |
| --- | --- |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Owner sign-in email and a unique production password of 16–64 characters and at most 72 UTF-8 bytes |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` | Brevo key and verified sender for sign-in codes and recovery |
| `UP24_MEDIA_STORAGE` | `local` stores uploads on the VPS. `s3` uses the configured object storage |
| `UP24_S3_BUCKET`, `AWS_REGION` | Private bucket and Region when using `s3` |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Scoped IAM credentials for the VPS. Add `AWS_SESSION_TOKEN` only for temporary credentials |
| `UP24_MEDIA_CDN_URL` | CloudFront HTTPS origin with no path |
| `UP24_MEDIA_CLOUDFRONT_DISTRIBUTION_ID` | CloudFront distribution ID for the media CDN. Required to finish S3 public-media deletions |
| `ASTROLOGICS_API_KEY` | Optional key for daily Rashifal |
| `CPCB_API_KEY` | Optional data.gov.in key for CPCB monitoring station readings |
| `NEWSLETTER_LIST_ID`, `NEWSLETTER_DOI_TEMPLATE_ID` | Optional Brevo double opt-in list and template IDs |
| `YOUTUBE_API_KEY` | Optional YouTube Data API key. The feed also supports RSS |

### Article media removal

Moving a report to Trash keeps its images and videos. Permanent deletion queues
media without any remaining article, revision, or pending-review references.
If an identical photograph was just uploaded again, cleanup gives the editor up
to one hour to attach it. The background cleanup also rechecks shared assets if
their remaining references are later removed.

Uploads made directly in **Media library** are kept for reuse. Use **Keep in
library** to protect a specific existing asset from automatic cleanup, including
one used outside the newsroom. Older uploads with no surviving article history
remain in the library because their original purpose cannot be inferred. Review
those assets in **Media library**, then use **Delete unused image** or **Remove
unused video** for each confirmed orphan. Both actions check for current uses.

For S3, set `UP24_MEDIA_CLOUDFRONT_DISTRIBUTION_ID` in `backend/.env` to the
distribution serving `UP24_MEDIA_CDN_URL`. Grant the backend's existing AWS
identity `s3:DeleteObject` on the configured image, published-video, and
private-video prefixes. Add this IAM statement for the media distribution.

```json
{
  "Effect": "Allow",
  "Action": "cloudfront:CreateInvalidation",
  "Resource": "arn:aws:cloudfront::<aws-account-id>:distribution/<distribution-id>"
}
```

Use the distribution's AWS account ID and distribution ID in the ARN. Public
image and playback object deletions submit CloudFront invalidations. Private
video originals are removed from S3 without an invalidation. CloudFront applies
accepted requests asynchronously. Failed cleanup remains queued for retry.
Uploading the same photograph again restores a missing S3 object under its
existing media address. A healthy copy keeps its existing storage tags.
S3 versioning preserves noncurrent copies after deletion. Their retention is
controlled by the bucket's version lifecycle policy.
[CloudFront IAM actions](https://docs.aws.amazon.com/service-authorization/latest/reference/list_cloudfront.html)
and [S3 delete behavior](https://docs.aws.amazon.com/AmazonS3/latest/API/API_DeleteObject.html).

### Newsletter

Create a subscriber list in Brevo and set its ID as `NEWSLETTER_LIST_ID` in `backend/.env`.
Set `BREVO_API_KEY` and `BREVO_SENDER_EMAIL` to the API key and verified sender.
Run `node scripts/export-newsletter-templates.mjs --create-confirmation` once and save
the returned `NEWSLETTER_DOI_TEMPLATE_ID` in `backend/.env`. If you already have a dedicated
double opt-in template, set its ID and run `node scripts/export-newsletter-templates.mjs --sync-confirmation`.
Both commands verify the active template and do not send mail.

Rerun deployment preparation and redeploy so the backend reads the list and template IDs.
The default Brevo confirmation return is `/newsletter?confirmed=1` on the public site.
To create a campaign, start from `.local/newsletter-templates/campaign.html`, add the edition’s
headlines and links, and retain the Brevo unsubscribe link. The script can export the HTML
without contacting Brevo if you omit the command flag.

The local preview mailbox includes branded HTML alongside the text copies of sign-in and recovery codes.

**`frontend/.env.production`** holds public configuration. Deployment preparation defaults to `SITE_INDEXABLE=true` for `https://themorningexpres.com` and `false` for new preview origins. Set `SITE_INDEXABLE` explicitly to override that default. After changing it, rerun deployment preparation and deploy. Verify that the live `/robots.txt` allows crawling and lists `/sitemap-index.xml`. Compose sets `NEWS_API_URL`, and deployment uses the backend CloudFront origin when `MEDIA_CDN_URL` is empty. Set `ANDROID_SHA256_CERT_FINGERPRINTS` when configuring Android App Links. To show official social links, set the relevant `YOUTUBE_CHANNEL_URL`, `FACEBOOK_PAGE_URL`, `INSTAGRAM_PROFILE_URL`, or `X_PROFILE_URL`. For local overrides use `frontend/.env.local`.

The WhatsApp follow link defaults to The Morning Express’s official Channel.
Set `WHATSAPP_CHANNEL_URL` in the Next.js frontend environment to use another WhatsApp Channel link.
An empty value hides the link.

The env files, credentials, signing keys, and generated `.local` files are ignored by Git. Spring's `application.properties` contains shared defaults.

The homepage uses SportScore's free editorial cricket widget. It updates automatically and requires no account or API key. Admin → Site settings controls visibility, and readers can allow it through Cookie settings.

### CPCB air quality

Set `CPCB_API_KEY` in `backend/.env`, prepare and deploy, then enable **CPCB air quality**
under **Admin → Automations**. Select **Run now** for the first refresh. The homepage card
has its own toggle under **Admin → Site settings → Front-page sections**, alongside live cricket
scores and Daily Rashifal. Choose up to two cities in display order, or leave both slots empty
to use available readings automatically. Each scheduled run
paginates the data.gov.in resource and matches observations to the configured cities and states.
PostgreSQL holds the station snapshots and the deployment’s Redis cache serves repeat reads.
The site labels observations as previous readings after three hours and hides them after 24 hours.

The feed’s pollutant averages lack verified units, averaging windows, and completeness data. The
site displays them as source-reported values and leaves National AQI unavailable. CPCB’s National
AQI method requires validated pollutant sub-indices, including PM₂.₅ or PM₁₀. [CPCB methodology](https://www.cpcb.nic.in/displaypdf.php?id=bmF0aW9uYWwtYWlyLXF1YWxpdHktaW5kZXgvSG93X0FRSV9DYWxjdWxhdGVkLnBkZg%3D%3D)

### Homepage YouTube feed

Enable **YouTube channel feed** in **Admin → Automations**, then use **Refresh feed** to load
the first set of uploads. **Customize homepage videos** controls the card count, priority,
display titles and hidden uploads. Redis keeps the feed for up to six hours after a successful
refresh. PostgreSQL stores the editorial settings. YouTube continues to host the videos.

Publish a video as an article to include it in **Latest** and the editorial video archive.
Existing auto-imported URLs continue to resolve, and reports editors took control of remain
in editorial listings.

## Deploy to the VPS

1. Point `themorningexpres.com` at the VPS, open ports 80 and 443, and install Docker Engine with Compose 2.24+ and Node.js 24. Allow at least 8 GB RAM for builds, video encoding, and the running services.
2. Fill `backend/.env` with the production admin credentials and verified Brevo sender details. If starting with VPS storage, use `UP24_MEDIA_STORAGE=local`. For your configured S3 setup, supply the keys above and use `https://themorningexpres.com` as the upload origin.
3. Run from the VPS repository root.

   ```sh
   node scripts/prepare-deployment.mjs
   node scripts/deploy.mjs
   ```

   Prepare generates and preserves the private deployment files and uses `keytool` on first setup. If you already prepared the files on your computer, copy `.local/deployment` privately into the VPS checkout, run `chmod 700 .local/deployment`, and run only `node scripts/deploy.mjs`. Deploy runs the preflight, builds the images, and verifies the HTTPS site after startup.
4. Verify one administrator OTP and publish a report. Test one upload and playback with your chosen storage. Enable indexing and submit `/sitemap-index.xml` once the site is live.

Configure your HTTPS reverse proxy to forward the public domain to the frontend on port 3000. The backend, database, cache, and broker use private Compose networks. To apply credential or environment changes, rerun preparation and deploy so the updated configuration is remounted.

The GitHub Actions production-stack check builds and starts the Linux containers with disposable configuration. Review its result before deploying. The new archive starts with stories published in the new newsroom. Keep the existing WordPress installation and a restorable backup available for rollback when switching DNS.

## Backup and recovery

Before an upgrade, run `node scripts/backup-deployment.mjs` and copy the complete recovery directory off the VPS. It contains the database, local media, and matching secrets. Protect S3 objects with a separate recovery policy. Verify a recovery point with `node scripts/restore-deployment.mjs --from=/absolute/recovery/path --verify-only`. Restoring over an existing deployment requires `--replace-existing`.

For service health, run `docker compose --env-file .local/deployment/deployment.env ps`. For backend logs, use the same command prefix with `logs --tail=100 backend`.

## Android

After deploying the site, run `node scripts/build-android.mjs --setup` to build the Play Store bundle and release APK. Back up `.local/android-upload` privately and increment `--version-code` for each upload. When using Play App Signing, configure the distribution certificate fingerprint from Play Console so `/.well-known/assetlinks.json` matches the installed app.

## Newsroom

Admins can publish directly. Trusted editors can publish after completing verification and media-rights checks. Reporters submit work to daily editorial review. A future **Become a reporter** application could let vetted outside contributors submit previews for publication and a manually approved bounty.
