一念 YINIAN · 掌上小寺庙（模拟器）静态版

怎么打开
  不能双击 index.html——浏览器会因 ES Module 与图片跨源限制而白屏。
  用任意静态服务器指向本目录即可，例如：

    node ../server.mjs --root . --port 5200
    # 或
    python3 -m http.server 5200

  然后访问 http://127.0.0.1:5200

目录
  index.html          页面入口
  dist/src/           编译后的脚本（ES Module）
  src/styles.css      样式
  assets/sprites/     像素素材
  assets/shell/       设备外壳图

说明
  本目录是构建产物，可直接压缩分发；修改源码后重新运行 npm run build:site 生成。
