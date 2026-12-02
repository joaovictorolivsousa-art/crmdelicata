import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // Config inline: impede o Vite de procurar um postcss.config.js em pastas acima do projeto.
  css: { postcss: { plugins: [] } },
})
