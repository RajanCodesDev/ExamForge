import type { SqlDriver } from '@/data/driver';
import { migrate } from '@/data/sqlite/migrate';
import { testDefinitionSchema, type ExamCategory, type TestDefinition } from '@/domain/test/schema';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { resolveCloudConfig, type CloudBackendConfig } from '@/config/cloud';
import {
  readProfileSnapshotTests,
  type SnapshotTestRecord,
} from '@/services/profileSnapshot';

export interface SharedTestSummary {
  /** The test's source id from the definition (unique per author). */
  id: string;
  ownerUsername: string;
  title: string;
  description: string;
  subject: string;
  category: string;
  difficulty: string;
  exam: ExamCategory | null;
  durationSeconds: number;
  questionCount: number;
  totalMarks: number;
  version: number;
  tags: string[];
  createdAt: string;
}

export interface SharedTest extends SharedTestSummary {
  definition: TestDefinition;
}

export interface SharedTestSearchResult {
  ownerUsername: string;
  tests: SharedTestSummary[];
}

/** A profile's complete shared library read from one snapshot fetch. */
export interface SharedTestCollection {
  ownerUsername: string;
  tests: SharedTest[];
  /** Entries whose stored definition failed validation or parsing. */
  invalidCount: number;
}

export type ProfilePullResult = 'restored' | 'up_to_date' | 'missing';

const PROFILE_SYNC_STATE_PREFIX = 'examforge.profileSync.';

interface ProfileSyncState {
  updatedAt: string;
  hash: string;
}

interface ProfileSnapshotRow {
  snapshot: string;
  updatedAt: string;
}

function profileKey(username: string): string {
  return username.trim().toLowerCase();
}

function readProfileSyncState(key: string): ProfileSyncState | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(PROFILE_SYNC_STATE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ProfileSyncState>;
    if (typeof parsed.updatedAt !== 'string' || typeof parsed.hash !== 'string') return null;
    return { updatedAt: parsed.updatedAt, hash: parsed.hash };
  } catch {
    return null;
  }
}

function writeProfileSyncState(key: string, state: ProfileSyncState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(PROFILE_SYNC_STATE_PREFIX + key, JSON.stringify(state));
  } catch {
    // Storage may be full or unavailable; sync still works, only change detection is lost.
  }
}

function clearProfileSyncState(key: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(PROFILE_SYNC_STATE_PREFIX + key);
  } catch {
    // Ignore unavailable storage.
  }
}

function hashBytes(bytes: Uint8Array): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < bytes.length; index += 1) {
    hash ^= bytes[index]!;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function toSummary(ownerUsername: string, test: SnapshotTestRecord): SharedTestSummary {
  return {
    id: test.sourceId,
    ownerUsername,
    title: test.title,
    description: test.description,
    subject: test.subject,
    category: test.category,
    difficulty: test.difficulty,
    exam: test.exam,
    durationSeconds: test.durationSeconds,
    questionCount: test.questionCount,
    totalMarks: test.totalMarks,
    version: test.version,
    tags: test.tags,
    createdAt: test.createdAt,
  };
}

/**
 * Public cloud backend: keeps a per-username database snapshot for cross-device access
 * and lets anyone browse the tests a profile imported by searching its username.
 * No sign-in is required; the Supabase project holds public read/write tables.
 */
export class CloudSyncService {
  private client: SupabaseClient | null = null;
  private config: CloudBackendConfig | null = null;
  /** Profiles deleted on this device; blocks stale or in-flight pushes from reviving them. */
  private readonly suppressedProfiles = new Set<string>();
  private readonly profileQueues = new Map<string, Promise<void>>();

  constructor() {
    const embedded = resolveCloudConfig();
    if (embedded) {
      this.config = embedded;
      this.client = createClient(embedded.url, embedded.anonKey);
    }
  }

  isConfigured(): boolean {
    return this.client !== null && this.config !== null;
  }

  private async fetchProfileSnapshot(username: string): Promise<ProfileSnapshotRow | null> {
    if (!this.client) throw new Error('Cloud sync is not configured');
    const key = profileKey(username);
    if (!key) throw new Error('Enter a username');
    const { data, error } = await this.client
      .from('profile_backups')
      .select('snapshot, updated_at')
      .eq('username', key)
      .maybeSingle();
    if (error) throw error;
    if (!data || typeof (data as { snapshot?: unknown }).snapshot !== 'string') return null;
    return {
      snapshot: (data as { snapshot: string }).snapshot,
      updatedAt: String((data as { updated_at: unknown }).updated_at),
    };
  }

  private async parseSnapshotTests(username: string, snapshot: string) {
    let bytes: Uint8Array;
    try {
      bytes = base64ToBytes(snapshot);
    } catch {
      throw new Error('The cloud copy of this profile could not be read');
    }
    try {
      return await readProfileSnapshotTests(bytes, username);
    } catch {
      throw new Error('The cloud copy of this profile could not be read');
    }
  }

  /**
   * Lists the tests a profile imported into its library, read from that profile's public
   * cloud snapshot. Returns null when no cloud copy exists for the username.
   */
  async searchTestsByUsername(username: string): Promise<SharedTestSearchResult | null> {
    const row = await this.fetchProfileSnapshot(username);
    if (!row) return null;
    const parsed = await this.parseSnapshotTests(username, row.snapshot);
    if (!parsed) return null;
    return {
      ownerUsername: parsed.ownerUsername,
      tests: parsed.tests.map((test) => toSummary(parsed.ownerUsername, test)),
    };
  }

  private parseSharedDefinition(test: SnapshotTestRecord): TestDefinition | null {
    let raw: unknown;
    try {
      raw = JSON.parse(test.definitionJson);
    } catch {
      return null;
    }
    const validated = testDefinitionSchema.safeParse(raw);
    return validated.success ? validated.data : null;
  }

  /**
   * Loads a profile's active shared tests and definitions from one snapshot fetch, so
   * bulk import does not download the snapshot once per test. Invalid definitions are
   * counted and skipped instead of blocking the rest of the library.
   */
  async getUserTests(username: string): Promise<SharedTestCollection | null> {
    const row = await this.fetchProfileSnapshot(username);
    if (!row) return null;
    const parsed = await this.parseSnapshotTests(username, row.snapshot);
    if (!parsed) return null;
    const tests: SharedTest[] = [];
    let invalidCount = 0;
    for (const record of parsed.tests) {
      const definition = this.parseSharedDefinition(record);
      if (!definition) {
        invalidCount += 1;
        continue;
      }
      tests.push({
        ...toSummary(parsed.ownerUsername, record),
        definition,
      });
    }
    return { ownerUsername: parsed.ownerUsername, tests, invalidCount };
  }

  /** Loads one test from a profile's public cloud snapshot for preview and import. */
  async getUserTest(username: string, testId: string): Promise<SharedTest | null> {
    const row = await this.fetchProfileSnapshot(username);
    if (!row) return null;
    const parsed = await this.parseSnapshotTests(username, row.snapshot);
    if (!parsed) return null;
    const test = parsed.tests.find((item) => item.sourceId === testId);
    if (!test) return null;
    const definition = this.parseSharedDefinition(test);
    if (!definition) {
      throw new Error('This shared test definition is invalid');
    }
    return {
      ...toSummary(parsed.ownerUsername, test),
      definition,
    };
  }

  /**
   * Downloads the latest cloud copy of a profile's database and restores it locally.
   * Returns `up_to_date` when this device already holds the newest snapshot.
   */
  async pullProfileSnapshot(username: string, driver: SqlDriver): Promise<ProfilePullResult> {
    if (!driver.restoreDatabase) throw new Error('This platform cannot restore cloud profiles');
    const key = profileKey(username);
    if (!key) throw new Error('Enter a username');
    const row = await this.fetchProfileSnapshot(username);
    if (!row) return 'missing';
    const local = readProfileSyncState(key);
    if (local && Date.parse(row.updatedAt) <= Date.parse(local.updatedAt)) return 'up_to_date';
    let bytes: Uint8Array;
    try {
      bytes = base64ToBytes(row.snapshot);
    } catch {
      throw new Error('The cloud copy of this profile could not be read');
    }
    await driver.restoreDatabase(bytes);
    // Cloud snapshots may predate the current schema; bring the restored copy forward
    // before repositories read newly added columns/tables.
    await migrate(driver);
    writeProfileSyncState(key, { updatedAt: row.updatedAt, hash: hashBytes(bytes) });
    return 'restored';
  }

  /** Serializes push/delete work for a username so a slow upload cannot overwrite a delete. */
  private enqueueProfileTask<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.profileQueues.get(key) ?? Promise.resolve();
    const next = previous.then(task, task);
    this.profileQueues.set(
      key,
      next.then(
        () => undefined,
        () => undefined,
      ),
    );
    return next;
  }

  private async profileIsActive(driver: SqlDriver, key: string): Promise<boolean> {
    try {
      const rows = await driver.select<{ found: number }>(
        `SELECT 1 AS found FROM users
          WHERE lower(username) = ? AND is_deleted = 0
          LIMIT 1`,
        [key],
      );
      return rows.length > 0;
    } catch {
      return false;
    }
  }

  /**
   * Uploads the local database image for a profile when it changed since the last sync.
   * Returns true when bytes were uploaded. Pushes queued for a profile deleted on this
   * device are dropped unless a new active profile with that username exists locally.
   */
  async pushProfileSnapshot(username: string, driver: SqlDriver): Promise<boolean> {
    if (!this.client) return false;
    const key = profileKey(username);
    if (!key) return false;
    return this.enqueueProfileTask(key, async () => {
      if (!this.client) return false;
      if (this.suppressedProfiles.has(key)) {
        if (!(await this.profileIsActive(driver, key))) return false;
        this.suppressedProfiles.delete(key);
      }
      const bytes = await driver.exportDatabase();
      const digest = hashBytes(bytes);
      const local = readProfileSyncState(key);
      if (local?.hash === digest) return false;
      const now = new Date().toISOString();
      const { error } = await this.client
        .from('profile_backups')
        .upsert({ username: key, snapshot: bytesToBase64(bytes), updated_at: now }, { onConflict: 'username' });
      if (error) throw error;
      writeProfileSyncState(key, { updatedAt: now, hash: digest });
      return true;
    });
  }

  /**
   * Deletes a profile's public snapshot after waiting for any upload already in flight.
   * Further pushes for that username are suppressed until that profile has been re-created
   * locally, so a pending sign-out sync cannot bring the deleted snapshot back.
   */
  async deleteProfileSnapshot(username: string): Promise<void> {
    if (!this.client) return;
    const key = profileKey(username);
    if (!key) return;
    this.suppressedProfiles.add(key);
    await this.enqueueProfileTask(key, async () => {
      if (!this.client) return;
      const { error } = await this.client.from('profile_backups').delete().eq('username', key);
      if (error) throw error;
      clearProfileSyncState(key);
    });
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}
