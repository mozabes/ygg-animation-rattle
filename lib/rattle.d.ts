// The page's half of ygg-rattle-wasm, which is plain JavaScript.
declare module '*/ygg-rattle-wasm/web/gpu.js' {
  export function gpuImports(gpu: unknown, memory: () => WebAssembly.Memory): Record<string, Function>;
}
declare module '*/ygg-rattle-wasm/src/host.js' {
  export function createHost(options: { write(fd: number, part: Uint8Array): void }): { rattle: Record<string, unknown>; attach(memory: WebAssembly.Memory): void };
}
