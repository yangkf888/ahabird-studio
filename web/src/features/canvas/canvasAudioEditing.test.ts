// @vitest-environment node

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildCanvasAudioWaveform,
  loadCanvasAudioForEditing,
  persistCanvasDerivedAudio,
  renderCanvasAudioEditWav,
  type CanvasAudioBuffer
} from "./canvasAudioEditing";

function audio(channels: number[][], sampleRate = 8000): CanvasAudioBuffer {
  const data = channels.map(channel => Float32Array.from(channel));
  return { length: data[0].length, duration: data[0].length / sampleRate,
    numberOfChannels: data.length, sampleRate, getChannelData: channel => data[channel] };
}

async function wavData(file: File) {
  const view = new DataView(await file.arrayBuffer());
  return { view, samples: Array.from({ length: (view.byteLength - 44) / 2 }, (_, index) => view.getInt16(44 + index * 2, true)) };
}

afterEach(() => vi.unstubAllGlobals());

describe("Canvas audio WAV edits", () => {
  it("exports the selected samples as a playable interleaved PCM16 WAV", async () => {
    const source = audio([[0, 0.25, -1, 0.5, -0.5, 1, 0, 0], [0, 0, 1, -0.5, 0.5, -1, 0, 0]]);
    const result = await renderCanvasAudioEditWav(source, { startSeconds: 2 / 8000, endSeconds: 6 / 8000, fileName: "Voice.mp3" });
    const { view, samples } = await wavData(result.file);
    expect(result.file.type).toBe("audio/wav");
    expect(result.file.name).toBe("Voice.wav");
    expect(result.durationSeconds).toBe(4 / 8000);
    expect(new TextDecoder().decode(new Uint8Array(view.buffer, 0, 4))).toBe("RIFF");
    expect(new TextDecoder().decode(new Uint8Array(view.buffer, 8, 4))).toBe("WAVE");
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(2);
    expect(view.getUint32(24, true)).toBe(8000);
    expect(view.getUint32(28, true)).toBe(32000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(16);
    expect(samples).toEqual([-32768, 32767, 16384, -16384, -16384, 16384, 32767, -32768]);
  });

  it("materializes faster audio instead of only changing a playback preference", async () => {
    const source = audio([[0, 1, 0.5, -1, -0.5, 0.25, 1, 0]]);
    const result = await renderCanvasAudioEditWav(source, { speed: 2 });
    expect(result.durationSeconds).toBe(4 / 8000);
    expect((await wavData(result.file)).samples).toEqual([0, 16384, -16384, 32767]);
  });

  it("interpolates slower audio without changing the output sample rate", async () => {
    const result = await renderCanvasAudioEditWav(audio([[0, 1, 0, -1]]), { speed: 0.5 });
    const { view, samples } = await wavData(result.file);
    expect(result.durationSeconds).toBe(8 / 8000);
    expect(view.getUint32(24, true)).toBe(8000);
    expect(samples).toEqual([0, 16384, 32767, 16384, 0, -16384, -32768, -32768]);
  });

  it("clamps out-of-file bounds and keeps invalid PCM samples from corrupting the file", async () => {
    const result = await renderCanvasAudioEditWav(audio([[2, -2, NaN, Infinity]]), { startSeconds: -1, endSeconds: 100 });
    expect((await wavData(result.file)).samples).toEqual([32767, -32768, 0, 0]);
  });

  it.each([
    { startSeconds: 1, endSeconds: 0 }, { startSeconds: NaN },
    { speed: 0 }, { speed: 4.1 }, { speed: Infinity }
  ])("rejects an unusable range or speed %j", async options => {
    await expect(renderCanvasAudioEditWav(audio([[0, 1]]), options)).rejects.toThrow(/范围|速度/);
  });

  it("rejects oversized output before allocating or reading channel samples", async () => {
    const getChannelData = vi.fn(() => { throw new Error("must not read oversized samples"); });
    const source: CanvasAudioBuffer = { sampleRate: 48000, length: 48_000 * 600,
      duration: 600, numberOfChannels: 2, getChannelData };
    await expect(renderCanvasAudioEditWav(source, { speed: 0.25 })).rejects.toThrow(/100MB/);
    expect(getChannelData).not.toHaveBeenCalled();
  });

  it("yields during a long export so it can be cancelled", async () => {
    const data = new Float32Array(200_000);
    const source: CanvasAudioBuffer = { length: data.length, duration: data.length / 8000,
      numberOfChannels: 1, sampleRate: 8000, getChannelData: () => data };
    const controller = new AbortController();
    const result = renderCanvasAudioEditWav(source, { signal: controller.signal });
    setTimeout(() => controller.abort(), 0);
    await expect(result).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("Canvas audio waveform", () => {
  it("includes peaks from both stereo channels", () => {
    expect(buildCanvasAudioWaveform(audio([[0, 0.25, -0.5, 1], [0, 0.5, 0, 0]]), 2)).toEqual([0.5, 1]);
  });

  it("keeps silence at zero and does not emit invalid heights", () => {
    expect(buildCanvasAudioWaveform(audio([[0, NaN, Infinity, 0]]), 2)).toEqual([0, 0]);
  });
});

describe("Canvas audio loading", () => {
  it("decodes fetched audio and releases its audio context", async () => {
    const decoded = audio([[0, 1]]) as AudioBuffer;
    let closed = 0;
    class Context {
      decodeAudioData = async (bytes: ArrayBuffer) => {
        expect(Array.from(new Uint8Array(bytes))).toEqual([1, 2, 3]);
        return decoded;
      };
      close = async () => { closed += 1; };
    }
    vi.stubGlobal("AudioContext", Context);
    vi.stubGlobal("fetch", async () => new Response(new Uint8Array([1, 2, 3])));
    await expect(loadCanvasAudioForEditing("/api/audio/source")).resolves.toBe(decoded);
    expect(closed).toBe(1);
  });

  it("releases the audio context when decoding fails", async () => {
    let closed = 0;
    class Context {
      decodeAudioData = async () => { throw new Error("unsupported codec"); };
      close = async () => { closed += 1; };
    }
    vi.stubGlobal("AudioContext", Context);
    vi.stubGlobal("fetch", async () => new Response(new Uint8Array([1])));
    await expect(loadCanvasAudioForEditing("/api/audio/source")).rejects.toThrow(/解码/);
    expect(closed).toBe(1);
  });

  it("discards decode results after cancellation and closes only once", async () => {
    let complete: ((buffer: AudioBuffer) => void) | undefined;
    let started: (() => void) | undefined;
    const decoding = new Promise<void>(resolve => { started = resolve; });
    let closed = 0;
    class Context {
      decodeAudioData = () => { started?.(); return new Promise<AudioBuffer>(resolve => { complete = resolve; }); };
      close = async () => { closed += 1; };
    }
    vi.stubGlobal("AudioContext", Context);
    vi.stubGlobal("fetch", async () => new Response(new Uint8Array([1])));
    const controller = new AbortController();
    const result = loadCanvasAudioForEditing("/api/audio/source", { signal: controller.signal });
    await decoding;
    controller.abort();
    complete?.(audio([[0, 1]]) as AudioBuffer);
    await expect(result).rejects.toMatchObject({ name: "AbortError" });
    expect(closed).toBe(1);
  });

  it("settles cancellation even when a browser decoder does not settle after closing", async () => {
    let started: (() => void) | undefined;
    const decoding = new Promise<void>(resolve => { started = resolve; });
    class Context {
      decodeAudioData = () => { started?.(); return new Promise<AudioBuffer>(() => undefined); };
      close = async () => undefined;
    }
    vi.stubGlobal("AudioContext", Context);
    vi.stubGlobal("fetch", async () => new Response(new Uint8Array([1])));
    const controller = new AbortController();
    const result = loadCanvasAudioForEditing("/api/audio/source", { signal: controller.signal });
    await decoding;
    controller.abort();
    await expect(Promise.race([result, new Promise((_, reject) => setTimeout(() => reject(new Error("decoder is still pending")), 20))]))
      .rejects.toMatchObject({ name: "AbortError" });
  });

  it("rejects an excessive source size before reading or decoding it", async () => {
    vi.stubGlobal("AudioContext", class { decodeAudioData = () => { throw new Error("must not decode"); }; });
    vi.stubGlobal("fetch", async () => new Response(null, { headers: { "Content-Length": String(101 * 1024 * 1024) } }));
    await expect(loadCanvasAudioForEditing("/api/audio/source")).rejects.toThrow(/100MB/);
  });

  it("reports failed HTTP reads without creating an editor", async () => {
    vi.stubGlobal("AudioContext", class {});
    vi.stubGlobal("fetch", async () => new Response(null, { status: 403 }));
    await expect(loadCanvasAudioForEditing("/api/audio/source")).rejects.toThrow(/加载/);
  });
});

describe("Canvas derived audio persistence", () => {
  it("uploads a WAV through the formal asset pipeline", async () => {
    const { file } = await renderCanvasAudioEditWav(audio([[0, 1]]), { fileName: "voice" });
    const upload = vi.fn(async () => ({ url: "/media/voice.wav", assetId: "11111111-1111-4111-8111-111111111111", type: "audio" }));
    await expect(persistCanvasDerivedAudio("token", file, upload)).resolves.toEqual({ url: "/media/voice.wav", assetId: "11111111-1111-4111-8111-111111111111" });
    expect(upload).toHaveBeenCalledWith("token", file, { persistToLibrary: true, requireAssetRecord: true });
  });

  it("rejects asset registration failure instead of accepting a temporary orphan URL", async () => {
    const { file } = await renderCanvasAudioEditWav(audio([[0, 1]]));
    await expect(persistCanvasDerivedAudio("token", file, async () => ({ url: "/orphan.wav", type: "audio" }))).rejects.toThrow(/正式资产/);
  });
});
