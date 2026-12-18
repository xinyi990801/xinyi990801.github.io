/**
 * 应用层协议帧（对齐知识库《BLE 通信》补充 2）
 * magic(2) protoVer(1) msgType(1) seq(2) flags(1) cmdId(1) payloadLen(2) payload(N) crc16(2)
 * 端序大端；CRC 覆盖 protoVer..payload。
 */
export const MAGIC = [0xa5, 0x5a];
export const PROTO_VER = 1;
export var MsgType;
(function (MsgType) {
    MsgType[MsgType["Request"] = 1] = "Request";
    MsgType[MsgType["Response"] = 2] = "Response";
    MsgType[MsgType["Notify"] = 3] = "Notify";
    MsgType[MsgType["Ack"] = 4] = "Ack";
    MsgType[MsgType["Error"] = 5] = "Error";
})(MsgType || (MsgType = {}));
export var Cmd;
(function (Cmd) {
    Cmd[Cmd["DeviceHello"] = 1] = "DeviceHello";
    Cmd[Cmd["DeviceInfo"] = 2] = "DeviceInfo";
    Cmd[Cmd["PairRequest"] = 3] = "PairRequest";
    Cmd[Cmd["PairConfirm"] = 4] = "PairConfirm";
    Cmd[Cmd["GetStatus"] = 16] = "GetStatus";
    Cmd[Cmd["GetBattery"] = 17] = "GetBattery";
    Cmd[Cmd["GetSettings"] = 18] = "GetSettings";
    Cmd[Cmd["SetSettings"] = 19] = "SetSettings";
    Cmd[Cmd["SyncTime"] = 20] = "SyncTime";
    Cmd[Cmd["GetCollection"] = 32] = "GetCollection";
    Cmd[Cmd["SyncCollection"] = 33] = "SyncCollection";
    Cmd[Cmd["StampRequest"] = 34] = "StampRequest";
    Cmd[Cmd["StampReceive"] = 35] = "StampReceive";
    Cmd[Cmd["ExchangeRequest"] = 48] = "ExchangeRequest";
    Cmd[Cmd["ExchangeConfirm"] = 49] = "ExchangeConfirm";
    Cmd[Cmd["ExchangeComplete"] = 50] = "ExchangeComplete";
    Cmd[Cmd["Ack"] = 254] = "Ack";
    Cmd[Cmd["Error"] = 255] = "Error";
})(Cmd || (Cmd = {}));
export var ErrCode;
(function (ErrCode) {
    ErrCode[ErrCode["BadFrame"] = 1] = "BadFrame";
    ErrCode[ErrCode["BadVersion"] = 2] = "BadVersion";
    ErrCode[ErrCode["Unauthorized"] = 3] = "Unauthorized";
    ErrCode[ErrCode["Timeout"] = 4] = "Timeout";
    ErrCode[ErrCode["BizFailed"] = 5] = "BizFailed";
    ErrCode[ErrCode["Resource"] = 6] = "Resource";
})(ErrCode || (ErrCode = {}));
export const FLAG_FIRST = 0b0001;
export const FLAG_MORE = 0b0010;
export const FLAG_LAST = 0b0100;
export const FLAG_NEED_ACK = 0b1000;
export function crc16(bytes, start = 0, end = bytes.length) {
    let crc = 0xffff;
    for (let i = start; i < end; i++) {
        crc ^= bytes[i] << 8;
        for (let b = 0; b < 8; b++) {
            crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
        }
    }
    return crc & 0xffff;
}
export function encode(f) {
    const len = f.payload.length;
    // 边界校验：长度字段 2 字节、seq 16 位
    if (!Number.isInteger(f.seq) || f.seq < 0 || f.seq > 0xffff) {
        throw new RangeError(`seq 超出 16 位范围: ${f.seq}`);
    }
    if (len > 0xffff) {
        throw new RangeError(`payload 超过 65535 字节: ${len}`);
    }
    const buf = new Uint8Array(10 + len + 2);
    buf[0] = MAGIC[0];
    buf[1] = MAGIC[1];
    buf[2] = PROTO_VER;
    buf[3] = f.msgType;
    buf[4] = (f.seq >> 8) & 0xff;
    buf[5] = f.seq & 0xff;
    buf[6] = f.flags;
    buf[7] = f.cmd;
    buf[8] = (len >> 8) & 0xff;
    buf[9] = len & 0xff;
    buf.set(f.payload, 10);
    const c = crc16(buf, 2, 10 + len);
    buf[10 + len] = (c >> 8) & 0xff;
    buf[10 + len + 1] = c & 0xff;
    return buf;
}
export function decode(buf) {
    if (buf.length < 12)
        return { ok: false, error: ErrCode.BadFrame };
    if (buf[0] !== MAGIC[0] || buf[1] !== MAGIC[1])
        return { ok: false, error: ErrCode.BadFrame };
    if (buf[2] !== PROTO_VER)
        return { ok: false, error: ErrCode.BadVersion };
    const len = (buf[8] << 8) | buf[9];
    if (buf.length !== 10 + len + 2)
        return { ok: false, error: ErrCode.BadFrame };
    const want = (buf[10 + len] << 8) | buf[10 + len + 1];
    if (crc16(buf, 2, 10 + len) !== want)
        return { ok: false, error: ErrCode.BadFrame };
    return {
        ok: true,
        frame: {
            msgType: buf[3],
            seq: (buf[4] << 8) | buf[5],
            flags: buf[6],
            cmd: buf[7],
            payload: buf.slice(10, 10 + len),
        },
    };
}
const enc = new TextEncoder();
const dec = new TextDecoder();
export const payload = {
    json: (v) => enc.encode(JSON.stringify(v)),
    parse: (u) => JSON.parse(dec.decode(u)),
};
/** 分片：payload 截成 200 字节片（对齐《BLE 通信》补充 5） */
export function fragment(f, size = 200) {
    if (!Number.isInteger(size) || size <= 0) {
        throw new RangeError(`分片大小必须为正整数: ${size}`);
    }
    if (f.payload.length === 0) {
        return [encode({ ...f, flags: f.flags | FLAG_FIRST | FLAG_LAST, payload: f.payload })];
    }
    const chunks = [];
    const total = Math.max(1, Math.ceil(f.payload.length / size));
    for (let i = 0; i < total; i++) {
        const part = f.payload.slice(i * size, (i + 1) * size);
        let flags = 0;
        if (i === 0)
            flags |= FLAG_FIRST;
        if (i < total - 1)
            flags |= FLAG_MORE;
        if (i === total - 1)
            flags |= FLAG_LAST;
        chunks.push(encode({ ...f, flags: f.flags | flags, payload: part }));
    }
    return chunks;
}
