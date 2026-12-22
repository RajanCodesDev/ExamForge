import { Capacitor } from '@capacitor/core';
import { getElectronApi } from './electronApi';

export type RuntimeTarget = 'electron' | 'capacitor' | 'web';

export function detectRuntime(): RuntimeTarget {
  if (getElectronApi()) return 'electron';
  if (Capacitor.isNativePlatform()) return 'capacitor';
  return 'web';
}
