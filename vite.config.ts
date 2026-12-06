import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
//
// This is the GitHub Pages *user* site (paimonchan.github.io), served at the
// bare domain root, so `base` is '/'. Asset paths resolve correctly without
// any subpath prefix.
export default defineConfig({
  base: '/',
  plugins: [tailwindcss(), react()],
  build: {
    // Two real pages: the gateway hub at /, and the daily recap at /recap.html.
    // Multi-page (not a hash route) so each page keeps its own title, canonical
    // and structured data.
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        recap: fileURLToPath(new URL('./recap.html', import.meta.url)),
      },
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react') || id.includes('node_modules/react-dom'))
            return 'vendor-react'
          if (id.includes('node_modules/lucide-react')) return 'vendor-icons'
        },
      },
    },
  },
})
