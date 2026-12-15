import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, searchForWorkspaceRoot } from 'vite'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
export default defineConfig({
  devtools: { apply: 'serve' },
  plugins: [react()],
  server: { fs: { allow: [searchForWorkspaceRoot(here('./')), here('../packages/game-core/')] } },
  build: {
    rolldownOptions: {
      input: { index: here('./index.html'), play: here('./play/index.html'), testnet: here('./testnet/index.html') },
    },
  },
})
