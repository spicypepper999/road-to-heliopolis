import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.roadtoheliopolis.game',
  appName: 'Road to Heliopolis',
  webDir: 'dist',
  backgroundColor: '#120e0b',
  android: {
    backgroundColor: '#120e0b',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
