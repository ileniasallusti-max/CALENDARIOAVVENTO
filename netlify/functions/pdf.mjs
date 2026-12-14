import { isUnlocked, isAdmin, isMember, json, getDay, store, validDay } from "../lib/shared.mjs";

// Apre o scarica un file intero (PDF o audio) con un indirizzo vero, non creato "al volo" nel browser.
// Serve per i browser interni delle app (Gmail, Instagram…), che non aprono i file creati nella pagina.
//   /api/pdf?day=11&f=<uploadId>&p=<password>        → apre il file
//   /api/pdf?day=11&f=<uploadId>&p=<password>&dl=1   → lo scarica
// La password arriva nell'indirizzo perché un link semplice non può mandare intestazioni.
export default async (req) => {
  const url = new URL(req.url);
  const day = validDay(url.searchParams.get("day"));
  const f = (url.searchParams.get("f") || "").replace(/[^a-z0-9]/gi, "");
  if (!day || !f) return json({ error: "Richiesta non valida" }, 400);

  const h = new Headers();
  const p = url.searchParams.get("p"), k = url.searchParams.get("k");
  if (p) h.set("x-pass", p);
  if (k) h.set("x-admin-key", k);
  const auth = { headers: h };
  if (!isMember(auth)) return page("Per aprire il file entra prima nel calendario con la tua password.", 401);
  if (!isUnlocked(day) && !isAdmin(auth)) return page("Questa sorpresa non è ancora aperta.", 403);

  const data = await getDay(day);
  const item = data && (data.items || []).find((i) => i.file && i.file.uploadId === f);
  if (!item) return page("File non trovato.", 404);

  const s = store();
  const parts = item.file.parts;
  let i = 0;
  const body = new ReadableStream({
    async pull(controller) {
      if (i >= parts) return controller.close();
      const buf = await s.get(`files/${day}/${f}/${i}`, { type: "arrayBuffer" });
      i++;
      if (!buf) return controller.error(new Error("pezzo mancante"));
      controller.enqueue(new Uint8Array(buf));
    },
  });

  const name = item.file.name || (item.type === "pdf" ? "GUA.pdf" : "GUA-audio");
  const ascii = name.normalize("NFD").replace(/[^\x20-\x7E]/g, "").replace(/["\\]/g, "") || "GUA.pdf";
  const disp = url.searchParams.get("dl") ? "attachment" : "inline";
  const headers = {
    "content-type": item.file.mime || "application/pdf",
    "content-disposition": `${disp}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    "cache-control": "private, max-age=3600",
  };
  if (item.file.size) headers["content-length"] = String(item.file.size);
  return new Response(body, { headers });
};

function page(msg, status) {
  const html = `<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Calendario dell'Avvento GUA</title></head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;background:#D46A8E;color:#fff;text-align:center;padding:24px">
<div><p style="font-size:18px;max-width:320px;line-height:1.5">${msg}</p><a href="/" style="display:inline-block;margin-top:12px;padding:14px 24px;border-radius:999px;background:#fff;color:#C2456F;font-weight:600;text-decoration:none">Torna al calendario</a></div></body></html>`;
  return new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8" } });
}

export const config = { path: "/api/pdf" };
