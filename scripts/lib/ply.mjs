// Minimal reader for Gaussian-splat PLY files (binary_little_endian), the
// format Polycam's "Splat PLY" export and the reference 3DGS trainer use.
// It only pulls out the columns the room analysis needs.
import { open } from 'node:fs/promises';

const TYPE_SIZES = {
  char: 1, int8: 1, uchar: 1, uint8: 1,
  short: 2, int16: 2, ushort: 2, uint16: 2,
  int: 4, int32: 4, uint: 4, uint32: 4,
  float: 4, float32: 4, double: 8, float64: 8,
};

function reader(type) {
  switch (type) {
    case 'char': case 'int8': return (v, o) => v.getInt8(o);
    case 'uchar': case 'uint8': return (v, o) => v.getUint8(o);
    case 'short': case 'int16': return (v, o) => v.getInt16(o, true);
    case 'ushort': case 'uint16': return (v, o) => v.getUint16(o, true);
    case 'int': case 'int32': return (v, o) => v.getInt32(o, true);
    case 'uint': case 'uint32': return (v, o) => v.getUint32(o, true);
    case 'float': case 'float32': return (v, o) => v.getFloat32(o, true);
    case 'double': case 'float64': return (v, o) => v.getFloat64(o, true);
    default: throw new Error(`Unsupported PLY property type: ${type}`);
  }
}

/** Parses the ASCII header. Returns { headerLength, elements: [{name,count,props:[{name,type}]}] } */
export function parseHeader(buf) {
  const end = buf.indexOf('end_header');
  if (end < 0) throw new Error('Not a PLY file (no end_header)');
  const nl = buf.indexOf(0x0a, end);
  const text = buf.subarray(0, nl + 1).toString('latin1');
  const lines = text.split(/\r?\n/);
  if (lines[0].trim() !== 'ply') throw new Error('Not a PLY file');
  const elements = [];
  let format = '';
  for (const line of lines) {
    const p = line.trim().split(/\s+/);
    if (p[0] === 'format') format = p[1];
    else if (p[0] === 'element') elements.push({ name: p[1], count: Number(p[2]), props: [] });
    else if (p[0] === 'property') {
      if (p[1] === 'list') throw new Error('PLY list properties are not supported for splats');
      elements.at(-1).props.push({ type: p[1], name: p[2] });
    }
  }
  if (format !== 'binary_little_endian') {
    throw new Error(`PLY format "${format}" not supported (need binary_little_endian)`);
  }
  return { headerLength: nl + 1, elements };
}

const WANTED = ['x', 'y', 'z', 'opacity', 'scale_0', 'scale_1', 'scale_2', 'rot_0', 'rot_1', 'rot_2', 'rot_3', 'f_dc_0', 'f_dc_1', 'f_dc_2'];
const SH_C0 = 0.28209479177387814;

/**
 * Reads splat columns. Opacity is returned as linear 0..1, scales as linear
 * (the file stores logit / log values). Rotation is (w, x, y, z), normalised.
 * `stride` > 1 keeps every n-th splat to bound memory/time.
 */
export async function readSplatPly(path, { stride = 1 } = {}) {
  const fh = await open(path, 'r');
  try {
    const head = Buffer.alloc(64 * 1024);
    await fh.read(head, 0, head.length, 0);
    const { headerLength, elements } = parseHeader(head);
    const vertex = elements[0];
    if (!vertex || vertex.name !== 'vertex') throw new Error('PLY has no vertex element first');
    let rowSize = 0;
    const offsets = {};
    for (const prop of vertex.props) {
      offsets[prop.name] = { offset: rowSize, read: reader(prop.type) };
      rowSize += TYPE_SIZES[prop.type];
    }
    for (const k of ['x', 'y', 'z']) if (!offsets[k]) throw new Error(`PLY missing "${k}"`);
    const hasGaussian = !!(offsets.opacity && offsets.scale_0 && offsets.rot_0);

    const total = vertex.count;
    const n = Math.ceil(total / stride);
    const out = {
      total, count: n, hasGaussian,
      position: new Float32Array(n * 3),
      opacity: new Float32Array(n).fill(1),
      scale: new Float32Array(n * 3).fill(0.01),
      rotation: new Float32Array(n * 4),
      /** base colour (0..1 sRGB-ish), from the SH DC term; grey if absent */
      color: new Float32Array(n * 3).fill(0.5),
    };
    for (let i = 0; i < n; i++) out.rotation[i * 4] = 1;

    // Stream in chunks of whole rows.
    const rowsPerChunk = Math.max(1, Math.floor((16 * 1024 * 1024) / rowSize));
    const chunk = Buffer.alloc(rowsPerChunk * rowSize);
    const view = new DataView(chunk.buffer, chunk.byteOffset, chunk.byteLength);
    const cols = WANTED.filter((k) => offsets[k]).map((k) => [k, offsets[k]]);
    let j = 0;
    for (let start = 0; start < total; start += rowsPerChunk) {
      const rows = Math.min(rowsPerChunk, total - start);
      const { bytesRead } = await fh.read(chunk, 0, rows * rowSize, headerLength + start * rowSize);
      if (bytesRead < rows * rowSize) throw new Error('PLY file is truncated');
      for (let r = 0; r < rows; r++) {
        const idx = start + r;
        if (idx % stride !== 0) continue;
        const base = r * rowSize;
        const v = {};
        for (const [k, o] of cols) v[k] = o.read(view, base + o.offset);
        out.position[j * 3] = v.x; out.position[j * 3 + 1] = v.y; out.position[j * 3 + 2] = v.z;
        if (v.f_dc_0 !== undefined) {
          out.color[j * 3] = Math.min(1, Math.max(0, 0.5 + SH_C0 * v.f_dc_0));
          out.color[j * 3 + 1] = Math.min(1, Math.max(0, 0.5 + SH_C0 * v.f_dc_1));
          out.color[j * 3 + 2] = Math.min(1, Math.max(0, 0.5 + SH_C0 * v.f_dc_2));
        }
        if (hasGaussian) {
          out.opacity[j] = 1 / (1 + Math.exp(-v.opacity));
          out.scale[j * 3] = Math.exp(v.scale_0);
          out.scale[j * 3 + 1] = Math.exp(v.scale_1);
          out.scale[j * 3 + 2] = Math.exp(v.scale_2);
          const len = Math.hypot(v.rot_0, v.rot_1, v.rot_2, v.rot_3) || 1;
          out.rotation[j * 4] = v.rot_0 / len; out.rotation[j * 4 + 1] = v.rot_1 / len;
          out.rotation[j * 4 + 2] = v.rot_2 / len; out.rotation[j * 4 + 3] = v.rot_3 / len;
        }
        j++;
      }
    }
    out.count = j;
    return out;
  } finally {
    await fh.close();
  }
}

/**
 * Copies a splat PLY keeping only rows where keep(index) is true.
 * Rows are copied byte-for-byte, so every property (colours, SH, ...) survives.
 * Returns the number of rows kept.
 */
export async function filterSplatPly(inPath, outPath, keep) {
  const { open: openFile } = await import('node:fs/promises');
  const fin = await openFile(inPath, 'r');
  const fout = await openFile(outPath, 'w');
  try {
    const head = Buffer.alloc(64 * 1024);
    await fin.read(head, 0, head.length, 0);
    const { headerLength, elements } = parseHeader(head);
    const vertex = elements[0];
    let rowSize = 0;
    for (const p of vertex.props) rowSize += TYPE_SIZES[p.type];
    // first pass: count
    let kept = 0;
    for (let i = 0; i < vertex.count; i++) if (keep(i)) kept++;
    const header = head.subarray(0, headerLength).toString('latin1').replace(/element vertex \d+/, `element vertex ${kept}`);
    await fout.write(Buffer.from(header, 'latin1'));
    const rowsPerChunk = Math.max(1, Math.floor((16 * 1024 * 1024) / rowSize));
    const inBuf = Buffer.alloc(rowsPerChunk * rowSize);
    const outBuf = Buffer.alloc(rowsPerChunk * rowSize);
    for (let start = 0; start < vertex.count; start += rowsPerChunk) {
      const rows = Math.min(rowsPerChunk, vertex.count - start);
      await fin.read(inBuf, 0, rows * rowSize, headerLength + start * rowSize);
      let o = 0;
      for (let r = 0; r < rows; r++) {
        if (!keep(start + r)) continue;
        inBuf.copy(outBuf, o, r * rowSize, (r + 1) * rowSize);
        o += rowSize;
      }
      if (o) await fout.write(outBuf, 0, o);
    }
    return kept;
  } finally {
    await fin.close();
    await fout.close();
  }
}
