// A short burst of confetti in the brand's colours, for moments worth
// celebrating (a new passport stamp, the "where should I go?" spinner
// landing). Plain DOM and CSS (see .confetti-piece in globals.css) — no
// animation library is installed.

const COLORS = ["#C79A45", "#E4C892", "#0B5D48", "#3FA37C", "#F1EDE1", "#E07A5F"];

export function burstConfetti(origin?: { x: number; y: number }, pieces = 70) {
  if (typeof window === "undefined") return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const x = origin?.x ?? window.innerWidth / 2;
  const y = origin?.y ?? window.innerHeight / 3;

  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:100;overflow:hidden";
  for (let i = 0; i < pieces; i++) {
    const piece = document.createElement("span");
    const angle = Math.random() * Math.PI * 2;
    const distance = 120 + Math.random() * 260;
    piece.className = "confetti-piece";
    piece.style.left = `${x}px`;
    piece.style.top = `${y}px`;
    piece.style.background = COLORS[i % COLORS.length];
    piece.style.setProperty("--dx", `${Math.cos(angle) * distance}px`);
    piece.style.setProperty("--dy", `${Math.sin(angle) * distance - 120}px`);
    piece.style.setProperty("--spin", `${(Math.random() - 0.5) * 1080}deg`);
    piece.style.animationDelay = `${Math.random() * 120}ms`;
    if (i % 3 === 0) piece.style.borderRadius = "50%";
    layer.appendChild(piece);
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 1900);
}
