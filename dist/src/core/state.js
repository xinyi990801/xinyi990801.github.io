export const SCHEMA_VERSION = 2;
const todayKey = (t = Date.now()) => {
    const d = new Date(t);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const today = () => todayKey(Date.now());
export function emptyDevice(deviceId) {
    return {
        schemaVersion: SCHEMA_VERSION,
        updatedAt: Date.now(),
        rev: 0,
        deviceId,
        onboarded: false,
        page: 'home',
        menuIndex: 0,
        bellMode: false,
        menuLevel: 0,
        menuGroup: 0,
        feature: null,
        featureCursor: 0,
        bow: { todayKey: today(), today: 0, total: 0 },
        woodfish: { todayKey: today(), today: 0, total: 0 },
        lotus: { plantedAt: today(), stage: 0, themeId: 'LT-01', unlocked: ['LT-01', 'LT-02', 'LT-03'], decorations: [], patterns: [] },
        fortune: { todayId: 'JY-001', lastIds: [], favorites: [], currentId: null },
        lamp: null,
        meditation: null,
        sutra: { state: 'stopped', trackId: 'SUTRA-01', mode: 'single', timerMinutes: 5, timerEndAt: null, startedAt: 0, positionMs: 0 },
        meditationMinutes: 0,
        cloud: { bound: false, lastSyncAt: null },
        stamps: [],
        visits: [],
        received: [],
        exchangeCount: 0,
        settings: { volume: 3, muted: false, vibration: true, brightness: 4, shell: 'default' },
        battery: 82,
        clockOffsetMs: 0,
        reminder: { morning: '06:00', evening: '18:00', sound: false },
        notified: { morning: null, evening: null, lowBattery: false },
        ui: { confirm: null, detail: null, lampAudio: false, medAudio: 0, onboardStep: 0, f05Mode: 'terminal', qr: null, exchange: null },
    };
}
export class Store {
    constructor(key, seed) {
        this.key = key;
        this.listeners = new Set();
        this.saveTimer = null;
        this.dirty = false; // 只有真正改过才写盘，避免空标签页覆盖别的标签页的新数据
        /** 未落盘的修改（含发生时间），冲突时按时间重放，避免丢更新 */
        this.pending = [];
        /** 存储写入失败（配额满 / 隐私模式）时的回调，最多触发一次 */
        this.onPersistError = null;
        this.persistFailed = false;
        this.get = () => this.state;
        this.subscribe = (fn) => {
            this.listeners.add(fn);
            return () => this.listeners.delete(fn);
        };
        this.update = (fn) => {
            const next = fn(this.state) ?? this.state;
            // 单调递增，避免同一毫秒内的两次修改分不出先后
            const at = Math.max(Date.now(), (this.state.updatedAt ?? 0) + 1);
            next.updatedAt = at;
            this.pending.push({ at, fn });
            if (this.pending.length > 100)
                this.pending.shift();
            this.state = next;
            this.dirty = true;
            this.listeners.forEach(l => l());
            this.scheduleSave();
        };
        this.flush = () => {
            if (!this.dirty)
                return;
            this.dirty = false;
            this.persist();
        };
        this.reset = () => {
            localStorage.removeItem(this.key);
            this.state = emptyDevice(this.key);
            this.listeners.forEach(l => l());
        };
        this.state = load(key) ?? seed ?? emptyDevice(key);
        this.baseRev = this.state.rev ?? 0;
    }
    scheduleSave() {
        if (this.saveTimer)
            clearTimeout(this.saveTimer);
        this.saveTimer = setTimeout(() => {
            if (!this.dirty)
                return;
            this.dirty = false;
            this.persist();
        }, 300);
    }
    /**
     * 写盘。用 rev 做乐观并发：
     * 远端 rev 与本地记录的 baseRev 不一致，说明别人写过——先采纳远端，再重放本地未落盘的改动。
     */
    persist() {
        try {
            const raw = localStorage.getItem(this.key);
            if (raw) {
                const remote = JSON.parse(raw);
                const remoteRev = typeof remote.rev === 'number' ? remote.rev : 0;
                if (remoteRev !== this.baseRev) {
                    const adopted = sanitize(remote, this.key, false);
                    const cur = this.state;
                    let merged = {
                        ...adopted,
                        page: cur.page, menuIndex: cur.menuIndex, menuLevel: cur.menuLevel, menuGroup: cur.menuGroup, bellMode: cur.bellMode, feature: cur.feature,
                        featureCursor: cur.featureCursor, ui: cur.ui,
                        lamp: cur.lamp, meditation: cur.meditation, sutra: cur.sutra,
                        rev: remoteRev + 1,
                        updatedAt: Math.max(Date.now(), (remote.updatedAt ?? 0) + 1),
                    };
                    for (const op of this.pending) {
                        try {
                            const r = op.fn(merged);
                            if (r)
                                merged = r;
                        }
                        catch {
                            /* 单条失败不影响其余 */
                        }
                    }
                    this.pending = [];
                    this.state = merged;
                    this.baseRev = merged.rev;
                    localStorage.setItem(this.key, JSON.stringify(merged));
                    this.listeners.forEach(l => l());
                    return;
                }
            }
            if (this.pending.length === 0)
                return;
            this.state.rev = this.baseRev + 1;
            this.state.updatedAt = Math.max(Date.now(), (this.state.updatedAt ?? 0));
            this.baseRev = this.state.rev;
            this.pending = [];
            localStorage.setItem(this.key, JSON.stringify(this.state));
        }
        catch {
            // 配额满或隐私模式：保留内存值，只提示一次
            if (!this.persistFailed) {
                this.persistFailed = true;
                this.onPersistError?.();
            }
        }
    }
}
function sanitize(parsed, key, resetSession = true) {
    const base = emptyDevice(key);
    if (typeof parsed.schemaVersion !== 'number')
        parsed.schemaVersion = SCHEMA_VERSION;
    if (typeof parsed.exchangeCount !== 'number')
        parsed.exchangeCount = 0;
    parsed.lotus = { ...base.lotus, ...(parsed.lotus ?? {}) };
    parsed.settings = { ...base.settings, ...(parsed.settings ?? {}) };
    parsed.fortune = { ...base.fortune, ...(parsed.fortune ?? {}) };
    parsed.notified = { ...base.notified, ...(parsed.notified ?? {}) };
    parsed.bow = { ...base.bow, ...(typeof parsed.bow === 'object' && parsed.bow ? parsed.bow : {}) };
    parsed.woodfish = { ...base.woodfish, ...(typeof parsed.woodfish === 'object' && parsed.woodfish ? parsed.woodfish : {}) };
    // 防御：localStorage 可能被手改或来自更早的版本，数组/数字类型不对会让渲染崩溃
    const arr = (v) => (Array.isArray(v) ? v : []);
    parsed.stamps = arr(parsed.stamps);
    parsed.visits = arr(parsed.visits);
    parsed.received = arr(parsed.received);
    parsed.fortune.favorites = arr(parsed.fortune.favorites);
    parsed.fortune.lastIds = arr(parsed.fortune.lastIds);
    parsed.lotus.unlocked = arr(parsed.lotus.unlocked);
    parsed.lotus.decorations = arr(parsed.lotus.decorations);
    parsed.lotus.patterns = arr(parsed.lotus.patterns);
    if (typeof parsed.battery !== 'number')
        parsed.battery = base.battery;
    if (typeof parsed.meditationMinutes !== 'number')
        parsed.meditationMinutes = 0;
    if (typeof parsed.updatedAt !== 'number')
        parsed.updatedAt = 0;
    if (typeof parsed.rev !== 'number')
        parsed.rev = 0;
    parsed.sutra = {
        ...base.sutra,
        ...(typeof parsed.sutra === 'object' && parsed.sutra ? parsed.sutra : {}),
        state: 'stopped', timerEndAt: null, positionMs: 0, startedAt: 0,
    };
    if (!['single', 'loop', 'timer'].includes(parsed.sutra.mode))
        parsed.sutra.mode = 'single';
    if (typeof parsed.sutra.timerMinutes !== 'number')
        parsed.sutra.timerMinutes = 5;
    if (resetSession) {
        // 启动/换标签页接管时：回主场景，不恢复临时会话
        parsed.page = 'home';
        parsed.feature = null;
        parsed.menuIndex = 0;
        parsed.menuLevel = 0;
        parsed.menuGroup = 0;
        parsed.featureCursor = 0;
        parsed.lamp = null;
        parsed.meditation = null;
        parsed.ui = { ...base.ui };
    }
    if (parsed.menuLevel !== 0 && parsed.menuLevel !== 1)
        parsed.menuLevel = 0;
    if (typeof parsed.menuGroup !== 'number' || parsed.menuGroup < 0 || parsed.menuGroup > 5)
        parsed.menuGroup = 0;
    if (typeof parsed.menuIndex !== 'number' || parsed.menuIndex < 0)
        parsed.menuIndex = 0;
    parsed.schemaVersion = SCHEMA_VERSION;
    return { ...base, ...parsed };
}
function load(key) {
    try {
        const raw = localStorage.getItem(key);
        if (!raw)
            return null;
        return sanitize(JSON.parse(raw), key);
    }
    catch {
        return null;
    }
}
export function sceneOf(d) {
    const h = d.getHours();
    if (h >= 5 && h < 8)
        return 'dawn';
    if (h >= 8 && h < 17)
        return 'day';
    if (h >= 17 && h < 20)
        return 'dusk';
    return 'night';
}
export function lotusStage(plantedAt, d = new Date()) {
    // 用 UTC 日期差，避免夏令时导致 47/49 小时的一天被算错
    const [py, pm, pd] = plantedAt.split('-').map(Number);
    const start = Date.UTC(py, (pm || 1) - 1, pd || 1);
    const nowUtc = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
    const day = Math.floor((nowUtc - start) / 86400000) + 1;
    if (day >= 21)
        return 4;
    if (day >= 14)
        return 3;
    if (day >= 7)
        return 2;
    if (day >= 3)
        return 1;
    return 0;
}
export const STAGES = ['莲子', '萌芽', '花苞', '绽放', '盛莲'];
