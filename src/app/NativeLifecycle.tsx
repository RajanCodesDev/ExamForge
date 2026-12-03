import { useEffect } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';

/**
 * Native-only application lifecycle wiring. The exam timer reads the persisted deadline,
 * so returning from the background immediately recomputes the remaining time instead of
 * trusting a paused JavaScript interval. Android's back button minimizes the app at the
 * root and otherwise follows normal in-app history.
 */
export function NativeLifecycle() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let disposed = false;
    const handles: PluginListenerHandle[] = [];

    const keep = (handle: PluginListenerHandle) => {
      if (disposed) void handle.remove();
      else handles.push(handle);
    };

    void CapacitorApp.addListener('backButton', () => {
      const route = window.location.hash.replace(/^#/, '');
      if (route === '' || route === '/') {
        void CapacitorApp.minimizeApp();
        return;
      }
      window.history.back();
    }).then(keep);

    void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) return;
      // Wake exam timer effects and any focus/visibility listeners after a long pause.
      window.dispatchEvent(new Event('focus'));
      window.dispatchEvent(new CustomEvent('examforge:resume'));
    }).then(keep);

    return () => {
      disposed = true;
      for (const handle of handles) void handle.remove();
    };
  }, []);

  return null;
}
