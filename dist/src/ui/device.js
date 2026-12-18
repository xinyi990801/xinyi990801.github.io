import { draw, W } from '../render.js';
import { press, goBack, goHome, tapAt, startBow, cancelBow } from '../core/actions.js';
import { classifyGesture, consumeSteps, inertiaSteps } from './gesture.js';
export function mountDevice(store, label, keyboard = false) {
    const wrap = document.createElement('div');
    wrap.className = 'device-wrap';
    wrap.innerHTML = `
    <div class="device-shell">
      <img class="shell" alt="掌上设备" />
      <canvas class="screen" width="${W}" height="${W}"></canvas>
      <button class="key key-left" data-k="left" aria-label="左键：返回">
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9.5 3.5 5 8l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <button class="key key-enter" data-k="enter" aria-label="中键：确认">
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <button class="key key-right" data-k="right" aria-label="右键：回主页">
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 7.5 8 3.5l5 4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M4.5 7.5V12h7V7.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <div class="control-slot" title="实体控件位置预留（待定）"></div>
      </div>
    </div>
    <div class="device-label">${label}</div>`;
    const shellImg = wrap.querySelector('.shell');
    const shellSrc = (v) => (v === 'default' ? './assets/shell/device_front.png' : `./assets/shell/device_${v}.png`);
    shellImg.src = shellSrc(store.get().settings.shell);
    store.subscribe(() => {
        const next = shellSrc(store.get().settings.shell);
        if (shellImg.getAttribute('src') !== next)
            shellImg.src = next;
    });
    const canvas = wrap.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
        wrap.querySelector('.device-shell').appendChild(Object.assign(document.createElement('p'), { textContent: '此浏览器不支持 Canvas', className: 'device-label' }));
        return wrap;
    }
    const loop = () => {
        // 标签页在后台时不绘制，省电也避免无意义的动画
        if (!document.hidden) {
            ctx.imageSmoothingEnabled = false;
            draw(ctx, store.get());
        }
        requestAnimationFrame(loop);
    };
    loop();
    // 屏幕手势：上下滑切项、轻点确认、左滑返回、右滑回主页
    let g = null;
    canvas.addEventListener('pointerdown', e => {
        const pe = e;
        canvas.setPointerCapture?.(pe.pointerId);
        g = { sx: pe.clientX, sy: pe.clientY, lastY: pe.clientY, t: Date.now(), acc: 0, steps: 0, active: true, axis: '' };
    });
    canvas.addEventListener('pointermove', e => {
        if (!g?.active)
            return;
        const pe = e;
        const dy = pe.clientY - g.lastY;
        // 先锁定主轴：斜向手势只执行一种动作
        if (!g.axis) {
            const dxa = Math.abs(pe.clientX - g.sx);
            const dya = Math.abs(pe.clientY - g.sy);
            if (Math.max(dxa, dya) >= 12)
                g.axis = dya >= dxa ? 'v' : 'h';
        }
        g.lastY = pe.clientY;
        if (g.axis === 'h')
            return;
        const rect = canvas.getBoundingClientRect();
        const scale = 240 / Math.max(1, rect.height); // 归一到 240 逻辑坐标，换显示尺寸手感一致
        g.acc += dy * scale;
        const { steps, rest } = consumeSteps(g.acc);
        if (steps > 0) {
            const dir = g.acc < 0 ? 1 : -1; // 上滑 = 下一项
            for (let i = 0; i < steps; i++)
                press(store, dir > 0 ? 'right' : 'left', 'short');
            g.steps += steps;
        }
        g.acc = rest / 1;
    });
    const endGesture = (e) => {
        if (!g?.active)
            return;
        const pe = e;
        const dx = pe.clientX - g.sx;
        const dy = pe.clientY - g.sy;
        const ms = Date.now() - g.t;
        const steps = g.steps;
        const rect0 = canvas.getBoundingClientRect();
        const scale0 = 240 / Math.max(1, rect0.height);
        const speed = Math.abs(dy * scale0) / Math.max(1, ms);
        const extra = steps > 0 ? inertiaSteps(speed) : 0;
        const dirLast = dy < 0 ? 1 : -1;
        g.active = false;
        if (steps > 0) {
            // 甩得快就多走几步，像有惯性
            for (let i = 0; i < extra; i++)
                press(store, dirLast > 0 ? 'right' : 'left', 'short');
            return;
        }
        const r = classifyGesture(dx, dy, ms);
        if (r.kind === 'home') { /* 已取消右滑回主页 */ }
        if (r.kind === 'tap') {
            const rect = canvas.getBoundingClientRect();
            const lx = ((pe.clientX - rect.left) / Math.max(1, rect.width)) * 240;
            const ly = ((pe.clientY - rect.top) / Math.max(1, rect.height)) * 240;
            tapAt(store, lx, ly);
        }
        else if (r.kind === 'back')
            goBack(store);
        else if (r.kind === 'home')
            goHome(store);
    };
    canvas.addEventListener('pointerup', endGesture);
    canvas.addEventListener('pointercancel', () => { if (g)
        g.active = false; });
    const isBowPage = () => {
        const st = store.get();
        return st.page === 'feature' && st.feature === 'F01';
    };
    const onboarded = () => store.get().onboarded;
    /* 功能页/设置页：左=返回、右=回首页（与固件一致）；只有菜单里左右用来选组/选项 */
    const actions = {
        left: () => ((store.get().page === 'feature' || store.get().page === 'settings') ? goBack(store) : press(store, 'left', 'short')),
        enter: () => (isBowPage() ? startBow(store) : press(store, 'enter', 'short')),
        right: () => (store.get().page === 'feature' ? goHome(store) : press(store, 'right', 'short')),
    };
    wrap.querySelectorAll('.key').forEach(btn => {
        const k = btn.dataset.k;
        let holdTimer;
        btn.addEventListener('pointerdown', e => {
            const pe = e;
            pe.currentTarget.setPointerCapture?.(pe.pointerId);
            /* 菜单里左键：短按推迟到松手（<800ms）才执行，长按则由 800ms 计时器接管 */
            pendingShortLeft = k === 'left' && store.get().page === 'menu';
            const st0 = store.get();
            pendingShortEnter = k === 'enter' && st0.page === 'feature' && st0.feature === 'F02'; /* 木鱼：松手才算短按 */
            if (!pendingShortLeft && !pendingShortEnter)
                actions[k]?.();
            btn.classList.add('pressed');
            if (!(k === 'enter' && isBowPage())) {
                holdTimer = setTimeout(() => {
                    holdTimer = undefined;
                    pendingShortLeft = false;
                    pendingShortEnter = false;
                    const cur = store.get();
                    /* 长按只在菜单（两级导航）与木鱼页（切钟鼓）里有意义 */
                    if (cur.page === 'menu' || (k === 'enter' && cur.feature === 'F02'))
                        press(store, k, 'long');
                }, 800);
            }
        });
        let pendingShortLeft = false;
        let pendingShortEnter = false;
        const endPress = () => {
            if (holdTimer) {
                clearTimeout(holdTimer);
                holdTimer = undefined;
            }
            if (pendingShortLeft) {
                pendingShortLeft = false;
                press(store, 'left', 'short');
            }
            if (pendingShortEnter) {
                pendingShortEnter = false;
                press(store, 'enter', 'short');
            }
            btn.classList.remove('pressed');
        };
        btn.addEventListener('pointerup', () => {
            if (k === 'enter' && isBowPage())
                cancelBow(store); // 未满 2 秒松开 = 取消
            endPress();
        });
        btn.addEventListener('pointercancel', endPress);
    });
    if (keyboard) {
        // 上下 = 移动（与旋钮一致），左 = 返回，右 = 回主页
        const map = { ArrowUp: 'left', ArrowDown: 'right', Enter: 'enter' };
        const isTyping = (t) => {
            const el = t;
            if (!el)
                return false;
            const tag = el.tagName;
            // 设备模拟键也是 BUTTON，不能算输入框，否则点过键帽后键盘调试会失效
            if (tag === 'BUTTON' && el.closest('.device-shell'))
                return false;
            return tag === 'INPUT' || tag === 'BUTTON' || tag === 'SELECT' || tag === 'TEXTAREA' || el.isContentEditable;
        };
        let heldByKeyboard = false;
        window.addEventListener('keydown', e => {
            if (isTyping(e.target))
                return;
            const k = map[e.key];
            if (!k) {
                if (e.key === 'Escape' || e.key === 'ArrowLeft') {
                    goBack(store);
                    e.preventDefault();
                }
                else if (e.key === 'ArrowRight') {
                    goHome(store);
                    e.preventDefault();
                }
                return;
            }
            if (e.repeat)
                return;
            e.preventDefault();
            if (k === 'enter' && isBowPage())
                startBow(store);
            else
                press(store, k, 'short');
            if (k === 'enter' && isBowPage())
                heldByKeyboard = true;
        });
        window.addEventListener('keyup', e => {
            if (isTyping(e.target))
                return;
            if (e.key === 'Enter' && heldByKeyboard) {
                heldByKeyboard = false;
                cancelBow(store);
            }
        });
    }
    return wrap;
}
