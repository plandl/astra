import { evaluate } from "./sandbox.js";
onmessage = async ({ data }) => {
  try {
    postMessage({ ops: await evaluate(data) });
  } catch (e) {
    postMessage({ error: e.message });
  }
};
