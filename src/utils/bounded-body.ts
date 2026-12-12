export async function readBody(body: ReadableStream<Uint8Array> | null, limit: number, truncate = false): Promise<Uint8Array> {
 const output = new Uint8Array(limit);
 if (!body) return output.subarray(0, 0);
 const reader = body.getReader();
 let size = 0;
 try {
  while (true) {
   const { done, value } = await reader.read();
   if (done) break;
   const remaining = limit - size;
   if (value.length > remaining && !truncate) throw new RangeError("Body too large");
   const chunk = value.subarray(0, remaining);
   output.set(chunk, size);
   size += chunk.length;
   if (truncate && size === limit) break;
  }
 } finally {
  await reader.cancel().catch(() => {});
  reader.releaseLock();
 }
 return output.subarray(0, size);
}
