import fs from 'node:fs'
import path from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Settings that differ per machine come from .env (see .env.example).
// They have no VITE_ prefix on purpose: they are only for the dev server and
// the build, and are never put into the code sent to the browser.
// What stays in this file (plugins, how the bundle is split) is the same on
// every machine, so it is code, not configuration.

const isOn = (value: string) => ['true', '1', 'yes', 'on'].includes(value.toLowerCase())

// DEV_SERVER_HOST: true = reachable from other computers, false = this PC only,
// or an address such as 127.0.0.1.
function serverHost(value: string): string | boolean {
  if (isOn(value)) return true
  if (['false', '0', 'no', 'off'].includes(value.toLowerCase())) return false
  return value
}

function wholeNumber(name: string, value: string): number {
  const number = Number(value)
  if (!Number.isInteger(number) || number < 1) {
    throw new Error(`${name} in .env must be a whole number above 0, not "${value}".`)
  }
  return number
}

// STATION_SIDEBAR_PATH: folder of the shared sidebar package, relative to this
// folder or absolute. The type check (tsc) uses the fixed path in tsconfig.app.json.
function stationSidebarEntry(setting: string): string {
  const entry = path.join(path.resolve(process.cwd(), setting), 'src', 'index.js')
  if (!fs.existsSync(entry)) {
    throw new Error(
      `STATION_SIDEBAR_PATH in .env points to "${setting}", but ${entry} does not exist. ` +
        'Check the path, and that the repo holding the package is on a branch that has it.'
    )
  }
  return entry
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const setting = (name: string, fallback: string) => env[name] || fallback

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@bmkg/station-sidebar': stationSidebarEntry(
          setting('STATION_SIDEBAR_PATH', '../packages/station-sidebar')
        ),
      },
      // The shared sidebar lives outside this folder: make it use this app's
      // React, never a second copy.
      dedupe: ['react', 'react-dom'],
    },
    server: {
      port: wholeNumber('DEV_SERVER_PORT', setting('DEV_SERVER_PORT', '5173')),
      host: serverHost(setting('DEV_SERVER_HOST', 'true')),
      watch: {
        // Polling is needed when files change outside this OS (a container's
        // mounted folder); on a normal PC it only costs CPU.
        usePolling: isOn(setting('DEV_WATCH_POLLING', 'true')),
        interval: wholeNumber('DEV_WATCH_INTERVAL', setting('DEV_WATCH_INTERVAL', '100')),
      },
      proxy: {
        '/api': {
          target: setting('DEV_API_PROXY_TARGET', 'http://localhost:5000'),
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
  }
})
