// Let the browser paint the status and button press before synchronous
// geometry, shaders or a new drawing can occupy the main thread.
export function afterPaint() {
  return new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve)),
  );
}

// Scene preparation, user actions and the route worker can overlap. Only
// the operation that owns a message may remove it.
export function activityIndicator(status) {
  const pending = new Map();
  return function begin(message) {
    const token = {};
    pending.set(token, message);
    status.textContent = message;
    status.hidden = false;
    return () => {
      if (!pending.delete(token)) return;
      status.hidden = !pending.size;
      status.textContent = [...pending.values()].at(-1) ?? "";
    };
  };
}
