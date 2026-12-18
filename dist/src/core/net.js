import { STAMPS } from '../data/content.js';
import { Cmd, MsgType, encode, decode, payload } from './protocol.js';
import { loopbackPair } from './transport.js';
/** 两台设备的点对点链路（模拟层；真实 BLE 只需替换字节通道） */
let A = null;
let B = null;
let linkA = null;
let linkB = null;
export function registerPair(a, b) {
    A = a;
    B = b;
    const [x, y] = loopbackPair();
    linkA = x;
    linkB = y;
}
function linksOf(s) {
    if (!linkA || !linkB)
        return null;
    if (s === A)
        return [linkA, linkB];
    if (s === B)
        return [linkB, linkA];
    return null;
}
function peerOf(s) {
    if (s === A)
        return B;
    if (s === B)
        return A;
    return null;
}
const hash = (id) => 'h_' + id.slice(-6);
/** 一次互碰：双向各发一件分享章，走完整帧编解码与去重 */
export function exchange(s) {
    const peer = peerOf(s);
    if (!peer)
        return { ok: false, message: '未找到附近设备' };
    const me = s.get();
    const other = peer.get();
    const shareStamps = STAMPS.filter(x => x.kind === 'share');
    // 给对方的那张，必须是「对方还没有的」；给自己留的那张，必须是「自己还没有的」
    const forOther = shareStamps.filter(x => !other.received.includes(x.id));
    const forMe = shareStamps.filter(x => !me.received.includes(x.id));
    const pick = (arr) => (arr.length ? arr[Math.floor(Math.random() * arr.length)] : null);
    const give = pick(forOther);
    const back = pick(forMe);
    if (!give && !back)
        return { ok: false, message: '双方都已集齐分享章' };
    const exchangeId = 'ex_' + Date.now().toString(36);
    const request = encode({
        msgType: MsgType.Request,
        cmd: Cmd.ExchangeRequest,
        seq: 1,
        flags: 0,
        payload: payload.json({
            exchangeId,
            from: { deviceHash: hash(me.deviceId) },
            items: give ? [{ type: 'shareStamp', refId: give.id }] : [],
        }),
    });
    const links = linksOf(s);
    if (!links)
        return { ok: false, message: '链路未建立' };
    const [self, other2] = links;
    let inbox = null;
    other2.onMessage(bytes => { inbox = bytes; });
    self.send(request);
    if (!inbox)
        return { ok: false, message: '对方无响应' };
    const decoded = decode(inbox);
    if (!decoded.ok)
        return { ok: false, message: '帧校验失败', error: decoded.error };
    const confirm = encode({
        msgType: MsgType.Response,
        cmd: Cmd.ExchangeConfirm,
        seq: 1,
        flags: 0,
        payload: payload.json({
            exchangeId: (decoded.frame && payload.parse(decoded.frame.payload)).exchangeId,
            from: { deviceHash: hash(other.deviceId) },
            items: back ? [{ type: 'shareStamp', refId: back.id }] : [],
        }),
    });
    let replyBytes = null;
    self.onMessage(bytes => { replyBytes = bytes; });
    other2.send(confirm);
    if (!replyBytes)
        return { ok: false, message: '对方无响应' };
    const reply = decode(replyBytes);
    if (!reply.ok)
        return { ok: false, message: '帧校验失败', error: reply.error };
    const replyItems = payload.parse(reply.frame.payload).items;
    const got = replyItems[0]?.refId ?? null;
    s.update(d => { if (got && !d.received.includes(got))
        d.received.push(got); });
    peer.update(d => { if (give && !d.received.includes(give.id))
        d.received.push(give.id); });
    if (got && give)
        return { ok: true, message: '已交换：各收到一张分享章' };
    if (got)
        return { ok: true, message: '已收到一张分享章（对方已集齐）' };
    if (give)
        return { ok: true, message: '已送出一张分享章（你已集齐）' };
    return { ok: true, message: '这次没有新卡（已收过）' };
}
let session = null;
const events = [];
export function drainEvents() {
    const list = events.splice(0, events.length);
    return list;
}
function emit(store, text) {
    events.push({ store, text });
}
export function startExchange(s, ttlMs = 10000) {
    const peer = peerOf(s);
    if (!peer)
        return '未找到附近设备';
    if (session)
        return '已有一场互碰在进行';
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const deadline = Date.now() + ttlMs;
    session = { code, deadline, a: s, b: peer, confirmedA: true, confirmedB: false };
    s.update(d => { d.ui.exchange = { code, deadline, confirmed: true, startedAt: Date.now() }; });
    peer.update(d => { d.ui.exchange = { code, deadline, confirmed: false, startedAt: Date.now() }; });
    emit(peer, `对方请求互碰 · 配对码 ${code}`);
    return `已发起，等待对方确认 · ${code}`;
}
/** 任一方取消：共享会话终止，两端 UI 一起清掉 */
export function cancelExchange(s) {
    if (!session)
        return '没有进行中的互碰';
    const { a, b } = session;
    session = null;
    a.update(d => { d.ui.exchange = null; });
    b.update(d => { d.ui.exchange = null; });
    emit(a, '互碰已取消');
    emit(b, '互碰已取消');
    return '已取消';
}
export function confirmExchange(s) {
    if (!session)
        return '没有进行中的互碰';
    if (Date.now() > session.deadline) {
        const { a, b } = session;
        session = null;
        a.update(d => { d.ui.exchange = null; });
        b.update(d => { d.ui.exchange = null; });
        emit(a, '互碰超时，已取消');
        emit(b, '互碰超时，已取消');
        return '已超时';
    }
    const isA = s === session.a;
    const isB = s === session.b;
    if (!isA && !isB)
        return '没有进行中的互碰';
    if (isA)
        session.confirmedA = true;
    if (isB)
        session.confirmedB = true;
    s.update(d => { if (d.ui.exchange)
        d.ui.exchange = { ...d.ui.exchange, confirmed: true }; });
    if (session.confirmedA && session.confirmedB) {
        const { a, b } = session;
        session = null;
        const r = exchange(a);
        const inc = r.ok ? 1 : 0;
        a.update(d => { d.ui.exchange = null; d.exchangeCount += inc; });
        b.update(d => { d.ui.exchange = null; d.exchangeCount += inc; });
        emit(a, r.message);
        emit(b, r.message);
        return r.message;
    }
    return '已确认，等待对方';
}
/** 由 tick 调用：超时取消 */
export function tickExchange() {
    if (!session)
        return;
    if (Date.now() > session.deadline) {
        const { a, b } = session;
        session = null;
        a.update(d => { d.ui.exchange = null; });
        b.update(d => { d.ui.exchange = null; });
        emit(a, '互碰超时，对方未确认');
        emit(b, '互碰超时，已取消');
    }
}
