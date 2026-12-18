/**
 * 二维码编码器（QR Model 2，字节模式，纠错等级 M，版本 1–10）。
 *
 * 为什么要自己写：F05 的扫码模式原本画的是「按码值散列出的方块」，不是能扫的二维码。
 * 引第三方库也可以，但这是个小功能，自己实现能保证零运行时依赖。
 *
 * 参考 ISO/IEC 18004；只覆盖本项目需要的范围（文本 ≤ 200 字节）。
 */
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
    let x = 1;
    for (let i = 0; i < 255; i++) {
        EXP[i] = x;
        LOG[x] = i;
        x <<= 1;
        if (x & 0x100)
            x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++)
        EXP[i] = EXP[i - 255];
})();
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
/** 纠错等级 M 的版本参数（版本 1–10） */
const SPECS = {
    1: { total: 26, ec: 10, groups: [[1, 16]] },
    2: { total: 44, ec: 16, groups: [[1, 28]] },
    3: { total: 70, ec: 26, groups: [[1, 44]] },
    4: { total: 100, ec: 18, groups: [[2, 32]] },
    5: { total: 134, ec: 24, groups: [[2, 43]] },
    6: { total: 172, ec: 16, groups: [[4, 27]] },
    7: { total: 196, ec: 18, groups: [[4, 31]] },
    8: { total: 242, ec: 22, groups: [[2, 38], [2, 39]] },
    9: { total: 292, ec: 22, groups: [[3, 36], [2, 37]] },
    10: { total: 346, ec: 26, groups: [[4, 43], [1, 44]] },
};
const ALIGN = {
    1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30],
    6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50],
};
/** 版本信息（版本 ≥ 7），18 位 */
const VERSION_BITS = {
    7: 0b000111110010010100,
    8: 0b001000010110111100,
    9: 0b001001101010011001,
    10: 0b001010010011010011,
};
function rsGenerator(ecLen) {
    let poly = new Uint8Array([1]);
    for (let i = 0; i < ecLen; i++) {
        const next = new Uint8Array(poly.length + 1);
        for (let j = 0; j < poly.length; j++) {
            next[j] ^= poly[j];
            next[j + 1] ^= mul(poly[j], EXP[i]);
        }
        poly = next;
    }
    return poly;
}
function rsEncode(data, ecLen) {
    const gen = rsGenerator(ecLen);
    const res = new Uint8Array(ecLen);
    for (const byte of data) {
        const factor = byte ^ res[0];
        res.copyWithin(0, 1);
        res[ecLen - 1] = 0;
        if (factor)
            for (let i = 0; i < ecLen; i++)
                res[i] ^= mul(gen[i + 1], factor);
    }
    return res;
}
function dataCapacity(version) {
    return SPECS[version].groups.reduce((n, [c, d]) => n + c * d, 0);
}
function chooseVersion(byteLen) {
    for (let v = 1; v <= 10; v++) {
        const countBits = v < 10 ? 8 : 16;
        const needBits = 4 + countBits + byteLen * 8;
        if (needBits <= dataCapacity(v) * 8)
            return v;
    }
    throw new RangeError(`内容过长，最多 ${dataCapacity(10)} 字节`);
}
function buildData(bytes, version) {
    const spec = SPECS[version];
    const capacity = dataCapacity(version);
    const countBits = version < 10 ? 8 : 16;
    const bits = [];
    const push = (val, len) => {
        for (let i = len - 1; i >= 0; i--)
            bits.push((val >> i) & 1);
    };
    push(0b0100, 4); // 字节模式
    push(bytes.length, countBits);
    for (const b of bytes)
        push(b, 8);
    // 终止符
    for (let i = 0; i < 4 && bits.length < capacity * 8; i++)
        bits.push(0);
    while (bits.length % 8)
        bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) {
        let byte = 0;
        for (let j = 0; j < 8; j++)
            byte = (byte << 1) | bits[i + j];
        data.push(byte);
    }
    const pads = [0xec, 0x11];
    let p = 0;
    while (data.length < capacity)
        data.push(pads[p++ % 2]);
    return new Uint8Array(data);
}
/** 按块切分、算纠错、交错 */
function interleave(data, version) {
    const spec = SPECS[version];
    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (const [count, size] of spec.groups) {
        for (let i = 0; i < count; i++) {
            const block = data.slice(offset, offset + size);
            offset += size;
            dataBlocks.push(block);
            ecBlocks.push(rsEncode(block, spec.ec));
        }
    }
    const out = [];
    const maxData = Math.max(...dataBlocks.map(b => b.length));
    for (let i = 0; i < maxData; i++)
        for (const b of dataBlocks)
            if (i < b.length)
                out.push(b[i]);
    for (let i = 0; i < spec.ec; i++)
        for (const b of ecBlocks)
            out.push(b[i]);
    return new Uint8Array(out);
}
function bchFormat(mask) {
    const data = (0 << 3) | mask; // 纠错等级 M = 00
    let rem = data << 10;
    for (let i = 14; i >= 10; i--)
        if ((rem >> i) & 1)
            rem ^= 0x537 << (i - 10);
    return ((data << 10) | rem) ^ 0x5412;
}
function maskFn(mask, r, c) {
    switch (mask) {
        case 0: return (r + c) % 2 === 0;
        case 1: return r % 2 === 0;
        case 2: return c % 3 === 0;
        case 3: return (r + c) % 3 === 0;
        case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
        case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
        case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
        default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    }
}
class Grid {
    constructor(version) {
        this.size = version * 4 + 17;
        this.cells = Array.from({ length: this.size }, () => new Array(this.size).fill(false));
        this.fixed = Array.from({ length: this.size }, () => new Array(this.size).fill(false));
    }
    set(x, y, dark, fixed = false) {
        if (x < 0 || y < 0 || x >= this.size || y >= this.size)
            return;
        this.cells[y][x] = dark;
        if (fixed)
            this.fixed[y][x] = true;
    }
    finder(cx, cy) {
        // 7×7 回字：外环黑、内环白、中心 3×3 黑；外面再留一圈白分隔符
        for (let dy = -4; dy <= 4; dy++) {
            for (let dx = -4; dx <= 4; dx++) {
                const max = Math.max(Math.abs(dx), Math.abs(dy));
                const dark = max === 3 || max <= 1;
                this.set(cx + dx, cy + dy, dark, true);
            }
        }
    }
    timing() {
        for (let i = 8; i < this.size - 8; i++) {
            this.set(i, 6, i % 2 === 0, true);
            this.set(6, i, i % 2 === 0, true);
        }
    }
    alignment(version) {
        const centers = ALIGN[version];
        for (const cy of centers) {
            for (const cx of centers) {
                if ((cx === 6 && cy === 6) || (cx === 6 && cy === this.size - 7) || (cx === this.size - 7 && cy === 6))
                    continue;
                for (let dy = -2; dy <= 2; dy++) {
                    for (let dx = -2; dx <= 2; dx++) {
                        const edge = Math.max(Math.abs(dx), Math.abs(dy));
                        this.set(cx + dx, cy + dy, edge !== 1, true);
                    }
                }
            }
        }
    }
    reserveFormat() {
        const n = this.size;
        for (let i = 0; i < 9; i++) {
            if (!this.fixed[8][i])
                this.set(i, 8, false, true);
            if (!this.fixed[i][8])
                this.set(8, i, false, true);
        }
        for (let i = 0; i < 8; i++) {
            this.set(n - 1 - i, 8, false, true);
            this.set(8, n - 1 - i, false, true);
        }
        this.set(8, n - 8, true, true); // 固定的黑模块
    }
    drawFormat(mask) {
        const n = this.size;
        const bits = bchFormat(mask);
        const bit = (i) => ((bits >> i) & 1) === 1;
        // 左上
        const pos1 = [];
        for (let i = 0; i <= 5; i++)
            pos1.push([8, i]);
        pos1.push([8, 7], [8, 8], [7, 8]);
        for (let i = 9; i <= 14; i++)
            pos1.push([14 - i, 8]);
        pos1.forEach(([x, y], i) => this.set(x, y, bit(i), true));
        // 右上 / 左下
        for (let i = 0; i <= 7; i++)
            this.set(n - 1 - i, 8, bit(i), true);
        for (let i = 8; i <= 14; i++)
            this.set(8, n - 15 + i, bit(i), true);
    }
    drawVersion(version) {
        if (version < 7)
            return;
        const bits = VERSION_BITS[version];
        const n = this.size;
        for (let i = 0; i < 18; i++) {
            const on = ((bits >> i) & 1) === 1;
            const a = n - 11 + (i % 3);
            const b = Math.floor(i / 3);
            this.set(a, b, on, true);
            this.set(b, a, on, true);
        }
    }
}
function placeData(grid, codewords, mask) {
    const n = grid.size;
    let bitIndex = 0;
    const total = codewords.length * 8;
    let up = true;
    for (let col = n - 1; col > 0; col -= 2) {
        if (col === 6)
            col--;
        for (let k = 0; k < n; k++) {
            const row = up ? n - 1 - k : k;
            for (let c = 0; c < 2; c++) {
                const x = col - c;
                if (grid.fixed[row][x])
                    continue;
                let dark = false;
                if (bitIndex < total) {
                    dark = ((codewords[bitIndex >> 3] >> (7 - (bitIndex & 7))) & 1) === 1;
                    bitIndex++;
                }
                if (maskFn(mask, row, x))
                    dark = !dark;
                grid.set(x, row, dark);
            }
        }
        up = !up;
    }
}
function penalty(grid) {
    const n = grid.size;
    let score = 0;
    // 规则 1：连续同色
    for (let y = 0; y < n; y++) {
        let run = 1;
        for (let x = 1; x < n; x++) {
            if (grid.cells[y][x] === grid.cells[y][x - 1])
                run++;
            else {
                if (run >= 5)
                    score += 3 + (run - 5);
                run = 1;
            }
        }
        if (run >= 5)
            score += 3 + (run - 5);
    }
    for (let x = 0; x < n; x++) {
        let run = 1;
        for (let y = 1; y < n; y++) {
            if (grid.cells[y][x] === grid.cells[y - 1][x])
                run++;
            else {
                if (run >= 5)
                    score += 3 + (run - 5);
                run = 1;
            }
        }
        if (run >= 5)
            score += 3 + (run - 5);
    }
    // 规则 2：2×2 同色块
    for (let y = 0; y < n - 1; y++) {
        for (let x = 0; x < n - 1; x++) {
            const c = grid.cells[y][x];
            if (c === grid.cells[y][x + 1] && c === grid.cells[y + 1][x] && c === grid.cells[y + 1][x + 1])
                score += 3;
        }
    }
    // 规则 4：深浅比例
    const dark = grid.cells.flat().filter(Boolean).length;
    const ratio = (dark / (n * n)) * 100;
    score += Math.floor(Math.abs(ratio - 50) / 5) * 10;
    return score;
}
export function encodeQr(text) {
    if (!text)
        throw new RangeError('二维码内容不能为空');
    const bytes = Array.from(new TextEncoder().encode(text));
    const version = chooseVersion(bytes.length);
    const codewords = interleave(buildData(bytes, version), version);
    let best = null;
    for (let mask = 0; mask < 8; mask++) {
        const g = new Grid(version);
        const far = version * 4 + 13; // size - 4
        g.finder(3, 3);
        g.finder(far, 3);
        g.finder(3, far);
        g.timing();
        g.alignment(version);
        g.reserveFormat();
        g.drawVersion(version);
        g.drawFormat(mask);
        placeData(g, codewords, mask);
        const score = penalty(g);
        if (!best || score < best.score)
            best = { grid: g, mask, score };
    }
    const { grid, mask } = best;
    return {
        version,
        size: grid.size,
        mask,
        get: (x, y) => grid.cells[y][x],
    };
}
