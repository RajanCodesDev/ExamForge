import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.examforge.app',
  appName: 'ExamForge',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
  },
  plugins: {
    // Native HTTP bypasses browser CORS for the opt-in AI generator and lets the
    // WebView reach the embedded cloud database over the device network stack.
    CapacitorHttp: {
      enabled: true,
    },
  },
};

export default config;
