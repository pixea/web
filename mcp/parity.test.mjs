import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import ts from "typescript";
import {
  remoteCoverage,
  verifyCoverage,
  operations,
  verifyOperations,
} from "./coverage.mjs";
import { actions, protectedSteps } from "./actions.mjs";

const root = new URL("../src/", import.meta.url);
const files = readdirSync(root, { recursive: true }).filter((p) =>
  /\.tsx?$/.test(p),
);
const pages = files
  .filter(
    (p) =>
      p.startsWith("app/") &&
      p.endsWith("/page.tsx") &&
      !p.includes("[...missing]"),
  )
  .map((p) =>
    p
      .replace(/^app\/(?:\([^)]+\)\/)*(?:\[locale\]\/)?/, "")
      .replace(/\/?page\.tsx$/, ""),
  );
const source = (file) => readFileSync(new URL(file, root), "utf8");
const exported = (n) =>
  n.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
const server = (n) => n?.statements?.[0]?.expression?.text === "use server";

function entries(file, body) {
  const api = file.startsWith("app/api/") && file.endsWith("/route.ts");
  if (!api && !/use server|name=["'](operation|action)["']/.test(body))
    return [];
  const ast = ts.createSourceFile(file, body, ts.ScriptTarget.Latest, true);
  const names = new Set();
  const add = (name) => {
    if (!name) throw Error("Name the action in " + file);
    names.add(name);
  };
  const exportName = (name) => {
    if (server(ast) || /^(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)$/.test(name))
      add(name);
  };
  function visit(n) {
    if ((api || server(ast)) && n.parent === ast) {
      if (exported(n) && ts.isFunctionDeclaration(n)) exportName(n.name?.text);
      if (exported(n) && ts.isVariableStatement(n))
        for (const d of n.declarationList.declarations)
          if (ts.isIdentifier(d.name)) exportName(d.name.text);
          else for (const entry of d.name.elements) exportName(entry.name.text);
      if (ts.isExportDeclaration(n) && !n.isTypeOnly) {
        assert(
          n.exportClause?.elements,
          "Name all exported actions in " + file,
        );
        for (const e of n.exportClause.elements) exportName(e.name.text);
      }
    }
    if (ts.isFunctionLike(n) && server(n.body))
      add(n.name?.text ?? n.parent.name?.text);
    if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) {
      const attr = (k) =>
        n.attributes.properties.find((p) => p.name?.text === k)?.initializer;
      const name = attr("name")?.text;
      if (name === "operation" || name === "action") {
        function command(v) {
          if (v && ts.isJsxExpression(v)) return command(v.expression);
          if (v && ts.isConditionalExpression(v)) {
            command(v.whenTrue);
            command(v.whenFalse);
            return;
          }
          assert(
            v && ts.isStringLiteral(v),
            "Map dynamic form command in " + file,
          );
          add(name + ":" + v.text);
        }
        command(attr("value"));
      }
    }
    ts.forEachChild(n, visit);
  }
  visit(ast);
  return Array.from(names, (n) => file.replace(/\.tsx?$/, "") + "#" + n);
}
const actual = new Set(files.flatMap((f) => entries(f, source(f))));
const inventory = Object.fromEntries(
  ["customer", "professionals", "staff"].map((role) => [
    role,
    [
      ...new Set(
        remoteCoverage
          .filter(([r]) => r === role)
          .flatMap(([, , names]) => names),
      ),
    ],
  ]),
);
function check(found, mapping, servers) {
  const required = new Set();
  for (const [role, modules] of Object.entries({
    ...mapping,
    protectedSteps,
  })) {
    for (const [file, exports] of Object.entries(modules)) {
      for (const [action, tools] of Object.entries(exports)) {
        const key = file + "#" + action;
        required.add(key);
        assert(tools.trim(), "No implementation for " + key);
        if (role === "protectedSteps") continue;
        for (const tool of tools.split(" ")) {
          assert(
            servers[role]?.includes(tool),
            "Missing " + role + "." + tool + " for " + key,
          );
          if (action.includes(":")) {
            const [name, value] = action.split(":");
            if (operations[role][tool]?.[name])
              assert(
                operations[role][tool][name].includes(value),
                "Missing " + key,
              );
          }
        }
      }
    }
  }
  assert.deepEqual(
    [...found.difference(required)].sort(),
    [],
    "Unmapped web actions: " + [...found.difference(required)].join(", "),
  );
  assert.deepEqual(
    [...required.difference(found)].sort(),
    [],
    "Stale web actions: " + [...required.difference(found)].join(", "),
  );
}
test("every hosted page and web action has a named implementation", (t) => {
  verifyCoverage(pages, inventory, remoteCoverage);
  for (const [role, paths, names] of remoteCoverage) {
    if (role === "reviewer") continue;
    assert(names.length && names.every(Boolean), "Empty mapping for " + paths);
    assert(
      paths.every((p) => pages.includes(p)),
      "Unknown page " + paths,
    );
  }
  check(actual, actions, inventory);
  t.diagnostic(
    actual.size + " distinct page actions, commands and API handlers",
  );
});
test("a new action on an existing page, missing tools and wrong audiences fail", () => {
  const fixture = entries(
    "app/[locale]/orders/[id]/page.tsx",
    'async function duplicateJob(){"use server";}',
  );
  assert.equal(fixture.length, 1);
  assert.throws(
    () => check(new Set([...actual, ...fixture]), actions, inventory),
    /Unmapped web actions/,
  );
  const missing = structuredClone(actions);
  delete missing.staff["shop/settings/actions"].saveDetails;
  assert.throws(
    () => check(actual, missing, inventory),
    /Unmapped web actions/,
  );
  assert.throws(
    () =>
      check(actual, actions, {
        ...inventory,
        staff: inventory.staff.filter((t) => t !== "save_shop_details"),
      }),
    /Missing staff.save_shop_details/,
  );
  assert.throws(
    () =>
      verifyCoverage(
        pages,
        {
          ...inventory,
          customer: [...inventory.customer, "save_shop_details"],
        },
        remoteCoverage,
      ),
    /Unmapped customer/,
  );
  assert.throws(
    () =>
      verifyOperations({
        professionals: [
          {
            name: "edit_gallery",
            inputSchema: { properties: { operation: { enum: ["rename"] } } },
          },
        ],
      }),
    /Missing operation.*edit_gallery/,
  );
});
