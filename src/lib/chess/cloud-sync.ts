import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { firestoreDb } from "./firebase";

/**
 * One document per account, under its own subcollection, so a sync write can never
 * touch anything else the project stores for that user.
 */
function snapshotRef(uid: string) {
  return doc(firestoreDb(), "users", uid, "oeChess", "snapshot");
}

const READ_TIMEOUT_MS = 12_000;
const WRITE_TIMEOUT_MS = 25_000;
/** Firestore caps a document at 1,048,576 bytes; field names and encoding take the rest. */
const DOC_BYTE_LIMIT = 950_000;

/** A JSON round trip drops the `undefined` keys that Firestore refuses to store. */
function jsonSafe(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value)) as unknown;
}

function formatCloudError(error: unknown, label: string): Error {
  const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
  if (code === "permission-denied") {
    return new Error("The Firebase project's rules rejected the write. Check Firestore rules for your account.");
  }
  if (code === "unavailable" || code === "deadline-exceeded") {
    return new Error(`${label} could not reach the cloud. Your progress is safe on this device.`);
  }
  if (code === "resource-exhausted") {
    return new Error("Cloud quota or rate limit reached. Try syncing again shortly.");
  }
  return error instanceof Error ? error : new Error(`${label} failed.`);
}

async function withinTimeout<T>(work: Promise<T>, label: string, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work.catch((error) => {
        throw formatCloudError(error, label);
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`${label} timed out. Check your connection and try syncing again.`)),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function readCloudSnapshot(uid: string): Promise<unknown | null> {
  const found = await withinTimeout(getDoc(snapshotRef(uid)), "Cloud read", READ_TIMEOUT_MS);
  if (!found.exists()) return null;
  const data = found.data() as Record<string, unknown>;
  delete data.lastSyncedAt;
  return data;
}

export async function writeCloudSnapshot(uid: string, envelope: unknown): Promise<void> {
  const payload = jsonSafe(envelope);
  const bytes = new TextEncoder().encode(JSON.stringify(payload)).length;
  if (bytes > DOC_BYTE_LIMIT) {
    throw new Error(
      `The cloud copy is ${(bytes / 1_048_576).toFixed(1)} MB and Firestore allows 1 MB per document. Delete saved games you no longer need, then sync again.`,
    );
  }
  // Write the full merged envelope directly rather than merge:true so deleted items are pruned cleanly
  // and Firestore does not have to merge large nested arrays on the server.
  await withinTimeout(
    setDoc(snapshotRef(uid), { ...(payload as Record<string, unknown>), lastSyncedAt: serverTimestamp() }),
    "Cloud write",
    WRITE_TIMEOUT_MS,
  );
}
