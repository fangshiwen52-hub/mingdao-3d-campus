import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  define: {
    // 畫面角落的版本時間（臺灣時間），回報問題時可以對照看到的是哪一版
    __BUILD_TIME__: JSON.stringify(
      new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }),
    ),
  },
  server: {
    port: 5173,
    open: false,
  },
  build: {
    outDir: 'dist',
    target: 'es2022',
  },
});
