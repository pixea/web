import { test } from "node:test";
import assert from "node:assert/strict";
import {
  siteForHost,
  studioSlug,
  clientLink,
  brandSchema,
} from "../src/studios/address";

test("route the storefront root, isolated studio addresses and local development", () => {
  for (const name of ["pixea.sk", "www.pixea.sk", "localhost:8787"])
    assert.equal(siteForHost(name, "pixea.sk").kind, "main");
  for (const name of ["BoDka.pixea.sk", "bodka.localhost:8787"])
    assert.deepEqual(siteForHost(name, "pixea.sk"), {
      kind: "studio",
      slug: "bodka",
    });
  for (const name of [
    "bodka.pixea.sk.attacker.example",
    "foo.bar.pixea.sk",
    "api.pixea.sk",
    "pixea.sk:443@unrelated.test",
    "bodka.apixea.sk",
  ])
    assert.equal(siteForHost(name, "pixea.sk").kind, "invalid");
});
test("studio addresses are stable, host-safe and localized", () => {
  for (const slug of [
    "",
    "-x-",
    "x.y",
    "www",
    "admin",
    "api",
    "xn--abc",
    "a".repeat(41),
  ])
    assert.equal(studioSlug.safeParse(slug).success, false);
  assert.equal(studioSlug.parse(" Bodka "), "bodka");
  assert.equal(
    clientLink("https://pixea.sk", "sk", "demo", "bodka"),
    "https://bodka.pixea.sk/sk/gallery/demo",
  );
  assert.equal(
    clientLink("http://localhost:8787", "en", "demo", "bodka"),
    "http://bodka.localhost:8787/en/gallery/demo",
  );
  assert.equal(
    clientLink("https://pixea.sk", "en", "demo"),
    "https://pixea.sk/en/gallery/demo",
  );
});
test("brand inputs accept known accent colours and raster logos only", () => {
  const valid = { name: "Bodka", accent: "#315f55", logo: null };
  assert.ok(brandSchema.safeParse(valid).success);
  assert.equal(
    brandSchema.safeParse({
      ...valid,
      logo: "https://third-party.example/logo.png",
    }).success,
    false,
  );
  assert.equal(
    brandSchema.safeParse({ ...valid, accent: "url(example)" }).success,
    false,
  );
});
