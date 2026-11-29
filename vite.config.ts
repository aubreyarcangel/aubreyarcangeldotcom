import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      treeshake: {
        // @react95/icons ships ~1500 icon modules without a `sideEffects`
        // flag, so @react95/core's `import { Logo } from '@react95/icons'`
        // would otherwise pull in all of them.
        moduleSideEffects: [
          { test: /node_modules\/@react95\/icons\//, sideEffects: false },
        ],
      },
    },
  },
})
