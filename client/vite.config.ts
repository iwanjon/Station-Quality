import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: true, // supaya bisa diakses dari luar container
    watch: {
      usePolling: true,
      interval: 100, // cek perubahan setiap 100ms
    },
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
    },
  },
  build: {
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            // 1. Heavy Animation & Charting Libraries (Safe to split)
            if (id.includes('framer-motion')) return 'vendor-framer-motion';
            if (id.includes('chart.js') || id.includes('react-chartjs-2')) return 'vendor-chartjs';
            if (id.includes('recharts')) return 'vendor-recharts';

            // 2. Mapping & Data Tables (Safe to split)
            if (id.includes('leaflet') || id.includes('react-leaflet')) return 'vendor-leaflet';
            if (id.includes('@tanstack')) return 'vendor-tanstack';

            // 3. Heavy UI Components (Safe to split)
            if (id.includes('react-select')) return 'vendor-react-select';
            if (id.includes('@heroicons') || id.includes('lucide-react')) return 'vendor-icons';

            // 4. Utilities
            if (id.includes('axios')) return 'vendor-axios';
            if (id.includes('dayjs')) return 'vendor-dayjs';
            if (id.includes('keen-slider')) return 'vendor-keen-slider';

            // Do NOT explicitly split React core. Let Vite handle it automatically.
          }
        }
      }
    }
  }
})
