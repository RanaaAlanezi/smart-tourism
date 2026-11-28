// Applies reviewed Wikimedia Commons photos (from
// scripts/propose-landmark-images.mjs) to Firestore.
//
//   node --env-file=.env.local scripts/apply-landmark-images.mjs scripts/data/landmark-images.json [--dry-run]
//   add --files-only to only download the photos, without touching Firestore
//   add --undo to put back each landmark's previous image (the report's "oldImage")
//
// The live site reads the same Firestore, so the order matters: download
// with --files-only, deploy those files, and only then run it without the
// flag — pointing landmarks at files the live site doesn't have yet would
// blank their photos there until the next deploy.
//
// Only rows with "use": true are applied. Each photo is downloaded into
// public/landmarks/commons/ and served from the app itself rather than
// linked: Wikimedia throttles servers fetching its images, and a page
// shouldn't lose its photo in the middle of a demo because of it.
// Safety: only writes the `image` and `imageCredit` fields of landmarks that
// already exist (never creates one), and never deletes the previous files.
import fs from "node:fs";
import path from "node:path";
import { initializeApp } from "firebase/app";
import { getAuth, signInAnonymously } from "firebase/auth";
import { getFirestore, doc, getDoc, updateDoc, deleteField } from "firebase/firestore";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
const dryRun = args.includes("--dry-run");
const undo = args.includes("--undo");
const filesOnly = args.includes("--files-only");
if (!file) {
  console.error("Usage: node --env-file=.env.local scripts/apply-landmark-images.mjs <report.json> [--dry-run] [--files-only] [--undo]");
  process.exit(1);
}

const UA = "SmartTourismApp/1.0 (student project; https://github.com/RanaaAlanezi)";
const DIR = "public/landmarks/commons";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

// A --files-only run always downloads afresh (Qwen may have picked another
// photo since); the Firestore run reuses the file it downloaded, which is
// the one that was deployed.
async function download(url, id, fresh = false) {
  const existing = fs.readdirSync(DIR).find((f) => path.parse(f).name === id);
  if (existing && !fresh) return `/landmarks/commons/${existing}`;
  if (existing) fs.rmSync(path.join(DIR, existing));
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (res.ok) {
      const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[res.headers.get("content-type")] || "jpg";
      const target = path.join(DIR, `${id}.${ext}`);
      fs.writeFileSync(target, Buffer.from(await res.arrayBuffer()));
      return `/landmarks/commons/${id}.${ext}`;
    }
    await sleep(3000 * (attempt + 1));
  }
  throw new Error(`download failed: ${url}`);
}

async function main() {
  const rows = JSON.parse(fs.readFileSync(file, "utf8")).filter((r) => r.use && r.url);
  const app = initializeApp(firebaseConfig);
  const db = getFirestore(app);
  // Firestore rules reject writes to landmarks from a signed-out client;
  // an anonymous session (what the site itself uses) is enough.
  if (!filesOnly && !dryRun) await signInAnonymously(getAuth(app));
  fs.mkdirSync(DIR, { recursive: true });
  let done = 0;

  for (const row of rows) {
    if (filesOnly) {
      if (!dryRun) await download(row.url, row.id, true);
      console.log(`file   ${row.id} <- ${row.file}`);
      done++;
      await sleep(1000);
      continue;
    }
    const ref = doc(db, "landmarks", row.id);
    if (!(await getDoc(ref)).exists()) {
      console.log(`skip   ${row.id} (no such landmark)`);
      continue;
    }
    if (undo) {
      if (!dryRun) await updateDoc(ref, { image: row.oldImage, imageCredit: deleteField() });
      console.log(`undo   ${row.id} -> ${row.oldImage}`);
      done++;
      continue;
    }
    if (dryRun) {
      console.log(`would  ${row.id} <- ${row.file}`);
      continue;
    }
    const image = await download(row.url, row.id);
    await updateDoc(ref, {
      image,
      imageCredit: {
        source: "Wikimedia Commons",
        author: row.author,
        license: row.license,
        licenseUrl: row.licenseUrl,
        sourceUrl: row.sourceUrl,
      },
    });
    console.log(`set    ${row.id} <- ${row.file}`);
    done++;
    // Be gentle with Wikimedia's servers.
    await sleep(1000);
  }
  console.log(`\n${dryRun ? "dry run, nothing written" : `${done} ${filesOnly ? "photo(s) downloaded" : "landmark(s) updated"}`}`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
