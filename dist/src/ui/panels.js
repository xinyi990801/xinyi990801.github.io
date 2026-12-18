import { sendOtaOverBle } from '../core/otaBle.js';
import { today } from '../core/state.js';
import { STAMPS, TEMPLES, LOTUS_THEMES } from '../data/content.js';
const esc = (v) => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const el = (html) => {
    const d = document.createElement('div');
    d.innerHTML = html.trim();
    return d.firstElementChild;
};
export function mountTerminal(store) {
    let temple = TEMPLES[0];
    let code = '314159';
    const log = [];
    const root = el(`<div class="panel terminal">
    <div class="panel-title">大型佛龛终端（模拟）</div>
    <div class="term-screen">
      <div class="term-temple"></div>
      <div class="term-intro"></div>
      <div class="term-row"><span>配对码</span><b class="mono code"></b><button class="refresh">刷新</button></div>
      <div class="term-row"><span>发现设备</span><b class="dev"></b></div>
      <button class="primary issue">发放纪念章</button>
    </div>
    <div class="term-temples"></div>
    <div class="log"></div>
  </div>`);
    const render = () => {
        root.querySelector('.term-temple').textContent = temple.name;
        root.querySelector('.term-intro').textContent = temple.intro;
        root.querySelector('.code').textContent = code;
        root.querySelector('.dev').textContent = 'A · ' + store.get().deviceId;
        root.querySelector('.log').innerHTML = log.map(l => `<div>${esc(l)}</div>`).join('');
        const tabs = root.querySelector('.term-temples');
        tabs.innerHTML = '';
        TEMPLES.forEach(t => {
            const b = document.createElement('button');
            b.textContent = t.name;
            if (t.id === temple.id)
                b.className = 'on';
            b.onclick = () => { temple = t; render(); };
            tabs.appendChild(b);
        });
    };
    root.querySelector('.refresh').addEventListener('click', () => {
        code = String(Math.floor(100000 + Math.random() * 900000));
        render();
    });
    root.querySelector('.issue').addEventListener('click', () => {
        const st = store.get();
        const def = STAMPS.find(s => s.templeId === temple.id && !st.stamps.some(x => x.id === s.id))
            ?? STAMPS.find(s => s.templeId === temple.id);
        store.update(d => {
            if (!d.stamps.some(x => x.id === def.id)) {
                d.stamps.push({ id: def.id, name: def.name, kind: 'visit', templeId: temple.id, obtainedAt: Date.now() });
            }
            const k = today();
            if (!d.visits.some(v => v.stampId === def.id && v.date === k)) {
                d.visits.push({ stampId: def.id, date: k, channel: 'terminal', verified: true });
            }
        });
        log.unshift(`${new Date().toLocaleTimeString()} 发放 ${def.id}「${def.name}」`);
        log.splice(6);
        render();
    });
    const otaBtn = root.querySelector('.otabtn');
    const otaFile = root.querySelector('.otafile');
    const otaStat = root.querySelector('.otastat');
    otaBtn?.addEventListener('click', async () => {
        const f = otaFile?.files?.[0];
        if (!f) {
            if (otaStat)
                otaStat.textContent = '先选一个 .yota 固件包';
            return;
        }
        if (otaStat)
            otaStat.textContent = '正在连接…';
        const buf = new Uint8Array(await f.arrayBuffer());
        const msg = await sendOtaOverBle(buf, p => { if (otaStat)
            otaStat.textContent = `发送中 ${p.sent}/${p.total}`; });
        if (otaStat)
            otaStat.textContent = msg;
    });
    store.subscribe(render);
    render();
    return root;
}
export function mountMiniProgram(store) {
    let tab = 'me';
    let confirmDelete = false;
    const root = el(`<div class="panel phone">
    <div class="panel-title">微信小程序（模拟）</div>
    <div class="phone-body">
      <div class="phone-tabs"></div>
      <div class="phone-screen"></div>
    </div>
  </div>`);
    const render = () => {
        const st = store.get();
        const tabs = root.querySelector('.phone-tabs');
        tabs.innerHTML = '';
        [['me', '我的一念'], ['temple', '寺庙图鉴'], ['collect', '纪念收藏'], ['lotus', '我的莲花']].forEach(([k, label]) => {
            const b = document.createElement('button');
            b.textContent = label;
            if (tab === k)
                b.className = 'on';
            b.onclick = () => { tab = k; render(); };
            tabs.appendChild(b);
        });
        const scr = root.querySelector('.phone-screen');
        const banner = st.cloud.bound ? '' : '<div class="banner">未绑定设备 · 本地功能不受影响</div>';
        let body = '';
        if (tab === 'me') {
            const sync = st.cloud.lastSyncAt ? new Date(st.cloud.lastSyncAt).toLocaleTimeString() : '—';
            body = `<div class="kv"><span>设备</span><b>${st.cloud.bound ? esc(st.deviceId) : '未绑定'}</b></div>
        <div class="kv"><span>电量</span><b>${st.battery}%</b></div>
        <div class="kv"><span>最近同步</span><b>${sync}</b></div>
        <div class="kv"><span>礼敬次数</span><b>不同步</b></div>
        <button class="bind">${st.cloud.bound ? '解除绑定' : '搜索并绑定'}</button>
        ${st.cloud.bound ? `<button class="del">${confirmDelete ? '再次点击确认删除' : '删除个人数据'}</button>` : ''}`;
        }
        if (tab === 'temple') {
            const rows = TEMPLES.map(t => {
                const mine = st.stamps.filter(x => x.templeId === t.id);
                if (!mine.length)
                    return '';
                const imgs = STAMPS.filter(x => x.templeId === t.id)
                    .map(x => mine.some(m => m.id === x.id)
                    ? `<img class="stamp-thumb" src="./assets/sprites/stamp_${x.id}.png" alt="${esc(x.name)}" title="${esc(x.name)}" />`
                    : '<span class="stamp-slot"></span>')
                    .join('');
                return `<div class="temple-row"><div class="temple-name">${esc(t.name)}<b>${mine.length}/6</b></div><div class="stamp-strip">${imgs}</div></div>`;
            }).join('');
            body = rows || '<div class="empty">还没有到访记录</div>';
        }
        if (tab === 'collect') {
            const share = st.stamps.filter(x => x.kind === 'share');
            const special = st.stamps.filter(x => x.kind === 'special');
            const grid = (list, empty) => list.length
                ? `<div class="stamp-grid">${list.map(x => `<figure><img class="stamp-thumb" src="./assets/sprites/stamp_${x.id}.png" alt="${esc(x.name)}" /><figcaption>${esc(x.name)}</figcaption></figure>`).join('')}</div>`
                : `<div class="empty">${empty}</div>`;
            body = `<div class="kv"><span>纪念章</span><b>${st.stamps.length}</b></div>
        <div class="kv"><span>吉言收藏</span><b>${st.fortune.favorites.length}</b></div>
        <div class="kv"><span>互碰卡</span><b>${st.received.length}</b></div>
        <div class="sect">分享章 ${share.length}</div>${grid(share, '还没有分享章')}
        <div class="sect">特别章 ${special.length}</div>${grid(special, '还没有特别章')}`;
        }
        if (tab === 'lotus') {
            body = `<div class="kv"><span>阶段</span><b>${['莲子', '萌芽', '花苞', '绽放', '盛莲'][st.lotus.stage]}</b></div>
        <div class="kv"><span>已解锁外观</span><b>${st.lotus.unlocked.length}/${LOTUS_THEMES.length}</b></div>`;
        }
        scr.innerHTML = banner + body;
        scr.querySelector('.bind')?.addEventListener('click', () => {
            store.update(d => {
                d.cloud.bound = !d.cloud.bound;
                d.cloud.lastSyncAt = d.cloud.bound ? Date.now() : d.cloud.lastSyncAt;
            });
            confirmDelete = false;
            render();
        });
        scr.querySelector('.del')?.addEventListener('click', () => {
            if (!confirmDelete) {
                confirmDelete = true;
                render();
                return;
            }
            store.update(d => {
                // 与知识库一致：删除个人数据 = 章、到访、收藏、互碰记录全部清空
                d.stamps = [];
                d.visits = [];
                d.received = [];
                d.exchangeCount = 0;
                d.fortune.favorites = [];
                d.lotus.patterns = [];
                d.cloud.bound = false;
                d.cloud.lastSyncAt = null;
            });
            confirmDelete = false;
            render();
        });
    };
    store.subscribe(render);
    render();
    return root;
}
export function mountDevPanel(store) {
    const root = el(`<div class="panel">
    <div class="panel-title">调试面板（开发模式）</div>
    <div class="row"><label>时间偏移</label><input class="off" type="range" min="-48" max="48" step="1"><span class="mono offv"></span></div>
    <div class="row"><label>电量</label><input class="bat" type="range" min="0" max="100"><span class="mono batv"></span></div>
    <div class="row"><button class="d1">莲花 +1 天</button><button class="d7">+7 天</button><button class="d14">+14 天</button></div>
    <div class="row"><button class="reset">恢复出厂</button><button class="flush">立即落盘</button><button class="export">导出数据</button></div>
    <div class="row"><label>固件升级</label><input class="otafile" type="file" accept=".yota,.bin"><button class="otabtn">发送到设备</button><span class="mono otastat"></span></div>
    <div class="hint">屏幕由 canvas 绘制；素材在 assets/sprites，替换只需改 render.ts 里的引用</div>
  </div>`);
    const off = root.querySelector('.off');
    const bat = root.querySelector('.bat');
    const render = () => {
        const st = store.get();
        off.value = String(Math.round(st.clockOffsetMs / 3600000));
        bat.value = String(st.battery);
        root.querySelector('.offv').textContent = `${off.value}h`;
        root.querySelector('.batv').textContent = `${bat.value}%`;
    };
    off.addEventListener('input', () => store.update(d => { d.clockOffsetMs = Number(off.value) * 3600000; }));
    bat.addEventListener('input', () => store.update(d => { d.battery = Number(bat.value); }));
    const shift = (n) => store.update(d => {
        const date = new Date(d.lotus.plantedAt + 'T00:00:00');
        date.setDate(date.getDate() - n);
        d.lotus.plantedAt = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    });
    root.querySelector('.d1').addEventListener('click', () => shift(1));
    root.querySelector('.d7').addEventListener('click', () => shift(7));
    root.querySelector('.d14').addEventListener('click', () => shift(14));
    let resetArmed = false;
    root.querySelector('.reset').addEventListener('click', () => {
        const btn = root.querySelector('.reset');
        if (!resetArmed) {
            resetArmed = true;
            btn.textContent = '再点一次确认清空';
            setTimeout(() => { resetArmed = false; btn.textContent = '恢复出厂'; }, 4000);
            return;
        }
        resetArmed = false;
        btn.textContent = '恢复出厂';
        store.reset();
    });
    root.querySelector('.flush').addEventListener('click', () => store.flush());
    root.querySelector('.export').addEventListener('click', () => {
        const data = JSON.stringify(store.get(), null, 2);
        const blob = new Blob([data], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `yinian-${store.get().deviceId}-${Date.now()}.json`;
        a.click();
        URL.revokeObjectURL(a.href);
    });
    store.subscribe(render);
    render();
    return root;
}
