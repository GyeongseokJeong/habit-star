import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";

/**
 * Encode the existing Starlight Card PNG for Capacitor's binary filesystem.
 * The same bytes are used by sharing and the native save bridge.
 */
export async function encodeStarlightPng(png: Blob, filename: string): Promise<string> {
  if (png.type !== "image/png" || png.size === 0) {
    throw new Error("PNG 이미지가 준비되지 않았습니다.");
  }
  if (!/^byeolharu-(?:starlight-stage-[1-6]|year-[0-9]{4}|month-[0-9]{4}-(?:0[1-9]|1[0-2]))\.png$/.test(filename)) {
    throw new Error("지원하지 않는 별빛 카드 파일 이름입니다.");
  }
  // Filesystem expects raw base64 for binary files, not a data: URL.
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(new Error("이미지 변환에 실패했습니다."));
        return;
      }
      const separator = reader.result.indexOf(",");
      if (separator < 0) reject(new Error("이미지 변환에 실패했습니다."));
      else resolve(reader.result.slice(separator + 1));
    };
    reader.onerror = () => reject(new Error("이미지 변환에 실패했습니다."));
    reader.readAsDataURL(png);
  });
}

export async function shareStarlightPngOnAndroid(png: Blob, filename: string): Promise<void> {
  const data = await encodeStarlightPng(png, filename);
  // Capacitor Android Share's FileProvider exposes app cache by default.
  await Filesystem.writeFile({ directory: Directory.Cache, path: filename, data });
  const { uri } = await Filesystem.getUri({ directory: Directory.Cache, path: filename });
  await Share.share({
    title: "별하루 별빛 카드",
    files: [uri],
    dialogTitle: "별빛 카드 공유",
  });
}
