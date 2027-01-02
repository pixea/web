/** Draws the studio's name across previews in the photographer's browser and
 *  stores the results. Returns how many could not be prepared. */
export async function markPreviews(
  galleryId: string,
  photos: string[],
  name: string,
  progress?: (done: number) => void,
) {
  const queue = [...photos];
  let done = 0;
  let failed = 0;
  async function next() {
    for (let id = queue.shift(); id; id = queue.shift()) {
      try {
        await mark(galleryId, id, name);
      } catch {
        failed++;
      }
      progress?.(++done);
    }
  }
  await Promise.all([next(), next(), next()]);
  return failed;
}

async function mark(galleryId: string, id: string, name: string) {
  const base = "/api/gallery/" + galleryId + "?photo=" + id;
  const source = await fetch(base + "&owner=1&preview=1&v=0");
  if (!source.ok) throw Error("Missing preview");
  const image = await createImageBitmap(await source.blob());
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d")!;
  context.drawImage(image, 0, 0);
  image.close();
  const { width, height } = canvas;
  const size = Math.max(14, Math.round(Math.max(width, height) / 22));
  context.font = `600 ${size}px system-ui, sans-serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = "rgb(255 255 255 / 0.42)";
  context.strokeStyle = "rgb(0 0 0 / 0.28)";
  context.lineWidth = Math.max(1, size / 14);
  context.translate(width / 2, height / 2);
  context.rotate(-Math.PI / 7);
  const reach = Math.hypot(width, height) / 2;
  const across = context.measureText(name).width + size * 3;
  const down = size * 4.5;
  for (let y = 0, row = 0; y <= reach; y += down, row++)
    for (const side of row ? [y, -y] : [0])
      for (let x = (row % 2) * (across / 2); x <= reach + across; x += across)
        for (const place of x ? [x, -x] : [0]) {
          context.strokeText(name, place, side);
          context.fillText(name, place, side);
        }
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.82),
  );
  if (!blob) throw Error("Could not draw");
  const saved = await fetch(base + "&marked=1", { method: "PUT", body: blob });
  if (!saved.ok) throw Error("Could not store");
}
