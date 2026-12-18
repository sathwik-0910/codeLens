# Launch CodeLens

The editor and free Java runner work immediately. To switch on the other features you need a Google account, a Firebase project and a verified Cashfree merchant account. A Firebase project is the workspace that holds sign-ins and the private database.

## 1. Get the website address

Import **sathwik-0910/codeLens** at [Vercel](https://vercel.com/new) and choose **Deploy**. Use the repository root and the existing build settings. Copy the stable production domain. No compiler server is needed. You can test checkout privately on the stable domain using sandbox mode.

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

Never paste private keys into chat, source files, or variables starting with VITE_. The browser receives public Firebase settings and an order-specific Cashfree checkout session. Both Cashfree credentials stay on the server.

## 3. Make yourself the owner

Sign in to CodeLens with your own Google account. In Firebase Console → Authentication → Users, find your email and copy your **User UID**. Set `OWNER_FIREBASE_UID` on Vercel to that value and redeploy. Open your account → **View registered users**. Until the UID is set, nobody has owner access.

View registered email addresses, sign-in providers and last sign-in times in [Firebase Authentication → Users](https://console.firebase.google.com/project/codelens-90b57/authentication/users). These timestamps do not indicate live presence.

The number on the site counts unique Google accounts registered through CodeLens, including the owner. It excludes anonymous visitors. On small screens the count is in the account and plan dialogs. Only the owner can view names, emails, first registration, last sign-in and current plan details for other users through the app. The server never needs a Google password. The database also stores order references, payment IDs and subscription dates. Review the site's privacy notice, support contact, cancellation and refund policies before accepting real payments.

## 4. Test Cashfree without charging anyone

In the [Cashfree dashboard](https://merchant.cashfree.com/merchants/landing), open **Payment Gateway → Try Test Environment** or **Switch to Test**. Confirm the test banner. Under **Developers → API Keys**, get the test **App ID** and **Secret Key** for Payment Gateway. [Cashfree credentials guide](https://www.cashfree.com/docs/api-reference/authentication).

In Vercel, select **code-lens → Settings → Environment Variables**. Use the Production scope for the stable site. The payment mode below keeps Cashfree in its sandbox even on this deployment. Keep all existing Firebase variables.

| Variable | Test value |
| --- | --- |
| CASHFREE_MODE | `sandbox` |
| CASHFREE_APP_ID | Cashfree Payment Gateway test App ID |
| CASHFREE_SECRET_KEY | Matching test Secret Key, marked sensitive |
| CASHFREE_TEST_UID | Your Firebase User UID. Optional if OWNER_FIREBASE_UID is already your UID. |

Redeploy the current main branch. Sign in with the chosen Google account and click **Test plans**. The test button uses a simulated phone number. Other users cannot create test orders. Sandbox orders never update paid access.

Under **Developers → Webhooks** in the Cashfree test environment, add the public endpoint below. Choose version **2025-01-01** and enable successful payments, refund status, auto-refunds and dispute creation as available. Use the same domain as the checkout. The handler uses the Cashfree Secret Key to validate the raw webhook body and timestamp. No separate webhook secret is needed. [Webhook guide](https://www.cashfree.com/docs/payments/online/webhooks/overview).

```text
https://code-lens-vert-alpha.vercel.app/api/lens?action=webhook
```

Simulate success for Pro (₹9 for 2 months) and Max (₹49 for 12 months). Check **Test payment verified** in CodeLens and a successful webhook delivery in Cashfree. Try closing checkout without paying too. No test should create a real plan. Keep the test keys private.

## 5. Before accepting real payments

1. Finish merchant verification and any video KYC requested in the dashboard. Publish accurate Contact Us, Terms and Conditions, Refunds and Cancellations pages, service descriptions and INR prices. Review the privacy notice and support address. Obtain [domain approval](https://www.cashfree.com/docs/payments/online/go-live/whitelist) for your HTTPS website under Developers → Whitelisting. Some subdomains may require review.
2. After activation, switch Cashfree to Production. Configure the same webhook in that environment. Replace the two Vercel keys with matching live Payment Gateway keys, set CASHFREE_MODE to `production` and redeploy together. Only Vercel Production accepts this mode. Recheck the webhook and delivery logs after redeploying.
3. Check checkout from a regular Google account. The owner already has debugger access. The mobile number goes to Cashfree for the order and is not saved in the CodeLens database. Cashfree shows supported UPI options depending on device and merchant settings. Settlement goes to the verified bank account.

The server verifies the order, amount, INR currency and captured UPI payment directly with Cashfree. A signed notification can activate a plan after the browser closes. Repeated deliveries grant a term only once. Use **Refresh payment status** before paying again. Successful refund and dispute creation notifications revoke the matching purchase. Review disputed transactions and missed notifications in the merchant dashboard.

A term starts at server confirmation. Expiry uses calendar months in India with the last valid day for shorter months. There is no auto-renewal. The server checks access before providing the recorder for each new trace. Java execution stays in the browser, so previously delivered recordings or files cannot be remotely erased.
