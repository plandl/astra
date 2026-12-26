import variant from "@jitl/quickjs-singlefile-cjs-release-sync";
import { newQuickJSWASMModuleFromVariant } from "quickjs-emscripten-core";

const engine = newQuickJSWASMModuleFromVariant(variant.default ?? variant);
const prelude = `
"use strict";
const ops=[];
function add(...args){if(ops.length>=6000)throw Error("6000 drawing calls exceeded");ops.push(args)}
let seed=13;
function rand(){ seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296 }
function base(...args){add("base",...args)}
function rect(...args){add("rect",...args)}
function dot(...args){add("dot",...args)}
function line(...args){add("line",...args)}
(function(){
`;
export function validate(ops) {
  if (!Array.isArray(ops) || !ops.length || ops.length > 6000)
    throw Error("Expected 1..6000 drawing commands");
  for (const [i, op] of ops.entries()) {
    const bad = () => {
      throw Error(
        "Invalid command " + (i + 1) + ": " + JSON.stringify(op).slice(0, 140),
      );
    };
    if (!Array.isArray(op)) bad();
    const [name, ...args] = op;
    const color = i === 0 ? args.shift() : args.pop();
    if (
      typeof color !== "string" ||
      !(i === 0 ? /^#[a-f0-9]{6}$/i : /^#[a-f0-9]{6}([a-f0-9]{2})?$/i).test(
        color,
      )
    )
      bad();
    if (!args.every((x) => Number.isFinite(x) && x >= -1024 && x <= 1536))
      bad();
    if (i === 0) {
      if (
        name !== "base" ||
        args.length !== 2 ||
        args[0] < 0.25 ||
        args[0] > 5 ||
        args[1] < 0 ||
        args[1] > 1
      )
        bad();
    } else if (
      !(
        (name === "rect" && args.length === 4 && args[2] > 0 && args[3] > 0) ||
        (name === "dot" && args.length === 3 && args[2] > 0) ||
        (name === "line" && args.length === 5 && args[4] > 0)
      )
    )
      bad();
  }
  return ops;
}
export async function evaluate(source) {
  if (typeof source !== "string" || source.length > 16000)
    throw Error("Source exceeds 16000 characters");
  const vm = (await engine).newContext();
  try {
    vm.runtime.setMemoryLimit(12 * 1024 * 1024);
    vm.runtime.setMaxStackSize(256 * 1024);
    const deadline = Date.now() + 400;
    vm.runtime.setInterruptHandler(() => Date.now() > deadline);
    const result = vm.evalCode(
      prelude + source + "\n})(); JSON.stringify(ops)",
      "skin.js",
    );
    if (result.error) {
      const error = result.error.consume((h) => vm.dump(h));
      throw Error(String(error?.message ?? error).slice(0, 300));
    }
    const json = result.value.consume((h) => vm.getString(h));
    if (json.length > 900000) throw Error("Texture data too large");
    return validate(JSON.parse(json));
  } finally {
    vm.dispose();
  }
}
