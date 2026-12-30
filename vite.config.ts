import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'

export default defineConfig({
  plugins: [
    react(),
    tailwind(),
    {
      name: 'publish-project-license',
      apply: 'build',
      generateBundle() {
        const source = readFileSync(new URL('./LICENSE', import.meta.url))
        this.emitFile({ type: 'asset', fileName: 'LICENSE.txt', source })
      },
      transformIndexHtml() {
        return [{ tag: 'link', attrs: { rel: 'license', href: './LICENSE.txt' } }]
      },
    },
  ],
  server: { host: '127.0.0.1', port: 5186, strictPort: true },
  base: './',
  build: {
    rollupOptions: { output: { manualChunks: { three: ['three'], react: ['react', 'react-dom'] } } },
  },
})
