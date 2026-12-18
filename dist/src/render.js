import { STAGES } from './core/state.js';
import { FEATURES, MENU_GROUPS, rt, featureName } from './core/actions.js';
import { FORTUNES, TEMPLES, STAMPS } from './data/content.js';
import { lineAt, progressOf, SUTRA_TOTAL_MS } from './data/sutra.js';
import { audio } from './core/audio.js';
import { encodeQr } from './core/qr.js';
import { sprite, SPRITE_SCALE, BOW_FRAMES, sceneImage, frameOf, templeImage, lotusStageImage, lotusThemeImage, stampImage, iconImage, stateImage, lotusDeco, lotusPattern, warmFeature } from './assets.js';
export const W = 240;
const C = {
    bg: '#C4CBB0',
    l1: '#A0AD8B',
    l2: '#68795B',
    l3: '#46513B',
};
const SCENE_TINT = {
    dawn: ['#C4CBB0', '#A0AD8B'],
    day: ['#C4CBB0', '#A0AD8B'],
    dusk: ['#A0AD8B', '#68795B'],
    night: ['#68795B', '#46513B'],
};
function font(ctx, size, bold = false) {
    ctx.font = `${bold ? '600 ' : ''}${size}px "PingFang SC","Hiragino Sans GB",sans-serif`;
    ctx.textBaseline = 'top';
}
function text(ctx, s, x, y, size = 10, color = C.l3, align = 'left') {
    font(ctx, size);
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(s, x, y);
    ctx.textAlign = 'left';
}
function roundRect(ctx, x, y, w, h, r, fill) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
}
/* ---------- 场景部件（占位美术：程序绘制，非定稿） ---------- */
function drawScene(ctx, name) {
    const img = sceneImage(name);
    if (!img)
        return false;
    ctx.drawImage(img, 0, 0, W, W);
    return true;
}
function sky(ctx, scene) {
    const key = ('scene_' + scene);
    if (drawScene(ctx, key))
        return true;
    const [a, b] = SCENE_TINT[scene] ?? SCENE_TINT.day;
    ctx.fillStyle = a;
    ctx.fillRect(0, 0, W, W);
    ctx.fillStyle = b;
    ctx.fillRect(0, W * 0.55, W, W * 0.45);
    ctx.fillStyle = scene === 'night' ? C.bg : C.l3;
    ctx.beginPath();
    ctx.arc(190, 48, 16, 0, Math.PI * 2);
    ctx.fill();
    if (scene === 'night') {
        ctx.fillStyle = C.l1;
        for (let i = 0; i < 12; i++)
            ctx.fillRect(20 + i * 17, 20 + (i % 3) * 12, 2, 2);
    }
    return false;
}
function temple(ctx, y = 150) {
    ctx.fillStyle = C.l2;
    ctx.fillRect(40, y, 160, 46);
    ctx.beginPath();
    ctx.moveTo(30, y);
    ctx.lineTo(120, y - 34);
    ctx.lineTo(210, y);
    ctx.closePath();
    ctx.fillStyle = C.l3;
    ctx.fill();
    ctx.fillStyle = C.l1;
    ctx.fillRect(96, y + 14, 48, 32);
}
function buddha(ctx) {
    ctx.fillStyle = C.l3;
    ctx.beginPath();
    ctx.arc(170, 96, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(154, 132);
    ctx.lineTo(186, 132);
    ctx.lineTo(178, 104);
    ctx.lineTo(162, 104);
    ctx.closePath();
    ctx.fill();
}
function lotus(ctx, stage, decos = [], patterns = []) {
    const x = 56;
    const y = 196;
    decos.slice(0, 2).forEach(id => drawDeco(ctx, id, x, y));
    if (patterns.length)
        drawPattern(ctx, patterns[patterns.length - 1], x + 34, y - 10, 16);
    const img = lotusStageImage(stage);
    if (img) {
        ctx.drawImage(img, x - 32, y + 4 - 64, 64, 64);
        return;
    }
    ctx.fillStyle = C.l1;
    ctx.fillRect(x - 18, y + 10, 44, 4);
    const petals = [3, 4, 5, 6, 7][stage] ?? 3;
    const h = 6 + stage * 3;
    for (let i = 0; i < petals; i++) {
        const a = (Math.PI / (petals - 1 || 1)) * i - Math.PI / 2;
        const px = x + Math.cos(a) * 10;
        const py = y + Math.sin(a) * 6;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(a + Math.PI / 2);
        ctx.fillStyle = i % 2 ? C.l3 : C.l2;
        ctx.beginPath();
        ctx.ellipse(0, 0, 3.2, h, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}
function drawSprite(ctx, name, cx, bottomY) {
    const img = sprite(name);
    if (!img)
        return false;
    const w = 24 * SPRITE_SCALE;
    const h = 32 * SPRITE_SCALE;
    ctx.drawImage(img, Math.round(cx - w / 2), Math.round(bottomY - h), w, h);
    return true;
}
function person(ctx) {
    if (drawSprite(ctx, 'char_idle', 120, 200))
        return;
    ctx.fillStyle = C.l3;
    ctx.fillRect(120, 168, 10, 16);
    ctx.beginPath();
    ctx.arc(125, 164, 5, 0, Math.PI * 2);
    ctx.fill();
}
/* ---------- 屏幕 ---------- */
export function draw(ctx, st) {
    ctx.clearRect(0, 0, W, W);
    if (!st.onboarded) {
        drawOnboard(ctx, st);
        if (st.ui.confirm)
            drawConfirm(ctx, st.ui.confirm.text);
        return;
    }
    const now = new Date(Date.now() + st.clockOffsetMs);
    const h = now.getHours();
    const scene = h >= 5 && h < 8 ? 'dawn' : h >= 8 && h < 17 ? 'day' : h >= 17 && h < 20 ? 'dusk' : 'night';
    // 先画页面，再统一叠浮层——页面函数内部不再提前 return
    if (st.page === 'home')
        drawHome(ctx, st, scene, now);
    else if (st.page === 'menu')
        drawMenu(ctx, st);
    else if (st.page === 'settings')
        drawSettings(ctx, st);
    else if (st.page === 'feature' && st.feature)
        drawFeature(ctx, st, st.feature, scene, now);
    if (st.ui.detail)
        drawDetail(ctx, st, st.ui.detail.id);
    if (st.ui.confirm)
        drawConfirm(ctx, st.ui.confirm.text);
}
function drawDetail(ctx, st, id) {
    if (st.ui.detail?.kind === 'fortune') {
        const f2 = FORTUNES.find(x => x.id === id) ?? FORTUNES[0];
        ctx.fillStyle = 'rgba(70,81,59,0.55)';
        ctx.fillRect(0, 0, W, W);
        roundRect(ctx, 14, 40, 212, 160, 6, C.bg);
        text(ctx, f2.title, 120, 56, 16, C.l3, 'center');
        wrap(ctx, f2.meaning, 30, 88, 180, 14, 9, C.l2);
        text(ctx, f2.category, 120, 150, 8, C.l2, 'center');
        text(ctx, '中键关闭', 120, 176, 8, C.l2, 'center');
        return;
    }
    const templeId = id;
    const timg = templeImage(templeId);
    const t = TEMPLES.find(x => x.id === templeId) ?? TEMPLES[0];
    const got = st.stamps.filter(x => x.templeId === t.id);
    const visits = st.visits.filter(v => v.stampId && got.some(g => g.id === v.stampId));
    ctx.fillStyle = 'rgba(70,81,59,0.55)';
    ctx.fillRect(0, 0, W, W);
    roundRect(ctx, 14, 22, 212, 196, 6, C.bg);
    text(ctx, t.name, 26, 24, 13, C.l3);
    if (timg)
        ctx.drawImage(timg, 56, 42, 128, 75);
    else
        wrap(ctx, t.intro, 26, 50, 188, 12, 8, C.l2);
    text(ctx, `纪念章 ${got.length}/6`, 26, 124, 9, C.l3);
    const defs = STAMPS.filter(x => x.templeId === templeId);
    for (let i = 0; i < 6; i++) {
        const d = defs[i];
        const isOwned = d && got.some(g => g.id === d.id);
        const img = isOwned ? stampImage(d.id) : null;
        if (img)
            ctx.drawImage(img, 26 + i * 30, 136, 24, 24);
        else {
            ctx.fillStyle = isOwned ? C.l3 : C.l1;
            ctx.fillRect(26 + i * 30, 136, 24, 24);
        }
    }
    text(ctx, visits.length ? `最近到访 ${visits[visits.length - 1].date}` : '尚未到访', 26, 164, 8, C.l2);
    text(ctx, '中键关闭', 120, 200, 8, C.l2, 'center');
}
/** 莲花装饰：有素材用素材，没有则画程序占位 */
function drawDeco(ctx, id, x, y) {
    const img = lotusDeco(id);
    if (img) {
        // 96×96：比莲花大一圈，纹样落在花的外围，中心留空
        ctx.drawImage(img, x - 48, y - 76, 96, 96);
        return;
    }
    const n = Number(id.split('-')[1]);
    if (n === 1) { // 水波：三道弧
        ctx.strokeStyle = C.l2;
        ctx.lineWidth = 1;
        for (const r of [14, 20, 26]) {
            ctx.beginPath();
            ctx.arc(x, y + 12, r, Math.PI * 0.15, Math.PI * 0.85);
            ctx.stroke();
        }
    }
    else if (n === 2) { // 鱼影：小鱼
        ctx.fillStyle = C.l2;
        ctx.beginPath();
        ctx.moveTo(x - 10, y + 10);
        ctx.lineTo(x + 2, y + 6);
        ctx.lineTo(x + 2, y + 14);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x + 2, y + 10);
        ctx.lineTo(x + 9, y + 5);
        ctx.lineTo(x + 9, y + 15);
        ctx.closePath();
        ctx.fill();
    }
    else if (n === 3) { // 萤火：五个点
        ctx.fillStyle = C.l3;
        const pts = [[-18, -6], [-6, -16], [10, -12], [18, 2], [-14, 8]];
        for (const [dx, dy] of pts)
            ctx.fillRect(x + dx, y + dy, 2, 2);
    }
    else { // 月光：月牙
        ctx.fillStyle = C.l1;
        ctx.beginPath();
        ctx.arc(x, y - 10, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = C.bg;
        ctx.beginPath();
        ctx.arc(x + 5, y - 13, 9, 0, Math.PI * 2);
        ctx.fill();
    }
}
/** 纪念图案：有素材用素材，否则画几何纹样 */
function drawPattern(ctx, id, x, y, size = 16) {
    const img = lotusPattern(id);
    if (img) {
        ctx.drawImage(img, x, y, size, size);
        return;
    }
    const n = Number(id.split('-')[1]);
    ctx.strokeStyle = C.l3;
    ctx.lineWidth = 1;
    if (n === 1) { // 双灯
        ctx.strokeRect(x + 2, y + 3, 5, 7);
        ctx.strokeRect(x + 9, y + 6, 5, 7);
    }
    else if (n === 2) { // 并蒂
        ctx.beginPath();
        ctx.arc(x + 5, y + 8, 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x + 11, y + 8, 4, 0, Math.PI * 2);
        ctx.stroke();
    }
    else { // 回环
        ctx.beginPath();
        ctx.arc(x + 6, y + 8, 5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x + 10, y + 8, 5, 0, Math.PI * 2);
        ctx.stroke();
    }
}
function drawOnboard(ctx, st) {
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, W, W);
    const step = st.ui.onboardStep ?? 0;
    // 顶部四步进度
    for (let i = 0; i < 4; i++) {
        ctx.fillStyle = i <= step ? C.l3 : C.l1;
        ctx.fillRect(88 + i * 18, 16, 12, 3);
    }
    if (step === 0) {
        text(ctx, '一念', 120, 60, 24, C.l3, 'center');
        text(ctx, '方寸之间，自有清静', 120, 96, 10, C.l3, 'center');
        text(ctx, '这是一座只属于你的小寺庙', 120, 124, 9, C.l2, 'center');
        text(ctx, '按任意键继续', 120, 190, 9, C.l2, 'center');
    }
    if (step === 1) {
        text(ctx, '先对一下时间', 120, 52, 12, C.l3, 'center');
        const now = new Date(Date.now() + st.clockOffsetMs);
        text(ctx, `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`, 120, 92, 13, C.l3, 'center');
        text(ctx, `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`, 120, 114, 16, C.l2, 'center');
        text(ctx, '中键确认 · 左键跳过', 120, 190, 8, C.l2, 'center');
    }
    if (step === 2) {
        text(ctx, '种下一颗莲子', 120, 54, 12, C.l3, 'center');
        lotus(ctx, 0);
        text(ctx, '它会随日子慢慢长', 120, 168, 9, C.l2, 'center');
        text(ctx, '中键确认（不可跳过）', 120, 196, 8, C.l2, 'center');
    }
    if (step === 3) {
        text(ctx, '三个键', 120, 48, 12, C.l3, 'center');
        text(ctx, '上下滑  移动', 120, 82, 10, C.l3, 'center');
        text(ctx, '中键  确认或互动', 120, 104, 10, C.l3, 'center');
        text(ctx, '左键  返回', 120, 126, 10, C.l3, 'center');
        text(ctx, '右键  回主场景', 120, 148, 10, C.l3, 'center');
        text(ctx, '中键进入', 120, 196, 9, C.l2, 'center');
    }
}
function drawConfirm(ctx, message) {
    ctx.fillStyle = 'rgba(70,81,59,0.55)';
    ctx.fillRect(0, 0, W, W);
    roundRect(ctx, 24, 88, 192, 64, 6, C.bg);
    wrap(ctx, message, 36, 100, 168, 12, 9, C.l3);
    const ok = iconImage('op_ok');
    const cancel = iconImage('op_cancel');
    if (ok && cancel) {
        ctx.drawImage(ok, 92, 126, 12, 12);
        ctx.drawImage(cancel, 128, 126, 12, 12);
        text(ctx, '中键 · 左右', 120, 142, 7, C.l2, 'center');
    }
    else {
        text(ctx, '中键确认 · 左右取消', 120, 134, 8, C.l2, 'center');
    }
}
function drawHome(ctx, st, scene, now) {
    const hasScene = sky(ctx, scene);
    if (!hasScene) {
        temple(ctx);
        buddha(ctx);
    }
    if (hasScene) {
        lotus(ctx, st.lotus.stage, st.lotus.decorations, st.lotus.patterns);
        drawSprite(ctx, 'char_idle', 96, 214);
    }
    else {
        lotus(ctx, st.lotus.stage, st.lotus.decorations, st.lotus.patterns);
        person(ctx);
    }
    text(ctx, `${now.getMonth() + 1}/${now.getDate()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`, 8, 8, 9, C.l3);
    const bi = stateImage('battery');
    if (bi) {
        ctx.drawImage(bi, 196, 6, 14, 14);
        text(ctx, `${st.battery}`, 214, 8, 8, C.l3);
    }
    else
        text(ctx, `${st.battery}%`, 232, 8, 9, C.l3, 'right');
    const f = FORTUNES.find(x => x.id === st.fortune.todayId) ?? FORTUNES[0];
    text(ctx, f.title, 120, 118, 13, C.l3, 'center');
    text(ctx, `磕头 ${st.bow.today}`, 8, 222, 9, C.l3);
    text(ctx, `木鱼 ${st.woodfish.today}`, 120, 222, 9, C.l3, 'center');
    const stage = STAGES[st.lotus.stage];
    text(ctx, stage, 232, 222, 9, C.l3, 'right');
    if (st.sutra.state === 'playing')
        text(ctx, st.sutra.trackId === 'NATURE-01' ? '♪ 自然音' : '♪ 心经', 232, 206, 9, C.l3, 'right');
    if (st.lamp)
        text(ctx, '灯', 8, 206, 9, C.l3);
    const tip = rt.toasts?.[st.deviceId];
    if (tip && Date.now() < tip.until) {
        const w = Math.min(200, 24 + tip.text.length * 11);
        roundRect(ctx, (W - w) / 2, 28, w, 22, 6, C.l3);
        text(ctx, tip.text, W / 2, 33, 10, C.bg, 'center');
    }
}
function drawMenu(ctx, st) {
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, W, W);
    if ((st.menuLevel ?? 0) === 0) {
        text(ctx, '选择一组', 12, 10, 9, C.l2);
        MENU_GROUPS.forEach((g, i) => {
            const y = 32 + i * 30;
            const active = i === (st.menuGroup ?? 0);
            roundRect(ctx, 12, y, 216, 26, 4, active ? C.l3 : C.l1);
            text(ctx, g.name, 60, y + 5, 12, active ? C.bg : C.l3);
            if (i === MENU_GROUPS.length - 1)
                text(ctx, '⚙', 24, y + 5, 11, active ? C.bg : C.l3);
        });
        text(ctx, '左右切组 · 中键进入 · 长按左回首页', 120, 226, 7, C.l2, 'center');
        return;
    }
    const g = MENU_GROUPS[st.menuGroup ?? 0];
    text(ctx, g.name, 12, 10, 9, C.l2);
    g.ids.forEach((id, i) => {
        const f = FEATURES.find(x => x.id === id);
        const y = 30 + i * 40;
        const active = i === st.menuIndex;
        roundRect(ctx, 12, y, 216, 34, 4, active ? C.l3 : C.l1);
        const ic = iconImage(id);
        if (ic)
            ctx.drawImage(ic, 18, y + 5, 24, 24);
        text(ctx, f.name, 52, y + 9, 12, active ? C.bg : C.l3);
        if (active)
            roundRect(ctx, 12, y + 31, 216, 2, 1, C.bg);
    });
    text(ctx, `${st.menuIndex + 1}/${g.ids.length}`, 222, 220, 7, C.l2, 'right');
    text(ctx, '左右选 · 中键进入 · 长按左回组', 120, 226, 7, C.l2, 'center');
}
function drawSettings(ctx, st) {
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, W, W);
    text(ctx, '设置', 12, 8, 11, C.l3);
    const rows = [
        ['set_device', `手机连接 ${st.cloud.bound ? '已连' : '未连'}`],
        ['set_time', '时间校准'],
        ['set_volume', `音量 ${st.settings.volume}/5`],
        ['set_vibrate', `震动 ${st.settings.vibration ? '开' : '关'}`],
        ['set_battery', `电量 ${st.battery}%`],
        ['set_info', `系统信息 v${st.schemaVersion}`],
        ['op_loop', `外壳 ${{ default: '原色', walnut: '胡桃木', ivory: '米白', amber: '琥珀' }[st.settings.shell]}`],
        ['op_delete', '数据清零'],
    ];
    rows.forEach(([icon, label], i) => {
        const active = i === st.featureCursor;
        roundRect(ctx, 12, 28 + i * 27, 216, 22, 4, active ? C.l3 : C.l1);
        const ic = iconImage(icon);
        if (ic)
            ctx.drawImage(ic, 18, 30 + i * 27, 18, 18);
        text(ctx, label, ic ? 42 : 22, 33 + i * 27, 10, active ? C.bg : C.l3);
    });
}
function drawFeature(ctx, st, f, scene, now) {
    warmFeature(f); // 进入功能页时预热该页要用的帧，避免闪一下占位图形
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, W, W);
    const fic = iconImage(f);
    if (fic)
        ctx.drawImage(fic, 8, 4, 20, 20);
    text(ctx, `${f} ${featureName(f)}`, 32, 8, 10, C.l2);
    const back = () => {
        text(ctx, '中键操作 · 左键返回', 120, 226, 8, C.l2, 'center');
    };
    if (f === 'F01') {
        drawScene(ctx, ('scene_' + scene));
        const t = rt.bowStart ? Math.min(1, (Date.now() - rt.bowStart) / 2000) : 0;
        const step = rt.bowStart ? Math.min(5, Math.floor(t * 6)) : 0;
        const LABELS = ['面向佛像合十', '合十俯身', '屈膝跪地', '双手着地叩首', '起身', '回到合十'];
        text(ctx, LABELS[step], 120, 34, 11, C.l3, 'center');
        // 有素材用素材；没有则退回几何占位
        const fi = rt.bowStart ? Math.min(15, Math.floor(t * 16)) : 0;
        const frame = BOW_FRAMES[fi] ?? 'F01_bow_01';
        if (!drawSprite(ctx, frame, 96, 214)) {
            const bend = [0, 18, 30, 46, 24, 0][step];
            const cx = 120, cy = 132;
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate((bend * Math.PI) / 180);
            ctx.fillStyle = C.l3;
            ctx.fillRect(-4, -32, 8, 26);
            ctx.beginPath();
            ctx.arc(0, -36, 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillRect(-14, -20, 28, 4);
            ctx.fillRect(-3, -6, 6, 10);
            ctx.restore();
        }
        ctx.fillStyle = C.l2;
        ctx.fillRect(40, 176, 160, 4);
        if (rt.bowStart) {
            ctx.fillStyle = C.l3;
            ctx.fillRect(40, 176, Math.max(2, 160 * t), 4);
        }
        text(ctx, `今日 ${st.bow.today} · 累计 ${st.bow.total}`, 120, 188, 10, C.l3, 'center');
        if (!rt.bowStart)
            text(ctx, '按住中键 2 秒礼敬', 120, 208, 9, C.l2, 'center');
        else
            text(ctx, '按住不放 · 松开取消', 120, 208, 8, C.l2, 'center');
        return;
    }
    if (f === 'F02') {
        const el = rt.woodfishStart ? Date.now() - rt.woodfishStart : 9999;
        const fi = el < 160 ? Math.min(4, Math.floor(el / 32)) : 4;
        const img = frameOf('woodfish', fi);
        if (img)
            ctx.drawImage(img, 120 - 48, 150 - 48, 96, 96);
        else {
            ctx.fillStyle = C.l1;
            ctx.beginPath();
            ctx.ellipse(120, 130, 46, 24, 0, 0, Math.PI * 2);
            ctx.fill();
        }
        text(ctx, `今日 ${st.woodfish.today} · 累计 ${st.woodfish.total}`, 120, 176, 11, C.l3, 'center');
        text(ctx, st.bellMode ? '钟鼓模式 · 短按敲 · 长按中切木鱼' : '木鱼 · 短按敲 · 长按中切钟鼓', 120, 200, 8, C.l2, 'center');
        return back();
    }
    if (f === 'F03') {
        const cur = FORTUNES.find(x => x.id === st.fortune.currentId);
        const animating = rt.fortuneStart && Date.now() - rt.fortuneStart < 1200;
        if (animating) {
            const fi = Math.min(9, Math.floor((Date.now() - rt.fortuneStart) / 120));
            const img = frameOf('tube', fi);
            if (img)
                ctx.drawImage(img, 120 - 48, 168 - 48, 96, 96);
            text(ctx, '摇一摇…', 120, 196, 8, C.l2, 'center');
            return back();
        }
        if (cur) {
            text(ctx, cur.title, 120, 44, 20, C.l3, 'center');
            wrap(ctx, cur.meaning, 28, 84, 184, 14, 9, C.l2);
            const opts = ['收藏', '释义', '再抽'];
            opts.forEach((o, i) => {
                const active = i === st.featureCursor;
                roundRect(ctx, 30 + i * 64, 168, 54, 20, 4, active ? C.l3 : C.l1);
                const label = i === 0 && st.fortune.favorites.includes(cur.id) ? '已收藏' : o;
                text(ctx, label, 57 + i * 64, 173, 8, active ? C.bg : C.l3, 'center');
            });
        }
        else {
            const favs = st.fortune.favorites;
            text(ctx, '按中键抽一支', 120, 34, 10, C.l2, 'center');
            if (!favs.length) {
                text(ctx, '还没有收藏的吉言', 120, 108, 9, C.l2, 'center');
            }
            else {
                text(ctx, '收藏夹', 120, 58, 9, C.l2, 'center');
                favs.slice(0, 4).forEach((id, i) => {
                    const f2 = FORTUNES.find(x => x.id === id);
                    const active = i === st.featureCursor % Math.min(4, favs.length);
                    roundRect(ctx, 34, 72 + i * 26, 172, 22, 4, active ? C.l3 : C.l1);
                    text(ctx, f2 ? f2.title : id, 120, 77 + i * 26, 11, active ? C.bg : C.l3, 'center');
                });
            }
        }
        text(ctx, `收藏 ${st.fortune.favorites.length} 条`, 120, 204, 9, C.l2, 'center');
        return back();
    }
    if (f === 'F04') {
        const DUR = ['1 分钟', '5 分钟', '15 分钟', '30 分钟', '手动关闭', `心经联动 ${st.ui.lampAudio ? '开' : '关'}`];
        if (st.lamp) {
            const el = Date.now() - st.lamp.startedAt;
            const fi = el < 1200 ? Math.min(7, Math.floor(el / 150)) : 6 + (Math.floor(el / 900) % 2);
            const img = frameOf('lamp', fi);
            if (img)
                ctx.drawImage(img, 120 - 48, 120 - 48, 96, 96);
            const left = st.lamp.plannedMinutes
                ? Math.max(0, Math.ceil((st.lamp.startedAt + st.lamp.plannedMinutes * 60000 - Date.now()) / 1000))
                : null;
            text(ctx, '供灯中', 120, 60, 14, C.l3, 'center');
            text(ctx, left === null ? '不限时' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, 120, 92, 22, C.l2, 'center');
            if (st.lamp.audioLinked)
                text(ctx, '♪ 心经同步播放', 120, 126, 9, C.l2, 'center');
            text(ctx, '中键结束', 120, 200, 9, C.l2, 'center');
        }
        else {
            text(ctx, '选择陪伴时长', 120, 46, 10, C.l2, 'center');
            DUR.forEach((d, i) => {
                const active = i === st.featureCursor;
                roundRect(ctx, 34, 64 + i * 22, 172, 18, 4, active ? C.l3 : C.l1);
                text(ctx, d, 120, 68 + i * 22, 9, active ? C.bg : C.l3, 'center');
            });
            text(ctx, '上下滑选择 · 中键点亮', 120, 212, 8, C.l2, 'center');
        }
        return back();
    }
    if (f === 'F05') {
        if (rt.stampStart && Date.now() - rt.stampStart < 640) {
            const fi = Math.min(7, Math.floor((Date.now() - rt.stampStart) / 80));
            const simg = frameOf('stampanim', fi);
            if (simg)
                ctx.drawImage(simg, 72, 62, 96, 96);
            text(ctx, '盖章', 120, 172, 11, C.l3, 'center');
            return back();
        }
        const t = TEMPLES[st.featureCursor % TEMPLES.length];
        const mine = st.stamps.filter(x => x.templeId === t.id);
        const got = mine.length;
        const timg = templeImage(t.id);
        text(ctx, t.name, 120, 16, 14, C.l3, 'center');
        if (timg && st.ui.f05Mode === 'terminal')
            ctx.drawImage(timg, 24, 34, 192, 100);
        if (st.ui.f05Mode === 'terminal') {
            text(ctx, `纪念章 ${got}/6`, 120, 140, 9, C.l3, 'center');
            const defs = STAMPS.filter(x => x.templeId === t.id);
            for (let i = 0; i < 6; i++) {
                const x = 36 + i * 32;
                const owned = !!defs[i] && mine.some(g => g.id === defs[i].id);
                if (owned) {
                    const si = stampImage(defs[i]?.id ?? '');
                    if (si)
                        ctx.drawImage(si, x, 154, 30, 30);
                    else {
                        ctx.fillStyle = C.l3;
                        ctx.fillRect(x, 154, 30, 30);
                    }
                }
                else {
                    ctx.fillStyle = C.l1;
                    ctx.fillRect(x, 154, 30, 30);
                }
            }
            text(ctx, '靠近终端 · 中键领取', 120, 192, 8, C.l2, 'center');
        }
        else {
            if (st.ui.qr && Date.now() < st.ui.qr.expiresAt) {
                const sec = Math.ceil((st.ui.qr.expiresAt - Date.now()) / 1000);
                // 真实可扫的二维码：内容带码值与过期时间
                const qr = encodeQr(`yinian://verify?c=${st.ui.qr.code}&e=${st.ui.qr.expiresAt}`);
                const area = 132;
                const cell = Math.floor(area / qr.size);
                const side = cell * qr.size;
                const ox = Math.round((W - side) / 2);
                const oy = 40;
                ctx.fillStyle = C.bg;
                ctx.fillRect(ox - 4, oy - 4, side + 8, side + 8);
                ctx.fillStyle = C.l3;
                for (let y = 0; y < qr.size; y++) {
                    for (let x = 0; x < qr.size; x++) {
                        if (qr.get(x, y))
                            ctx.fillRect(ox + x * cell, oy + y * cell, cell, cell);
                    }
                }
                text(ctx, `二维码 ${sec}s`, 120, oy + side + 14, 9, C.l2, 'center');
                text(ctx, '中键模拟扫码', 120, oy + side + 28, 8, C.l2, 'center');
            }
            else {
                text(ctx, '扫码模式', 120, 86, 12, C.l3, 'center');
                text(ctx, '中键生成二维码', 120, 108, 9, C.l2, 'center');
            }
        }
        const modeActive = st.featureCursor === 3;
        roundRect(ctx, 40, 206, 160, 18, 4, modeActive ? C.l3 : C.l1);
        text(ctx, st.ui.f05Mode === 'terminal' ? '模式：现场' : '模式：扫码', 120, 209, 8, modeActive ? C.bg : C.l3, 'center');
        return back();
    }
    if (f === 'F09') {
        const page = st.featureCursor % (TEMPLES.length + 1);
        const owned = (id) => st.stamps.some(x => x.id === id);
        // 第 4 页：分享章与特别章
        if (page === TEMPLES.length) {
            const list = STAMPS.filter(x => x.kind === 'share' || x.kind === 'special');
            text(ctx, '分享与特别', 120, 18, 13, C.l3, 'center');
            list.forEach((d, i) => {
                const x = 12 + (i % 4) * 56;
                const y = 40 + Math.floor(i / 4) * 62;
                const img = owned(d.id) ? stampImage(d.id) : null;
                if (img)
                    ctx.drawImage(img, x + 4, y, 40, 40);
                else {
                    ctx.fillStyle = C.l1;
                    ctx.fillRect(x + 4, y, 40, 40);
                }
                text(ctx, owned(d.id) ? d.name : '·', x + 24, y + 48, 8, owned(d.id) ? C.l3 : C.l2, 'center');
            });
            const got = st.stamps.filter(x => x.kind === 'share' || x.kind === 'special').length;
            text(ctx, `已集 ${got}/12`, 120, 212, 8, C.l3, 'center');
            return back();
        }
        const t = TEMPLES[page];
        const got = st.stamps.filter(x => x.templeId === t.id);
        const lastVisit = st.visits.filter(v => got.some(g => g.id === v.stampId)).slice(-1)[0];
        const timg = templeImage(t.id);
        text(ctx, t.name, 120, 20, 14, C.l3, 'center');
        if (timg) {
            if (got.length)
                ctx.drawImage(timg, 24, 38, 192, 100);
            else {
                // 未到访：灰化剪影
                ctx.save();
                ctx.globalAlpha = 0.28;
                ctx.drawImage(timg, 24, 38, 192, 100);
                ctx.restore();
                text(ctx, '尚未到访', 120, 88, 9, C.l2, 'center');
            }
        }
        else if (!got.length) {
            text(ctx, '尚未到访', 120, 88, 9, C.l2, 'center');
        }
        const defs = STAMPS.filter(x => x.templeId === t.id);
        text(ctx, `已集 ${got.length}/6`, 120, 146, 9, C.l3, 'center');
        defs.forEach((d, i) => {
            const isOwned = got.some(g => g.id === d.id);
            const x = 22 + i * 34;
            const img = isOwned ? stampImage(defs[i].id) : null;
            if (img)
                ctx.drawImage(img, x, 162, 30, 30);
            else {
                ctx.fillStyle = C.l1;
                ctx.fillRect(x, 162, 30, 30);
            }
        });
        text(ctx, lastVisit ? `到访 ${lastVisit.date}` : '中键查看详情', 120, 214, 8, C.l2, 'center');
        return back();
    }
    if (f === 'F06') {
        const list = st.lotus.unlocked;
        const theme = list[st.featureCursor % list.length] ?? 'LT-01';
        const s2 = st.lotus.stage;
        const id = Number(theme.split('-')[1] || 1);
        const petals = 3 + (id % 4);
        const shade = [C.l1, C.l2, C.l3][id % 3];
        text(ctx, `第 ${Math.max(1, Math.floor((Date.now() - new Date(st.lotus.plantedAt).getTime()) / 86400000) + 1)} 天 · ${STAGES[s2]}`, 120, 24, 9, C.l2, 'center');
        const timg2 = lotusThemeImage(theme);
        if (timg2) {
            ctx.drawImage(timg2, 120 - 40, 58, 80, 80);
        }
        else
            for (let i = 0; i < petals; i++) {
                const a = (Math.PI / Math.max(1, petals - 1)) * i - Math.PI / 2;
                ctx.save();
                ctx.translate(120 + Math.cos(a) * 16, 96 + Math.sin(a) * 10);
                ctx.rotate(a + Math.PI / 2);
                ctx.fillStyle = i % 2 ? C.l3 : shade;
                ctx.beginPath();
                ctx.ellipse(0, 0, 5, 10 + s2 * 4, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }
        st.lotus.decorations.slice(0, 2).forEach(id => drawDeco(ctx, id, 120, 126));
        st.lotus.patterns.slice(0, 3).forEach((id, i) => drawPattern(ctx, id, 96 + i * 18, 142));
        text(ctx, `外观 ${theme}`, 120, 166, 10, C.l3, 'center');
        text(ctx, `外观 ${list.length}/12 · 装饰 ${st.lotus.decorations.length}/4 · 图案 ${st.lotus.patterns.length}/3`, 120, 182, 8, C.l2, 'center');
        text(ctx, '上下滑预览 · 中键应用', 120, 200, 8, C.l2, 'center');
        return back();
    }
    if (f === 'F07') {
        const MED = ['1 分钟', '3 分钟', '5 分钟', '10 分钟'];
        const AUDIO_LABEL = ['心经', '自然音', '完全静音'][st.ui.medAudio % 3];
        if (st.meditation) {
            const left = Math.max(0, Math.ceil((st.meditation.startedAt + st.meditation.plannedSec * 1000 - Date.now()) / 1000));
            const el = Date.now() - st.meditation.startedAt;
            const bi = Math.floor(el / 500) % 16;
            const bimg = frameOf('breath', bi);
            if (bimg)
                ctx.drawImage(bimg, 72, 58, 96, 96);
            else {
                const breathe = (Math.sin(Date.now() / 1000 * Math.PI / 4) + 1) / 2;
                ctx.strokeStyle = C.l3;
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(120, 106, 30 + breathe * 12, 0, Math.PI * 2);
                ctx.stroke();
            }
            text(ctx, `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, 120, 96, 16, C.l3, 'center');
            text(ctx, `音频 ${['心经', '自然音', '静音'][st.meditation.audio === 'sutra' ? 0 : st.meditation.audio === 'nature' ? 1 : 2]}`, 120, 172, 9, C.l2, 'center');
            text(ctx, '中键结束', 120, 200, 9, C.l2, 'center');
        }
        else {
            MED.forEach((m, i) => {
                const active = i === st.featureCursor;
                roundRect(ctx, 40, 66 + i * 26, 160, 20, 4, active ? C.l3 : C.l1);
                text(ctx, m, 120, 71 + i * 26, 10, active ? C.bg : C.l3, 'center');
            });
            const active = st.featureCursor === 4;
            roundRect(ctx, 40, 176, 160, 20, 4, active ? C.l3 : C.l1);
            text(ctx, `音频 ${AUDIO_LABEL}`, 120, 181, 9, active ? C.bg : C.l3, 'center');
            text(ctx, '上下滑选择 · 中键开始/切换', 120, 212, 8, C.l2, 'center');
        }
        return back();
    }
    if (f === 'F08') {
        const period = scene === 'dawn' ? '清晨 · 古钟' : scene === 'dusk' ? '黄昏 · 鼓楼' : scene === 'night' ? '夜晚 · 月色' : '白昼 · 寺院';
        text(ctx, period, 120, 26, 12, C.l3, 'center');
        const ringing = (rt.bellStart && Date.now() - rt.bellStart < 600) ? 'bell' : (rt.drumStart && Date.now() - rt.drumStart < 600) ? 'drum' : null;
        if (ringing) {
            const start = ringing === 'bell' ? rt.bellStart : rt.drumStart;
            const fi = Math.min(9, Math.floor((Date.now() - start) / 60));
            const img = frameOf(ringing, fi);
            if (img)
                ctx.drawImage(img, 72, 62, 96, 96);
            text(ctx, ringing === 'bell' ? '钟声' : '鼓声', 120, 172, 11, C.l3, 'center');
            return back();
        }
        const rows = ['敲钟', '击鼓', `晨间 ${st.reminder.morning}`, `晚间 ${st.reminder.evening}`, `提醒音 ${st.reminder.sound ? '开' : '关'}`];
        rows.forEach((r, i) => {
            const active = i === st.featureCursor;
            roundRect(ctx, 30, 54 + i * 28, 180, 22, 4, active ? C.l3 : C.l1);
            text(ctx, r, 120, 60 + i * 28, 10, active ? C.bg : C.l3, 'center');
        });
        text(ctx, '上下滑选择 · 中键执行/调整', 120, 206, 8, C.l2, 'center');
        return back();
    }
    if (f === 'F12') {
        const pos = st.sutra.state === 'playing' ? Date.now() - st.sutra.startedAt : st.sutra.positionMs;
        // 有真实音频时按音频实际时长映射时间轴，否则用占位 6 分钟
        const totalMs = audio.sutraDuration > 0 ? audio.sutraDuration * 1000 : SUTRA_TOTAL_MS;
        const scaled = (pos * SUTRA_TOTAL_MS) / totalMs;
        const line = lineAt(scaled);
        const title = audio.sutraIsPlaceholder ? '心经 · 器乐版' : '心经 · 清诵';
        text(ctx, title, 120, 30, 12, C.l3, 'center');
        if (line) {
            wrap(ctx, line.text, 24, 58, 192, 14, 9, C.l3);
        }
        else {
            text(ctx, '（暂无经文）', 120, 66, 9, C.l2, 'center');
        }
        const pct = progressOf(scaled);
        roundRect(ctx, 32, 132, 176, 6, 3, C.l1);
        roundRect(ctx, 32, 132, Math.max(2, 176 * pct), 6, 3, C.l3);
        const mm = Math.floor((pos % totalMs) / 60000);
        const ss = Math.floor(((pos % totalMs) % 60000) / 1000);
        const tm = Math.floor(totalMs / 60000);
        const ts = Math.floor((totalMs % 60000) / 1000);
        text(ctx, `${mm}:${String(ss).padStart(2, '0')} / ${tm}:${String(ts).padStart(2, '0')}`, 120, 144, 8, C.l2, 'center');
        const label = st.sutra.state === 'playing' ? '播放中' : st.sutra.state === 'paused' ? '已暂停' : '未播放';
        text(ctx, label, 120, 160, 10, C.l3, 'center');
        const modeLabel = st.sutra.mode === 'single' ? '单次' : st.sutra.mode === 'loop' ? '循环' : `定时 ${st.sutra.timerMinutes} 分钟`;
        text(ctx, `模式 ${modeLabel}`, 120, 178, 9, C.l2, 'center');
        text(ctx, '中键播放/暂停 · 上滑切模式', 120, 214, 8, C.l2, 'center');
        return;
    }
    if (f === 'F11') {
        const ex = st.ui.exchange;
        text(ctx, '有缘相见', 120, 26, 14, C.l3, 'center');
        if (!ex) {
            text(ctx, '轻碰两台设备', 120, 66, 10, C.l2, 'center');
            roundRect(ctx, 40, 96, 60, 60, 6, C.l1);
            roundRect(ctx, 140, 96, 60, 60, 6, C.l1);
            text(ctx, 'A', 70, 118, 16, C.l3, 'center');
            text(ctx, 'B', 170, 118, 16, C.l3, 'center');
            text(ctx, `已收 ${st.received.length} 张`, 120, 176, 9, C.l3, 'center');
            text(ctx, '中键发起互碰', 120, 200, 8, C.l2, 'center');
        }
        else {
            const el = Date.now() - (ex.startedAt ?? Date.now());
            const t = Math.min(1, el / 900);
            const cx = 120, cy = 110;
            const gap = (1 - t) * 62;
            // 两团光：中心亮、外圈暗
            for (const dir of [-1, 1]) {
                const x = cx + dir * gap;
                ctx.fillStyle = C.l2;
                ctx.beginPath();
                ctx.arc(x, cy, 22, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = C.l1;
                ctx.beginPath();
                ctx.arc(x, cy, 12, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = C.bg;
                ctx.beginPath();
                ctx.arc(x, cy, 5, 0, Math.PI * 2);
                ctx.fill();
            }
            // 接触后扩散的光环
            if (t > 0.55) {
                const k = (t - 0.55) / 0.45;
                ctx.strokeStyle = k > 0.7 ? C.l1 : C.l3;
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(cx, cy, 24 + k * 62, 0, Math.PI * 2);
                ctx.stroke();
            }
            const sec = Math.max(0, Math.ceil((ex.deadline - Date.now()) / 1000));
            text(ctx, '配对码', 120, 52, 9, C.l2, 'center');
            text(ctx, ex.code, 120, 68, 22, C.l3, 'center');
            text(ctx, ex.confirmed ? '你已确认' : '请按中键确认', 120, 108, 10, ex.confirmed ? C.l3 : C.l2, 'center');
            text(ctx, ex.confirmed ? '等待对方…' : '双方各确认一次', 120, 128, 9, C.l2, 'center');
            text(ctx, `${sec}s`, 120, 156, 12, sec <= 3 ? C.l3 : C.l2, 'center');
            text(ctx, '中键确认 · 左键取消', 120, 196, 8, C.l2, 'center');
        }
        return back();
    }
    if (f === 'F10') {
        text(ctx, '手机同步', 120, 40, 14, C.l3, 'center');
        text(ctx, '未绑定手机也可使用全部本地功能', 120, 74, 8, C.l2, 'center');
        text(ctx, `纪念章 ${st.stamps.length}`, 120, 110, 11, C.l3, 'center');
        text(ctx, `吉言收藏 ${st.fortune.favorites.length}`, 120, 132, 11, C.l3, 'center');
        text(ctx, `互碰卡 ${st.received.length}`, 120, 154, 11, C.l3, 'center');
        text(ctx, '中键生成同步快照', 120, 210, 8, C.l2, 'center');
        return back();
    }
    text(ctx, '该功能暂无页面', 120, 110, 9, C.l2, 'center');
    back();
}
function wrap(ctx, s, x, y, w, lh, size, color) {
    font(ctx, size);
    ctx.fillStyle = color;
    let line = '';
    let row = 0;
    for (const ch of s) {
        if (ctx.measureText(line + ch).width > w) {
            ctx.fillText(line, x, y + row * lh);
            line = ch;
            row++;
        }
        else
            line += ch;
    }
    ctx.fillText(line, x, y + row * lh);
}
