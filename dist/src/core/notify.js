/** 默认静默时段：22:00–06:00 */
export const QUIET_START = 22;
export const QUIET_END = 6;
function supported() {
    return typeof window !== 'undefined' && 'Notification' in window;
}
function inQuietHours(hour, start, end) {
    return start <= end ? hour >= start && hour < end : hour >= start || hour < end;
}
/** 当前授权状态：'granted' | 'denied' | 'default' | 'unsupported' */
export function notifyPermission() {
    if (!supported())
        return 'unsupported';
    return Notification.permission;
}
/** 需要用户手势时调用；返回是否已授权 */
export async function requestNotifyPermission() {
    if (!supported())
        return false;
    if (Notification.permission === 'granted')
        return true;
    if (Notification.permission === 'denied')
        return false;
    try {
        const res = await Notification.requestPermission();
        return res === 'granted';
    }
    catch {
        return false;
    }
}
/**
 * 弹一条系统通知。返回 true 表示真的弹了。
 * 条件：已授权 + 页面不可见 + 不在静默时段。
 */
export function notify(p, env = {}) {
    if (!supported())
        return false;
    if (Notification.permission !== 'granted')
        return false;
    const hidden = env.hidden ?? (typeof document !== 'undefined' ? document.hidden : false);
    if (!hidden)
        return false;
    const now = env.now ?? new Date();
    if (inQuietHours(now.getHours(), env.quietStart ?? QUIET_START, env.quietEnd ?? QUIET_END))
        return false;
    try {
        new Notification(p.title, { body: p.body, tag: p.tag ?? 'yinian', silent: true });
        return true;
    }
    catch {
        return false;
    }
}
