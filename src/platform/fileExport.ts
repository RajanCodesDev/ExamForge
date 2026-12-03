import { AppError } from '@/domain/errors';
import { getElectronApi } from '@/platform/electronApi';

export interface TextFileExportResult {
  fileName: string;
  location?: string;
  method: 'electron' | 'download' | 'share';
}

function downloadInBrowser(fileName: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/**
 * Writes a UTF-8 text file using the platform's native mechanism:
 * - Electron: a save dialog in the main process.
 * - Android: the system share sheet, which lets the user save through Android's
 *   document provider (SAF) without the app asking for broad storage permission.
 * - Browser/PWA: a normal download.
 */
export async function exportTextFile(
  fileName: string,
  content: string,
  options: { mimeType?: string; title?: string } = {},
): Promise<TextFileExportResult> {
  const mimeType = options.mimeType ?? 'application/json';
  const electron = getElectronApi();
  if (electron) {
    const result = await electron.files.saveText(fileName, content, {
      title: options.title ?? 'Save file',
      mimeType,
    });
    if (!result.saved) throw new AppError('Save was cancelled', 'export_cancelled');
    return { fileName, location: result.path, method: 'electron' };
  }

  const { Capacitor } = await import('@capacitor/core');
  if (Capacitor.isNativePlatform()) {
    const { Directory, Encoding, Filesystem } = await import('@capacitor/filesystem');
    const { Share } = await import('@capacitor/share');
    await Filesystem.writeFile({
      path: fileName,
      data: content,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    const uri = await Filesystem.getUri({ path: fileName, directory: Directory.Cache });
    await Share.share({
      title: options.title ?? 'ExamForge export',
      text: 'Choose where to save this file.',
      url: uri.uri,
      dialogTitle: options.title ?? 'Save file',
    });
    return { fileName, location: uri.uri, method: 'share' };
  }

  downloadInBrowser(fileName, content, mimeType);
  return { fileName, method: 'download' };
}
