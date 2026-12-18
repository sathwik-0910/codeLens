# Launch CodeLens

The editor and free Java runner work immediately. To switch on the other features you need a Google account, a Firebase project and a verified Razorpay merchant account. A Firebase project is the workspace that holds sign-ins and the private database.

## 1. Get the website address

Import **sathwik-0910/codeLens** at [Vercel](https://vercel.com/new) and choose **Deploy**. Use the repository root and the existing build settings. Copy the stable production domain. No compiler server is needed. For initial testing, use a separate Vercel preview with its own Firebase project and Razorpay test credentials.

## 2. Connect Google sign-in

1. Open [Firebase Console](https://console.firebase.google.com/). Create a **new** project for CodeLens. Analytics is optional.
2. Register a Web app using the **</>** icon. The web configuration shows the app ID and API key. You can find them again in Project settings under General.
3. Under Authentication, enable [Google as a sign-in provider](https://firebase.google.com/docs/auth/web/google-signin) and choose your support email. In Authentication settings, add your Vercel hostname under Authorized domains. Add localhost separately if developing locally.
4. Under Firestore Database, create the default database in production mode. In Rules, paste the contents of [firestore.rules](firestore.rules) and publish. This file denies direct client reads and writes for the entire database. Use it only for the dedicated CodeLens project. The authenticated server uses the Admin SDK.
5. In Project settings, open Service accounts and [generate a private key](https://firebase.google.com/docs/admin/setup). Store the file securely outside this repository.

Open the CodeLens project on Vercel. Under Settings → [Environment Variables](https://vercel.com/docs/environment-variables), add these values. Use the appropriate environment for each deployment. Redeploy after changes.

| Variable | Value |
| --- | --- |
| FIREBASE_WEB_API_KEY | Web configuration `apiKey` |
| FIREBASE_WEB_APP_ID | Web configuration `appId` |
| FIREBASE_SERVICE_ACCOUNT_JSON | Entire contents of the downloaded service account JSON, including the braces. Mark sensitive. |

Never paste private keys into chat, source files, or variables starting with VITE_. Only the public Firebase web settings and the checkout key ID are sent to the browser.

## 3. Make yourself the owner

Sign in to CodeLens with your own Google account. In Firebase Console → Authentication → Users, find your email and copy your **User UID**. Set `OWNER_FIREBASE_UID` on Vercel to that value and redeploy. Open your account → **View registered users**. Until the UID is set, nobody has owner access.

View registered email addresses, sign-in providers and last sign-in times in [Firebase Authentication → Users](https://console.firebase.google.com/project/codelens-90b57/authentication/users). These timestamps do not indicate live presence.

The number on the site counts unique Google accounts registered through CodeLens, including the owner. It excludes anonymous visitors. On small screens the count is in the account and plan dialogs. Only the owner can view names, emails, first registration, last sign-in and current plan details for other users through the app. The server never needs a Google password. The database also stores order references, payment IDs and subscription dates. Review the site's privacy notice, support contact, cancellation and refund policies before accepting real payments.

## 4. Connect UPI checkout

1. Activate your merchant account at [Razorpay](https://dashboard.razorpay.com/). Complete verification, register your settlement bank account, enable UPI and configure automatic capture. No personal UPI ID goes into the website. [Settlement goes to your registered bank account](https://razorpay.com/pricing/). Fees may apply. Customers see the merchant details provided by the payment service.
2. Generate [API keys](https://razorpay.com/docs/payments/dashboard/account-settings/api-keys/). Use test mode in preview and live mode in production. Use different Firebase databases for these environments so test purchases cannot grant production access.
3. Configure a [webhook](https://razorpay.com/docs/payments/dashboard/account-settings/webhooks/) pointing to `https://YOUR-DOMAIN/api/lens?action=webhook`. Replace YOUR-DOMAIN with the actual hostname. It must be reachable by Razorpay without a Vercel sign-in page. Use a long, randomly generated webhook secret distinct from the API secret. Select `payment.captured`, `order.paid`, `refund.processed` and `payment.dispute.created`.
4. Add the following environment variables on Vercel and redeploy.

| Variable | Value |
| --- | --- |
| RAZORPAY_KEY_ID | Live key ID on Production, test key ID on Preview or local |
| RAZORPAY_KEY_SECRET | Matching API secret, marked sensitive |
| RAZORPAY_WEBHOOK_SECRET | Webhook secret from step 3, marked sensitive |

## 5. Verify before launch

Use a regular, non-owner Google account on the test site. Run a Java snippet for free and select Debug. Check both prices, cancel once and verify that no subscription starts. Complete a test payment and confirm the expiry under My account. Test the webhook delivery and check for a 200 response in the dashboard. Test a refund. For local development use untracked `.env.local` with test credentials and restart Vite. Keep development servers private.

[Standard Checkout](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/) shows a gateway-generated [QR on desktop and supported UPI apps on mobile](https://razorpay.com/docs/payments/payment-methods/upi/upi-intent/). App choices vary by browser and device. Check the live merchant name, QR and available apps on your own devices before launch. Razorpay test checkout may simulate the flow.

CodeLens validates the signed result or [signed webhook](https://razorpay.com/docs/webhooks/validate-test/) and fetches the payment from Razorpay. Access requires a captured UPI payment in INR for the exact price and order. Retried confirmations grant the term once. If a page closes, the webhook can activate access. Use **Refresh payment status** before attempting a second payment. Review unresolved orders in the merchant dashboard. Refunds, including partial refunds, and opened disputes revoke the corresponding term. Disputes resolved in your favor require manual review.

A term starts at server confirmation. Expiry uses calendar months in India with the last valid day for shorter months. There is no auto-renewal. The server checks access before providing the recorder for each new trace. Java execution stays in the browser, so previously delivered recordings or files cannot be remotely erased.
