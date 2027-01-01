import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [
    {
      // GLTFLoader 內建一張 AVIF 測試圖，用來偵測瀏覽器支援；人物模型只用 JPEG／PNG，用不到。
      // 試玩版的平台無法審查 AVIF，留著會讓公開連結整個打不開，所以改成「不支援 AVIF」。
      name: 'strip-avif-probe',
      enforce: 'pre',
      transform(code, id) {
        if (!id.includes('GLTFLoader')) return;
        const out = code.replace(/data:image\/avif;base64,[A-Za-z0-9+/=]+/g, 'data:,');
        if (out === code) throw new Error('strip-avif-probe：找不到 AVIF 測試圖，請檢查 three 版本');
        return { code: out, map: null };
      },
    },
  ],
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
