// Serialized as a standalone same-origin script. Keep dependencies inside.
export function toolbar(mode) {
  const sk = location.pathname.startsWith("/sk");
  const labels = sk
    ? ["Admin", "Profesionál", "Zákazník", "Klient galérie", "Hosť", "Môj účet"]
    : [
        "Admin",
        "Professional",
        "Customer",
        "Gallery client",
        "Guest",
        "My account",
      ];
  const roles = [
    "admin",
    "photographer",
    "customer",
    "client",
    "guest",
    "self",
  ];
  const host = document.createElement("aside");
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `
 <style>
 :host{position:fixed;left:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:2147483646;font:14px/1.4 Arial,sans-serif;color:#14213a}
 summary,form{box-shadow:0 3px 20px #0003;border-radius:16px}
 summary{list-style:none;background:#14213a;color:white;padding:9px 14px;cursor:pointer;font-weight:bold}
 summary::before{content:"";display:inline-block;width:8px;height:8px;border-radius:50%;background:#79edcc;margin-right:8px}
 form{position:absolute;bottom:46px;left:0;width:220px;max-height:70dvh;overflow:auto;padding:8px;background:white}
 button{display:block;width:100%;border:0;background:white;color:inherit;font:inherit;text-align:left;padding:10px;border-radius:10px;cursor:pointer}
 button:hover,button[aria-current=true]{background:#edf3ff;color:#1846c7}
 label{display:block;padding:10px;border-top:1px solid #ddd}
 </style>
 <details><summary>DEV · ${labels[roles.indexOf(mode)]} ▴</summary>
 <form action="/_pixea/testing" method="post">
 <input type="hidden" name="lang" value="${sk ? "sk" : "en"}">
 ${roles.map((role, i) => `<button name="role" value="${role}" aria-current="${role === mode}">${labels[i]} ${role === mode ? "✓" : ""}</button>`).join("")}
 <a style="display:block;padding:10px;color:#1846c7" href="/${sk ? "sk" : "en"}/design/order">${sk ? "Ukážka objednávky" : "Sample checkout"}</a>
 <label><input type="checkbox" name="fresh" value="yes"> ${sk ? "Nové testovacie dáta" : "Start with fresh test data"}</label>
 </form></details>`;
  const menu = root.querySelector("details");
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") menu.open = false;
  });
  document.addEventListener("pointerdown", (event) => {
    if (event.target !== host) menu.open = false;
  });
  const channel = new BroadcastChannel("pixea-test");
  channel.onmessage = () => location.reload();
  root.querySelector("form").onsubmit = () =>
    sessionStorage.setItem("pixea-switched", "1");
  if (sessionStorage.getItem("pixea-switched")) {
    sessionStorage.removeItem("pixea-switched");
    channel.postMessage("refresh");
  }
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) location.reload();
  });
  document.body.append(host);
}
