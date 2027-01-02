import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  areas,
  kinds,
  releases,
  sectionVersions,
  studioAreas,
  version,
  visibleReleases,
} from "../src/changelog.ts";

const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const order = (value) =>
  value.split(".").reduce((sum, part) => sum * 1000 + Number(part), 0);

test("the newest release is the version of the app", () => {
  assert.equal(version, json("package.json").version);
  const lock = json("package-lock.json");
  assert.equal(version, lock.version);
  assert.equal(version, lock.packages[""].version);
});

test("releases are ordered, dated and written in both languages", () => {
  releases.forEach((release, index) => {
    assert.match(release.version, /^\d+\.\d+\.\d+$/);
    assert.equal(
      new Date(release.date).toISOString().slice(0, 10),
      release.date,
    );
    assert.ok(release.changes.length);
    const older = releases[index + 1];
    if (older) {
      assert.ok(order(release.version) > order(older.version));
      assert.ok(release.date >= older.date);
    }
    for (const change of release.changes) {
      assert.ok(areas.includes(change.area) && kinds.includes(change.kind));
      assert.ok(change.sk.trim() && change.en.trim());
      assert.notEqual(change.sk, change.en);
    }
  });
});

test("studios read only their own sections", () => {
  const list = visibleReleases(false);
  assert.ok(list.length && list.every(({ changes }) => changes.length));
  assert.deepEqual(
    sectionVersions(list).map(({ area }) => area),
    [...studioAreas],
  );
  assert.equal(visibleReleases(true), releases);
});

test("a section carries the version that last changed it", () => {
  const sections = Object.fromEntries(
    sectionVersions(releases).map((section) => [section.area, section.version]),
  );
  assert.equal(sections.delivery, "0.4.0");
});
