// Bilgi dosyasının ısınması (2026-11-22): sayfa açılışı (GET /api/iletisim) bilgiyi arka planda alır, ilk soru GitHub'ı
// beklemez; aynı anda gelen sorular tek okumayı paylaşır. Ağ sahte.
import { test } from "node:test";
import assert from "node:assert/strict";
import { istegiIsle } from "../worker/src/index.js";
import { cevapla } from "../worker/src/ikiz.js";
import { bellekDeposu } from "../worker/src/sayac.js";

const BILGI = "## Kimim\n" + "Örnek bilgi satırı. ".repeat(150);
const bekle = (ms) => new Promise((c) => setTimeout(c, ms));
function sahteAg({ githubDusuk = false } = {}) {
  const gercek = globalThis.fetch;
  const sayim = { github: 0, model: 0 };
  globalThis.fetch = async (url) => {
    if (String(url).includes("api.github.com")) {
      sayim.github++;
      await bekle(20);
      return githubDusuk ? new Response("yok", { status: 500 }) : new Response(BILGI);
    }
    sayim.model++;
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"tur":"A","cevap":"Örnek cevap."}' } }] }));
  };
  return { sayim, geriAl: () => { globalThis.fetch = gercek; } };
}
const ortam = (ek = {}) => ({ GITHUB_TOKEN: "t", BILGI_DEPO: "ornek/depo", GEMINI_API_KEY: "k", ILETISIM_EPOSTA: "a@ornek.test",
  GELISTIRME: "1", __depo: bellekDeposu(), ...ek });
const ac = (env, ctx) => istegiIsle(new Request("http://x/api/iletisim", { headers: { "CF-Connecting-IP": "203.0.113.9" } }), env, ctx);
const sor = (env, ctx) => istegiIsle(new Request("http://x/api/sohbet", { method: "POST",
  headers: { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.9" },
  body: JSON.stringify({ mesajlar: [{ rol: "user", icerik: "Kendini tanıtır mısın?" }] }) }), env, ctx);

// Sıra önemli: modülün bilgi önbelleği süreç boyunca yaşar, bu yüzden soğuk durumlar önce sınanır.
test("GitHub düşükken ısınma adres cevabını bozmaz, hata yutulur", async () => {
  const ag = sahteAg({ githubDusuk: true });
  try {
    const isler = [];
    const y = await ac(ortam(), { waitUntil: (p) => isler.push(p) });
    assert.equal(y.status, 200);
    assert.equal((await y.json()).eposta, "a@ornek.test");
    await Promise.all(isler); // reddedilen söz yok
    assert.equal(ag.sayim.github, 1);
  } finally { ag.geriAl(); }
});

test("soğuk örnekte aynı anda gelen 5 soru tek GitHub okumasını paylaşır", async () => {
  const ag = sahteAg();
  try {
    const env = ortam();
    const s = await Promise.all(Array.from({ length: 5 }, () => cevapla([{ role: "user", content: "Kendini tanıtır mısın?" }], env)));
    assert.deepEqual(s.map((x) => x.durum), [200, 200, 200, 200, 200]);
    assert.equal(ag.sayim.github, 1);
  } finally { ag.geriAl(); }
});

test("ısınmış örnekte ilk soru GitHub'a gitmez; yerel bilgiyle (BILGI_METNI) ısınma hiç çalışmaz", async () => {
  const ag = sahteAg();
  try {
    const isler = [];
    const ctx = { waitUntil: (p) => isler.push(p) };
    const env = ortam();
    await ac(env, ctx);
    await Promise.all(isler);
    const onceki = ag.sayim.github; // önbellek önceki testten tazeyse 0, değilse 1
    assert.ok(onceki <= 1);
    assert.equal((await sor(env, ctx)).status, 200);
    assert.equal(ag.sayim.github, onceki, "ilk soru GitHub okuması yapmamalı");
    await ac(ortam({ BILGI_METNI: BILGI }), ctx);
    assert.equal(ag.sayim.github, onceki);
  } finally { ag.geriAl(); }
});
