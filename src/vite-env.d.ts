/// <reference types="vite/client" />

declare module '*.wasm' {
  const mod: WebAssembly.Module
  export default mod
}

declare module '*.ttf?inline' {
  const dataUrl: string
  export default dataUrl
}
