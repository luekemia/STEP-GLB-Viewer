/// <reference types="vite/client" />

declare module 'occt-import-js' {
  const occtimportjs: (options?: { locateFile?: (path: string) => string }) => Promise<unknown>;
  export default occtimportjs;
}
