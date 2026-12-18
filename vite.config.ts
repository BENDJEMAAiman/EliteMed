import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    // No source maps in production: the published bundle does not expose the original sources.
    sourcemap: false,
    outDir: 'dist',
    emptyOutDir: true,
  },
})
