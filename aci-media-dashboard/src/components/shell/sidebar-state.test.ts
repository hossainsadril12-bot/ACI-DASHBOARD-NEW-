import { describe, it, expect } from "vitest";
import {
  SIDEBAR_KEY,
  SIDEBAR_BOOT_SCRIPT,
  readSidebarState,
  writeSidebarState,
} from "./sidebar-state";

function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (k: string) => (map.has(k) ? (map.get(k) as string) : null),
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    map,
  };
}

function throwingStorage() {
  return {
    getItem: () => {
      throw new Error("denied");
    },
    setItem: () => {
      throw new Error("quota");
    },
  };
}

describe("readSidebarState", () => {
  it("returns expanded when no value is stored", () => {
    expect(readSidebarState(fakeStorage())).toBe("expanded");
  });

  it("returns collapsed when the stored value is collapsed", () => {
    expect(readSidebarState(fakeStorage({ [SIDEBAR_KEY]: "collapsed" }))).toBe("collapsed");
  });

  it("returns expanded when the stored value is expanded", () => {
    expect(readSidebarState(fakeStorage({ [SIDEBAR_KEY]: "expanded" }))).toBe("expanded");
  });

  it.each(["COLLAPSED", "1", "garbage", " collapsed"])(
    "returns expanded for the non-exact value %j",
    (value) => {
      expect(readSidebarState(fakeStorage({ [SIDEBAR_KEY]: value }))).toBe("expanded");
    },
  );

  it("returns expanded when getItem throws", () => {
    expect(readSidebarState(throwingStorage())).toBe("expanded");
  });

  it("returns expanded when storage is null", () => {
    expect(readSidebarState(null)).toBe("expanded");
  });
});

describe("writeSidebarState", () => {
  it("round-trips through read", () => {
    const storage = fakeStorage();
    writeSidebarState("collapsed", storage);
    expect(readSidebarState(storage)).toBe("collapsed");
    writeSidebarState("expanded", storage);
    expect(readSidebarState(storage)).toBe("expanded");
  });

  it("does not throw when setItem throws", () => {
    expect(() => writeSidebarState("collapsed", throwingStorage())).not.toThrow();
  });

  it("does not throw when storage is null", () => {
    expect(() => writeSidebarState("collapsed", null)).not.toThrow();
  });
});

describe("SIDEBAR_BOOT_SCRIPT", () => {
  it("names the key and the data attribute", () => {
    expect(SIDEBAR_BOOT_SCRIPT).toContain("aci-sidebar");
    expect(SIDEBAR_BOOT_SCRIPT).toContain("data-sidebar-boot");
  });

  function run(stored: string | null) {
    const attrs: Record<string, string> = {};
    const localStorage = {
      getItem: (k: string) => (k === "aci-sidebar" ? stored : null),
    };
    const document = {
      documentElement: {
        setAttribute: (k: string, v: string) => {
          attrs[k] = v;
        },
      },
    };
    const fn = new Function("localStorage", "document", SIDEBAR_BOOT_SCRIPT);
    expect(() => fn(localStorage, document)).not.toThrow();
    return attrs;
  }

  it("sets the attribute to collapsed only when stored as collapsed", () => {
    expect(run("collapsed")).toEqual({ "data-sidebar-boot": "collapsed" });
  });

  it("sets nothing when stored as expanded or missing", () => {
    expect(run("expanded")).toEqual({});
    expect(run(null)).toEqual({});
  });

  it("does not throw when localStorage access throws", () => {
    const fn = new Function("localStorage", "document", SIDEBAR_BOOT_SCRIPT);
    const throwing = {
      getItem: () => {
        throw new Error("denied");
      },
    };
    expect(() => fn(throwing, { documentElement: { setAttribute: () => {} } })).not.toThrow();
  });
});
