// Apply the saved theme before the first paint, so a dark-mode Admin Center
// doesn't flash white while the app starts. Mirrors PrefsProvider in
// src/lib/session.tsx (localStorage "od.theme": "light" | "dark" | "system").
(function () {
  try {
    var t = JSON.parse(localStorage.getItem("od.theme") || '"system"');
    var dark = t === "dark" || (t !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
    document.documentElement.style.colorScheme = dark ? "dark" : "light";
  } catch (e) { /* storage blocked: the app applies the theme once it starts */ }
})();
