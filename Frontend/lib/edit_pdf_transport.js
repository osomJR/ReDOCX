// The source is private. Keep profile bytes in memory for the active editor only.
export const PROFILE_TYPE = "application/vnd.redocx.edit-profile-v1";

export async function readEditProfile(response) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Missing source profile");
  let chunk = new Uint8Array();
  async function read(length, max) {
    if (!Number.isSafeInteger(length) || length < 0 || length > max) throw new Error("Invalid source profile length");
    const bytes = new Uint8Array(length);
    let offset = 0;
    while (offset < length) {
      if (!chunk.length) {
        const next = await reader.read();
        if (next.done) throw new Error("Truncated source profile");
        chunk = next.value;
      }
      const count = Math.min(length - offset, chunk.length);
      bytes.set(chunk.subarray(0, count), offset);
      chunk = chunk.subarray(count);
      offset += count;
    }
    return bytes;
  }
  try {
    const length = new DataView((await read(4, 4)).buffer).getUint32(0);
    const profile = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await read(length, 8 * 1024 ** 2)));
    const sizes = profile.part_lengths;
    if (!Array.isArray(profile.fonts) || !Array.isArray(sizes) || sizes.length !== profile.fonts.length + 1 ||
        sizes.some(n => !Number.isSafeInteger(n) || n < 0) || sizes.reduce((a,b) => a+b, 0) > 24 * 1024 ** 2) {
      throw new Error("Invalid source profile");
    }
    profile.backgroundBlob = new Blob([await read(sizes[0], 8 * 1024 ** 2)], { type: "image/png" });
    for (const [index, font] of profile.fonts.entries()) {
      font.data = sizes[index + 1] ? await read(sizes[index + 1], 8 * 1024 ** 2) : null;
    }
    if (chunk.length || !(await reader.read()).done) throw new Error("Unexpected source profile data");
    profile.transferBytes = sizes.reduce((sum, value) => sum + value, length);
    return profile;
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

export function canonicalRectangle(rectangle) {
  const {x, y, width, height} = rectangle;
  if (![x,y,width,height].every(Number.isFinite) || x < 0 || y < 0 || width <= 0 || height <= 0 ||
      x + width > 1 + Number.EPSILON || y + height > 1 + Number.EPSILON) return null;
  if (x >= 1 || y >= 1) return null;
  return { x, y, width: Math.min(width, 1-x), height: Math.min(height, 1-y) };
}

export function validateEditPayload(operations, copy) {
  const counts = new Map();
  let paths = 0, text = 0;
  const invalid = () => { throw Object.assign(new Error(copy.limit), {code: "EDIT_LIMIT"}); };
  const length = value => Array.from(value || "").length;
  if (!operations.length || operations.length > 2000 || operations.filter(op => op._assetFile).length > 25) invalid();
  for (const op of operations) {
    counts.set(op.page_number, (counts.get(op.page_number) || 0) + 1);
    if (counts.get(op.page_number) > 250) invalid();
    for (const field of ["rectangle", "source_rectangle"]) {
      if (field === "source_rectangle" && !op[field]) continue;
      const rect = canonicalRectangle(op[field]);
      if (!rect || !rect.width || !rect.height) invalid();
      op[field] = rect;
    }
    const size = length(op.path_svg);
    paths += size;
    text += length(op.text) + length(op.comment) + length(op.typed_name);
    if (size > 1_000_000 || paths > 5_000_000 || text > 2_000_000 || length(op.text) > 100_000 ||
        length(op.comment) > 50_000 || length(op.author) > 200 || length(op.typed_name) > 200 ||
        (op.path_svg && (op.path_svg.match(/[MLml]|-?(?:\d+(?:\.\d*)?|\.\d+)/g)?.length || 0) > 100_000)) invalid();
  }
  const json = JSON.stringify(operations.map(operation => {const op = {...operation}; delete op._assetFile; return op;}));
  if (new TextEncoder().encode(json).length > 12 * 1024 ** 2) invalid();
  return json;
}

export function supportedSourceFormat(block, value) {
  return Boolean(block?.can_format && !/[\p{Mark}\u0590-\u0fff\uFB1D-\uFDFF\uFE70-\uFEFF]/u.test(value || ""));
}

export function layer(item) {
  if (["remove_text", "remove_image", "remove_signature", "whiteout"].includes(item.kind)) return 10;
  if (["source_text", "source_insert"].includes(item.kind)) return 20;
  if (["add_comment", "highlight", "add_signature"].includes(item.kind)) return 40;
  return 30;
}

