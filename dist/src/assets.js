const NAMES = [
    'char_idle',
    'F01_bow_01', 'F01_bow_02', 'F01_bow_03', 'F01_bow_04',
    'F01_bow_05', 'F01_bow_06', 'F01_bow_07', 'F01_bow_08',
    'F01_bow_09', 'F01_bow_10', 'F01_bow_11', 'F01_bow_12',
    'F01_bow_13', 'F01_bow_14', 'F01_bow_15', 'F01_bow_16',
];
export const BOW_FRAMES = NAMES.filter(n => n.startsWith('F01_bow'));
const SCENES = ['scene_dawn', 'scene_day', 'scene_dusk', 'scene_night', 'scene_rain', 'scene_fest'];
const FRAME_SETS = {
    woodfish: ['F02_woodfish_01', 'F02_woodfish_02', 'F02_woodfish_03', 'F02_woodfish_04', 'F02_woodfish_05'],
    tube: ['F03_tube_01', 'F03_tube_02', 'F03_tube_03', 'F03_tube_04', 'F03_tube_05', 'F03_tube_06', 'F03_tube_07', 'F03_tube_08', 'F03_tube_09', 'F03_tube_10'],
    bell: Array.from({ length: 10 }, (_, i) => `F08_bell_${String(i + 1).padStart(2, '0')}`),
    drum: Array.from({ length: 10 }, (_, i) => `F08_drum_${String(i + 1).padStart(2, '0')}`),
    breath: Array.from({ length: 16 }, (_, i) => `F07_breath_${String(i + 1).padStart(2, '0')}`),
    stampanim: Array.from({ length: 8 }, (_, i) => `F05_stamp_${String(i + 1).padStart(2, '0')}`),
    lamp: ['F04_lamp_01', 'F04_lamp_02', 'F04_lamp_03', 'F04_lamp_04', 'F04_lamp_05', 'F04_lamp_06', 'F04_lamp_07', 'F04_lamp_08'],
};
const TEMPLES = ['temple_T-001', 'temple_T-002', 'temple_T-003'];
const LOTUS_STAGES = ['lotus_s1', 'lotus_s2', 'lotus_s3', 'lotus_s4', 'lotus_s5'];
const LOTUS_THEMES = Array.from({ length: 12 }, (_, i) => `lotus_theme_LT-${String(i + 1).padStart(2, '0')}`);
const ICONS = ['menu_01', 'menu_02', 'menu_03', 'menu_04', 'menu_05', 'menu_06', ...Array.from({ length: 12 }, (_, i) => `F${String(i + 1).padStart(2, '0')}`)].map(n => `icon_${n}`);
const SET_ICONS = ['device', 'time', 'volume', 'vibrate', 'battery', 'info', 'bt', 'bright', 'mute', 'calib'].map(n => `icon_set_${n}`);
const OP_ICONS = ['back', 'next', 'ok', 'cancel', 'fav', 'faved', 'share', 'delete', 'play', 'pause', 'loop', 'timer'].map(n => `icon_op_${n}`);
const STATES = ['battery', 'charging', 'bt', 'audio', 'mute', 'vibrate', 'remind', 'signal', 'sync', 'ok', 'fail', 'lowbattery'].map(n => `state_${n}`);
const MEETS = Array.from({ length: 6 }, (_, i) => `F11_meet_${String(i + 1).padStart(2, '0')}`);
const STAMPS = Array.from({ length: 30 }, (_, i) => `stamp_ST-${String(i + 1).padStart(3, '0')}`);
const EXTRA = [
    'buddha_main', ...SCENES, ...Object.values(FRAME_SETS).flat(),
    ...TEMPLES, ...LOTUS_STAGES, ...LOTUS_THEMES, ...STAMPS, ...ICONS, ...SET_ICONS, ...OP_ICONS, ...STATES, ...MEETS,
];
/** 首屏必需的素材：场景、人物、莲花、菜单与功能图标、电量图标 */
const EAGER = [
    'char_idle', 'buddha_main',
    ...SCENES, ...LOTUS_STAGES, ...ICONS, 'state_battery',
];
function ensure(name) {
    if (typeof Image === 'undefined')
        return null;
    const existing = images.get(name);
    if (existing)
        return existing;
    const img = new Image();
    img.src = `${basePath}/${name}.png`;
    images.set(name, img);
    return img;
}
/**
 * 设置素材根路径并预加载首屏必需的一小批。
 * 其余素材在第一次被引用时按需加载（首帧返回 null，渲染层走占位，下一帧即可用）。
 */
export function preloadAll(base = './assets/sprites') {
    basePath = base;
    if (typeof Image === 'undefined')
        return;
    for (const n of EAGER)
        ensure(n);
}
/** 进入某个功能页时预热它要用的帧，避免第一眼看到占位图形 */
const warmed = new Set();
export function warmFeature(f) {
    if (warmed.has(f))
        return;
    warmed.add(f);
    const sets = {
        F01: BOW_FRAMES,
        F02: FRAME_SETS.woodfish,
        F03: FRAME_SETS.tube,
        F04: FRAME_SETS.lamp,
        F05: FRAME_SETS.stampanim,
        F06: [...LOTUS_THEMES, ...Array.from({ length: 4 }, (_, i) => `lotus_dec_0${i + 1}`), ...Array.from({ length: 3 }, (_, i) => `lotus_pattern_0${i + 1}`)],
        F07: FRAME_SETS.breath,
        F08: [...FRAME_SETS.bell, ...FRAME_SETS.drum],
        F09: [...TEMPLES, ...STAMPS],
        F11: MEETS,
    };
    for (const n of sets[f] ?? [])
        ensure(n);
}
/** 懒加载：素材未到位时返回 null，首帧走占位绘制，加载完成后自动生效 */
function lazySprite(name) {
    if (typeof Image === 'undefined')
        return null;
    if (!images.has(name)) {
        const img = new Image();
        img.src = `${basePath}/${name}.png`;
        images.set(name, img);
    }
    return sprite(name);
}
export function lotusDeco(id) {
    return lazySprite(`lotus_dec_${id.split('-')[1]}`);
}
export function lotusPattern(id) {
    return lazySprite(`lotus_pattern_${id.split('-')[1]}`);
}
export function templeImage(templeId) {
    return sprite(`temple_${templeId}`);
}
export function lotusStageImage(stage) {
    return sprite(LOTUS_STAGES[Math.max(0, Math.min(4, stage))]);
}
export function lotusThemeImage(themeId) {
    return sprite(`lotus_theme_${themeId}`);
}
export function sceneImage(n) {
    return sprite(n);
}
export function iconImage(key) {
    return sprite(`icon_${key}`);
}
export function stateImage(name) {
    return sprite(`state_${name}`);
}
export function meetFrame(i) {
    return sprite(MEETS[Math.max(0, Math.min(5, i))]);
}
export function stampImage(stampId) {
    return sprite(`stamp_${stampId}`);
}
export function frameOf(set, index) {
    const list = FRAME_SETS[set];
    const name = list[Math.max(0, Math.min(list.length - 1, index))];
    return sprite(name);
}
const images = new Map();
let basePath = './assets/sprites';
export function preloadSprites(base = './assets/sprites') {
    if (typeof Image === 'undefined')
        return;
    for (const n of NAMES) {
        if (images.has(n))
            continue;
        const img = new Image();
        img.src = `${base}/${n}.png`;
        images.set(n, img);
    }
}
/** 未加载完成时返回 null，渲染层回退到占位几何图形 */
export function sprite(n) {
    const img = ensure(n);
    if (!img || !img.complete || img.naturalWidth === 0)
        return null;
    return img;
}
export const SPRITE_SCALE = 2; // 24×32 逻辑像素 → 48×64 屏幕像素
