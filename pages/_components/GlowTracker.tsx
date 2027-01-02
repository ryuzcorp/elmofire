const installed = { done: false };

/**
 * Attaches a single lightweight pointermove listener (fine pointers only)
 * that updates `--mx` / `--my` relative to every `[data-ef-glow]` box so
 * the 1px cyan border glow tracks cursor proximity across neighboring cards.
 */
export function GlowTracker() {
  if (typeof window !== "undefined" && typeof document !== "undefined" && !installed.done) {
    installed.done = true;
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (finePointer) {
      let rafId = 0;
      let lastX = -9999;
      let lastY = -9999;

      const flush = () => {
        rafId = 0;
        const nodes = document.querySelectorAll<HTMLElement>("[data-ef-glow]");
        for (let i = 0; i < nodes.length; i++) {
          const el = nodes[i];
          const rect = el.getBoundingClientRect();
          const dx = Math.max(rect.left - lastX, 0, lastX - rect.right);
          const dy = Math.max(rect.top - lastY, 0, lastY - rect.bottom);
          const dist = Math.hypot(dx, dy);
          if (dist < 260) {
            el.style.setProperty("--mx", `${(lastX - rect.left).toFixed(1)}px`);
            el.style.setProperty("--my", `${(lastY - rect.top).toFixed(1)}px`);
            el.style.setProperty("--glow-op", `${Math.max(0, 1 - dist / 260).toFixed(3)}`);
          } else if (el.style.getPropertyValue("--glow-op") !== "0") {
            el.style.setProperty("--glow-op", "0");
          }
        }
      };

      const onMove = (e: PointerEvent) => {
        lastX = e.clientX;
        lastY = e.clientY;
        if (!rafId) rafId = window.requestAnimationFrame(flush);
      };

      const onLeave = () => {
        const nodes = document.querySelectorAll<HTMLElement>("[data-ef-glow]");
        for (let i = 0; i < nodes.length; i++) {
          nodes[i].style.setProperty("--glow-op", "0");
        }
      };

      document.addEventListener("pointermove", onMove, { passive: true });
      document.addEventListener("pointerleave", onLeave, { passive: true });
    }
  }

  return null;
}
