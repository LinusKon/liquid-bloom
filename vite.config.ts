import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  build: {
    license: { fileName: 'licenses.md' },
    // Let shader edits, gameplay changes and engine updates cache independently.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'three-core', test: /\/three\/build\/three\.core\.js$/ },
            { name: 'three-webgl', test: /\/three\/build\/three\.module\.js$/ },
            { name: 'shaders', test: /\/src\/glsl\/[^/]+\.glsl(?:\?.*)?$/ },
          ],
        },
      },
    },
  },
})
