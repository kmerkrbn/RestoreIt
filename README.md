# RestoreIt!

## Local development

1. Install dependencies with `pnpm install`.
2. Copy `.env.example` to `.env.local` and fill in the Firebase web app values for online play.
3. Start the app with `pnpm dev`.
4. Build the production app with `pnpm build`.

## Vercel and Firebase

Add these variables to the Vercel project for Production and Preview:

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIRESTORE_DATABASE_ID` (optional; leave unset for the default database)

Copy values from Firebase Console → Project settings → Your apps → Web app. Enable Google sign-in in Firebase Authentication and add the Vercel domain to Authorized domains. Create the Firestore database and publish `firestore.rules`.

After setting the variables, redeploy so Vite embeds the Firebase web config in the client build. These `VITE_` settings are public browser configuration; do not use a Firebase service account private key here. The app still builds without Firebase config, but online sign-in and cloud rooms remain unavailable until it is configured.
