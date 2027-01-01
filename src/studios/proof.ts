import { decode, encode } from "jpeg-js";

// Only decode our own bounded, sanitized 1200px JPEG thumbnails. Render the
// notice into the pixels so saving the response cannot remove the watermark.
const glyphs = [
  ["10001", "11001", "11001", "10101", "10011", "10011", "10001"],
  ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
];
const notice = Array.from({ length: 9 }, (_, y) =>
  glyphs
    .map((letter, i) =>
      y < 2
        ? i === 1
          ? ["00010", "00100"][y]
          : i === 3
            ? ["00010", "00100"][y]
            : "00000"
        : letter[y - 2],
    )
    .join("0"),
);

export function proofImage(bytes: ArrayBuffer) {
  const input = decode(bytes, {
    useTArray: true,
    maxResolutionInMP: 1.5,
    maxMemoryUsageInMB: 40,
  });
  const ratio = Math.min(0.8, 720 / Math.max(input.width, input.height));
  const width = Math.max(1, Math.floor(input.width * ratio));
  const height = Math.max(1, Math.floor(input.height * ratio));
  const data = new Uint8Array(width * height * 4);
  const unit = Math.max(0.05, Math.min(2.6, width / 62, height / 38));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const j =
        (Math.floor(y / ratio) * input.width + Math.floor(x / ratio)) * 4;
      const dx = (x - width / 2) / unit,
        dy = (y - height / 2) / unit;
      const u = Math.floor((dx * 0.94 - dy * 0.342 + 17 + 64000) % 64);
      const v = Math.floor((dy * 0.94 + dx * 0.342 + 4 + 38000) % 38);
      const ink = notice[v]?.[u] === "1";
      const shadow = notice[v - 1]?.[u - 1] === "1";
      for (let c = 0; c < 3; c++) {
        const color = input.data[j + c];
        data[i + c] = ink ? color * 0.58 + 107 : shadow ? color * 0.7 : color;
      }
      data[i + 3] = 255;
    }
  }
  return new Uint8Array(encode({ data, width, height }, 75).data);
}
