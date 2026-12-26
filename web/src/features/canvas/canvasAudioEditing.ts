import type { AssetUploadResponse } from "../assets/types";
import { resolveRuntimeUrl } from "../../lib/runtime";
import { GLOBAL_UPLOAD_SIZE_LIMIT_BYTES } from "../../lib/uploadLimits";

export type CanvasAudioBuffer = Pick<AudioBuffer,
  "duration" | "length" | "sampleRate" | "numberOfChannels" | "getChannelData">;
export type CanvasAudioEditOptions = {
  startSeconds?: number;
  endSeconds?: number;
  speed?: number;
  fileName?: string;
  signal?: AbortSignal;
};
export type CanvasDerivedAudioUploader = (token: string, file: File,
  options: { persistToLibrary?: boolean; requireAssetRecord?: boolean }) => Promise<AssetUploadResponse>;

const maxAudioBytes = GLOBAL_UPLOAD_SIZE_LIMIT_BYTES.audio;
// A compressed input may expand substantially. Bound retained decoded PCM as
// well as the upload-sized input and output; do not copy decoded channel data.
const maxDecodedBytes = 256 * 1024 * 1024;
const wavHeaderBytes = 44;
const yieldEveryFrames = 32_768;
const abortError = () => new DOMException("音频编辑已取消", "AbortError");
const checkAbort = (signal?: AbortSignal) => { if (signal?.aborted) throw abortError(); };
const sizeError = () => new Error("音频文件超过 100MB，请缩短截取范围或提高速度后重试。");
const nextTask = () => new Promise<void>(resolve => setTimeout(resolve, 0));

function readAudioShape(buffer: CanvasAudioBuffer) {
  const { length, sampleRate, numberOfChannels } = buffer;
  if (!Number.isSafeInteger(length) || length < 1 || !Number.isInteger(sampleRate) || sampleRate < 1 ||
    sampleRate > 192_000 || !Number.isInteger(numberOfChannels) || numberOfChannels < 1 || numberOfChannels > 8 ||
    typeof buffer.getChannelData !== "function") throw new Error("音频数据无效，请重新加载。");
  return { length, sampleRate, numberOfChannels, duration: length / sampleRate };
}

async function readBoundedAudioResponse(response: Response, signal?: AbortSignal): Promise<ArrayBuffer> {
  const declaredBytes = Number(response.headers.get("Content-Length"));
  if (Number.isFinite(declaredBytes) && declaredBytes > maxAudioBytes) {
    await response.body?.cancel().catch(() => undefined);
    throw sizeError();
  }
  if (!response.body?.getReader) {
    const bytes = await response.arrayBuffer();
    checkAbort(signal);
    if (bytes.byteLength > maxAudioBytes) throw sizeError();
    return bytes;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const cancel = () => { void reader.cancel().catch(() => undefined); };
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    while (true) {
      checkAbort(signal);
      const { done, value } = await reader.read();
      checkAbort(signal);
      if (done) break;
      size += value.byteLength;
      if (size > maxAudioBytes) {
        await reader.cancel().catch(() => undefined);
        throw sizeError();
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return bytes.buffer;
  } finally {
    signal?.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

export async function loadCanvasAudioForEditing(sourceUrl: string,
  { signal }: { signal?: AbortSignal } = {}): Promise<AudioBuffer> {
  checkAbort(signal);
  const url = resolveRuntimeUrl(String(sourceUrl || "").trim());
  if (!url) throw new Error("音频地址不可用，请重新加载。");
  const AudioContextCtor = globalThis.AudioContext ||
    (globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextCtor) throw new Error("当前浏览器不支持音频编辑。");
  let response: Response;
  try {
    response = await fetch(url, { signal });
  } catch {
    checkAbort(signal);
    throw new Error("音频加载失败，请检查网络后重试。");
  }
  checkAbort(signal);
  if (!response.ok) throw new Error("音频加载失败，请重新打开后重试。");
  const encoded = await readBoundedAudioResponse(response, signal);
  checkAbort(signal);
  let context: AudioContext | null = null;
  const closeContext = async () => {
    const current = context;
    context = null;
    if (current) {
      try { await current.close(); } catch { /* A closed context owns no more editor resources. */ }
    }
  };
  let rejectCancelledDecode: ((reason: DOMException) => void) | undefined;
  const cancellation = signal ? new Promise<never>((_, reject) => { rejectCancelledDecode = reject; }) : null;
  const cancelDecode = () => { void closeContext(); rejectCancelledDecode?.(abortError()); };
  try {
    context = new AudioContextCtor();
    signal?.addEventListener("abort", cancelDecode, { once: true });
    // decodeAudioData consumes encoded; avoid an additional full-file slice.
    const decoding = context.decodeAudioData(encoded);
    const buffer = await (cancellation ? Promise.race([decoding, cancellation]) : decoding);
    checkAbort(signal);
    const shape = readAudioShape(buffer);
    if (shape.length * shape.numberOfChannels * Float32Array.BYTES_PER_ELEMENT > maxDecodedBytes) {
      throw new Error("音频解码后过大，请使用较短的音频。");
    }
    return buffer;
  } catch (error) {
    checkAbort(signal);
    if (error instanceof Error && /解码后过大|音频数据无效/.test(error.message)) throw error;
    throw new Error("音频解码失败，当前浏览器可能不支持此格式。");
  } finally {
    signal?.removeEventListener("abort", cancelDecode);
    await closeContext();
  }
}

export function buildCanvasAudioWaveform(buffer: CanvasAudioBuffer, barCount = 160): number[] {
  const { length, numberOfChannels } = readAudioShape(buffer);
  const count = Math.max(1, Math.min(512, Math.round(Number(barCount) || 160)));
  const bars = new Array<number>(count).fill(0);
  let maximum = 0;
  for (let channel = 0; channel < numberOfChannels; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let bar = 0; bar < count; bar += 1) {
      const start = Math.min(length - 1, Math.floor(bar * length / count));
      const end = Math.min(length, Math.max(start + 1, Math.floor((bar + 1) * length / count)));
      let peak = bars[bar];
      for (let sample = start; sample < end; sample += 1) {
        const value = data[sample];
        if (Number.isFinite(value)) peak = Math.max(peak, Math.abs(value));
      }
      bars[bar] = peak;
      maximum = Math.max(maximum, peak);
    }
  }
  return maximum > 0 ? bars.map(peak => peak / maximum) : bars;
}

function wavFileName(value?: string): string {
  const name = String(value || "canvas-audio").trim().replace(/\.[A-Za-z0-9]{1,8}$/u, "")
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, " - ").replace(/\s+/gu, " ").replace(/^\.+|\.+$/gu, "").trim();
  return `${Array.from(name || "canvas-audio").slice(0, 180).join("")}.wav`;
}

function writeAscii(view: DataView, offset: number, value: string) {
  for (let index = 0; index < value.length; index += 1) view.setUint8(offset + index, value.charCodeAt(index));
}

export async function renderCanvasAudioEditWav(buffer: CanvasAudioBuffer,
  options: CanvasAudioEditOptions = {}): Promise<{ file: File; durationSeconds: number }> {
  checkAbort(options.signal);
  const { length, sampleRate, numberOfChannels, duration } = readAudioShape(buffer);
  const speed = options.speed ?? 1;
  if (!Number.isFinite(speed) || speed < 0.25 || speed > 4) throw new Error("音频速度须在 0.25× 到 4× 之间。");
  const startSeconds = options.startSeconds ?? 0;
  const endSeconds = options.endSeconds ?? duration;
  if (!Number.isFinite(startSeconds) || !Number.isFinite(endSeconds)) throw new Error("音频截取范围无效。");
  const startFrame = Math.max(0, Math.min(length, Math.round(startSeconds * sampleRate)));
  const endFrame = Math.max(0, Math.min(length, Math.round(endSeconds * sampleRate)));
  if (endFrame <= startFrame) throw new Error("音频截取范围须包含有效音频。");
  const outputFrames = Math.ceil((endFrame - startFrame) / speed);
  const dataBytes = outputFrames * numberOfChannels * 2;
  if (!Number.isSafeInteger(dataBytes) || dataBytes + wavHeaderBytes > maxAudioBytes) throw sizeError();

  const channels = Array.from({ length: numberOfChannels }, (_, channel) => buffer.getChannelData(channel));
  if (channels.some(channel => channel.length < length)) throw new Error("音频数据无效，请重新加载。");
  const bytes = new ArrayBuffer(wavHeaderBytes + dataBytes);
  const view = new DataView(bytes);
  writeAscii(view, 0, "RIFF"); view.setUint32(4, bytes.byteLength - 8, true);
  writeAscii(view, 8, "WAVE"); writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, numberOfChannels, true); view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numberOfChannels * 2, true);
  view.setUint16(32, numberOfChannels * 2, true); view.setUint16(34, 16, true);
  writeAscii(view, 36, "data"); view.setUint32(40, dataBytes, true);

  let offset = wavHeaderBytes;
  for (let frame = 0; frame < outputFrames; frame += 1) {
    if (frame % yieldEveryFrames === 0) {
      await nextTask();
      checkAbort(options.signal);
    }
    const position = Math.min(endFrame - 1, startFrame + frame * speed);
    const lower = Math.floor(position);
    const upper = Math.min(endFrame - 1, lower + 1);
    const blend = position - lower;
    for (const channel of channels) {
      const first = Number.isFinite(channel[lower]) ? channel[lower] : 0;
      const second = Number.isFinite(channel[upper]) ? channel[upper] : 0;
      const sample = Math.max(-1, Math.min(1, first + (second - first) * blend));
      view.setInt16(offset, Math.round(sample * (sample < 0 ? 32768 : 32767)), true);
      offset += 2;
    }
  }
  checkAbort(options.signal);
  return { file: new File([bytes], wavFileName(options.fileName), { type: "audio/wav" }),
    durationSeconds: outputFrames / sampleRate };
}

export async function persistCanvasDerivedAudio(token: string, file: File,
  uploadAsset: CanvasDerivedAudioUploader): Promise<{ url: string; assetId: string }> {
  const normalizedToken = String(token || "").trim();
  if (!normalizedToken) throw new Error("请先打开本地工作空间再保存编辑后的音频。");
  if (typeof uploadAsset !== "function") throw new Error("画布音频上传能力尚不可用。");
  if (file.type !== "audio/wav" || file.size <= wavHeaderBytes) throw new Error("没有可保存的 WAV 音频。");
  if (file.size > maxAudioBytes) throw sizeError();
  const result = await uploadAsset(normalizedToken, file, { persistToLibrary: true, requireAssetRecord: true });
  const url = String(result.url || result.fileUrl || "").trim();
  const assetId = String(result.assetId || "").trim();
  if (!url) throw new Error("音频上传后没有返回可用地址。");
  if (!assetId || result.type && result.type !== "audio") throw new Error("编辑后的音频没有登记为正式资产。");
  return { url, assetId };
}
