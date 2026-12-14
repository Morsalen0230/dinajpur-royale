import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// ============================================================================
// CRC32 + Pure-Node PNG Encoder (RGB8 / RGBA8 -> valid PNG buffer for GLB)
// ============================================================================
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const body = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}
function encodePng(width, height, format, rawPixels) {
  const isRgba = format === 'RGBA8';
  const bpp = isRgba ? 4 : 3;
  const colorType = isRgba ? 6 : 2;
  const rowBytes = width * bpp;
  const scanlines = Buffer.alloc((rowBytes + 1) * height);
  for (let y = 0; y < height; y++) {
    const dstOff = y * (rowBytes + 1);
    scanlines[dstOff] = 0; // filter None
    const srcOff = y * rowBytes;
    if (srcOff + rowBytes <= rawPixels.length) {
      rawPixels.copy(scanlines, dstOff + 1, srcOff, srcOff + rowBytes);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = colorType;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(scanlines, { level: 6 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ============================================================================
// Godot 4.4 Binary RSRC / RSCC (ZSTD) Parser
// ============================================================================
function decompressRSCC(buf) {
  const magic = buf.toString('ascii', 0, 4);
  if (magic === 'RSRC') return buf.subarray(4);
  if (magic !== 'RSCC') throw new Error('Not RSCC/RSRC: ' + magic);
  const mode = buf.readUInt32LE(4);
  const blockSize = buf.readUInt32LE(8);
  const readTotal = buf.readUInt32LE(12);
  const bc = Math.floor(readTotal / blockSize) + 1;
  let off = 16;
  const sizes = [];
  for (let i = 0; i < bc; i++) {
    sizes.push(buf.readUInt32LE(off));
    off += 4;
  }
  const chunks = [];
  for (let i = 0; i < bc; i++) {
    const c = buf.subarray(off, off + sizes[i]);
    off += sizes[i];
    if (mode === 2) chunks.push(zlib.zstdDecompressSync(c));
    else if (mode === 1) chunks.push(zlib.inflateSync(c));
    else throw new Error('Unsupported RSCC compression mode: ' + mode);
  }
  return Buffer.concat(chunks, readTotal);
}

function parseGodotScn(filePath) {
  const raw = decompressRSCC(fs.readFileSync(filePath));
  let o = 0;
  const u32 = () => { const v = raw.readUInt32LE(o); o += 4; return v; };
  const i32 = () => { const v = raw.readInt32LE(o); o += 4; return v; };
  const u64 = () => { const v = Number(raw.readBigUInt64LE(o)); o += 8; return v; };
  const i64 = () => { const v = Number(raw.readBigInt64LE(o)); o += 8; return v; };
  const f32 = () => { const v = raw.readFloatLE(o); o += 4; return v; };
  const f64 = () => { const v = raw.readDoubleLE(o); o += 8; return v; };
  const str = () => {
    const len = u32();
    const s = raw.toString('utf8', o, o + Math.max(0, len - 1));
    o += len;
    return s;
  };

  u32(); u32(); u32(); u32(); u32(); // endian, real64, vmaj, vmin, fmtVer
  str(); // rootType
  u64(); // importMdOff
  const flags = u32();
  u64(); // uid
  if (flags & 4) str();
  for (let i = 0; i < ((flags & 4) ? 10 : 11); i++) u32();

  const stCount = u32();
  const strings = [];
  for (let i = 0; i < stCount; i++) strings.push(str());

  const extCount = u32();
  for (let i = 0; i < extCount; i++) {
    str(); str();
    if (flags & 2) u64();
  }

  const intCount = u32();
  const ints = [];
  for (let i = 0; i < intCount; i++) {
    ints.push({ path: str(), offset: u64() });
  }

  const readName = () => {
    const idx = u32();
    if (idx & 0x80000000) {
      const len = idx & 0x7fffffff;
      const s = raw.toString('utf8', o, o + len);
      o += len;
      return s;
    }
    return strings[idx] ?? ('#' + idx);
  };

  const readVar = () => {
    const type = u32();
    switch (type) {
      case 1: return null;
      case 2: return u32() !== 0;
      case 3: return i32();
      case 4: return f32();
      case 5: return str();
      case 10: return [f32(), f32()];
      case 11: return [f32(), f32(), f32(), f32()];
      case 12: return [f32(), f32(), f32()];
      case 13: case 14: case 20: case 50: return [f32(), f32(), f32(), f32()];
      case 15: return [f32(), f32(), f32(), f32(), f32(), f32()];
      case 16: return Array.from({ length: 6 }, f32);
      case 17: return Array.from({ length: 9 }, f32);
      case 18: return Array.from({ length: 12 }, f32);
      case 22: {
        const nc = u32();
        const sc = u32() & 0x7fffffff;
        for (let i = 0; i < nc + sc; i++) readName();
        return 'NodePath';
      }
      case 23: return u32();
      case 24: {
        const ot = u32();
        if (ot === 0) return null;
        if (ot === 1) return { extRes: u32() };
        if (ot === 2) return { intIdx: u32() };
        if (ot === 3) return { extIdx: u32() };
        if (ot === 4) return { extId: str() };
        if (ot === 5) return { intId: str() };
        throw new Error('Unknown object type ' + ot);
      }
      case 26: {
        const count = u32() & 0x7fffffff;
        const d = {};
        for (let i = 0; i < count; i++) {
          const k = readVar();
          d[String(k)] = readVar();
        }
        return d;
      }
      case 30: {
        const count = u32() & 0x7fffffff;
        const a = [];
        for (let i = 0; i < count; i++) a.push(readVar());
        return a;
      }
      case 31: {
        const len = u32();
        const b = raw.subarray(o, o + len);
        o += len;
        const extra = 4 - (len % 4);
        if (extra < 4) o += extra;
        return b;
      }
      case 32: { const len = u32(); return Array.from({ length: len }, i32); }
      case 33: { const len = u32(); o += len * 4; return null; }
      case 34: { const len = u32(); return Array.from({ length: len }, str); }
      case 35: { const len = u32(); o += len * 12; return null; }
      case 36: { const len = u32(); o += len * 16; return null; }
      case 37: { const len = u32(); o += len * 8; return null; }
      case 40: return i64();
      case 41: return f64();
      case 44: return str();
      case 45: return [i32(), i32()];
      case 46: case 51: return [i32(), i32(), i32(), i32()];
      case 47: return [i32(), i32(), i32()];
      case 48: case 49: { const len = u32(); o += len * 8; return null; }
      default: throw new Error('Unknown variant type ' + type + ' at offset ' + o);
    }
  };

  const resources = [];
  for (let idx = 0; idx < ints.length; idx++) {
    o = ints[idx].offset;
    const rtype = str();
    if (rtype === 'ConcavePolygonShape3D') {
      resources.push({ idx, path: ints[idx].path, rtype, props: {} });
      continue;
    }
    const pcount = u32();
    const props = {};
    for (let p = 0; p < pcount; p++) {
      props[readName()] = readVar();
    }
    resources.push({ idx, path: ints[idx].path, rtype, props });
  }
  return resources;
}

// ============================================================================
// Godot 4 ArrayMesh Surface Decoder -> Float32 positions/normals/uvs + CCW indices
// ============================================================================
function octDecode(u, v) {
  let x = u * 2.0 - 1.0;
  let y = v * 2.0 - 1.0;
  const z = 1.0 - Math.abs(x) - Math.abs(y);
  if (z < 0.0) {
    const ox = x;
    const oy = y;
    x = (1.0 - Math.abs(oy)) * (ox >= 0.0 ? 1.0 : -1.0);
    y = (1.0 - Math.abs(ox)) * (oy >= 0.0 ? 1.0 : -1.0);
  }
  const l = Math.hypot(x, y, z) || 1.0;
  return [x / l, y / l, z / l];
}

function decodeSurface(surf) {
  const fmt = surf.format >>> 0;
  const compressed = (fmt & 0x20000000) !== 0;
  const hasUv1 = (fmt & 0x10) !== 0;
  const hasUv2 = (fmt & 0x20) !== 0;
  const vcount = surf.vertex_count;
  const icount = surf.index_count || 0;
  const vbuf = surf.vertex_data;
  const abuf = surf.attribute_data;
  const ibuf = surf.index_data;
  const aabb = surf.aabb || [0, 0, 0, 1, 1, 1];
  const uvScale = surf.uv_scale || [0, 0, 0, 0];

  const positions = new Float32Array(vcount * 3);
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  for (let i = 0; i < vcount; i++) {
    let x, y, z;
    if (compressed) {
      x = aabb[0] + (vbuf.readUInt16LE(i * 8) / 65535.0) * aabb[3];
      y = aabb[1] + (vbuf.readUInt16LE(i * 8 + 2) / 65535.0) * aabb[4];
      z = aabb[2] + (vbuf.readUInt16LE(i * 8 + 4) / 65535.0) * aabb[5];
    } else {
      x = vbuf.readFloatLE(i * 12);
      y = vbuf.readFloatLE(i * 12 + 4);
      z = vbuf.readFloatLE(i * 12 + 8);
    }
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }

  // Decode UVs
  let uvs = null;
  if (hasUv1 && abuf && abuf.length > 0) {
    uvs = new Float32Array(vcount * 2);
    const astride = Math.floor(abuf.length / vcount);
    const useUvScale = uvScale[0] !== 0 || uvScale[1] !== 0;
    for (let i = 0; i < vcount; i++) {
      let u, v;
      if (compressed) {
        u = abuf.readUInt16LE(i * astride) / 65535.0;
        v = abuf.readUInt16LE(i * astride + 2) / 65535.0;
        if (useUvScale) {
          u = (u - 0.5) * uvScale[0] + 0.5;
          v = (v - 0.5) * uvScale[1] + 0.5;
        }
      } else {
        u = abuf.readFloatLE(i * astride);
        v = abuf.readFloatLE(i * astride + 4);
      }
      uvs[i * 2] = u;
      uvs[i * 2 + 1] = v;
    }
  }

  // Decode Indices & flip Godot CW -> glTF CCW!
  let indices = null;
  if (icount > 0 && ibuf) {
    const useU32 = vcount > 65535 || ibuf.length >= icount * 4;
    indices = useU32 ? new Uint32Array(icount) : new Uint16Array(icount);
    for (let t = 0; t < icount; t += 3) {
      let i0, i1, i2;
      if (useU32) {
        i0 = ibuf.readUInt32LE(t * 4);
        i1 = ibuf.readUInt32LE((t + 1) * 4);
        i2 = ibuf.readUInt32LE((t + 2) * 4);
      } else {
        i0 = ibuf.readUInt16LE(t * 2);
        i1 = ibuf.readUInt16LE((t + 1) * 2);
        i2 = ibuf.readUInt16LE((t + 2) * 2);
      }
      // Swap i1 and i2 to convert Godot CW front-face -> glTF/Three.js CCW front-face
      indices[t] = i0;
      indices[t + 1] = i2;
      indices[t + 2] = i1;
    }
  }

  // Decode normals from Godot normal stream, or compute smooth normals from CCW triangles
  const normals = new Float32Array(vcount * 3);
  const posStreamBytes = compressed ? vcount * 8 : vcount * 12;
  const remBytes = vbuf.length - posStreamBytes;
  const normStride = vcount > 0 ? Math.floor(remBytes / vcount) : 0;

  let decodedOk = false;
  if (!compressed && normStride >= 4 && (fmt & 0x02)) {
    for (let i = 0; i < vcount; i++) {
      const off = posStreamBytes + i * normStride;
      const u = vbuf.readUInt16LE(off) / 65535.0;
      const v = vbuf.readUInt16LE(off + 2) / 65535.0;
      const [nx, ny, nz] = octDecode(u, v);
      normals[i * 3] = nx;
      normals[i * 3 + 1] = ny;
      normals[i * 3 + 2] = nz;
    }
    decodedOk = true;
  }

  if (!decodedOk) {
    // Compute clean area-weighted smooth normals directly from CCW triangles
    const triCount = indices ? indices.length : vcount;
    for (let t = 0; t + 2 < triCount; t += 3) {
      const i0 = indices ? indices[t] : t;
      const i1 = indices ? indices[t + 1] : t + 1;
      const i2 = indices ? indices[t + 2] : t + 2;
      const ax = positions[i0 * 3], ay = positions[i0 * 3 + 1], az = positions[i0 * 3 + 2];
      const bx = positions[i1 * 3], by = positions[i1 * 3 + 1], bz = positions[i1 * 3 + 2];
      const cx = positions[i2 * 3], cy = positions[i2 * 3 + 1], cz = positions[i2 * 3 + 2];
      const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
      const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
      const nx = e1y * e2z - e1z * e2y;
      const ny = e1z * e2x - e1x * e2z;
      const nz = e1x * e2y - e1y * e2x;
      for (const idx of [i0, i1, i2]) {
        normals[idx * 3] += nx;
        normals[idx * 3 + 1] += ny;
        normals[idx * 3 + 2] += nz;
      }
    }
    for (let i = 0; i < vcount; i++) {
      const nx = normals[i * 3], ny = normals[i * 3 + 1], nz = normals[i * 3 + 2];
      const l = Math.hypot(nx, ny, nz);
      if (l > 1e-6) {
        normals[i * 3] = nx / l;
        normals[i * 3 + 1] = ny / l;
        normals[i * 3 + 2] = nz / l;
      } else {
        normals[i * 3] = 0;
        normals[i * 3 + 1] = 1;
        normals[i * 3 + 2] = 0;
      }
    }
  }

  return {
    positions,
    normals,
    uvs,
    indices,
    min: [minX, minY, minZ],
    max: [maxX, maxY, maxZ],
    materialRef: surf.material,
  };
}

// ============================================================================
// PackedScene Node Tree Extractor + GLB 2.0 Serializer
// ============================================================================
function extractPackedSceneNodes(bundled) {
  const names = bundled.names || [];
  const variants = bundled.variants || [];
  const nodesArr = bundled.nodes || [];
  const nodeCount = bundled.node_count || 0;
  const result = [];
  let idx = 0;
  for (let n = 0; n < nodeCount; n++) {
    const parent = nodesArr[idx++];
    const owner = nodesArr[idx++];
    const typeIdx = nodesArr[idx++];
    const nameIdx = nodesArr[idx++];
    const instance = nodesArr[idx++];
    const propCount = nodesArr[idx++];
    const props = {};
    for (let p = 0; p < propCount; p++) {
      const pk = nodesArr[idx++];
      const pv = nodesArr[idx++];
      props[names[pk]] = variants[pv];
    }
    const groupCount = nodesArr[idx++];
    idx += groupCount;
    result.push({
      parent,
      type: names[typeIdx] || 'Node3D',
      name: names[nameIdx] || `Node_${n}`,
      props,
    });
  }
  return result;
}

function convertScnToGlb(scnPath, outGlbPath) {
  const resources = parseGodotScn(scnPath);
  const resByIdx = new Map();
  for (const r of resources) resByIdx.set(r.idx, r);

  const binChunks = [];
  let binLen = 0;
  const bufferViews = [];
  const accessors = [];
  const images = [];
  const textures = [];
  const samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
  const materials = [];
  const meshes = [];
  const nodes = [];

  const appendBuf = (buf, target) => {
    const pad = (4 - (binLen % 4)) % 4;
    if (pad > 0) {
      binChunks.push(Buffer.alloc(pad));
      binLen += pad;
    }
    const byteOffset = binLen;
    binChunks.push(buf);
    binLen += buf.length;
    const bvIdx = bufferViews.length;
    const bv = { buffer: 0, byteOffset, byteLength: buf.length };
    if (target) bv.target = target;
    bufferViews.push(bv);
    return bvIdx;
  };

  // 1. Convert Images & ImageTextures
  const imgTexIdxToGltfTex = new Map();
  for (const r of resources) {
    if (r.rtype !== 'ImageTexture') continue;
    const imgRef = r.props.image;
    if (!imgRef || imgRef.intIdx === undefined) continue;
    const imgRes = resByIdx.get(imgRef.intIdx);
    if (!imgRes || !imgRes.props.data) continue;
    const d = imgRes.props.data;
    if (!d.data || !d.width || !d.height) continue;
    const pngBuf = encodePng(d.width, d.height, d.format || 'RGB8', d.data);
    const bvIdx = appendBuf(pngBuf, undefined);
    const imgIdx = images.length;
    images.push({ bufferView: bvIdx, mimeType: 'image/png' });
    const texIdx = textures.length;
    textures.push({ sampler: 0, source: imgIdx });
    imgTexIdxToGltfTex.set(r.idx, texIdx);
  }

  // 2. Convert StandardMaterial3D
  const matIdxToGltfMat = new Map();
  for (const r of resources) {
    if (r.rtype !== 'StandardMaterial3D') continue;
    const p = r.props;
    const pbr = {
      metallicFactor: typeof p.metallic === 'number' ? p.metallic : 0.0,
      roughnessFactor: typeof p.roughness === 'number' ? p.roughness : 0.85,
    };
    if (Array.isArray(p.albedo_color)) {
      pbr.baseColorFactor = p.albedo_color.map((v) => Math.max(0, Math.min(1, v)));
    }
    if (p.albedo_texture && p.albedo_texture.intIdx !== undefined) {
      const tIdx = imgTexIdxToGltfTex.get(p.albedo_texture.intIdx);
      if (tIdx !== undefined) {
        pbr.baseColorTexture = { index: tIdx };
      }
    }
    const gMat = { pbrMetallicRoughness: pbr };
    if (p.cull_mode === 2) gMat.doubleSided = true;
    if (p.transparency === 1) {
      gMat.alphaMode = 'BLEND';
    } else if (p.transparency === 2) {
      gMat.alphaMode = 'MASK';
      gMat.alphaCutoff = typeof p.alpha_scissor_threshold === 'number' ? p.alpha_scissor_threshold : 0.5;
    }
    const mIdx = materials.length;
    materials.push(gMat);
    matIdxToGltfMat.set(r.idx, mIdx);
  }

  // 3. Convert ArrayMeshes
  const meshIdxToGltfMesh = new Map();
  for (const r of resources) {
    if (r.rtype !== 'ArrayMesh') continue;
    const surfs = r.props._surfaces || [];
    const primitives = [];
    for (const surf of surfs) {
      if (!surf.vertex_data || !surf.vertex_count) continue;
      const dec = decodeSurface(surf);

      const posBuf = Buffer.from(dec.positions.buffer, dec.positions.byteOffset, dec.positions.byteLength);
      const posBv = appendBuf(posBuf, 34962);
      const posAcc = accessors.length;
      accessors.push({
        bufferView: posBv,
        componentType: 5126,
        count: dec.positions.length / 3,
        type: 'VEC3',
        min: dec.min,
        max: dec.max,
      });

      const normBuf = Buffer.from(dec.normals.buffer, dec.normals.byteOffset, dec.normals.byteLength);
      const normBv = appendBuf(normBuf, 34962);
      const normAcc = accessors.length;
      accessors.push({
        bufferView: normBv,
        componentType: 5126,
        count: dec.normals.length / 3,
        type: 'VEC3',
      });

      const attributes = { POSITION: posAcc, NORMAL: normAcc };
      if (dec.uvs) {
        const uvBuf = Buffer.from(dec.uvs.buffer, dec.uvs.byteOffset, dec.uvs.byteLength);
        const uvBv = appendBuf(uvBuf, 34962);
        const uvAcc = accessors.length;
        accessors.push({
          bufferView: uvBv,
          componentType: 5126,
          count: dec.uvs.length / 2,
          type: 'VEC2',
        });
        attributes.TEXCOORD_0 = uvAcc;
      }

      const prim = { attributes, mode: 4 };
      if (dec.indices) {
        const idxBuf = Buffer.from(dec.indices.buffer, dec.indices.byteOffset, dec.indices.byteLength);
        const idxBv = appendBuf(idxBuf, 34963);
        const idxAcc = accessors.length;
        accessors.push({
          bufferView: idxBv,
          componentType: dec.indices instanceof Uint32Array ? 5125 : 5123,
          count: dec.indices.length,
          type: 'SCALAR',
        });
        prim.indices = idxAcc;
      }

      if (dec.materialRef && dec.materialRef.intIdx !== undefined) {
        const mIdx = matIdxToGltfMat.get(dec.materialRef.intIdx);
        if (mIdx !== undefined) prim.material = mIdx;
      }
      primitives.push(prim);
    }

    if (primitives.length > 0) {
      const gmIdx = meshes.length;
      meshes.push({ name: r.path, primitives });
      meshIdxToGltfMesh.set(r.idx, gmIdx);
    }
  }

  // 4. Reconstruct PackedScene Node Hierarchy
  const psRes = resources.find((r) => r.rtype === 'PackedScene');
  const scnNodes = psRes?.props?._bundled ? extractPackedSceneNodes(psRes.props._bundled) : [];
  const rootIndices = [];

  for (let i = 0; i < scnNodes.length; i++) {
    const sn = scnNodes[i];
    const gNode = { name: sn.name };
    if (sn.props.mesh && sn.props.mesh.intIdx !== undefined) {
      const gmIdx = meshIdxToGltfMesh.get(sn.props.mesh.intIdx);
      if (gmIdx !== undefined) gNode.mesh = gmIdx;
    }
    // Transform3D (12 floats: Godot stores Basis rows [xx, xy, xz, yx, yy, yz, zx, zy, zz] + origin [ox, oy, oz])
    if (Array.isArray(sn.props.transform) && sn.props.transform.length === 12) {
      const t = sn.props.transform;
      // glTF column-major 4x4 matrix from Godot Basis (row-major) + origin:
      // col0 = [xx, yx, zx, 0], col1 = [xy, yy, zy, 0], col2 = [xz, yz, zz, 0], col3 = [ox, oy, oz, 1]
      gNode.matrix = [
        t[0], t[3], t[6], 0,
        t[1], t[4], t[7], 0,
        t[2], t[5], t[8], 0,
        t[9], t[10], t[11], 1,
      ];
    } else {
      if (Array.isArray(sn.props.position)) gNode.translation = sn.props.position;
      if (Array.isArray(sn.props.scale)) gNode.scale = sn.props.scale;
    }
    if (Array.isArray(sn.props['metadata/box_size'])) {
      gNode.extras = { box_size: sn.props['metadata/box_size'] };
    }
    nodes.push(gNode);
  }

  for (let i = 0; i < scnNodes.length; i++) {
    const p = scnNodes[i].parent;
    if (p >= 0 && p < nodes.length) {
      if (!nodes[p].children) nodes[p].children = [];
      nodes[p].children.push(i);
    } else {
      rootIndices.push(i);
    }
  }

  // Pad binary buffer to 4-byte boundary
  const endPad = (4 - (binLen % 4)) % 4;
  if (endPad > 0) {
    binChunks.push(Buffer.alloc(endPad));
    binLen += endPad;
  }
  const binBuffer = Buffer.concat(binChunks, binLen);

  const gltf = {
    asset: { version: '2.0', generator: 'DinajpurRoyale-SCN2GLB' },
    scene: 0,
    scenes: [{ nodes: rootIndices.length > 0 ? rootIndices : [0] }],
    nodes,
    meshes,
    materials,
    textures,
    images,
    samplers,
    accessors,
    bufferViews,
    buffers: [{ byteLength: binBuffer.length }],
  };
  if (images.length === 0) { delete gltf.images; delete gltf.textures; delete gltf.samplers; }
  if (materials.length === 0) delete gltf.materials;

  const jsonStr = JSON.stringify(gltf);
  const jsonBufRaw = Buffer.from(jsonStr, 'utf8');
  const jsonPad = (4 - (jsonBufRaw.length % 4)) % 4;
  const jsonBuf = jsonPad > 0 ? Buffer.concat([jsonBufRaw, Buffer.alloc(jsonPad, 0x20)]) : jsonBufRaw;

  const totalLen = 12 + 8 + jsonBuf.length + 8 + binBuffer.length;
  const header = Buffer.alloc(12);
  header.write('glTF', 0, 'ascii');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);

  const jsonHdr = Buffer.alloc(8);
  jsonHdr.writeUInt32LE(jsonBuf.length, 0);
  jsonHdr.write('JSON', 4, 'ascii');

  const binHdr = Buffer.alloc(8);
  binHdr.writeUInt32LE(binBuffer.length, 0);
  binHdr.write('BIN\0', 4, 'ascii');

  fs.mkdirSync(path.dirname(outGlbPath), { recursive: true });
  fs.writeFileSync(outGlbPath, Buffer.concat([header, jsonHdr, jsonBuf, binHdr, binBuffer]));
  console.log(`Converted ${scnPath} -> ${outGlbPath} (${(totalLen / 1024).toFixed(1)} KB, meshes=${meshes.length}, mats=${materials.length}, imgs=${images.length}, nodes=${nodes.length})`);
}

const JOBS = [
  ['assets/models/clean_clock_tower.scn', 'public/assets/models/repo/clean_clock_tower.glb'],
  ['assets/models/clean_terrain.scn', 'public/assets/models/repo/clean_terrain.glb'],
  ['assets/models/clean_dinajpur_decor.scn', 'public/assets/models/repo/clean_dinajpur_decor.glb'],
  ['assets/models/clean_palm.scn', 'public/assets/models/repo/clean_palm.glb'],
  ['assets/models/clean_ff_house.scn', 'public/assets/models/repo/clean_ff_house.glb'],
  ['assets/models/clean_motel.scn', 'public/assets/models/repo/clean_motel.glb'],
  ['assets/models/clean_colorful.scn', 'public/assets/models/repo/clean_colorful.glb'],
  ['assets/models/clean_store.scn', 'public/assets/models/repo/clean_store.glb'],
  ['assets/models/clean_loot_box.scn', 'public/assets/models/repo/clean_loot_box.glb'],
  ['assets/weapons/clean_ak47.scn', 'public/assets/weapons/repo/clean_ak47.glb'],
  ['assets/weapons/clean_ump.scn', 'public/assets/weapons/repo/clean_ump.glb'],
  ['assets/weapons/clean_m1887.scn', 'public/assets/weapons/repo/clean_m1887.glb'],
  ['assets/weapons/clean_awm.scn', 'public/assets/weapons/repo/clean_awm.glb'],
];

for (const [src, dst] of JOBS) {
  convertScnToGlb(src, dst);
}
