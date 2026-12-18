import { today, lotusStage } from './state.js';
import { FORTUNES, STAMPS, LOTUS_THEMES, LOTUS_DECOS, LOTUS_PATTERNS, TEMPLES } from '../data/content.js';
import { audio } from './audio.js';
import { notify } from './notify.js';
import { startExchange, confirmExchange, tickExchange, cancelExchange, drainEvents } from './net.js';
import { bleExchangeSupported, exchangeOverBle } from './bleExchange.js';
let bgOwner = '';
export const rt = {
    holdStart: 0,
    holdKey: '',
    holdDevice: '',
    bowStart: 0,
    bowDevice: '',
    bellStart: 0,
    drumStart: 0,
    stampStart: 0,
    fortuneStart: 0,
    woodfishStart: 0,
    toasts: {},
    now: Date.now(),
};
export const FEATURES = [
    { id: 'F01', name: '电子磕头', group: '礼敬' },
    { id: 'F02', name: '电子木鱼', group: '礼敬' },
    { id: 'F04', name: '掌上供灯', group: '礼敬' },
    { id: 'F03', name: '摇签吉言', group: '吉言' },
    { id: 'F06', name: '莲花养成', group: '莲境' },
    { id: 'F07', name: '静心时刻', group: '莲境' },
    { id: 'F08', name: '晨钟暮鼓', group: '莲境' },
    { id: 'F12', name: '心经播放', group: '莲境' },
    { id: 'F05', name: '寺庙集章', group: '寻访' },
    { id: 'F09', name: '寺庙图鉴', group: '寻访' },
    { id: 'F11', name: '设备互碰', group: '有缘' },
    { id: 'F10', name: '手机同步', group: '有缘' },
];
/** 两级菜单：组 → 项目（钟鼓并入木鱼，不再单独出现） */
export const MENU_GROUPS = [
    { name: '礼敬', ids: ['F01', 'F02', 'F04', 'F12'] },
    { name: '吉言', ids: ['F03'] },
    { name: '莲境', ids: ['F06', 'F07'] },
    { name: '寻访', ids: ['F05', 'F09'] },
    { name: '有缘', ids: ['F11', 'F10'] },
    { name: '系统', ids: [] },
];
/** 背景音统一入口：供灯联动 / 静心陪伴 / 心经播放共用一个 L2 实例 */
export function bgStart(s, kind, minutes) {
    s.update(d => {
        d.sutra.state = 'playing';
        d.sutra.startedAt = Date.now();
        d.sutra.positionMs = 0;
        d.sutra.trackId = kind === 'sutra' ? 'SUTRA-01' : 'NATURE-01';
        d.sutra.timerEndAt = minutes ? Date.now() + minutes * 60000 : null;
    });
    bgOwner = s.get().deviceId;
    if (kind === 'sutra' && audio.startSutra()) {
        // 真实心经音频；缺失时 startSutra 内部已回退
    }
    else {
        audio.startBgm();
    }
}
export function bgStop(s) {
    // 只停自己发起的音源，避免一台设备把另一台的声音掐掉
    if (bgOwner && bgOwner !== s.get().deviceId)
        return;
    bgOwner = '';
    s.update(d => {
        if (d.sutra.state === 'playing')
            d.sutra.positionMs = Date.now() - d.sutra.startedAt;
        d.sutra.state = 'stopped';
        d.sutra.timerEndAt = null;
    });
    audio.pauseSutra();
    audio.stopBgm();
}
export const featureName = (id) => FEATURES.find(f => f.id === id)?.name ?? '';
/** 每日吉言：按本地日期做确定性映射，同一天所有设备一致 */
export function dailyFortuneId(dateKey = today()) {
    let h = 2166136261;
    for (const ch of dateKey) {
        h ^= ch.charCodeAt(0);
        h = Math.imul(h, 16777619);
    }
    const idx = Math.abs(h) % FORTUNES.length;
    return FORTUNES[idx].id;
}
export function toast(s, text) {
    // 按设备隔离：否则 A 的提示会出现在 B 的屏幕上
    rt.toasts[s.get().deviceId] = { text, until: Date.now() + 1800 };
    s.update(() => { });
}
const vibrate = (s) => {
    if (!s.get().settings.vibration)
        return;
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator)
        navigator.vibrate?.(40);
};
/* ---------------- 导航 ---------------- */
/** 返回上一级：浮层优先关闭，其次 功能页 → 菜单 → 主场景 */
/** 触屏点击：按落点命中目标，而不是一律确认当前高亮项 */
export function tapAt(s, x, y) {
    const st = s.get();
    if (st.ui.confirm)
        return; // 危险浮层只认中键确认/左键取消，避免误触
    if (st.ui.detail) {
        s.update(d => { d.ui.detail = null; });
        return;
    }
    if (st.page === 'home') {
        s.update(d => { d.page = 'menu'; });
        audio.sfx('key');
        return;
    }
    if (st.page === 'menu') {
        if (x < 12 || x > 228)
            return;
        if ((st.menuLevel ?? 0) === 0) {
            for (let i = 0; i < MENU_GROUPS.length; i++) {
                const top = 32 + i * 30;
                if (y >= top && y <= top + 26) {
                    s.update(d => { d.menuGroup = i; d.menuLevel = i === MENU_GROUPS.length - 1 ? 0 : 1; d.menuIndex = 0; if (i === MENU_GROUPS.length - 1) {
                        d.page = 'settings';
                        d.featureCursor = 0;
                    } });
                    audio.sfx('key');
                    return;
                }
            }
            return;
        }
        const ids = MENU_GROUPS[st.menuGroup].ids;
        for (let i = 0; i < ids.length; i++) {
            const top = 30 + i * 40;
            if (y >= top && y <= top + 34) {
                s.update(d => { d.menuIndex = i; d.page = 'feature'; d.feature = ids[i]; d.featureCursor = 0; });
                audio.sfx('key');
                return;
            }
        }
        return;
    }
    if (st.page === 'settings') {
        if (x < 12 || x > 228)
            return;
        for (let i = 0; i < 8; i++) {
            const top = 28 + i * 27;
            if (y >= top && y <= top + 22) {
                s.update(d => { d.featureCursor = i; });
                toggleSetting(s);
                return;
            }
        }
        return;
    }
    if (st.page === 'feature') {
        if (st.feature === 'F01') {
            toast(s, '按住中键 2 秒完成礼敬');
            return;
        }
        if (st.feature === 'F08') {
            // 五行列表：点哪行选哪行再执行
            for (let i = 0; i < 5; i++) {
                const top = 54 + i * 28;
                if (y >= top && y <= top + 22 && x >= 30 && x <= 210) {
                    s.update(d => { d.featureCursor = i; });
                    press(s, 'enter', 'short');
                    return;
                }
            }
            return;
        }
        if (st.feature === 'F02') {
            if (y > 90 && y < 205)
                press(s, 'enter', 'short');
            return;
        }
        if (st.feature === 'F04' && !st.lamp) {
            for (let i = 0; i < 6; i++) {
                const top = 64 + i * 22;
                if (y >= top && y <= top + 18 && x >= 34 && x <= 206) {
                    s.update(d => { d.featureCursor = i; });
                    press(s, 'enter', 'short');
                    return;
                }
            }
            return;
        }
        if (st.feature === 'F07' && !st.meditation) {
            for (let i = 0; i < 4; i++) {
                const top = 66 + i * 26;
                if (y >= top && y <= top + 20 && x >= 40 && x <= 200) {
                    s.update(d => { d.featureCursor = i; });
                    press(s, 'enter', 'short');
                    return;
                }
            }
            if (y >= 176 && y <= 196 && x >= 40 && x <= 200) {
                press(s, 'right', 'short');
                press(s, 'enter', 'short');
                return;
            }
            return;
        }
        if (st.feature === 'F12') {
            // 上滑切模式（与提示一致），其余区域播放/暂停
            if (y > 150 && y < 200)
                press(s, 'right', 'short');
            else
                press(s, 'enter', 'short');
            return;
        }
        if (st.feature === 'F09') {
            if (y > 155) {
                press(s, 'enter', 'short');
                return;
            }
            if (x < 60)
                press(s, 'left', 'short');
            else if (x > 180)
                press(s, 'right', 'short');
            return;
        }
        if (st.feature === 'F03' || st.feature === 'F05' || st.feature === 'F11') {
            press(s, 'enter', 'short');
            return;
        }
        if (st.feature === 'F06') {
            if (x < 60)
                press(s, 'left', 'short');
            else if (x > 180)
                press(s, 'right', 'short');
            else
                press(s, 'enter', 'short');
            return;
        }
        press(s, 'enter', 'short');
    }
}
/** 礼敬：按下开始，按住满 2 秒才计数；松开或离开页面即取消 */
export function startBow(s) {
    const st = s.get();
    if (st.page !== 'feature' || st.feature !== 'F01')
        return;
    rt.bowStart = Date.now();
    rt.bowDevice = st.deviceId;
}
export function cancelBow(s) {
    if (rt.bowDevice !== s.get().deviceId)
        return;
    rt.bowStart = 0;
    rt.bowDevice = '';
}
export function goBack(s) {
    cancelBow(s);
    const st = s.get();
    // 互碰会话是双边的，返回时必须走取消流程通知对方
    if (st.ui.exchange) {
        cancelExchange(s);
        audio.sfx('key');
        return;
    }
    let changed = false;
    s.update(d => {
        if (d.ui.confirm) {
            d.ui.confirm = null;
            changed = true;
            return;
        }
        if (d.ui.detail) {
            d.ui.detail = null;
            changed = true;
            return;
        }
        if (d.page === 'feature') {
            d.page = 'menu';
            d.feature = null;
            changed = true;
        }
        else if (d.page === 'settings') {
            d.page = 'menu';
            changed = true;
        }
        else if (d.page === 'menu') {
            if (d.menuLevel === 1)
                d.menuLevel = 0;
            else
                d.page = 'home';
            changed = true;
        }
    });
    if (changed)
        audio.sfx('key'); // 已在最顶层就不出声，避免“按了没反应还有声音”
}
/** 一键回主场景：关闭浮层、取消进行中的互碰 */
export function goHome(s) {
    cancelBow(s);
    const st = s.get();
    if (st.ui.exchange)
        cancelExchange(s);
    s.update(d => {
        d.ui.confirm = null;
        d.ui.detail = null;
        d.page = 'home';
        d.feature = null;
        d.menuLevel = 0;
    });
    audio.sfx('key');
}
export function press(s, key, kind = 'short') {
    const st = s.get();
    if (!st.onboarded) {
        onboard(s, key);
        return;
    }
    if (st.ui.detail) {
        if (key === 'enter' || key === 'left')
            s.update(d => { d.ui.detail = null; });
        return; // 移动键不关闭详情
    }
    if (st.ui.confirm) {
        if (key === 'enter') {
            const kind = st.ui.confirm.kind;
            s.update(d => {
                if (kind === 'clear') {
                    d.bow.today = 0;
                    d.bow.total = 0;
                    d.woodfish.today = 0;
                    d.woodfish.total = 0;
                }
                if (kind === 'lamp')
                    d.lamp = null;
                d.ui.confirm = null;
            });
            if (kind === 'lamp') {
                bgStop(s);
                toast(s, '供灯已结束');
            }
            else
                toast(s, '已清零');
            audio.sfx('done');
        }
        else if (key === 'left') {
            s.update(d => { d.ui.confirm = null; });
        }
        return; // 移动键不处理，避免误关确认框
    }
    if (st.page === 'home') {
        // 保留上次停留的菜单项，常去的功能不用每次重新翻
        if (key === 'enter')
            s.update(d => { d.page = 'menu'; d.menuLevel = 0; });
        return;
    }
    if (st.page === 'menu') {
        if (kind === 'long' && key === 'left') {
            if ((st.menuLevel ?? 0) === 0) {
                s.update(d => { d.page = 'home'; });
            }
            else {
                s.update(d => { d.menuLevel = 0; });
            }
            audio.sfx('key');
            return;
        }
        if ((st.menuLevel ?? 0) === 0) {
            if (key === 'left')
                s.update(d => { d.menuGroup = (d.menuGroup + MENU_GROUPS.length - 1) % MENU_GROUPS.length; });
            if (key === 'right')
                s.update(d => { d.menuGroup = (d.menuGroup + 1) % MENU_GROUPS.length; });
            if (key === 'enter') {
                if (MENU_GROUPS[st.menuGroup].name === '系统')
                    s.update(d => { d.page = 'settings'; d.featureCursor = 0; });
                else
                    s.update(d => { d.menuLevel = 1; d.menuIndex = 0; });
            }
            audio.sfx('key');
            return;
        }
        const ids = MENU_GROUPS[st.menuGroup].ids;
        if (key === 'left')
            s.update(d => { d.menuIndex = (d.menuIndex + ids.length - 1) % ids.length; });
        if (key === 'right')
            s.update(d => { d.menuIndex = (d.menuIndex + 1) % ids.length; });
        if (key === 'enter') {
            s.update(d => { d.page = 'feature'; d.feature = ids[d.menuIndex]; d.featureCursor = 0; });
            audio.sfx('key');
        }
        return;
    }
    if (st.page === 'settings') {
        const items = 8;
        if (key === 'left')
            s.update(d => { d.featureCursor = (d.featureCursor + items - 1) % items; });
        if (key === 'right')
            s.update(d => { d.featureCursor = (d.featureCursor + 1) % items; });
        if (key === 'enter')
            toggleSetting(s);
        return;
    }
    if (st.page === 'feature' && st.feature) {
        featureInput(s, st.feature, key, kind);
    }
}
/** 首次开机四步引导：亮相 / 校时 / 生成莲子 / 操作提示 */
function onboard(s, key) {
    const st = s.get();
    const step = st.ui.onboardStep;
    if (step === 0) {
        s.update(d => { d.ui.onboardStep = 1; });
        return;
    }
    if (step === 1) {
        // 左键跳过校时，中键按当前系统时间
        s.update(d => { d.clockOffsetMs = 0; d.ui.onboardStep = 2; });
        toast(s, '时间已就绪');
        return;
    }
    if (step === 2) {
        if (key === 'enter') {
            s.update(d => { d.lotus.plantedAt = today(); d.lotus.stage = 0; d.ui.onboardStep = 3; });
            audio.sfx('done');
        }
        return;
    }
    if (step === 3) {
        s.update(d => { d.onboarded = true; d.page = 'home'; });
        audio.sfx('key');
    }
}
function toggleSetting(s) {
    const st = s.get();
    const i = st.featureCursor;
    switch (i) {
        case 0: {
            s.update(d => { d.cloud.bound = !d.cloud.bound; d.cloud.lastSyncAt = d.cloud.bound ? Date.now() : d.cloud.lastSyncAt; });
            toast(s, s.get().cloud.bound ? '已连接手机' : '已断开连接');
            break;
        }
        case 1: {
            s.update(d => { d.clockOffsetMs = 0; });
            toast(s, '已按系统时间校准');
            break;
        }
        case 2: {
            s.update(d => { d.settings.volume = (d.settings.volume % 5) + 1; });
            audio.setVolume(s.get().settings.volume);
            toast(s, `音量 ${s.get().settings.volume}/5`);
            break;
        }
        case 3: {
            s.update(d => { d.settings.vibration = !d.settings.vibration; });
            toast(s, s.get().settings.vibration ? '震动：开' : '震动：关');
            break;
        }
        case 4: {
            toast(s, `电量 ${s.get().battery}%`);
            break;
        }
        case 5: {
            toast(s, `固件 0.1.0 · 数据 v${s.get().schemaVersion}`);
            break;
        }
        case 6: {
            const order = ['default', 'walnut', 'ivory', 'amber'];
            s.update(d => {
                const i = order.indexOf(d.settings.shell);
                d.settings.shell = order[(i + 1) % order.length];
            });
            const name = { default: '原色', walnut: '胡桃木', ivory: '米白', amber: '琥珀' }[s.get().settings.shell];
            toast(s, `外壳：${name}`);
            break;
        }
        case 7: {
            s.update(d => { d.ui.confirm = { kind: 'clear', text: '清零今日与累计次数？' }; });
            break;
        }
    }
    audio.sfx('key');
}
/* ---------------- 功能 ---------------- */
function featureInput(s, f, key, kind = 'short') {
    const st = s.get();
    const cur = st.featureCursor;
    if (f === 'F01') {
        if (key === 'enter' && !rt.bowStart) {
            startBow(s);
            s.update(() => { });
        }
        return;
    }
    if (f === 'F02') {
        if (key === 'right') {
            s.update(d => { d.feature = 'F08'; d.featureCursor = 0; });
            return;
        } /* 提醒设置入口 */
        if (key === 'enter' && kind === 'long') {
            s.update(d => { d.bellMode = !d.bellMode; });
            audio.sfx('bell');
            return;
        }
        if (key === 'enter') {
            if (s.get().bellMode) {
                rt.bellStart = Date.now();
                audio.sfx('bell');
                vibrate(s);
                return;
            }
            rt.woodfishStart = Date.now();
            audio.sfx('woodfish', 80);
            audio.duck();
            s.update(d => {
                if (d.woodfish.todayKey !== today()) {
                    d.woodfish.todayKey = today();
                    d.woodfish.today = 0;
                }
                d.woodfish.today += 1;
                d.woodfish.total += 1;
            });
            vibrate(s);
        }
        return;
    }
    if (f === 'F03') {
        if (!st.fortune.currentId) {
            const favs = st.fortune.favorites;
            if (key === 'left' && favs.length)
                s.update(d => { d.featureCursor = (d.featureCursor + favs.length - 1) % favs.length; });
            if (key === 'right' && favs.length)
                s.update(d => { d.featureCursor = (d.featureCursor + 1) % favs.length; });
            if (key === 'enter') {
                const pool = FORTUNES.filter(x => !st.fortune.lastIds.slice(-20).includes(x.id));
                const pick = pool[Math.floor(Math.random() * pool.length)] ?? FORTUNES[0];
                rt.fortuneStart = Date.now();
                s.update(d => {
                    d.fortune.currentId = pick.id;
                    d.fortune.lastIds = [...d.fortune.lastIds, pick.id].slice(-50);
                    d.featureCursor = 0;
                });
                audio.sfx('draw');
            }
            return;
        }
        if (key === 'left')
            s.update(d => { d.featureCursor = (cur + 2) % 3; });
        if (key === 'right')
            s.update(d => { d.featureCursor = (cur + 1) % 3; });
        if (key === 'enter') {
            const id = st.fortune.currentId;
            if (cur === 0) {
                s.update(d => {
                    d.fortune.favorites = d.fortune.favorites.includes(id)
                        ? d.fortune.favorites.filter(x => x !== id)
                        : [...d.fortune.favorites, id];
                });
                toast(s, s.get().fortune.favorites.includes(id) ? '已收藏' : '已取消收藏');
            }
            else if (cur === 1) {
                s.update(d => { d.ui.detail = { kind: 'fortune', id }; });
            }
            else {
                s.update(d => { d.fortune.currentId = null; d.featureCursor = 0; });
            }
            audio.sfx('key');
        }
        return;
    }
    const DUR = [1, 5, 15, 30];
    if (f === 'F04') {
        if (key === 'left')
            s.update(d => { d.featureCursor = (cur + 5) % 6; });
        if (key === 'right')
            s.update(d => { d.featureCursor = (cur + 1) % 6; });
        if (key === 'enter') {
            if (st.lamp) {
                s.update(d => { d.ui.confirm = { kind: 'lamp', text: '结束本次供灯？' }; });
                return;
            }
            if (cur === 5) {
                s.update(d => { d.ui.lampAudio = !d.ui.lampAudio; });
                toast(s, s.get().ui.lampAudio ? '联动心经：开' : '联动心经：关');
                return;
            }
            const minutes = cur < 4 ? DUR[cur] : null;
            s.update(d => {
                d.lamp = { sessionId: 'lamp_' + Date.now(), startedAt: Date.now(), plannedMinutes: minutes, audioLinked: d.ui.lampAudio };
            });
            if (st.ui.lampAudio)
                bgStart(s, 'sutra', minutes ?? undefined);
            audio.sfx('light');
            toast(s, minutes ? `供灯 ${minutes} 分钟` : '供灯 · 手动关闭');
        }
        return;
    }
    if (f === 'F06') {
        checkLotusUnlocks(s);
        const list = st.lotus.unlocked;
        if (key === 'left')
            s.update(d => { d.featureCursor = (d.featureCursor + list.length - 1) % list.length; });
        if (key === 'right')
            s.update(d => { d.featureCursor = (d.featureCursor + 1) % list.length; });
        if (key === 'enter') {
            s.update(d => { d.lotus.themeId = list[d.featureCursor] ?? list[0]; });
            toast(s, '已换外观');
            audio.sfx('key');
        }
        return;
    }
    const MED = [60, 180, 300, 600];
    const AUDIO = ['sutra', 'nature', 'silent'];
    if (f === 'F07') {
        if (key === 'left')
            s.update(d => { d.featureCursor = (cur + 4) % 5; });
        if (key === 'right')
            s.update(d => { d.featureCursor = (cur + 1) % 5; });
        if (key === 'enter') {
            if (st.meditation) {
                s.update(d => { d.meditation = null; });
                bgStop(s);
                toast(s, '静心已结束');
                return;
            }
            if (cur === 4) {
                s.update(d => { d.ui.medAudio = (d.ui.medAudio + 1) % 3; });
                toast(s, '音频：' + { sutra: '心经', nature: '自然音', silent: '完全静音' }[(st.ui.medAudio + 1) % 3]);
                return;
            }
            const audioKind = AUDIO[st.ui.medAudio % 3];
            s.update(d => { d.meditation = { startedAt: Date.now(), plannedSec: MED[cur], audio: audioKind }; });
            if (audioKind !== 'silent')
                bgStart(s, audioKind, MED[cur] / 60);
            toast(s, `静心 ${MED[cur] / 60} 分钟`);
        }
        return;
    }
    if (f === 'F08') {
        if (key === 'left' && cur === 0) {
            goBack(s);
            return;
        }
        if (key === 'left')
            s.update(d => { d.featureCursor = (cur + 4) % 5; });
        if (key === 'right')
            s.update(d => { d.featureCursor = (cur + 1) % 5; });
        if (key === 'enter') {
            if (cur === 0) {
                rt.bellStart = Date.now();
                audio.sfx('bell');
                vibrate(s);
            }
            else if (cur === 1) {
                rt.drumStart = Date.now();
                audio.sfx('drum');
                vibrate(s);
            }
            else if (cur === 2 || cur === 3) {
                s.update(d => {
                    const field = cur === 2 ? 'morning' : 'evening';
                    const [h, m] = d.reminder[field].split(':').map(Number);
                    const t = (h * 60 + m + 30) % (24 * 60);
                    d.reminder[field] = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
                });
                toast(s, (cur === 2 ? '晨间 ' : '晚间 ') + s.get().reminder[cur === 2 ? 'morning' : 'evening']);
            }
            else {
                s.update(d => { d.reminder.sound = !d.reminder.sound; });
                toast(s, s.get().reminder.sound ? '提醒音：开' : '提醒音：关');
            }
        }
        return;
    }
    if (f === 'F12') {
        if (key === 'enter') {
            if (st.sutra.state === 'playing') {
                audio.pauseSutra();
                audio.stopBgm();
                s.update(d => { d.sutra.positionMs = Date.now() - d.sutra.startedAt; d.sutra.state = 'paused'; });
            }
            else {
                const onEnd = () => s.update(d => { d.sutra.state = 'stopped'; d.sutra.positionMs = 0; d.sutra.timerEndAt = null; });
                if (!(st.sutra.trackId === 'SUTRA-01' && audio.startSutra(undefined, st.sutra.mode !== 'single', onEnd)))
                    audio.startBgm();
                s.update(d => {
                    d.sutra.state = 'playing';
                    d.sutra.startedAt = Date.now() - d.sutra.positionMs;
                    // 定时随暂停顺延：剩余 = 总时长 − 已播位置
                    if (d.sutra.mode === 'timer') {
                        const remain = Math.max(1000, d.sutra.timerMinutes * 60 * 1000 - d.sutra.positionMs);
                        d.sutra.timerEndAt = Date.now() + remain;
                    }
                });
            }
        }
        if (key === 'right') {
            s.update(d => {
                if (d.sutra.mode === 'single')
                    d.sutra.mode = 'loop';
                else if (d.sutra.mode === 'loop') {
                    d.sutra.mode = 'timer';
                    d.sutra.timerMinutes = 5;
                }
                else {
                    const opts = [5, 10, 15, 30];
                    const i = opts.indexOf(d.sutra.timerMinutes);
                    if (i >= opts.length - 1) {
                        d.sutra.mode = 'single';
                        d.sutra.timerMinutes = 5;
                    }
                    else
                        d.sutra.timerMinutes = opts[i + 1];
                }
                d.sutra.timerEndAt = d.sutra.mode === 'timer' ? Date.now() + d.sutra.timerMinutes * 60 * 1000 : null;
            });
        }
        return;
    }
    if (f === 'F05') {
        // 3 座寺庙 + 第 4 项：切换现场 / 扫码
        if (key === 'left')
            s.update(d => { d.featureCursor = (cur + 3) % 4; });
        if (key === 'right')
            s.update(d => { d.featureCursor = (cur + 1) % 4; });
        if (key === 'enter' && cur === 3) {
            s.update(d => {
                d.ui.f05Mode = d.ui.f05Mode === 'terminal' ? 'qr' : 'terminal';
                d.ui.qr = null;
            });
            toast(s, s.get().ui.f05Mode === 'qr' ? '已切换：扫码模式' : '已切换：现场模式');
            return;
        }
        if (key === 'enter' && st.ui.f05Mode === 'qr') {
            const now = Date.now();
            if (st.ui.qr && now < st.ui.qr.expiresAt) {
                // 模拟扫码：无在场证明 → 待核验到访，不计亲访
                const t = TEMPLES[st.featureCursor % TEMPLES.length];
                const def = STAMPS.find(x => x.templeId === t.id && !st.stamps.some(y => y.id === x.id))
                    ?? STAMPS.find(x => x.templeId === t.id);
                s.update(d => {
                    d.ui.qr = null;
                    const k2 = today();
                    if (!d.visits.some(v => v.stampId === def.id && v.date === k2 && v.channel === 'pending')) {
                        d.visits.push({ stampId: def.id, date: k2, channel: 'pending', verified: false });
                    }
                });
                toast(s, '已扫码 · 待核验到访');
                audio.sfx('key');
            }
            else {
                const code = String(Math.floor(100000 + Math.random() * 900000));
                s.update(d => { d.ui.qr = { code, expiresAt: now + 60000 }; });
                toast(s, '二维码已生成（60 秒）');
            }
            return;
        }
        if (key === 'enter') {
            const t = TEMPLES[cur % TEMPLES.length];
            const candidates = STAMPS.filter(x => x.kind === 'visit' && x.templeId === t.id);
            const unowned = candidates.filter(c => !st.stamps.some(s2 => s2.id === c.id));
            const def = unowned[0] ?? candidates[0];
            if (!def)
                return;
            const exists = st.stamps.some(x => x.id === def.id);
            s.update(d => {
                if (!exists)
                    d.stamps.push({ id: def.id, name: def.name, kind: 'visit', templeId: t.id, obtainedAt: Date.now() });
                const k2 = today();
                const pending = d.visits.find(v => v.stampId === def.id && v.date === k2 && !v.verified);
                if (pending) {
                    pending.verified = true;
                    pending.channel = 'terminal';
                }
                else if (!d.visits.some(v => v.stampId === def.id && v.date === k2)) {
                    d.visits.push({ stampId: def.id, date: k2, channel: 'terminal', verified: true });
                }
                syncLotus(d);
            });
            audio.sfx('stamp');
            rt.stampStart = Date.now();
            toast(s, exists ? `${t.name} · 已领取过` : `领取「${def.name}」`);
        }
        return;
    }
    if (f === 'F09') {
        const pages = TEMPLES.length + 1; // 3 座寺庙 + 1 页「分享与特别」
        if (key === 'left') {
            s.update(d => { d.featureCursor = (d.featureCursor + pages - 1) % pages; });
            audio.sfx('key');
        }
        if (key === 'right') {
            s.update(d => { d.featureCursor = (d.featureCursor + 1) % pages; });
            audio.sfx('key');
        }
        if (key === 'enter') {
            if (cur % pages < TEMPLES.length) {
                const t = TEMPLES[cur % pages];
                s.update(d => { d.ui.detail = { kind: 'temple', id: t.id }; });
            }
            else {
                toast(s, `已集 ${stampsOf(s).share} 分享 · ${stampsOf(s).special} 特别`);
            }
        }
        return;
    }
    if (f === 'F11') {
        if (key === 'left' && st.ui.exchange) {
            toast(s, cancelExchange(s));
            return;
        }
        if (key === 'enter') {
            if (st.ui.exchange) {
                const msg = confirmExchange(s);
                toast(s, msg);
            }
            else if (bleExchangeSupported()) {
                audio.sfx('key');
                toast(s, '正在寻找设备…');
                void exchangeOverBle(s).then(msg => { toast(s, msg); audio.sfx(msg.startsWith('已收到') ? 'key' : 'error'); });
            }
            else {
                const msg = startExchange(s);
                toast(s, msg);
                if (!msg.includes('已发起'))
                    audio.sfx('error');
                else
                    audio.sfx('key');
            }
        }
        return;
    }
    if (f === 'F10') {
        if (key === 'enter') {
            s.update(d => { d.cloud.lastSyncAt = Date.now(); });
            toast(s, '已生成同步快照（见右侧小程序）');
        }
        return;
    }
}
/** 装饰（静心累计）与图案（互碰次数）的解锁，返回本次新增条目 */
function stampsOf(s) {
    const st = s.get();
    const share = st.stamps.filter(x => x.kind === 'share').length;
    const special = st.stamps.filter(x => x.kind === 'special').length;
    return { share, special };
}
export function checkLotusUnlocks(s) {
    const st = s.get();
    const gained = [];
    const before = { deco: st.lotus.decorations.length, pat: st.lotus.patterns.length };
    if (st.meditationMinutes < Math.min(...LOTUS_DECOS.map(x => x.unlockValue)) && st.exchangeCount < 1)
        return gained;
    s.update(d => {
        for (const it of LOTUS_DECOS) {
            if (d.meditationMinutes >= it.unlockValue && !d.lotus.decorations.includes(it.id)) {
                d.lotus.decorations.push(it.id);
                gained.push(it.name);
            }
        }
        for (const it of LOTUS_PATTERNS) {
            if (d.exchangeCount >= it.unlockValue && !d.lotus.patterns.includes(it.id)) {
                d.lotus.patterns.push(it.id);
                gained.push(it.name);
            }
        }
    });
    if (s.get().lotus.decorations.length === before.deco && s.get().lotus.patterns.length === before.pat)
        return gained;
    for (const name of gained)
        toast(s, `解锁「${name}」`);
    if (gained.length)
        audio.sfx('unlock');
    return gained;
}
function syncLotus(d) {
    const visitCount = new Set(d.visits.filter(v => v.verified).map(v => v.stampId)).size;
    LOTUS_THEMES.forEach(t => {
        if (t.unlock === 'stamp' && visitCount >= t.unlockValue && !d.lotus.unlocked.includes(t.id)) {
            d.lotus.unlocked.push(t.id);
        }
    });
    d.lotus.stage = lotusStage(d.lotus.plantedAt);
}
/* ---------------- 每秒推进 ---------------- */
export function tick(s) {
    const st = s.get();
    const now = Date.now();
    let dirty = false;
    const bowValid = st.page === 'feature' && st.feature === 'F01';
    if (rt.bowStart && bowValid && rt.bowDevice === st.deviceId && now - rt.bowStart >= 2000) {
        rt.bowStart = 0;
        rt.bowDevice = '';
        const k = today();
        s.update(d => {
            if (d.bow.todayKey !== k) {
                d.bow.todayKey = k;
                d.bow.today = 0;
            }
            d.bow.today += 1;
            d.bow.total += 1;
        });
        audio.sfx('done');
        vibrate(s);
        dirty = true;
    }
    if (st.lamp?.plannedMinutes && now > st.lamp.startedAt + st.lamp.plannedMinutes * 60000) {
        s.update(d => { d.lamp = null; });
        toast(s, '供灯已结束');
        audio.sfx('done');
        dirty = true;
    }
    if (st.meditation && now > st.meditation.startedAt + st.meditation.plannedSec * 1000) {
        const planned = st.meditation.plannedSec;
        s.update(d => {
            d.meditation = null;
            d.meditationMinutes += planned / 60;
            LOTUS_THEMES.forEach(t => {
                if (t.unlock === 'meditation' && d.meditationMinutes >= t.unlockValue && !d.lotus.unlocked.includes(t.id)) {
                    d.lotus.unlocked.push(t.id);
                }
            });
        });
        bgStop(s);
        checkLotusUnlocks(s);
        toast(s, '静心完成');
        audio.sfx('done');
        vibrate(s);
        dirty = true;
    }
    if (st.sutra.state === 'playing' && st.sutra.timerEndAt && now > st.sutra.timerEndAt) {
        audio.pauseSutra();
        audio.stopBgm();
        s.update(d => { d.sutra.state = 'stopped'; d.sutra.timerEndAt = null; d.sutra.positionMs = 0; });
        toast(s, '定时结束');
        dirty = true;
    }
    // 跨天结算：三类计数各按自己的日期键滚动，互不牵连
    if (st.bow.todayKey !== today()) {
        s.update(d => { d.bow.todayKey = today(); d.bow.today = 0; });
        dirty = true;
    }
    if (st.woodfish.todayKey !== today()) {
        s.update(d => { d.woodfish.todayKey = today(); d.woodfish.today = 0; });
        dirty = true;
    }
    if (st.fortune.todayId !== dailyFortuneId()) {
        s.update(d => { d.fortune.todayId = dailyFortuneId(); });
        dirty = true;
    }
    if (st.lotus.stage !== lotusStage(st.lotus.plantedAt)) {
        s.update(d => { d.lotus.stage = lotusStage(d.lotus.plantedAt); });
        toast(s, `莲花进入「${['莲子', '萌芽', '花苞', '绽放', '盛莲'][lotusStage(st.lotus.plantedAt)]}」`);
        dirty = true;
    }
    // 低电量保护：先停音频，再提示
    if (st.battery <= 5 && st.sutra.state === 'playing') {
        bgStop(s);
        toast(s, '电量低，已停止音频');
        dirty = true;
    }
    // 低电量提醒：掉到 15% 提醒一次，充回 20% 以上后重新布防
    if (st.battery <= 15 && !st.notified.lowBattery) {
        s.update(d => { d.notified.lowBattery = true; });
        toast(s, '电量偏低');
        dirty = true;
    }
    else if (st.battery > 20 && st.notified.lowBattery) {
        s.update(d => { d.notified.lowBattery = false; });
        dirty = true;
    }
    // 晨间 / 晚间提醒（默认不响）
    const d2 = new Date(Date.now() + st.clockOffsetMs);
    const hm = `${String(d2.getHours()).padStart(2, '0')}:${String(d2.getMinutes()).padStart(2, '0')}`;
    const day = `${d2.getFullYear()}-${d2.getMonth() + 1}-${d2.getDate()}`;
    if (hm === st.reminder.morning && st.notified.morning !== day) {
        s.update(d => { d.notified.morning = day; });
        toast(s, '晨时已到');
        notify({ title: '一念 · 晨时', body: '晨钟已响，今日的功课从这里开始。', tag: 'yinian-morning' });
        if (st.reminder.sound && !st.settings.muted)
            audio.sfx('remind_am');
        dirty = true;
    }
    if (hm === st.reminder.evening && st.notified.evening !== day) {
        s.update(d => { d.notified.evening = day; });
        toast(s, '暮时已到');
        notify({ title: '一念 · 暮时', body: '暮鼓已响，收一收今天的心。', tag: 'yinian-evening' });
        if (st.reminder.sound && !st.settings.muted)
            audio.sfx('remind_pm');
        dirty = true;
    }
    tickExchange();
    for (const e of drainEvents())
        toast(e.store, e.text);
    checkLotusUnlocks(s);
    if (dirty)
        s.update(() => { });
    rt.now = now;
}
