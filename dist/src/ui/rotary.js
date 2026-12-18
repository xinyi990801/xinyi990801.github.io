/**
 * 念珠计数器（实体入力）。
 *
 * 真机是一小串念珠卡在机身右侧的滑槽里：拇指把一颗珠子推过中间的卡点，
 * 就算走过一格；数满 10 颗自动回位。这里用纵向拖动模拟：
 * 向下推 = 计数 +1（下一项），向上拨回 = 计数 −1（上一项）。
 */
export const BEAD_COUNT = 10;
export const DRAG_PER_BEAD = 20;
/** 拖动距离换算成推过的珠子数（正 = 向下推，负 = 向上拨回） */
export function detentsFromDrag(totalPx) {
    return Math.trunc(totalPx / DRAG_PER_BEAD);
}
export function attachRotary(el, opts) {
    let count = 0;
    let acc = 0;
    let dragging = false;
    let lastY = 0;
    const beads = () => Array.from(el.querySelectorAll('.counter-bead'));
    const num = () => el.querySelector('.counter-num');
    const paint = () => {
        // 推过去的珠子沉到下方（金色），没推的留在上方（暗色）
        beads().forEach((b, i) => {
            b.classList.toggle('passed', i >= BEAD_COUNT - count);
            b.classList.toggle('next', i === BEAD_COUNT - count - 1);
        });
        const n = num();
        if (n)
            n.textContent = String(count);
        el.setAttribute('aria-valuenow', String(count));
    };
    const apply = (delta) => {
        const before = count;
        count = Math.max(0, Math.min(BEAD_COUNT, count + delta));
        const dir = delta > 0 ? 1 : -1;
        if (count !== before)
            opts.onStep(dir);
        if (count === BEAD_COUNT) {
            // 数满十颗：视觉上停顿一下再回位
            setTimeout(() => { count = 0; paint(); opts.onCount?.(count); }, 450);
        }
        paint();
        opts.onCount?.(count);
    };
    el.addEventListener('pointerdown', e => {
        dragging = true;
        acc = 0;
        lastY = e.clientY;
        el.setPointerCapture?.(e.pointerId);
        el.classList.add('turning');
        e.preventDefault();
    });
    el.addEventListener('pointermove', e => {
        if (!dragging)
            return;
        const dy = e.clientY - lastY;
        acc += dy;
        lastY = e.clientY;
        let n = detentsFromDrag(acc);
        while (n !== 0) {
            const dir = n > 0 ? 1 : -1;
            apply(dir);
            acc -= dir * DRAG_PER_BEAD;
            n = detentsFromDrag(acc);
        }
        const t = el.querySelector('.counter-string');
        if (t)
            t.style.transform = `translateY(${Math.max(-8, Math.min(8, acc * 0.35))}px)`;
    });
    const stop = () => {
        if (!dragging)
            return;
        dragging = false;
        el.classList.remove('turning');
        acc = 0;
        const t = el.querySelector('.counter-string');
        if (t)
            t.style.transform = 'translateY(0)';
    };
    el.addEventListener('pointerup', stop);
    el.addEventListener('pointercancel', stop);
    el.addEventListener('wheel', e => {
        e.preventDefault();
        apply(e.deltaY > 0 ? 1 : -1);
    }, { passive: false });
    paint();
    return { destroy: () => stop() };
}
