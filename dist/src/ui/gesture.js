/**
 * 屏幕手势分类。
 *
 * 上下滑 = 上一项 / 下一项；轻点 = 确认；左滑 = 返回；右滑 = 回主页。
 * 手势只做判定，动作由调用方执行。
 */
export const STEP_PX = 26; // 滑多少像素走一项
export const SWIPE_MIN = 18; // 竖向滑动的起判阈值
export const HSWIPE_MIN = 45; // 横向滑动阈值
export const TAP_MAX_MS = 320;
export const TAP_MAX_PX = 10;
/** 从累计位移里取出整步数，返回剩余位移（绝对值一定小于 STEP_PX） */
export function consumeSteps(acc, stepPx = STEP_PX) {
    const n = Math.trunc(Math.abs(acc) / stepPx);
    const rest = acc - Math.sign(acc) * n * stepPx;
    return { steps: n, rest };
}
/** 甩动的惯性步数：按逻辑像素/毫秒的速度追加 0–3 步 */
export function inertiaSteps(pxPerMs) {
    if (!Number.isFinite(pxPerMs) || pxPerMs <= 0.25)
        return 0;
    return Math.min(3, Math.max(0, Math.floor((pxPerMs - 0.25) * 6)));
}
/**
 * 根据一次滑动的位移与时长判定动作。
 * dy > 0 表示手指向下滑（内容跟着往下，等于回到上一项）。
 */
export function classifyGesture(dx, dy, ms) {
    const adx = Math.abs(dx);
    const ady = Math.abs(dy);
    if (adx <= TAP_MAX_PX && ady <= TAP_MAX_PX && ms <= TAP_MAX_MS)
        return { kind: 'tap', steps: 0 };
    if (ady > adx * 1.25 && ady >= SWIPE_MIN) {
        const steps = Math.max(1, Math.floor(ady / STEP_PX));
        return { kind: dy < 0 ? 'next' : 'prev', steps };
    }
    // 只保留左滑返回；右滑回主页容易误触，已取消（回主页用右键）
    if (adx > ady * 1.25 && adx >= HSWIPE_MIN && dx < 0) {
        return { kind: 'back', steps: 0 };
    }
    return { kind: 'none', steps: 0 };
}
