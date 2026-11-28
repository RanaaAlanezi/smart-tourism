// Adds the landmarks Qwen wrote up (scripts/propose-new-landmarks.mjs) to
// Firestore. Only "ok" records are added, and only ones whose id isn't
// already taken — it never overwrites or deletes a landmark. Their photos
// are set afterwards with scripts/apply-landmark-images.mjs.
//
//   node --env-file=.env.local scripts/apply-new-landmarks.mjs scripts/data/new-landmarks.json [--dry-run]
//   add --min-worth=4 to add only the ones Qwen rated as more worthwhile
//   add --undo to delete the landmarks this file added (and nothing else)
import fs from "node:fs";
import { initializeApp } from "firebase/app";
import { getAuth, signInAnonymously } from "firebase/auth";
import { getFirestore, doc, getDoc, setDoc, deleteDoc } from "firebase/firestore";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
const dryRun = args.includes("--dry-run");
const undo = args.includes("--undo");
const minWorth = Number(args.find((a) => a.startsWith("--min-worth="))?.split("=")[1] || 0);
if (!file) {
  console.error("Usage: node --env-file=.env.local scripts/apply-new-landmarks.mjs <new-landmarks.json> [--dry-run] [--min-worth=N] [--undo]");
  process.exit(1);
}

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

async function main() {
  const records = JSON.parse(fs.readFileSync(file, "utf8"))
    .filter((r) => r.status === "ok" && r.record && r.record.worth >= minWorth)
    .map((r) => r.record);
  const app = initializeApp(firebaseConfig);
  const db = getFirestore(app);
  // Firestore rules reject writes to landmarks from a signed-out client.
  if (!dryRun) await signInAnonymously(getAuth(app));

  let done = 0;
  for (const record of records) {
    const ref = doc(db, "landmarks", record.id);
    const existing = await getDoc(ref);
    if (undo) {
      // Only a landmark this script added: same id and the same source.
      if (existing.exists() && existing.data().source?.wikidata === record.source.wikidata) {
        if (!dryRun) await deleteDoc(ref);
        console.log(`removed ${record.id}`);
        done++;
      }
      continue;
    }
    if (existing.exists()) {
      console.log(`skip    ${record.id} (id already taken)`);
      continue;
    }
    const { id, worth, ...fields } = record;
    if (!dryRun) {
      await setDoc(ref, {
        ...fields,
        image: null,
        // Written by Qwen from Wikipedia, not yet checked by a person.
        verified: false,
        featured: false,
      });
    }
    console.log(`${dryRun ? "would add" : "added  "} ${id}  ${record.name} (${record.city}, worth ${worth})`);
    done++;
  }
  console.log(`\n${dryRun ? "dry run, nothing written — " : ""}${done} landmark(s) ${undo ? "removed" : "added"}`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
