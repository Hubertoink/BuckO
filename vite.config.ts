import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { readFileSync } from 'node:fs'
const licenses = [
  '@fontsource-variable/inter',
  '@fontsource/jetbrains-mono',
  'lucide-react',
  'fflate',
  'react',
  'react-dom',
  'zustand',
  '@mui/material',
  '@emotion/react',
  '@emotion/styled',
]
  .map(
    (pkg) =>
      pkg + '\n' + readFileSync('node_modules/' + pkg + '/LICENSE', 'utf8'),
  )
  .join('\n\n')
export default defineConfig({
  plugins: [
    react(),
    viteSingleFile(),
    {
      name: 'bucko-licenses',
      transformIndexHtml(html) {
        return html.replace(
          '</body>',
          () =>
            '<template id="licenses">' +
            (
              licenses +
              '\ngifenc\n' +
              readFileSync('node_modules/gifenc/LICENSE.md', 'utf8') +
              '\nFlux\n' +
              readFileSync('src/effects/LICENSE.md', 'utf8') +
              '\nGrain Flow\n' +
              readFileSync('src/flow/LICENSE.md', 'utf8')
            )
              .replaceAll('&', '&amp;')
              .replaceAll('<', '&lt;') +
            '</template></body>',
        )
      },
    },
  ],
  base: './',
})
