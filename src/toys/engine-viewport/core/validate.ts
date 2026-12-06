// The scene file: JSON in, a checked Scene out, or a list of mistakes, each
// with the path where it is ("nodes[2].params.radius: …"). Strict on what is
// there (unknown fields, wrong types, numbers out of range, unknown kinds,
// duplicate ids, children on a shape), lenient on what is missing (a node
// without params or a material gets its kind's defaults). Writing goes the
// other way: stable, two-space JSON with short arrays kept on one line.

import { animatablePaths } from "./animate";
import { parseExpr, ExprError } from "./expr";
import { kindOf, isKind, defaultParams, DEFAULT_MATERIAL, MATERIAL_PARAMS, OPS, type BlendOp, type ParamSpec, type Params } from "./kinds";
import type { Vec3 } from "./math";
import { DEFAULT_ENVIRONMENT, MAX_NODES, type Environment, type Scene, type SceneNode, type Transform } from "./scene";

export type Problem = { path: string; message: string };
export type Result = { ok: true; scene: Scene } | { ok: false; problems: Problem[] };

const HEX = /^#[0-9a-f]{6}$/i;
const ID = /^[A-Za-z0-9_-]{1,32}$/;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

export const ENV_SPEC: ParamSpec[] = [
  { key: "zenith", label: "Sky zenith", type: "color", default: DEFAULT_ENVIRONMENT.zenith },
  { key: "horizon", label: "Sky horizon", type: "color", default: DEFAULT_ENVIRONMENT.horizon },
  { key: "ground", label: "Ground bounce", type: "color", default: DEFAULT_ENVIRONMENT.ground },
  { key: "sky", label: "Sky light", type: "number", min: 0, max: 4, step: 0.01, default: DEFAULT_ENVIRONMENT.sky },
  { key: "fog", label: "Fog density", type: "number", min: 0, max: 0.5, step: 0.001, default: DEFAULT_ENVIRONMENT.fog },
  { key: "exposure", label: "Exposure", type: "number", min: -6, max: 6, step: 0.05, default: 0, unit: "EV" },
];

class Checker {
  problems: Problem[] = [];
  ids = new Set<string>();
  count = 0;

  fail(path: string, message: string) {
    if (this.problems.length < 50) this.problems.push({ path, message });
  }

  keys(o: Obj, allowed: string[], path: string) {
    for (const k of Object.keys(o)) if (!allowed.includes(k)) this.fail(join(path, k), `unknown field "${k}"`);
  }

  number(v: unknown, path: string, min: number, max: number, fallback: number): number {
    if (typeof v !== "number" || !Number.isFinite(v)) {
      this.fail(path, "expected a number");
      return fallback;
    }
    if (v < min || v > max) this.fail(path, `must be between ${min} and ${max}`);
    return v;
  }

  vec3(v: unknown, path: string, min: number, max: number, fallback: Vec3): Vec3 {
    if (!Array.isArray(v) || v.length !== 3) {
      this.fail(path, "expected three numbers, [x, y, z]");
      return fallback;
    }
    return v.map((x, i) => this.number(x, `${path}[${i}]`, min, max, fallback[i])) as Vec3;
  }

  color(v: unknown, path: string, fallback: string): string {
    if (typeof v !== "string" || !HEX.test(v)) {
      this.fail(path, 'expected a colour like "#ff6a1f"');
      return fallback;
    }
    return v.toLowerCase();
  }

  param(spec: ParamSpec, v: unknown, path: string): Params[string] {
    switch (spec.type) {
      case "number":
        return this.number(v, path, spec.min, spec.max, spec.default);
      case "vec3":
        return this.vec3(v, path, spec.min, spec.max, spec.default);
      case "bool":
        if (typeof v !== "boolean") this.fail(path, "expected true or false");
        return typeof v === "boolean" ? v : spec.default;
      case "color":
        return this.color(v, path, spec.default);
    }
  }

  params(specs: ParamSpec[], v: unknown, path: string, defaults: Params): Params {
    if (v === undefined) return defaults;
    if (!isObj(v)) {
      this.fail(path, "expected an object");
      return defaults;
    }
    this.keys(
      v,
      specs.map((s) => s.key),
      path,
    );
    const out: Params = { ...defaults };
    for (const s of specs) if (v[s.key] !== undefined) out[s.key] = this.param(s, v[s.key], join(path, s.key));
    return out;
  }

  transform(v: unknown, path: string): Transform {
    const t: Transform = { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] };
    if (v === undefined) return t;
    if (!isObj(v)) {
      this.fail(path, "expected an object");
      return t;
    }
    this.keys(v, ["position", "rotation", "scale"], path);
    if (v.position !== undefined) t.position = this.vec3(v.position, join(path, "position"), -1000, 1000, t.position);
    if (v.rotation !== undefined) t.rotation = this.vec3(v.rotation, join(path, "rotation"), -3600, 3600, t.rotation);
    if (v.scale !== undefined) t.scale = this.vec3(v.scale, join(path, "scale"), 0.001, 1000, t.scale);
    return t;
  }

  node(v: unknown, path: string): SceneNode | null {
    if (!isObj(v)) {
      this.fail(path, "expected a node object");
      return null;
    }
    if (++this.count > MAX_NODES) {
      if (this.count === MAX_NODES + 1) this.fail(path, `a scene holds at most ${MAX_NODES} nodes`);
      return null;
    }
    if (!isKind(v.kind)) {
      this.fail(join(path, "kind"), `unknown kind ${JSON.stringify(v.kind)}`);
      return null;
    }
    const kind = kindOf(v.kind);
    const allowed = ["id", "name", "kind", "transform", "params", "hidden", "animate"];
    if (kind.category === "shape" || kind.category === "container") allowed.push("op");
    if (kind.category === "shape") allowed.push("material");
    if (kind.category === "container") allowed.push("children");
    this.keys(v, allowed, path);

    let id = typeof v.id === "string" ? v.id : "";
    if (!ID.test(id)) {
      this.fail(join(path, "id"), "expected an id of letters, digits, _ or - (32 at most)");
      id = `bad${this.count}`;
    } else if (this.ids.has(id)) this.fail(join(path, "id"), `id "${id}" is used twice`);
    this.ids.add(id);

    let name = kind.label;
    if (v.name !== undefined) {
      if (typeof v.name !== "string" || !v.name.trim() || v.name.length > 48)
        this.fail(join(path, "name"), "expected a name of 1 to 48 characters");
      else name = v.name;
    }

    const node: SceneNode = {
      id,
      name,
      kind: kind.kind,
      transform: this.transform(v.transform, join(path, "transform")),
      params: this.params(kind.params, v.params, join(path, "params"), defaultParams(kind.kind)),
    };

    if (kind.category === "shape" || kind.category === "container") {
      node.op = { type: "union", k: 0 };
      if (v.op !== undefined) {
        const p = join(path, "op");
        if (!isObj(v.op)) this.fail(p, "expected { type, k }");
        else {
          this.keys(v.op, ["type", "k"], p);
          if (!OPS.some((o) => o.op === (v.op as Obj).type))
            this.fail(join(p, "type"), 'expected "union", "subtract" or "intersect"');
          else node.op.type = v.op.type as BlendOp;
          if (v.op.k !== undefined) node.op.k = this.number(v.op.k, join(p, "k"), 0, 2, 0);
        }
      }
    }
    if (kind.category === "shape") {
      node.material = this.params(MATERIAL_PARAMS, v.material, join(path, "material"), {
        ...DEFAULT_MATERIAL,
      }) as unknown as SceneNode["material"];
    }
    if (v.hidden !== undefined) {
      if (typeof v.hidden !== "boolean") this.fail(join(path, "hidden"), "expected true or false");
      else if (v.hidden) node.hidden = true;
    }
    if (v.animate !== undefined) {
      const p = join(path, "animate");
      if (!isObj(v.animate)) this.fail(p, 'expected { "path": "expression" }');
      else {
        const paths = animatablePaths(node);
        const anim: Record<string, string> = {};
        for (const [k, src] of Object.entries(v.animate)) {
          if (!paths.includes(k)) {
            this.fail(join(p, k), `cannot animate "${k}"`);
            continue;
          }
          if (typeof src !== "string") {
            this.fail(join(p, k), "expected an expression in t, as a string");
            continue;
          }
          try {
            parseExpr(src);
            anim[k] = src;
          } catch (e) {
            const at = e instanceof ExprError ? ` (at character ${e.at + 1})` : "";
            this.fail(join(p, k), `${(e as Error).message}${at}`);
          }
        }
        if (Object.keys(anim).length) node.animate = anim;
      }
    }
    if (kind.category === "container") {
      node.children = [];
      if (v.children !== undefined) {
        if (!Array.isArray(v.children)) this.fail(join(path, "children"), "expected a list of nodes");
        else
          v.children.forEach((c, i) => {
            const child = this.node(c, `${join(path, "children")}[${i}]`);
            if (child) node.children!.push(child);
          });
      }
    }
    return node;
  }
}

function join(path: string, key: string) {
  return path ? `${path}.${key}` : key;
}

/** Checks a parsed value as a scene. */
export function validateScene(v: unknown): Result {
  const c = new Checker();
  if (!isObj(v)) return { ok: false, problems: [{ path: "", message: "expected a scene object" }] };
  c.keys(v, ["version", "name", "environment", "nodes"], "");
  if (v.version !== 1) c.fail("version", "expected 1");
  let name = "Untitled";
  if (typeof v.name !== "string" || !v.name.trim() || v.name.length > 48) c.fail("name", "expected a name of 1 to 48 characters");
  else name = v.name;
  const environment = c.params(ENV_SPEC, v.environment, "environment", {
    ...DEFAULT_ENVIRONMENT,
  }) as unknown as Environment;
  const nodes: SceneNode[] = [];
  if (!Array.isArray(v.nodes)) c.fail("nodes", "expected a list of nodes");
  else
    v.nodes.forEach((n, i) => {
      const node = c.node(n, `nodes[${i}]`);
      if (node) nodes.push(node);
    });
  if (c.problems.length) return { ok: false, problems: c.problems };
  return { ok: true, scene: { version: 1, name, environment, nodes } };
}

/** Parses JSON text and checks it; a syntax error is reported with its line. */
export function parseScene(text: string): Result {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch (e) {
    const msg = (e as Error).message;
    const m = /position (\d+)/.exec(msg);
    const line = m ? text.slice(0, Number(m[1])).split("\n").length : null;
    return { ok: false, problems: [{ path: line ? `line ${line}` : "", message: `not valid JSON: ${msg}` }] };
  }
  return validateScene(v);
}

/** The scene as a readable file: two-space JSON, vectors on one line, numbers rounded. */
export function serialize(scene: Scene): string {
  const text = JSON.stringify(
    scene,
    (_k, v) => (typeof v === "number" ? Math.round(v * 1e4) / 1e4 : v),
    2,
  );
  return text.replace(/\[\s+([^[\]{}]*?)\s+\]/g, (_m, inner: string) => `[${inner.split(/,\s+/).join(", ")}]`);
}
