// Ресурсы, которые esbuild встраивает в бандл как байты (loader: 'binary').
declare module '*.glb' { const bytes: Uint8Array; export default bytes; }
declare module '*.webp' { const bytes: Uint8Array; export default bytes; }
declare module '*.jpg' { const bytes: Uint8Array; export default bytes; }
declare module '*.png' { const bytes: Uint8Array; export default bytes; }
