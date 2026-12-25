import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { nitro } from 'nitro/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    port: 5173,
    host: '127.0.0.1',
  },
  resolve: {
    tsconfigPaths: true,
  },
  ssr: {
    external: ['@resvg/resvg-js'],
  },
  optimizeDeps: {
    exclude: ['@resvg/resvg-js'],
  },
  plugins: [
    tanstackStart({
      srcDirectory: 'src',
    }),
    viteReact(),
    nitro(),
  ],
})
