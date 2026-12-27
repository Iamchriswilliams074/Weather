import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base './' lets the built site work from a GitHub Pages sub-path.
export default defineConfig({
  plugins: [react()],
  base: './',
})
