import { pipeline, env } from "@huggingface/transformers";
import { homedir } from "node:os";
import { join } from "node:path";

env.cacheDir = join(homedir(), ".cache", "plandl-skin-lab");
env.allowLocalModels = false;
let model;
export function loadSpeech() {
  return (model ??= pipeline(
    "automatic-speech-recognition",
    "Xenova/whisper-tiny.en",
    { dtype: "q8", device: "cpu" },
  ).catch((e) => {
    model = undefined;
    throw e;
  }));
}
export async function transcribe(audio) {
  const recognizer = await loadSpeech();
  const { text } = await recognizer(audio);
  return text.trim();
}
