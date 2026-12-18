/** 同进程回环链路：发送即投递到对端，模拟字节级传输 */
export class LoopbackTransport {
    constructor() {
        this.peer = null;
        this.listener = null;
    }
    send(bytes) {
        if (!this.peer)
            throw new Error('链路未连接');
        // 复制一份，模拟真实链路传的是字节而不是同一个引用
        this.peer.deliver(new Uint8Array(bytes));
    }
    deliver(bytes) {
        this.listener?.(bytes);
    }
    onMessage(cb) {
        this.listener = cb;
    }
    close() {
        this.listener = null;
        if (this.peer)
            this.peer.peer = null;
        this.peer = null;
    }
}
/** 建立一对互通的链路 */
export function loopbackPair() {
    const a = new LoopbackTransport();
    const b = new LoopbackTransport();
    a.peer = b;
    b.peer = a;
    return [a, b];
}
