import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import Database from 'better-sqlite3';
import { migrate } from '../src/data/sqlite/migrate';
import type { ExecResult, SqlStatement, SqlValue } from '../src/data/driver';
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
      const options = {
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
