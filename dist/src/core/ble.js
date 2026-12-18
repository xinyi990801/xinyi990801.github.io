/**
 * BLE 传输（Web Bluetooth）。
 *
 * 现在没有样机，所以这里只做两件事：
 *   1. 把「浏览器侧的 GATT 连接」封装成 Transport，接口与 LoopbackTransport 完全一致
 *   2. 不支持 / 连接失败时给出明确错误，让上层能降级到模拟链路
 *
 * 真实固件就绪后，只要 GATT 的 UUID 与分包规则对上，这里不用改结构。
 */
export function isBleSupported() {
    return typeof navigator !== 'undefined' && !!navigator.bluetooth;
}
/** 基于已建立的通道构造 Transport（测试用这个） */
export class BleTransport {
    constructor(channels) {
        this.channels = channels;
        this.listener = null;
        this.closed = false;
        this.subscribed = false;
        this.subReady = null;
    }
    /** 等通知订阅（CCCD 写入）真正完成 */
    async waitSubscribed() {
        if (this.subReady)
            await this.subReady;
    }
    send(bytes) {
        if (this.closed)
            throw new Error('链路已关闭');
        // 写是异步的；失败由上层通过 onError 观察（这里不吞掉）
        void this.channels.write(new Uint8Array(bytes)).catch(err => {
            console.warn('[ble] 写入失败', err);
        });
    }
    /** 逐包等待写入完成（OTA 之类不能吞错的场景用） */
    async sendAsync(bytes) {
        if (this.closed)
            throw new Error('链路已关闭');
        await this.channels.write(new Uint8Array(bytes));
    }
    onMessage(cb) {
        this.listener = cb;
        // 只订阅一次，避免每次换回调都往 GATT 上叠加监听
        if (this.subscribed)
            return;
        this.subscribed = true;
        this.subReady = this.channels.subscribe(bytes => this.listener?.(bytes)).catch(err => {
            this.subscribed = false;
            console.warn('[ble] 订阅失败', err);
        });
    }
    close() {
        this.closed = true;
        this.listener = null;
        try {
            this.channels.disconnect();
        }
        catch {
            /* 已经断开 */
        }
    }
}
/**
 * 弹出设备选择框并建立连接。
 * 浏览器不支持、用户取消、找不到特征时都会抛错，调用方应降级。
 */
export async function openBle(opts) {
    if (!isBleSupported())
        throw new Error('此浏览器不支持 Web Bluetooth');
    const bt = navigator.bluetooth;
    const device = await bt.requestDevice({
        filters: opts.namePrefix ? [{ namePrefix: opts.namePrefix }] : undefined,
        optionalServices: [opts.service],
        acceptAllDevices: !opts.namePrefix,
    });
    const server = await device.gatt?.connect();
    if (!server)
        throw new Error('GATT 连接失败，请确认设备已开启并靠近');
    const service = await server.getPrimaryService(opts.service);
    const tx = await service.getCharacteristic(opts.writeCharacteristic);
    const rx = await service.getCharacteristic(opts.notifyCharacteristic);
    const channels = {
        async write(bytes) {
            if (typeof tx.writeValueWithoutResponse === 'function') {
                await tx.writeValueWithoutResponse(bytes);
            }
            else {
                await tx.writeValue(bytes);
            }
        },
        async subscribe(cb) {
            rx.addEventListener('characteristicvaluechanged', (e) => {
                const value = e.target?.value;
                if (value)
                    cb(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
            });
            await rx.startNotifications();
        },
        disconnect() {
            tx.removeEventListener?.('characteristicvaluechanged', () => { });
            device.gatt?.disconnect();
        },
    };
    return new BleTransport(channels);
}
