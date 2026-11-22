// Ölçüm kaydı (2026-11-22): cevabın süresi ve cevaptan önce düşen yuvalar oturum kaydına ve günlük istatistiğe yazılır.
// Ağ sahte: ücretsiz anahtar 429 (kota), paralı anahtar cevap verir.
import { test } from "node:test";
import assert from "node:assert/strict";
import { istegiIsle } from "../worker/src/index.js";
import { bellekDeposu, sayacIslem } from "../worker/src/sayac.js";

const BILGI = "## Kimim\n" + "Örnek bilgi satırı. ".repeat(150);
function sahteAg(hepsiDusuk = false) {
  const gercek = globalThis.fetch;
  globalThis.fetch = async (url, s = {}) => {
    const anahtar = String(s.headers?.Authorization || "");
    if (hepsiDusuk || anahtar.includes("ucretsiz")) return new Response("kota: gizli ayrıntı", { status: 429 });
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"tur":"A","cevap":"Örnek cevap."}' } }],
      usage: { prompt_tokens: 100, completion_tokens: 10, total_tokens: 110 } }));
  };
  return () => { globalThis.fetch = gercek; };
}
const ortam = () => ({ GEMINI_API_KEY: "ucretsiz", GEMINI_UCRETLI_API_KEY: "parali", GEMINI_UCRETLI_MODELLER: "gemini-3.5-flash-lite",
  BILGI_METNI: BILGI, ILETISIM_EPOSTA: "a@ornek.test", __depo: bellekDeposu() });
const sor = (env, ip) => istegiIsle(new Request("http://x/api/sohbet", { method: "POST",
  headers: { "Content-Type": "application/json", "CF-Connecting-IP": ip },
  body: JSON.stringify({ mesajlar: [{ rol: "user", icerik: "Kendini tanıtır mısın?" }] }) }), env, null);

test("ücretsiz yuva düşüp paralı cevap verince neden ve süre kayda ve istatistiğe yazılır", async () => {
  const geri = sahteAg();
  try {
    const env = ortam();
    const y = await sor(env, "203.0.113.20");
    assert.equal(y.status, 200);
    const govde = await y.json();
    assert.equal(govde.sure, undefined); // ziyaretçiye giden cevap değişmez
    assert.equal(govde.dusen, undefined);
    const m = (await sayacIslem(env.__depo, env, { islem: "oturumlar" })).oturumlar[0].mesajlar[0];
    assert.equal(m.model, "gemini-ucretli:gemini-3.5-flash-lite");
    assert.deepEqual(m.dusen, ["gemini:gemini-3.5-flash-lite: HTTP 429"]);
    assert.ok(Number.isInteger(m.sure) && m.sure >= 0 && m.sure < 120_000);
    assert.doesNotMatch(JSON.stringify(m), /gizli ayrıntı/); // sağlayıcının ham gövdesi kayda girmez
    const gun = (await sayacIslem(env.__depo, env, { islem: "istatistik" })).gunler[0];
    assert.deepEqual(gun.dusus, { "gemini:gemini-3.5-flash-lite: HTTP 429": 1 });
    assert.equal(Object.values(gun.sureSn).reduce((t, n) => t + n, 0), 1);
  } finally { geri(); }
});

test("cevapsız kalan soruda da düşen yuvalar ve süre yazılır; düşmeyen cevapta 'dusen' alanı yok", async () => {
  let geri = sahteAg(true);
  const env = ortam();
  try {
    assert.equal((await sor(env, "203.0.113.21")).status, 503);
    const m = (await sayacIslem(env.__depo, env, { islem: "oturumlar" })).oturumlar[0].mesajlar[0];
    assert.equal(m.cevap, null);
    assert.deepEqual(m.dusen, ["gemini:gemini-3.5-flash-lite: HTTP 429", "gemini-ucretli:gemini-3.5-flash-lite: HTTP 429"]);
    assert.ok(Number.isInteger(m.sure));
  } finally { geri(); }
  geri = sahteAg();
  try {
    const temiz = { ...ortam(), GEMINI_API_KEY: "tamam" };
    assert.equal((await sor(temiz, "203.0.113.22")).status, 200);
    const m = (await sayacIslem(temiz.__depo, temiz, { islem: "oturumlar" })).oturumlar[0].mesajlar[0];
    assert.equal("dusen" in m, false);
    assert.ok(Number.isInteger(m.sure));
    assert.equal((await sayacIslem(temiz.__depo, temiz, { islem: "istatistik" })).gunler[0].dusus, undefined);
  } finally { geri(); }
});
