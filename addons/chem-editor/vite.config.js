import {defineConfig} from 'vite'
export default defineConfig({base:'/chem/',build:{target:'es2022',sourcemap:false,chunkSizeWarningLimit:42000},define:{'process.env.NODE_ENV':'"production"','global':'globalThis'}})
