import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.billzy.app',
  appName: 'Billzy',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
