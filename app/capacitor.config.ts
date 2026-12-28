import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mimo.draw',
  appName: 'MIMO DRAW',
  webDir: 'dist',
  backgroundColor: '#10090C',
  android: {
    allowMixedContent: false,
  },
};

export default config;
