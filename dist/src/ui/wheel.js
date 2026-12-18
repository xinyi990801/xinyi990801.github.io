/**
 * 转经轮滚动控件（页面右上角）。
 *
 * - 八个珠子围成一圈，随页面滚动旋转
 * - 按住上下拖动 → 页面上下滚动；拖得越远转得越多
 * - 单击回到顶部，Home/End 键到底/到顶
 * - 尊重 prefers-reduced-motion
 */
export const BEAD_COUNT = 8;
/** 滚动距离 → 旋转角度（度/像素） */
export const ANGLE_PER_PX = 0.45;
export function wheelAngle(scrollY) {
    return scrollY * ANGLE_PER_PX;
}
export function scrollRatio(scrollY, scrollHeight, innerHeight) {
    // 某些环境（无布局的 DOM、iframe）拿不到高度，按「未滚动」处理
    const h = Number.isFinite(scrollHeight) ? scrollHeight : 0;
    const ih = Number.isFinite(innerHeight) ? innerHeight : 0;
    const max = Math.max(1, h - ih);
    const y = Number.isFinite(scrollY) ? scrollY : 0;
    return Math.min(1, Math.max(0, y / max));
}
export function mountBeadWheel() {
    const el = document.createElement('div');
    el.className = 'bead-wheel';
    el.tabIndex = 0;
    el.setAttribute('role', 'scrollbar');
    el.setAttribute('aria-label', '页面滚动：按住上下拖动，单击回到顶部');
    el.setAttribute('aria-orientation', 'vertical');
    const ring = document.createElement('div');
    ring.className = 'bead-ring';
    for (let i = 0; i < BEAD_COUNT; i++) {
        const bead = document.createElement('i');
        bead.className = 'bead';
        bead.style.transform = `rotate(${(360 / BEAD_COUNT) * i}deg) translateY(-22px)`;
        ring.appendChild(bead);
    }
    const hub = document.createElement('span');
    hub.className = 'bead-hub';
    el.append(ring, hub);
    let angle = wheelAngle(window.scrollY);
    let dragging = false;
    let lastY = 0;
    let moved = 0;
    const paint = () => {
        ring.style.transform = `rotate(${angle}deg)`;
        const r = scrollRatio(window.scrollY, document.documentElement.scrollHeight, window.innerHeight);
        el.setAttribute('aria-valuenow', String(Math.round(r * 100)));
        el.classList.toggle('at-top', r <= 0.001);
    };
    const syncFromPage = () => {
        if (dragging)
            return;
        angle = wheelAngle(window.scrollY);
        paint();
    };
    window.addEventListener('scroll', syncFromPage, { passive: true });
    window.addEventListener('resize', syncFromPage);
    el.addEventListener('pointerdown', e => {
        dragging = true;
        moved = 0;
        lastY = e.clientY;
        el.setPointerCapture?.(e.pointerId);
        el.classList.add('dragging');
        e.preventDefault();
    });
    el.addEventListener('pointermove', e => {
        if (!dragging)
            return;
        const dy = e.clientY - lastY;
        lastY = e.clientY;
        moved += Math.abs(dy);
        angle -= dy * ANGLE_PER_PX * 1.8;
        window.scrollBy(0, -dy);
        paint();
    });
    const stop = () => {
        dragging = false;
        el.classList.remove('dragging');
    };
    el.addEventListener('pointerup', stop);
    el.addEventListener('pointercancel', stop);
    el.addEventListener('click', () => {
        if (moved > 6)
            return; // 拖动结束时不算单击
        const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    });
    el.addEventListener('keydown', e => {
        const step = window.innerHeight * 0.8;
        if (e.key === 'ArrowDown') {
            window.scrollBy(0, 80);
            e.preventDefault();
        }
        else if (e.key === 'ArrowUp') {
            window.scrollBy(0, -80);
            e.preventDefault();
        }
        else if (e.key === 'PageDown') {
            window.scrollBy(0, step);
            e.preventDefault();
        }
        else if (e.key === 'PageUp') {
            window.scrollBy(0, -step);
            e.preventDefault();
        }
        else if (e.key === 'Home') {
            window.scrollTo({ top: 0 });
            e.preventDefault();
        }
        else if (e.key === 'End') {
            window.scrollTo({ top: document.documentElement.scrollHeight });
            e.preventDefault();
        }
    });
    paint();
    return el;
}
