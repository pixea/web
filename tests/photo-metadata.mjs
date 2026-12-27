import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import exifr from "exifr";
import sharp from "sharp";

export async function cameraJpeg(source) {
  const photo = await sharp(source)
    .withExif({
      IFD0: {
        Make: "Fixture Camera",
        Model: "Test 45",
        Artist: "Private Author",
      },
      IFD2: {
        BodySerialNumber: "Private Body",
        LensSerialNumber: "Private Lens",
        ISOSpeedRatings: "800",
        FNumber: "4/1",
        ExposureTime: "1/250",
        FocalLength: "50/1",
      },
      IFD3: {
        GPSLatitude: "50/1 0/1 0/1",
        GPSLatitudeRef: "N",
        GPSLongitude: "10/1 1/1 0/1",
        GPSLongitudeRef: "E",
      },
    })
    .jpeg()
    .toBuffer();
  const raw = await exifr.parse(photo);
  assert.equal(raw.Artist, "Private Author");
  assert.equal(raw.SerialNumber, "Private Body");
  assert.equal(raw.LensSerialNumber, "Private Lens");
  assert.equal(raw.latitude, 50);
  return photo;
}

export async function checkRecord(file, bytes, gallery) {
  const { width, height } = await sharp(bytes).metadata();
  assert.equal(file.size, bytes.length);
  assert.deepEqual(file.metadata, {
    Make: "Fixture Camera",
    Model: "Test 45",
    ISO: 800,
    FNumber: 4,
    ExposureTime: 1 / 250,
    FocalLength: 50,
    width,
    height,
    format: "image/jpeg",
    checksum: createHash(gallery ? "sha256" : "md5")
      .update(bytes)
      .digest("hex"),
    ...(gallery ?? { type: "jpeg" }),
  });
}
