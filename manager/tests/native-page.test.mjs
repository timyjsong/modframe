import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { installManagerPage } from "../native-page.mjs";

// Exercise the serialized adapter's contract and cleanup without loading a
// vendor bundle or exposing any real app profile to a failure fixture.
async function fixture(t, { unknown = false, failObserve = false } = {}) {
  const directory = await mkdtemp(path.join(tmpdir(), "manager-page-test-"));
  const file = path.join(directory, "runtime.mjs");
  const runtimeKey = Symbol.for("mod-manager.test.require");
  await writeFile(
    file,
    'export const __webpack_require__ = globalThis[Symbol.for("mod-manager.test.require")];',
  );
  const familyKey = Symbol("family"),
    scope = { id: "app" };
  const entry = { value: { value: "original" } };
  const family = () => ({ scope, [familyKey]: () => entry });
  const value = () => ({ scope, resolve: () => entry.value });
  const atom = { value: true };
  const jsx = {
    jsx: (type, props) => ({ type, props }),
    jsxs: (type, props) => ({ type, props }),
  };
  const modules = {
    zd8w: { Component: class {} },
    ABep: jsx,
    Q840: {
      vP: () => ({ scope, resolve: () => atom }),
      un: (_, read) => ({ read }),
    },
    S20o: { eU: (read) => ({ read }) },
    Ywss: {},
    eWn8: { ak: familyKey },
    d1ji: { MF: family(), ZH: family() },
    KXCj: { X: family(), o: value() },
    Xfch: { PW: value(), nq: value() },
    R803: { M() {} },
    sGhZ: {},
    Q3qt: { U() {} },
    HhlU: { t: { capabilities: ["icon"] } },
    ltcD: { m: { capabilities: ["icon"] } },
  };
  const runtime = (id) => modules[id];
  runtime.m = {
    d1ji: unknown ? "changed" : "rail-with-contextual-sidebar rail-only",
    KXCj: "composerAppSource mcp_servers",
    R803: "search title",
    sGhZ: "iconAssetSource isActive",
    Xfch: "threadWorkspace.layout.splitView showTabs",
  };
  function NativeNavigation({
    sidebarTriggerState: trigger,
    contextualNavigation: navigation,
  }) {
    return { trigger, navigation };
  }
  const rail = { __reactFiberTest: { type: NativeNavigation } };
  let disconnected = false;
  const globals = {
    window: { [Symbol.for("mod-manager.native.ui")]: {} },
    location: { origin: "file://" },
    document: {
      scripts: [{ type: "module", src: pathToFileURL(file).href }],
      body: {},
      querySelector: () => rail,
      querySelectorAll: () => [],
    },
    MutationObserver: class {
      observe() {
        if (failObserve) throw Error("Fixture observation failed");
      }
      disconnect() {
        disconnected = true;
      }
    },
    [runtimeKey]: runtime,
  };
  const descriptors = new Map(
    Reflect.ownKeys(globals).map((key) => [
      key,
      Object.getOwnPropertyDescriptor(globalThis, key),
    ]),
  );
  for (const key of Reflect.ownKeys(globals))
    Object.defineProperty(globalThis, key, {
      value: globals[key],
      configurable: true,
      writable: true,
    });
  t.after(async () => {
    globals.window[Symbol.for("mod-manager.native.page")]?.dispose();
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
    await rm(directory, { recursive: true, force: true });
  });
  const bindings = [
    [jsx, "jsx"],
    [jsx, "jsxs"],
    ...[modules.d1ji.MF, modules.d1ji.ZH, modules.KXCj.X].map((item) => [
      item,
      familyKey,
    ]),
    ...[modules.KXCj.o, modules.Xfch.PW, modules.Xfch.nq].map((item) => [
      item,
      "resolve",
    ]),
  ].map(([object, key]) => ({ object, key, original: object[key] }));
  return {
    modules,
    scope,
    atom,
    entry,
    familyKey,
    globals,
    disconnected: () => disconnected,
    assertRestored: () => {
      for (const { object, key, original } of bindings)
        assert.equal(object[key], original);
    },
  };
}

test("unknown native page contracts leave the app untouched", async (t) => {
  const f = await fixture(t, { unknown: true });
  await assert.rejects(installManagerPage(), /contract changed/);
  f.assertRestored();
  assert.equal(
    f.globals.window[Symbol.for("mod-manager.native.page")],
    undefined,
  );
});

test("partial page installation releases every acquired hook", async (t) => {
  const f = await fixture(t, { failObserve: true });
  await assert.rejects(installManagerPage(), /Fixture observation failed/);
  f.assertRestored();
  assert.equal(f.disconnected(), true);
});

test("page integration is route scoped and disposal invalidates cached readers without stopping mods", async (t) => {
  const f = await fixture(t);
  const modHost = f.globals.window[Symbol.for("mod-manager.native.ui")];
  const appScope = {
    token: f.scope,
    store: {
      set: (atom, value) => {
        atom.value = value;
      },
    },
  };
  const chain = new Map([[f.scope.id, appScope]]);
  await installManagerPage();
  assert.equal(
    f.modules.d1ji.MF[f.familyKey](appScope, chain, { pathname: "/plugins" }),
    f.entry,
  );
  const own = f.modules.d1ji.MF[f.familyKey](appScope, chain, {
    pathname: "/mcp-app/mod-manager/open_mod_manager",
  });
  const familyRead = () => own.value.read({ get: () => f.atom.value });
  assert.equal(familyRead(), "rail-with-contextual-sidebar");
  const current = f.modules.KXCj.o.resolve(
    { value: { pathname: "/mcp-app/mod-manager/open_mod_manager" } },
    chain,
  );
  const get = (atom) => atom.value;
  assert.equal(current.read(get), true);
  assert.equal(
    f.modules.KXCj.o.resolve({ value: { pathname: "/plugins" } }, chain),
    f.entry.value,
  );
  f.globals.window[Symbol.for("mod-manager.native.page")].dispose();
  assert.equal(current.read(get), "original");
  assert.equal(f.globals.window[Symbol.for("mod-manager.native.ui")], modHost);
  f.assertRestored();
  assert.equal(f.disconnected(), true);
});
