import { defineConfig } from 'vite'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { tapTapFictionalNamesPlugin } from './scripts/taptap-fictionalize-source.mjs'

// VITE_TAPTAP_KEEP_REAL_NAMES=1 npm run build:taptap 保留真实学校/公司名称（v3 风格）
const keepRealNames = process.env.VITE_TAPTAP_KEEP_REAL_NAMES === '1'

export default defineConfig(({ mode }) => ({
  plugins: [
    ...(mode === 'taptap' && !keepRealNames ? [tapTapFictionalNamesPlugin()] : []),
    // The React and Tailwind plugins are both required for Make, even if
    // Tailwind is not being actively used – do not remove them
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      // Alias @ to the src directory
      '@': path.resolve(__dirname, './src'),
    },
  },

  // File types to support raw imports. Never add .css, .tsx, or .ts files to this.
  assetsInclude: ['**/*.svg', '**/*.csv'],
  base: './', // 确保构建产物使用相对路径，适配 GitHub Pages
}))
