// Fixed version 4-L, byte mode, mask 0. Room links fit in one block (78 bytes).
export function drawCode(canvas, url) {
    const bytes = new TextEncoder().encode(url);
    if (bytes.length > 78) {
        throw new RangeError("Room link too long");
    }
    const data = [0x40 | (bytes.length >> 4), (bytes.length & 15) << 4];
    for (const byte of bytes) {
        data[data.length - 1] |= byte >> 4;
        data.push((byte & 15) << 4);
    }
    for (let i = 0; data.length < 80; i++) {
        data.push(i % 2 ? 0x11 : 0xec);
    }
    data.push(...parity(data));

    const size = 33;
    const grid = Array.from({ length: size }, () => Array(size).fill(null));
    for (let i = 0; i < size; i++) {
        grid[6][i] = grid[i][6] = i % 2 === 0;
    }
    for (const [x, y] of [[3, 3], [29, 3], [3, 29], [26, 26]]) {
        const alignment = x === 26;
        const radius = alignment ? 2 : 4;
        for (let dx = -radius; dx <= radius; dx++) {
            for (let dy = -radius; dy <= radius; dy++) {
                const distance = Math.max(Math.abs(dx), Math.abs(dy));
                if (grid[y + dy]?.[x + dx] !== undefined) {
                    grid[y + dy][x + dx] = alignment ? distance !== 1 : distance !== 2 && distance !== 4;
                }
            }
        }
    }

    // The format bits are repeated around the finder patterns.
    for (let i = 0; i < 15; i++) {
        const bit = Boolean(0x77c4 & (1 << i));
        if (i < 8) {
            grid[i < 6 ? i : i + 1][8] = bit;
            grid[8][size - 1 - i] = bit;
        } else {
            grid[8][i === 8 ? 7 : 14 - i] = bit;
            grid[size - 15 + i][8] = bit;
        }
    }
    grid[size - 8][8] = true;
    let offset = 0;
    let upwards = true;
    for (let right = size - 1; right > 0; right -= 2) {
        if (right === 6) {
            right--;
        }
        for (let i = 0; i < size; i++) {
            const y = upwards ? size - 1 - i : i;
            for (let x = right; x > right - 2; x--) {
                if (grid[y][x] === null) {
                    const bit = data[offset >> 3] & (0x80 >> (offset % 8));
                    grid[y][x] = Boolean(bit) !== ((x + y) % 2 === 0);
                    offset++;
                }
            }
        }
        upwards = !upwards;
    }

    const ctx = canvas.getContext("2d");
    canvas.width = canvas.height = (size + 8) * 10;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#202538";
    grid.forEach((row, y) => row.forEach((dark, x) => {
        if (dark) {
            ctx.fillRect((x + 4) * 10, (y + 4) * 10, 10, 10);
        }
    }));
}

// Reed-Solomon error correction over the QR field with primitive polynomial 0x11d.
function parity(data) {
    const multiply = (a, b) => {
        let product = 0;
        while (b) {
            if (b & 1) {
                product ^= a;
            }
            b >>= 1;
            a = (a << 1) ^ (a & 128 ? 0x11d : 0);
        }
        return product;
    };
    const generator = [1];
    let root = 1;
    for (let i = 0; i < 20; i++) {
        generator.push(0);
        for (let j = generator.length - 1; j > 0; j--) {
            generator[j] ^= multiply(generator[j - 1], root);
        }
        root = multiply(root, 2);
    }
    const remainder = Array(20).fill(0);
    for (const byte of data) {
        const factor = byte ^ remainder.shift();
        remainder.push(0);
        for (let i = 0; i < 20; i++) {
            remainder[i] ^= multiply(generator[i + 1], factor);
        }
    }
    return remainder;
}
