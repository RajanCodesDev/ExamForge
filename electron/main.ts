import path from 'node:path';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { access, copyFile, mkdir, open, readFile, readdir, rename, rm, unlink, writeFile } from 'node:fs/promises';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  net,
  safeStorage,
  shell,
  type OpenDialogOptions,
  type SaveDialogOptions,
} from 'electron';
import Database from 'better-sqlite3';
import { migrate } from '../src/data/sqlite/migrate';
import type { ExecResult, SqlStatement, SqlValue } from '../src/data/driver';
import { aiApiKeySchema, aiCompletionRequestSchema, firstZodMessage } from '../src/domain/ai/settings';
import {
  assertProviderResponseSize,
  buildCompletionBody,
  completionEndpoint,
  extractCompletionContent,
  parseProviderPayload,
  providerErrorMessage,
} from '../src/domain/ai/provider';
import { BetterSqliteDriver } from './betterSqliteDriver';
import { IPC_CHANNELS } from './channels';

const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);
const devUrl = process.env.VITE_DEV_SERVER_URL;
// esbuild outputs CommonJS, so __dirname is available at runtime.
const __dirnameCjs = __dirname;

// Packaged smoke tests and portable diagnostics can isolate their database without
// touching the normal per-user application data directory.
const userDataOverride = process.env.EXAMFORGE_USER_DATA;
if (userDataOverride) app.setPath('userData', path.resolve(userDataOverride));

let mainWindow: BrowserWindow | null = null;
let database: Database.Database | null = null;
let driver: BetterSqliteDriver | null = null;

function databasePath(): string {
  return path.join(app.getPath('userData'), 'examforge.sqlite');
}

function backupDirectory(): string {
  return path.join(app.getPath('documents'), 'ExamForge', 'Backups');
}

function backupStamp(): string {
  return new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

async function createSnapshot(type: 'periodic' | 'daily' | 'recovery' | 'post-operation') {
  if (!database) throw new Error('Database is not ready');
  const directory = backupDirectory();
  await mkdir(directory, { recursive: true });
  const prefix = `ExamForge_Backup_${backupStamp()}_${type}`;
  let destination = path.join(directory, `${prefix}.db`);
  let suffix = 1;
  while (true) {
    try {
      await access(destination);
      destination = path.join(directory, `${prefix}_${suffix++}.db`);
    } catch {
      break;
    }
  }
  await database.backup(destination);
  const backupBytes = await readFile(destination);
  const checksum = createHash('sha256').update(backupBytes).digest('hex');
  const migration = database
    .prepare('SELECT MAX(version) AS version FROM schema_migrations')
    .get() as { version?: number } | undefined;
  await writeFile(
    `${destination}.json`,
    `${JSON.stringify({
      format: 'examforge-backup',
      formatVersion: '1.0',
      backupType: type,
      createdAt: new Date().toISOString(),
      application: { name: 'ExamForge', version: app.getVersion() },
      schemaVersion: migration?.version ?? 0,
      checksum: { algorithm: 'sha256', value: checksum },
      databaseFile: path.basename(destination),
    }, null, 2)}\n`,
    'utf8',
  );

  if (type === 'periodic' || type === 'daily') {
    const files = (await readdir(directory))
      .filter((file) => file.endsWith(`_${type}.db`) || file.includes(`_${type}_`))
      .sort()
      .reverse();
    const keep = type === 'periodic' ? 10 : 5;
    for (const file of files.slice(keep)) {
      await unlink(path.join(directory, file)).catch(() => undefined);
      await unlink(path.join(directory, `${file}.json`)).catch(() => undefined);
    }
  }
  return { path: destination, backupType: type };
}

function aiKeyFilePath(): string {
  return path.join(app.getPath('userData'), 'ai-credentials.bin');
}

function readAiKey(): string | null {
  try {
    const encoded = readFileSync(aiKeyFilePath(), 'utf8');
    return safeStorage.decryptString(Buffer.from(encoded, 'base64'));
  } catch {
    return null;
  }
}

async function writeAiKey(key: string): Promise<void> {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error(
      'OS credential encryption is unavailable on this device, so the API key was not saved. Configure a system keyring or use the web build.',
    );
  }
  const encrypted = safeStorage.encryptString(key);
  await writeFile(aiKeyFilePath(), encrypted.toString('base64'), { mode: 0o600 });
}

async function clearAiKey(): Promise<void> {
  await rm(aiKeyFilePath(), { force: true });
}

async function completeWithProvider(request: unknown): Promise<string> {
  const parsed = aiCompletionRequestSchema.safeParse(request);
  if (!parsed.success) throw new Error(firstZodMessage(parsed.error));
  const key = readAiKey();
  if (!key) throw new Error('Save an AI provider key in Settings before generating a test.');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 120_000);
  try {
    const response = await net.fetch(completionEndpoint(parsed.data.baseUrl), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(buildCompletionBody(parsed.data)),
      redirect: 'error',
      signal: controller.signal,
    });
    const text = await response.text();
    assertProviderResponseSize(text);
    const payload = parseProviderPayload(text);
    if (!response.ok) throw new Error(providerErrorMessage(response.status, payload));
    const content = extractCompletionContent(payload);
    if (!content) {
      throw new Error('The AI provider returned an empty response. Check the model name and try again.');
    }
    return content;
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error('The AI request timed out after 120 seconds.', { cause: error });
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function isTrustedSender(frameUrl: string): boolean {
  if (isDev && devUrl) return frameUrl.startsWith(devUrl);
  return frameUrl.startsWith('file://');
}

function assertTrustedSender(event: Electron.IpcMainInvokeEvent): void {
  const url = event.senderFrame?.url ?? '';
  if (!isTrustedSender(url)) {
    throw new Error('Rejected IPC call from an untrusted frame');
  }
}

function assertParams(params: unknown): asserts params is SqlValue[] | undefined {
  if (params === undefined) return;
  if (!Array.isArray(params)) throw new Error('SQL params must be an array');
  for (const value of params) {
    const valid =
      value === null ||
      typeof value === 'string' ||
      typeof value === 'number' ||
      value instanceof Uint8Array;
    if (!valid) throw new Error('Unsupported SQL parameter type');
  }
}

const ALLOWED_SQL =
  /^\s*(?:SELECT|WITH|INSERT\s+INTO|UPDATE|DELETE\s+FROM|CREATE\s+(?:UNIQUE\s+)?(?:TABLE|INDEX|VIEW|TRIGGER))\b/i;
const FORBIDDEN_SQL = /\b(?:ATTACH|DETACH|PRAGMA|VACUUM|DROP|ALTER|LOAD_EXTENSION)\b/i;

/**
 * The renderer owns repositories and therefore sends SQL over IPC. Prepared statements
 * already prevent stacked statements; this allowlist additionally blocks schema/file
 * escape hatches that the application never needs. The local device owner can still open
 * the database directly, so this is defense in depth, not a tamper-proof boundary.
 */
function assertSqlAllowed(sql: string): void {
  if (!ALLOWED_SQL.test(sql) || FORBIDDEN_SQL.test(sql)) {
    throw new Error('Rejected SQL statement outside the application allowlist');
  }
}

function registerIpc(): void {
  const activeDriver = driver;
  if (!activeDriver) throw new Error('Database driver is not ready');

  ipcMain.handle(IPC_CHANNELS.execute, async (event, sql: string, params?: SqlValue[]) => {
    assertTrustedSender(event);
    assertParams(params);
    if (typeof sql !== 'string') throw new Error('SQL must be a string');
    assertSqlAllowed(sql);
    return activeDriver.execute(sql, params);
  });

  ipcMain.handle(IPC_CHANNELS.select, async (event, sql: string, params?: SqlValue[]) => {
    assertTrustedSender(event);
    assertParams(params);
    if (typeof sql !== 'string') throw new Error('SQL must be a string');
    assertSqlAllowed(sql);
    return activeDriver.select(sql, params);
  });

  ipcMain.handle(IPC_CHANNELS.transaction, async (event, statements: SqlStatement[]) => {
    assertTrustedSender(event);
    if (!Array.isArray(statements)) throw new Error('Statements must be an array');
    for (const statement of statements) {
      if (typeof statement?.sql !== 'string') throw new Error('Statement SQL must be a string');
      assertParams(statement.params);
      assertSqlAllowed(statement.sql);
    }
    return activeDriver.transaction(statements) as Promise<ExecResult[]>;
  });

  ipcMain.handle(IPC_CHANNELS.export, async (event) => {
    assertTrustedSender(event);
    const bytes = await activeDriver.exportDatabase();
    return Array.from(bytes);
  });

  ipcMain.handle(IPC_CHANNELS.info, async (event) => {
    assertTrustedSender(event);
    return { path: databasePath(), kind: 'better-sqlite3' as const };
  });

  ipcMain.handle(
    IPC_CHANNELS.saveBackup,
    async (event, suggestedName: string): Promise<{ saved: boolean; path?: string }> => {
      assertTrustedSender(event);
      if (!database) throw new Error('Database is not ready');
      if (typeof suggestedName !== 'string') throw new Error('Backup name must be a string');
      const options: SaveDialogOptions = {
        title: 'Save ExamForge database backup',
        defaultPath: path.basename(suggestedName),
        filters: [{ name: 'SQLite database', extensions: ['sqlite', 'db'] }],
      };
      const result = mainWindow
        ? await dialog.showSaveDialog(mainWindow, options)
        : await dialog.showSaveDialog(options);
      if (result.canceled || !result.filePath) return { saved: false };
      await database.backup(result.filePath);
      return { saved: true, path: result.filePath };
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.snapshot,
    async (
      event,
      type: 'periodic' | 'daily' | 'recovery' | 'post-operation',
    ): Promise<{ path: string; backupType: string }> => {
      assertTrustedSender(event);
      if (!['periodic', 'daily', 'recovery', 'post-operation'].includes(type)) {
        throw new Error('Invalid snapshot type');
      }
      return createSnapshot(type);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.restoreBackup,
    async (event): Promise<{ restored: boolean; path?: string }> => {
      assertTrustedSender(event);
      if (!database) throw new Error('Database is not ready');
      const options: OpenDialogOptions = {
        title: 'Restore ExamForge backup',
        properties: ['openFile'],
        filters: [{ name: 'SQLite backup', extensions: ['db', 'sqlite'] }],
      };
      const selected = mainWindow
        ? await dialog.showOpenDialog(mainWindow, options)
        : await dialog.showOpenDialog(options);
      const source = selected.canceled ? undefined : selected.filePaths[0];
      if (!source) return { restored: false };
      const handle = await open(source, 'r');
      const header = Buffer.alloc(16);
      await handle.read(header, 0, header.length, 0);
      await handle.close();
      if (header.toString('ascii').startsWith('SQLite format 3') === false) {
        throw new Error('The selected file is not a valid SQLite backup');
      }
      const check = new Database(source, { readonly: true });
      try {
        const integrity = check.pragma('integrity_check', { simple: true }) as string;
        if (integrity !== 'ok') throw new Error('SQLite integrity check failed');
      } finally {
        check.close();
      }
      const recovery = await createSnapshot('recovery');
      const target = databasePath();
      const staged = `${target}.restore-${Date.now()}`;
      await database.close();
      database = null;
      driver = null;
      await copyFile(source, staged);
      await rm(target, { force: true });
      await rename(staged, target);
      app.relaunch();
      app.exit(0);
      return { restored: true, path: recovery.path };
    },
  );

  ipcMain.handle(IPC_CHANNELS.aiKeyStatus, async (event) => {
    assertTrustedSender(event);
    return {
      stored: readAiKey() !== null,
      secure: safeStorage.isEncryptionAvailable(),
      backend: safeStorage.isEncryptionAvailable() ? ('os' as const) : ('none' as const),
    };
  });

  ipcMain.handle(IPC_CHANNELS.aiKeySet, async (event, key: unknown) => {
    assertTrustedSender(event);
    const parsed = aiApiKeySchema.safeParse(key);
    if (!parsed.success) throw new Error(firstZodMessage(parsed.error));
    await writeAiKey(parsed.data);
  });

  ipcMain.handle(IPC_CHANNELS.aiKeyClear, async (event) => {
    assertTrustedSender(event);
    await clearAiKey();
  });

  ipcMain.handle(IPC_CHANNELS.aiComplete, async (event, request: unknown) => {
    assertTrustedSender(event);
    return completeWithProvider(request);
  });

  ipcMain.handle(
    IPC_CHANNELS.saveText,
    async (
      event,
      suggestedName: string,
      content: string,
      options?: { title?: string; mimeType?: string },
    ): Promise<{ saved: boolean; path?: string }> => {
      assertTrustedSender(event);
      if (typeof suggestedName !== 'string' || typeof content !== 'string') {
        throw new Error('File exports require a name and text content');
      }
      // The renderer chooses a display name only; it can never choose the directory.
      // eslint-disable-next-line no-control-regex
      const fileName = path.basename(suggestedName).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-');
      if (!fileName || fileName.startsWith('.')) throw new Error('Invalid file name');
      if (content.length > 25_000_000) throw new Error('File export exceeds the 25 MB limit');
      const extension = path.extname(fileName).replace('.', '') || 'json';
      const result = mainWindow
        ? await dialog.showSaveDialog(mainWindow, {
            title: options?.title ?? 'Save ExamForge export',
            defaultPath: path.join(app.getPath('documents'), fileName),
            filters: [{ name: 'ExamForge export', extensions: [extension] }],
          })
        : await dialog.showSaveDialog({
            title: options?.title ?? 'Save ExamForge export',
            defaultPath: path.join(app.getPath('documents'), fileName),
            filters: [{ name: 'ExamForge export', extensions: [extension] }],
          });
      if (result.canceled || !result.filePath) return { saved: false };
      await writeFile(result.filePath, content, 'utf8');
      return { saved: true, path: result.filePath };
    },
  );
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#0f172a',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirnameCjs, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow?.show());

  // The app needs no device permissions (camera, microphone, notifications, filesystem
  // pickers beyond the explicit backup dialog) and embeds no webviews.
  mainWindow.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => {
    callback(false);
  });
  mainWindow.webContents.session.setPermissionCheckHandler(() => false);
  mainWindow.webContents.on('will-attach-webview', (event) => event.preventDefault());

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const allowed = isDev && devUrl ? url.startsWith(devUrl) : url.startsWith('file://');
    if (!allowed) event.preventDefault();
  });

  if (isDev && devUrl) {
    void mainWindow.loadURL(devUrl);
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    void mainWindow.loadFile(path.join(__dirnameCjs, '..', 'dist', 'index.html'));
  }
}

async function bootstrap(): Promise<void> {
  const dbFile = databasePath();
  database = new Database(dbFile);
  database.pragma('journal_mode = WAL');
  database.pragma('foreign_keys = ON');
  database.pragma('busy_timeout = 5000');
  driver = new BetterSqliteDriver(database);

  const result = await migrate(driver);
  if (result.appliedVersions.length > 0) {
    console.info(`[examforge] applied migrations: ${result.appliedVersions.join(', ')}`);
  }

  registerIpc();
  createWindow();
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      await bootstrap();
    } catch (error) {
      console.error('[examforge] failed to start', error);
      dialog.showErrorBox(
        'ExamForge could not start',
        error instanceof Error ? error.message : 'Unknown database error',
      );
      app.quit();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    database?.close();
  });
}
