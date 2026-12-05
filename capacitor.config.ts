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
    CapacitorSQLite: {
      androidIsEncryption: false,
    },
    // Native HTTP bypasses browser CORS for the opt-in AI generator. The app still
    // only contacts the OpenAI-compatible base URL the learner saves in Settings.
    CapacitorHttp: {
      enabled: true,
    },
  },
};

export default config;
