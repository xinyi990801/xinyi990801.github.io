import { Store } from './core/state.js';
import { tick, toast } from './core/actions.js';
import { audio } from './core/audio.js';
import { registerPair } from './core/net.js';
import { preloadAll } from './assets.js';
import { mountDevice } from './ui/device.js';
import { mountTerminal, mountMiniProgram, mountDevPanel } from './ui/panels.js';
import { requestNotifyPermission, notifyPermission } from './core/notify.js';
preloadAll();
const a = new Store('yinian:dev:A');
const b = new Store('yinian:dev:B');
registerPair(a, b);
// 存储写满或隐私模式下只在第一次提示，避免刷屏
for (const st of [a, b]) {
    st.onPersistError = () => toast(st, '存储空间已满，改动只在本次有效');
}
const app = document.getElementById('app');
app.innerHTML = `
  <header>
    <h1>一念 YINIAN · 掌上小寺庙</h1>
    <p>第一阶段 Web 模拟器 · 左键返回 / 中键确认 / 右键回主场景 · 屏幕上下滑选择</p>
  </header>
  <main>
    <section class="devices"></section>
    <section class="side"></section>
  </main>`;
const devices = app.querySelector('.devices');
devices.appendChild(mountDevice(a, '设备 A（键盘控制）', true));
devices.appendChild(mountDevice(b, '设备 B'));
const side = app.querySelector('.side');
side.appendChild(mountTerminal(a));
side.appendChild(mountMiniProgram(a));
side.appendChild(mountDevPanel(a));
const help = document.createElement('div');
help.className = 'panel';
help.innerHTML = `<div class="panel-title">快捷键</div>
  <ul class="keys-help">
    <li>屏幕上下滑（或 <kbd>↑</kbd><kbd>↓</kbd>）= 上一项 / 下一项，甩动可连跳</li>
    <li>中键 / <kbd>Enter</kbd> / 轻点目标 = 确认</li>
    <li>左键 / <kbd>Esc</kbd> / 左滑 = 返回上一级</li>
    <li>右键 / <kbd>→</kbd> = 回主场景</li>
  </ul>
  <div class="row"><button class="audio">启用音频</button><button class="stop">停止背景音</button></div>
  <div class="row"><button class="notify">开启提醒通知</button></div>`;
help.querySelector('.audio').addEventListener('click', () => { audio.setVolume(a.get().settings.volume); audio.sfx('key'); });
help.querySelector('.stop').addEventListener('click', () => audio.stopBgm());
const notifyBtn = help.querySelector('.notify');
const syncNotifyLabel = () => {
    const st = notifyPermission();
    notifyBtn.textContent = st === 'granted' ? '提醒通知：已开启' : st === 'unsupported' ? '此浏览器不支持通知' : '开启提醒通知';
    notifyBtn.disabled = st === 'granted' || st === 'unsupported';
};
syncNotifyLabel();
notifyBtn.addEventListener('click', async () => {
    await requestNotifyPermission();
    syncNotifyLabel();
});
side.appendChild(help);
setInterval(() => { tick(a); tick(b); }, 1000);
// 关页/切后台时立刻落盘，避免最后 300ms 的改动丢失
const flushAll = () => { a.flush(); b.flush(); };
window.addEventListener('beforeunload', flushAll);
window.addEventListener('pagehide', flushAll);
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden')
        flushAll();
});
