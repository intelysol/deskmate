import { defineConfig } from 'vite';

// Tauri expects a fixed dev port and quiet output.
export default defineConfig({
  clearScreen: false,
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  build: { target: 'es2021', sourcemap: false }
});
