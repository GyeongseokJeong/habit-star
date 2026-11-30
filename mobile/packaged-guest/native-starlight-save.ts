import { registerPlugin } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import type { NativeStarlightSave } from "../../lib/constellation/starlight-png";
import { encodeStarlightPng } from "./native-starlight-share";

interface StarlightSavePlugin {
  save(options: { filename: string; cacheName: string }): Promise<{ destination: "gallery" | "file" | "cancelled" }>;
}

const StarlightSave = registerPlugin<StarlightSavePlugin>("ByeolharuStarlightSave");

// The native result only confirms a completed write, not a share chooser.
// Keep the PNG in an isolated temporary cache file; the activity result
// carries only its name (never a large base64 string in saved state).
export const saveStarlightPngOnAndroid: NativeStarlightSave = async (png, filename) => {
  if (png.size > 8 * 1024 * 1024) throw new Error("저장할 이미지가 너무 큽니다.");
  const data = await encodeStarlightPng(png, filename);
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
  const cacheName = `starlight-save-${id}.png`;
  try {
    await Filesystem.writeFile({ directory: Directory.Cache, path: cacheName, data });
    const { destination } = await StarlightSave.save({ filename, cacheName });
    if (destination !== "gallery" && destination !== "file" && destination !== "cancelled") {
      throw new Error("저장 결과를 확인하지 못했습니다.");
    }
    return destination;
  } catch {
    throw new Error("이미지를 저장하지 못했어요. 기기의 저장 공간을 확인하고 다시 시도해 주세요.");
  } finally {
    // On success, cancellation or failure, remove only our own temporary file.
    await Filesystem.deleteFile({ directory: Directory.Cache, path: cacheName }).catch(() => {});
  }
};
