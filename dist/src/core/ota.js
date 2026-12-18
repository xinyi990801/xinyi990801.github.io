/**
 * OTA 固件包头与校验。
 *
 * 包结构（小端无关，全部大端）：
 *   [0..3]   magic "YOTA"
 *   [4]      主版本
 *   [5]      次版本
 *   [6]      修订号
 *   [7]      flags（bit0 强制升级、bit1 测试版）
 *   [8..9]   硬件型号 ID
 *   [10..13] 负载长度
 *   [14..17] 负载 CRC32
 *   [18..19] 包头 CRC16（覆盖 0..17）
 *   [20..31] 保留（置 0）
 * 之后紧跟 payload，再之后是 64 字节 Ed25519 签名（覆盖 header + payload）。
 */
export const OTA_MAGIC = 'YOTA';
export const OTA_HEADER_SIZE = 32;
export const OTA_SIGNATURE_SIZE = 64;
const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
        let c = i;
        for (let k = 0; k < 8; k++)
            c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        table[i] = c >>> 0;
    }
    return table;
})();
/** CRC16-CCITT，用于包头自身完整性 */
export function crc16(bytes) {
    let crc = 0xffff;
    for (let i = 0; i < bytes.length; i++) {
        crc ^= bytes[i] << 8;
        for (let b = 0; b < 8; b++)
            crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
    return crc & 0xffff;
}
export function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++)
        c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}
export function encodeOtaHeader(h) {
    if (h.payloadLen > 0xffffffff)
        throw new RangeError('负载过大');
    const buf = new Uint8Array(OTA_HEADER_SIZE);
    for (let i = 0; i < 4; i++)
        buf[i] = OTA_MAGIC.charCodeAt(i);
    buf[4] = h.major & 0xff;
    buf[5] = h.minor & 0xff;
    buf[6] = h.patch & 0xff;
    buf[7] = h.flags & 0xff;
    buf[8] = (h.hwId >> 8) & 0xff;
    buf[9] = h.hwId & 0xff;
    new DataView(buf.buffer).setUint32(10, h.payloadLen, false);
    new DataView(buf.buffer).setUint32(14, h.payloadCrc32, false);
    // 包头自身的 CRC16，防止版本号/硬件号被篡改
    const hc = crc16(buf.subarray(0, 18));
    buf[18] = (hc >> 8) & 0xff;
    buf[19] = hc & 0xff;
    return buf;
}
export function decodeOtaHeader(buf) {
    if (buf.length < OTA_HEADER_SIZE)
        return null;
    for (let i = 0; i < 4; i++)
        if (buf[i] !== OTA_MAGIC.charCodeAt(i))
            return null;
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    return {
        major: buf[4],
        minor: buf[5],
        patch: buf[6],
        flags: buf[7],
        hwId: (buf[8] << 8) | buf[9],
        payloadLen: dv.getUint32(10, false),
        payloadCrc32: dv.getUint32(14, false),
    };
}
export function checkPackage(pkg, currentVersion = '0.0.0') {
    if (pkg.length < OTA_HEADER_SIZE + OTA_SIGNATURE_SIZE)
        return { ok: false, reason: 'too-short' };
    const header = decodeOtaHeader(pkg);
    if (!header)
        return { ok: false, reason: 'bad-magic' };
    const wantHeaderCrc = (pkg[18] << 8) | pkg[19];
    if (crc16(pkg.subarray(0, 18)) !== wantHeaderCrc)
        return { ok: false, reason: 'bad-header-crc' };
    const end = OTA_HEADER_SIZE + header.payloadLen;
    if (end + OTA_SIGNATURE_SIZE !== pkg.length)
        return { ok: false, reason: 'bad-length' };
    const payload = pkg.slice(OTA_HEADER_SIZE, end);
    if (crc32(payload) !== header.payloadCrc32)
        return { ok: false, reason: 'bad-crc' };
    const [maj, min, pat] = currentVersion.split('.').map(Number);
    if (header.major < maj || (header.major === maj && (header.minor < min || (header.minor === min && header.patch < pat)))) {
        return { ok: false, reason: 'downgrade' };
    }
    return { ok: true, header, payload };
}
