/**
 * 网页端 OTA 发送器（Web Bluetooth）。
 * 固件侧协议（见 firmware/components/yinian/ota_ble.c）：
 *   写特征 UUID: 01000041-544f-2d45-4c50-4d45542d4e59
 *   0x40 start: [0x40][total u32 BE]
 *   0x41 data : [0x41][offset u32 BE][data...]
 *   0x42 end  : [0x42]
 * 固件收齐后自行做 YOTA 头/CRC/Ed25519 验签，通过才写 OTA 分区。
 */
import { openBle, isBleSupported } from './ble.js';
import { BLE_SERVICE, BLE_NOTIFY } from './bleExchange.js';
import { crc16 } from './protocol.js';
export const BLE_OTA_WRITE = '01000041-544f-2d45-4c50-4d45542d4e59';
function u32be(v) {
    return new Uint8Array([(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff]);
}
/** 把固件包切成 OTA 命令序列（纯函数，便于测试） */
export function otaCommands(pkg, chunk = 13) {
    const out = [];
    const start = new Uint8Array(5);
    start[0] = 0x40;
    start.set(u32be(pkg.length), 1);
    out.push(start);
    for (let off = 0; off < pkg.length; off += chunk) {
        const part = pkg.subarray(off, Math.min(pkg.length, off + chunk));
        const c = new Uint8Array(5 + part.length + 2);
        c[0] = 0x41;
        c.set(u32be(off), 1);
        c.set(part, 5);
        /* 包尾 2 字节 CRC16（覆盖 offset+data，即 [1 .. 5+n)） */
        const cc = crc16(c, 1, 5 + part.length);
        c[5 + part.length] = (cc >> 8) & 0xff;
        c[6 + part.length] = cc & 0xff;
        out.push(c);
    }
    out.push(new Uint8Array([0x42]));
    return out;
}
/** 打开蓝牙并发送整包。返回中文结果（不抛异常）。 */
export async function sendOtaOverBle(pkg, onProgress, chunk = 13) {
    if (!isBleSupported())
        return '此浏览器不支持蓝牙';
    if (pkg.length < 32 + 64)
        return '固件包太短，不是有效的 YOTA 包';
    let tr;
    try {
        tr = await openBle({
            service: BLE_SERVICE,
            writeCharacteristic: BLE_OTA_WRITE,
            notifyCharacteristic: BLE_NOTIFY,
            namePrefix: 'YINIAN',
        });
    }
    catch (e) {
        return '蓝牙连接失败：' + e.message;
    }
    const notices = [];
    tr.onMessage(bytes => {
        const t = new TextDecoder().decode(bytes);
        if (t.startsWith('ota:'))
            notices.push(t);
    });
    await tr.waitSubscribed(); /* 等 CCCD 生效再发 start，否则可能错过 ota:started */
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const waitNotice = async (pred, ms) => {
        const t0 = Date.now();
        while (Date.now() - t0 < ms) {
            for (let i = 0; i < notices.length; i++)
                if (pred(notices[i]))
                    return notices.splice(i, 1)[0];
            await sleep(20);
        }
        return null;
    };
    try {
        const cmds = otaCommands(pkg, chunk);
        const end = cmds[cmds.length - 1];
        const datas = cmds.slice(1, -1);
        await tr.sendAsync(cmds[0]);
        const r0 = await waitNotice(x => x === 'ota:started' || x.startsWith('ota:err'), 3000);
        if (!r0)
            return '设备未回应开始命令（超时）';
        if (r0.startsWith('ota:err'))
            return '设备拒绝开始升级（' + r0 + '）';
        let got = 0;
        for (let i = 0; i < datas.length; i++) {
            const c = datas[i];
            const n = c.length - 7;
            let ok = false;
            for (let attempt = 0; attempt < 5 && !ok; attempt++) {
                notices.length = 0; /* 丢弃上一块留下的旧回执 */
                await tr.sendAsync(c);
                const a = await waitNotice(x => x === `ota:ack:${got + n}` || x.startsWith('ota:err'), 1500);
                if (a === `ota:ack:${got + n}`)
                    ok = true;
                else if (a?.startsWith('ota:err:timeout'))
                    return '设备已超时中止升级，请重新开始';
            }
            if (!ok)
                return `数据块 (offset ${got}) 重传 5 次仍失败`;
            got += n;
            if (i % 64 === 0)
                onProgress?.({ sent: got, total: pkg.length });
        }
        onProgress?.({ sent: got, total: pkg.length });
        await tr.sendAsync(end);
        const t0 = Date.now();
        while (Date.now() - t0 < 15000) {
            const x = notices.shift();
            if (x === 'ota:ok')
                return '设备校验通过，正在重启进入新固件';
            if (x?.startsWith('ota:err'))
                return '设备校验失败（' + x + '）';
            await sleep(50);
        }
        return '固件包已发送；未收到设备最终回执';
    }
    catch (e) {
        return '发送失败：' + e.message;
    }
    finally {
        try {
            tr.close();
        }
        catch { /* 已断开 */ }
    }
}
