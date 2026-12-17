import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: './',
  clearScreen: false,
  // The Rust build output holds locked files on Windows (EBUSY); never watch it.
  server: { port: 1420, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
})
