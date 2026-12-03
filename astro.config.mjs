// @ts-check
import {defineConfig, envField} from 'astro/config'
import netlify from '@astrojs/netlify'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  output: 'server',
  adapter: netlify(),
  security: {checkOrigin: true},
  vite: {plugins: [tailwindcss()]},
  env: {
    schema: {
      DATABASE_URL: envField.string({context: 'server', access: 'secret'}),
      ADMIN_PASSWORD_HASH: envField.string({context: 'server', access: 'secret', startsWith: 'scrypt:'}),
      SESSION_SECRET: envField.string({context: 'server', access: 'secret', min: 32}),
    },
  },
})
