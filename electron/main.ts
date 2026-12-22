import path from 'node:path';
import { readFileSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  net,
  safeStorage,
  shell,
} from 'electron';
import { aiApiKeySchema, aiCompletionRequestSchema, firstZodMessage } from '../src/domain/ai/settings';
import {
  assertProviderResponseSize,
  buildCompletionBody,
  completionEndpoint,
  extractCompletionContent,
  parseProviderPayload,
  providerErrorMessage,
} from '../src/domain/ai/provider';
import { IPC_CHANNELS } from './channels';

const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);
const devUrl = process.env.VITE_DEV_SERVER_URL;
// esbuild outputs CommonJS, so __dirname is available at runtime.
const __dirnameCjs = __dirname;

const userDataOverride = process.env.EXAMFORGE_USER_DATA;
if (userDataOverride) app.setPath('userData', path.resolve(userDataOverride));

let mainWindow: BrowserWindow | null = null;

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

function registerIpc(): void {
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

  // The app needs no device permissions and embeds no webviews.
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

function bootstrap(): void {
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

  app.whenReady().then(() => {
    try {
      bootstrap();
    } catch (error) {
      console.error('[examforge] failed to start', error);
      dialog.showErrorBox(
        'ExamForge could not start',
        error instanceof Error ? error.message : 'Unknown startup error',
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
}
