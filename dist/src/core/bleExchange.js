/**
 * 真实 BLE 互碰（Web Bluetooth）——设备侧固件为 Rev A.x。
 *
 * 流程：挑一枚自己没有的分享章 → 发 ExchangeRequest（JSON 载荷，按 200 字节分片）
 *       → 等设备的 ExchangeConfirm 通知（同样分片）→ 把 refId 记入 received。
 * 失败/超时返回中文提示，不抛异常。
 */
import { openBle, isBleSupported } from './ble.js';
import { encode, decode, fragment, MsgType, Cmd, payload, FLAG_FIRST, FLAG_LAST } from './protocol.js';
import { STAMPS } from '../data/content.js';
/* 与固件 ble_gatt.c 的 BLE_UUID128_INIT 字节序列对应（倒序成大端字符串） */
export const BLE_SERVICE = '01000043-5653-2d45-4c50-4d45542d4e59';
export const BLE_WRITE = '01000000-5852-2d45-4c50-4d45542d4e59';
export const BLE_NOTIFY = '01000000-5854-2d45-4c50-4d45542d4e59';
export const SHARE_IDS = STAMPS.filter(x => x.kind === 'share').map(x => x.id);
export function bleExchangeSupported() {
    return isBleSupported();
}
export async function exchangeOverBle(store, timeoutMs = 8000) {
    if (!isBleSupported())
        return '此浏览器不支持蓝牙';
    let tr;
    try {
        tr = await openBle({
            service: BLE_SERVICE,
            writeCharacteristic: BLE_WRITE,
            notifyCharacteristic: BLE_NOTIFY,
            namePrefix: 'YINIAN',
        });
    }
    catch (e) {
        return '蓝牙连接失败：' + e.message;
    }
    const st = store.get();
    const give = SHARE_IDS.find(id => !st.received.includes(id));
    return new Promise(resolve => {
        let done = false;
        let asm = [];
        const finish = (msg) => {
            if (done)
                return;
            done = true;
            clearTimeout(timer);
            try {
                tr.close();
            }
            catch { /* 已断开 */ }
            resolve(msg);
        };
        const timer = setTimeout(() => finish('设备无响应（超时）'), timeoutMs);
        tr.onMessage(bytes => {
            const d = decode(bytes);
            if (!d.ok)
                return;
            if (d.frame.flags & FLAG_FIRST)
                asm = [];
            asm.push(...d.frame.payload);
            if (!(d.frame.flags & FLAG_LAST))
                return;
            try {
                const body = payload.parse(new Uint8Array(asm));
                if (d.frame.cmd !== Cmd.ExchangeConfirm)
                    return;
                const ref = body?.items?.[0]?.refId;
                let got = false;
                if (ref && SHARE_IDS.includes(ref)) {
                    store.update(s => { if (!s.received.includes(ref)) {
                        s.received.push(ref);
                        got = true;
                    } });
                }
                finish(got ? `已收到分享章 ${ref}` : (give ? `已送出分享章 ${give}` : '已收到回应（没有新章）'));
            }
            catch {
                finish('设备返回的数据无法解析');
            }
        });
        void (async () => {
            try {
                await tr.waitSubscribed();
                const f = {
                    msgType: MsgType.Request,
                    cmd: Cmd.ExchangeRequest,
                    seq: 1,
                    flags: 0,
                    payload: payload.json({
                        exchangeId: 'ex_' + Date.now().toString(36),
                        from: { deviceHash: 'web' },
                        items: give ? [{ type: 'shareStamp', refId: give }] : [],
                    }),
                };
                /* 默认 ATT MTU 23 → 单次写最多 20 字节；帧头 12 字节 → 载荷 8 字节一片 */
                for (const chunk of fragment(f, 8)) {
                    await tr.sendAsync(chunk);
                }
            }
            catch {
                finish('蓝牙发送失败');
            }
        })();
    });
}
export { encode };
