import { contextBridge, ipcRenderer } from 'electron';
import type { AiCompletionRequest, AiKeyStatus } from '../src/domain/ai/types';
import type { ElectronApi } from '../src/platform/electronApi';
import { IPC_CHANNELS } from './channels';

const api: ElectronApi = {
  platform: 'electron',
  ai: {
    keyStatus: () =>
      ipcRenderer.invoke(IPC_CHANNELS.aiKeyStatus) as Promise<AiKeyStatus>,
    saveKey: (key: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiKeySet, key) as Promise<void>,
    clearKey: () =>
      ipcRenderer.invoke(IPC_CHANNELS.aiKeyClear) as Promise<void>,
    complete: (request: AiCompletionRequest) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiComplete, request) as Promise<string>,
  },
  files: {
    saveText: (suggestedName: string, content: string, options?: { title?: string; mimeType?: string }) =>
      ipcRenderer.invoke(IPC_CHANNELS.saveText, suggestedName, content, options) as Promise<{
        saved: boolean;
        path?: string;
      }>,
  },
};

contextBridge.exposeInMainWorld('examforge', api);
