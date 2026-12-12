import admin from 'firebase-admin';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

dotenv.config();

/**
 * Firebase Admin is only used for phone verification. Initialise it from either
 * a service-account JSON file (FIREBASE_SERVICE_ACCOUNT_PATH, relative to the
 * backend folder or absolute) or the FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL /
 * FIREBASE_PRIVATE_KEY variables. If neither is configured, the rest of the API
 * keeps working and phone verification reports that it is unavailable.
 */
function loadCredential(): admin.credential.Credential | null {
  const filePath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
  if (filePath) {
    const resolved = path.resolve(process.cwd(), filePath);
    if (!fs.existsSync(resolved)) {
      console.warn(`⚠️  Firebase service account not found at ${resolved} — phone verification disabled.`);
      return null;
    }
    const serviceAccount = JSON.parse(fs.readFileSync(resolved, 'utf8'));
    return admin.credential.cert(serviceAccount);
  }

  const { FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY } = process.env;
  if (FIREBASE_PROJECT_ID && FIREBASE_CLIENT_EMAIL && FIREBASE_PRIVATE_KEY) {
    return admin.credential.cert({
      projectId: FIREBASE_PROJECT_ID,
      clientEmail: FIREBASE_CLIENT_EMAIL,
      privateKey: FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
    });
  }

  console.warn('⚠️  Firebase Admin not configured — phone verification disabled.');
  return null;
}

if (!admin.apps.length) {
  try {
    const credential = loadCredential();
    if (credential) {
      admin.initializeApp({ credential });
      console.log('Firebase Admin initialized successfully.');
    }
  } catch (error) {
    console.error('Firebase Admin initialization error:', (error as Error).message);
  }
}

export default admin;
