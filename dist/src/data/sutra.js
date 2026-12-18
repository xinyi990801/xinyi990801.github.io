const LINES_RAW = [
    '观自在菩萨，行深般若波罗蜜多时，照见五蕴皆空，度一切苦厄。',
    '舍利子，色不异空，空不异色，色即是空，空即是色。',
    '受想行识，亦复如是。',
    '舍利子，是诸法空相，不生不灭，不垢不净，不增不减。',
    '是故空中无色，无受想行识，无眼耳鼻舌身意，无色声香味触法。',
    '无眼界，乃至无意识界。无无明，亦无无明尽。',
    '乃至无老死，亦无老死尽。无苦集灭道，无智亦无得。',
    '以无所得故，菩提萨埵，依般若波罗蜜多故，心无挂碍。',
    '无挂碍故，无有恐怖，远离颠倒梦想，究竟涅槃。',
    '三世诸佛，依般若波罗蜜多故，得阿耨多罗三藐三菩提。',
    '故知般若波罗蜜多，是大神咒，是大明咒，是无上咒，是无等等咒。',
    '故说般若波罗蜜多咒，即说咒曰：揭谛揭谛，波罗揭谛，波罗僧揭谛，菩提萨婆诃。',
];
export const SUTRA_TOTAL_MS = 131500;
/** 12 句的起止边界（毫秒），来自录音停顿检测 */
const BOUNDS_MS = [0, 12880, 22390, 26810, 37810, 50760, 59770, 71280, 80620, 90110, 101950, 115610, 131500];
export const SUTRA_LINES = LINES_RAW.map((text, i) => ({
    idx: i + 1,
    startMs: BOUNDS_MS[i],
    endMs: BOUNDS_MS[i + 1],
    text,
}));
/** 当前行：start ≤ t < end，不做提前高亮 */
export function lineAt(positionMs) {
    const t = ((positionMs % SUTRA_TOTAL_MS) + SUTRA_TOTAL_MS) % SUTRA_TOTAL_MS;
    return SUTRA_LINES.find(l => t >= l.startMs && t < l.endMs) ?? null;
}
/** 进度 0–1 */
export function progressOf(positionMs) {
    const t = ((positionMs % SUTRA_TOTAL_MS) + SUTRA_TOTAL_MS) % SUTRA_TOTAL_MS;
    return t / SUTRA_TOTAL_MS;
}
