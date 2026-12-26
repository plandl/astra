export function interpret(text, selected) {
  const s = text
    .toLowerCase()
    .trim()
    .replace(/[.!?]+$/, "");
  const views = {
    outside: "outside",
    "go outside": "outside",
    "show me outside": "outside",
    walk: "walk",
    "walk inside": "walk",
    "go inside": "walk",
    "show me inside": "walk",
    "stop walking": "outside",
    "top view": "top",
    "show the floor plan": "plan",
    "floor plan": "plan",
    undo: "undo",
    redo: "redo",
    "reset view": "home",
    sunset: "sunset",
    night: "night",
    noon: "noon",
    "turn off the sun": "resetSun",
  };
  if (Object.hasOwn(views, s)) return { action: views[s] };
  const names = {
    Interior: /\b(interior|inside|inner) walls?\b/,
    Roof: /\broof(ing)?\b/,
    Frames: /\b(window(s)?|frames?)\b/,
    Floor: /\b(floors?|flooring)\b/,
    Doors: /\bdoors?\b/,
    Tile: /\b(bathroom tiles?|tile floor)\b/,
    Fabric: /\b(sofa|fabric|linen|upholstery)\b/,
    Timber: /\b(timber|woodwork)\b/,
    Walls: /\b(walls?|facade|siding|exterior)\b/,
  };
  return {
    surface: Object.keys(names).find((k) => names[k].test(s)) ?? selected,
  };
}

// One utterance per tap, sent only to the local server as mono 16 kHz PCM.
export function voice(button, status, submit, report) {
  let recorder,
    timer,
    working = false;
  button.onclick = async () => {
    if (working) return;
    if (recorder?.state === "recording") {
      recorder.stop();
      return;
    }
    let stream;
    working = true;
    try {
      status("Waiting for microphone…");
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks = [];
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = async () => {
        working = true;
        clearTimeout(timer);
        stream.getTracks().forEach((t) => t.stop());
        button.setAttribute("aria-pressed", "false");
        status("Transcribing locally…");
        try {
          const context = new OfflineAudioContext(1, 1, 16000);
          const audio = await context.decodeAudioData(
            await new Blob(chunks).arrayBuffer(),
          );
          const pcm = audio.getChannelData(0);
          if (pcm.length < 5000 || !pcm.some((v) => Math.abs(v) > 0.015))
            throw Error("No speech detected. Tap to try again.");
          const response = await fetch("/speech", {
            method: "POST",
            headers: { "Content-Type": "application/octet-stream" },
            body: pcm,
          });
          const text = await response.text();
          if (!response.ok || !text) throw Error(text || "No speech detected.");
          submit(text);
        } catch (e) {
          report(e.message);
        } finally {
          working = false;
        }
      };
      recorder.start();
      button.setAttribute("aria-pressed", "true");
      status("Listening · tap to finish");
      timer = setTimeout(() => {
        if (recorder.state === "recording") recorder.stop();
      }, 15000);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      report("Microphone unavailable. Allow microphone access or type below.");
    } finally {
      working = false;
    }
  };
}
