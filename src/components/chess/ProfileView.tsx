import { useState } from "react";
import { assetUrl } from "@/lib/chess/asset-url";
import { exportBackup, useOe } from "@/lib/chess/store";
import type { SyncStatus } from "@/lib/chess/types";
import { LibraryView } from "./LibraryView";
import { AchievementsView } from "./AchievementsView";
import { StatsView } from "./StatsView";
import { Button, Field, Panel, Pill, TextInput } from "./ui";

const STATUS: Record<SyncStatus, string> = {
  offline: "Offline",
  "signed-out": "Signed out",
  "signed-in": "Signed in",
  syncing: "Syncing",
  "up-to-date": "Up to date",
  conflict: "Conflict",
  error: "Error",
};

function lastBackupLabel(at: number): string {
  const minutes = Math.round((Date.now() - at) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

const SECTIONS = [
  { id: "profile", label: "Profile" },
  { id: "stats", label: "Stats" },
  { id: "achievements", label: "Achievements" },
  { id: "games", label: "Game history" },
  { id: "sync", label: "Sync" },
  { id: "reset", label: "Reset" },
] as const;

type ProfileSection = (typeof SECTIONS)[number]["id"];

async function toSquareDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    size,
    size,
  );
  bitmap.close();
  return canvas.toDataURL("image/png");
}

export function ProfileView() {
  const prefs = useOe((s) => s.settings.prefs);
  const settings = useOe((s) => s.settings);
  const patchPrefs = useOe((s) => s.patchPrefs);
  const patchSettings = useOe((s) => s.patchSettings);
  const [section, setSection] = useState<ProfileSection>(prefs?.profileSection ?? "profile");
  const profile = useOe((s) => s.profile);
  const sync = useOe((s) => s.sync);
  const setProfileName = useOe((s) => s.setProfileName);
  const setProfileAvatar = useOe((s) => s.setProfileAvatar);
  const signInGoogle = useOe((s) => s.signInGoogle);
  const signInEmail = useOe((s) => s.signInEmail);
  const signOutCloud = useOe((s) => s.signOutCloud);
  const syncNow = useOe((s) => s.syncNow);
  const restoreCloud = useOe((s) => s.restoreCloud);
  const dismissNotes = useOe((s) => s.dismissNotes);
  const resetLocalData = useOe((s) => s.resetLocalData);
  const cloudUid = useOe((s) => s.cloudUid);
  const cloudEmail = useOe((s) => s.cloudEmail);
  const [avatarNote, setAvatarNote] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);

  async function onAvatar(file: File) {
    if (!file.type.startsWith("image/")) {
      setAvatarNote("That file is not an image.");
      return;
    }
    try {
      setProfileAvatar(await toSquareDataUrl(file));
      setAvatarNote("");
    } catch {
      setAvatarNote("Could not read that image.");
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <div>
        <h2 className="text-3xl">Profile</h2>
        <p className="mt-1 text-sm text-mist">
          Your player details, training statistics, game history, and optional cloud sync.
        </p>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[11rem_minmax(0,1fr)]">
        <nav
          aria-label="Profile sections"
          className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-surface p-2 sm:grid-cols-3 lg:sticky lg:top-0 lg:flex lg:flex-col"
        >
          {SECTIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={section === item.id}
              onClick={() => {
                setSection(item.id);
                setConfirmReset(false);
                patchPrefs({ profileSection: item.id });
              }}
              className={`h-10 rounded-lg px-3 text-sm transition ${section === item.id ? "bg-brass text-on-accent" : "text-mist hover:bg-surface-2 hover:text-ivory"}`}
            >
              {item.label}
            </button>
          ))}
        </nav>
        <div className="min-w-0">
          {section === "profile" && (
            <Panel>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-2xl">Player details</h3>
                <Pill tone="brass">{profile.deviceId.slice(0, 8)}</Pill>
              </div>
              <p className="mt-2 text-sm text-mist">
                Your name travels with the progress you back up or sync. The code in the corner
                marks this device and stays on it.
              </p>
              <div className="mt-4 grid gap-3">
                <Field label="Name">
                  <TextInput
                    value={profile.name}
                    onChange={(event) => setProfileName(event.target.value)}
                  />
                </Field>
                <div className="flex flex-wrap items-center gap-3">
                  <img
                    src={profile.avatar || assetUrl("/player-avatar.webp")}
                    alt="Your avatar"
                    className="h-14 w-14 rounded-full border border-line bg-surface object-cover"
                  />
                  <label className="inline-flex h-11 cursor-pointer items-center rounded-lg border border-line bg-surface-2 px-4 text-sm">
                    Upload an image
                    <input
                      className="sr-only"
                      type="file"
                      accept="image/*"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) void onAvatar(file);
                        event.target.value = "";
                      }}
                    />
                  </label>
                  {profile.avatar && (
                    <Button
                      variant="quiet"
                      onClick={() => {
                        setProfileAvatar(null);
                        setAvatarNote("");
                      }}
                    >
                      Remove
                    </Button>
                  )}
                </div>
                {avatarNote && <p className="text-sm text-danger">{avatarNote}</p>}
              </div>
            </Panel>
          )}
          {section === "stats" && <StatsView />}
          {section === "achievements" && <AchievementsView />}
          {section === "games" && <LibraryView />}
          {section === "sync" && (
            <Panel>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-2xl">Cloud sync</h3>
                <Pill
                  tone={
                    sync.status === "error" || sync.status === "conflict"
                      ? "danger"
                      : sync.status === "up-to-date"
                        ? "ok"
                        : "brass"
                  }
                >
                  {STATUS[sync.status]}
                </Pill>
              </div>
              <p className="mt-2 text-sm text-mist">
                Progress is stored on this device first. While you're signed in, edits back up on
                their own a few seconds after you stop, and opening the app pulls the newest copy
                from your other devices. One copy per account, and nothing is sent to an OE Chess
                server.
              </p>
              {sync.lastSyncedAt && (
                <p className="mt-1 text-xs text-mist">Last backed up {lastBackupLabel(sync.lastSyncedAt)}.</p>
              )}
              <div className="mt-4 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => patchSettings({ autoSync: !(settings.autoSync ?? true) })}
                  className={`rounded-lg border px-3 py-1.5 text-sm ${(settings.autoSync ?? true) ? "border-brass text-brass" : "border-line text-mist"}`}
                >
                  Auto-sync: {(settings.autoSync ?? true) ? "On" : "Off"}
                </button>
              </div>
              <div className="mt-4 grid gap-3">
                {cloudUid ? (
                  <div className="grid gap-2">
                    <p className="text-sm text-ivory">
                      {cloudEmail ? (
                        <>
                          Signed in as <span className="font-medium">{cloudEmail}</span>
                        </>
                      ) : (
                        "Signed in, but this account has no email address."
                      )}
                    </p>
                    <p className="text-xs text-mist">
                      Signing out syncs this device to the cloud first. If that sync fails,
                      you stay signed in so nothing is lost.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="quiet"
                        disabled={signingOut}
                        onClick={() => {
                          setSigningOut(true);
                          void signOutCloud().finally(() => setSigningOut(false));
                        }}
                      >
                        {signingOut ? "Syncing & signing out…" : "Sign out"}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-3">
                    <div className="flex flex-wrap gap-2">
                      <Button onClick={() => void signInGoogle()}>Sign in with Google</Button>
                    </div>
                    <form
                      className="grid gap-2 sm:grid-cols-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void signInEmail(email, password, false);
                        setPassword("");
                      }}
                    >
                      <Field label="Email">
                        <TextInput
                          type="email"
                          autoComplete="email"
                          value={email}
                          placeholder="you@example.com"
                          onChange={(event) => setEmail(event.target.value)}
                        />
                      </Field>
                      <Field label="Password">
                        <TextInput
                          type="password"
                          autoComplete="current-password"
                          value={password}
                          placeholder="At least six characters"
                          onChange={(event) => setPassword(event.target.value)}
                        />
                      </Field>
                      <div className="flex flex-wrap gap-2 sm:col-span-2">
                        <Button variant="quiet" type="submit">
                          Sign in with email
                        </Button>
                        <Button
                          variant="quiet"
                          type="button"
                          onClick={() => {
                            void signInEmail(email, password, true);
                            setPassword("");
                          }}
                        >
                          Create account
                        </Button>
                      </div>
                    </form>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button variant="quiet" onClick={() => void syncNow()}>
                    Sync now
                  </Button>
                  <Button variant="quiet" onClick={() => void restoreCloud()}>
                    Restore from cloud
                  </Button>
                </div>
                {sync.lastError && <p className="text-sm text-danger">{sync.lastError}</p>}
                {sync.notes.length > 0 && (
                  <div className="text-sm">
                    {sync.notes.map((note) => (
                      <p key={note}>{note}</p>
                    ))}
                    <Button variant="ghost" onClick={dismissNotes}>
                      Dismiss
                    </Button>
                  </div>
                )}
              </div>
            </Panel>
          )}
          {section === "reset" && (
            <Panel>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-2xl">Reset OE Chess</h3>
                <Pill tone="danger">Danger zone</Pill>
              </div>
              <p className="mt-2 text-sm text-mist">
                This permanently deletes everything stored on this device and starts OE Chess
                from its factory defaults:
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-mist">
                <li>Stats and progress — games, reviews, opening and endgame training, puzzle sets, streaks, and achievements</li>
                <li>Configurations — settings, board and app themes, and saved preferences</li>
                <li>Custom content — your own openings, endgame positions, favorites, and tags</li>
                <li>The local database itself, including its migration backups</li>
              </ul>
              <p className="mt-2 text-sm text-mist">
                You will also be signed out without syncing, so the reset cannot overwrite your
                cloud copy — a cloud backup, if you have one, stays intact and can be restored
                after signing back in. The app reloads as soon as the reset finishes.
              </p>
              {!confirmReset ? (
                <div className="mt-4">
                  <Button variant="danger" onClick={() => setConfirmReset(true)}>
                    Reset stats, configs &amp; progress…
                  </Button>
                </div>
              ) : (
                <div className="mt-4 rounded-lg border border-danger/60 bg-danger/10 p-3">
                  <p className="text-sm font-medium text-danger">
                    Are you sure? This cannot be undone.
                  </p>
                  <p className="mt-1 text-sm text-mist">
                    Everything on this device will be deleted right away. If you might want any
                    of it back, export a backup first — after the reset, only a cloud copy made
                    earlier can bring it back.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      variant="quiet"
                      disabled={resetting}
                      onClick={() => exportBackup()}
                    >
                      Export backup first
                    </Button>
                    <Button
                      variant="danger"
                      disabled={resetting}
                      onClick={() => {
                        setResetting(true);
                        void resetLocalData()
                          .then(() => window.location.reload())
                          .catch(() => setResetting(false));
                      }}
                    >
                      {resetting ? "Resetting…" : "Yes, reset everything"}
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={resetting}
                      onClick={() => setConfirmReset(false)}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              )}
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
