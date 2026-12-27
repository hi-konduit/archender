// Light or dark. It follows the computer until you press the button, and remembers what you picked in this browser.
(() => {
  const root = document.documentElement, system = matchMedia("(prefers-color-scheme: dark)");
  let picked = "";
  try { picked = localStorage.getItem("theme") || ""; } catch { /* no storage: it just follows the computer */ }
  const paint = () => {
    const dark = picked ? picked === "dark" : system.matches, button = document.getElementById("theme");
    root.dataset.theme = dark ? "dark" : "light";
    if (button) button.setAttribute("aria-label", dark ? "Use light colors" : "Use dark colors");
  };
  paint(); // before the page is drawn, so it never flashes
  system.addEventListener("change", paint);
  addEventListener("DOMContentLoaded", () => {
    paint();
    document.getElementById("theme").onclick = () => {
      picked = root.dataset.theme === "dark" ? "light" : "dark";
      try { localStorage.setItem("theme", picked); } catch { /* it lasts until the page is closed */ }
      paint();
    };
  });
})();
