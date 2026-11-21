// Davet kodu sınırları (Bora'nın kararları 2026-11-21): tek kod günde en çok 60 soru (DAVET_KOD_GUNLUK; ortak davet
// havuzu DAVET_GUNLUK yine yerinde), sunucunun doğruladığı geçerli kodla gelen IP (/64) günde 150 (IP_GUNLUK_DAVET),
// kodsuz ya da tanınmayan kodla 60 (IP_GUNLUK). Sayfaya giden hak IP'den bağımsız (hak.test.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { sayacIslem, bellekDeposu, sinirlar } from "../worker/src/sayac.js";
import { istegiIsle } from "../worker/src/index.js";

const izinci = (depo, env = {}) => (ek) => sayacIslem(depo, env, { islem: "izin", ...ek });

test("sınırlar: yeni değişkenler okunur, varsayılanlar 60 ve 150", () => {
  assert.equal(sinirlar({}).davetKodGunluk, 60);
  assert.equal(sinirlar({}).ipGunlukDavet, 150);
  assert.equal(sinirlar({}).ipGunluk, 60);
  const s = sinirlar({ DAVET_KOD_GUNLUK: "7", IP_GUNLUK_DAVET: "9" });
  assert.deepEqual([s.davetKodGunluk, s.ipGunlukDavet], [7, 9]);
});

test("sayaç: tek kod 60. sorudan sonra reddedilir ('genel'), başka kod açık kalır; ortak davet havuzu da sayar", async () => {
  const depo = bellekDeposu();
  const izin = izinci(depo, { DAVET_GUNLUK: "100" });
  // Farklı IP ve oturumlardan: yalnız kod sayacı dolsun.
  for (let i = 0; i < 60; i++) {
    const r = await izin({ ip: `ip${i}`, oturum: `o${i}`, davet: true, davetKodu: "k7m2a" });
    assert.equal(r.tamam, true, `${i + 1}. soru`);
  }
  const dolu = await izin({ ip: "yeni", oturum: "yeni", davet: true, davetKodu: "k7m2a" });
  assert.deepEqual([dolu.tamam, dolu.kod, dolu.kalan], [false, "genel", 0]);
  // Reddedilen soru hiçbir sayaçtan düşmez; istatistikte "kod" sınırı olarak görünür.
  assert.equal(await depo.get("ip:yeni"), undefined);
  assert.equal(await depo.get("dk:k7m2a"), 60);
  const gun = new Date().toISOString().slice(0, 10);
  assert.equal((await depo.get(`ist:${gun}`)).durdu.kod, 1);
  // Başka şirketin kodu etkilenmez.
  assert.equal((await izin({ ip: "x", oturum: "x", davet: true, davetKodu: "q9x4r" })).tamam, true);
  // Ortak davet havuzu (100) yerinde: iki kodun toplamı onu aşamaz.
  for (let i = 0; i < 39; i++) assert.equal((await izin({ ip: `y${i}`, oturum: `y${i}`, davet: true, davetKodu: "q9x4r" })).tamam, true);
  const havuz = await izin({ ip: "z", oturum: "z", davet: true, davetKodu: "q9x4r" });
  assert.deepEqual([havuz.tamam, havuz.kod], [false, "genel"]);
  // Eski tek kod (kayıtta kod yok) kendi kovasında sayılır.
  const eski = bellekDeposu();
  const eskiIzin = izinci(eski, { DAVET_KOD_GUNLUK: "2" });
  assert.equal((await eskiIzin({ ip: "a", oturum: "a", davet: true, davetKodu: "" })).tamam, true);
  assert.equal((await eskiIzin({ ip: "b", oturum: "b", davet: true })).tamam, true);
  assert.equal((await eskiIzin({ ip: "c", oturum: "c", davet: true, davetKodu: "" })).kod, "genel");
  assert.equal((await eskiIzin({ ip: "d", oturum: "d", davet: true, davetKodu: "k7m2a" })).tamam, true);
});

test("sayaç: geçerli kodla aynı IP 61-150 arası geçer, 151 'gunluk'; kodsuz 61 'gunluk'; karışık trafik", async () => {
  const depo = bellekDeposu();
  const izin = izinci(depo, {});
  const kodlar = ["k1aaa", "k2bbb", "k3ccc"]; // tek kod 60'ta durur: IP sınırına üç kodla varılır
  for (let i = 0; i < 150; i++) {
    const r = await izin({ ip: "ofis", oturum: `o${i}`, davet: true, davetKodu: kodlar[Math.floor(i / 60)] });
    assert.equal(r.tamam, true, `${i + 1}. soru`);
  }
  const dolu = await izin({ ip: "ofis", oturum: "son", davet: true, davetKodu: "k3ccc" });
  assert.deepEqual([dolu.tamam, dolu.kod], [false, "gunluk"]);
  // Aynı IP'den kodsuz gelen 60'ı çoktan aştı: hemen 'gunluk'.
  assert.equal((await izin({ ip: "ofis", oturum: "kodsuz" })).kod, "gunluk");

  const ev = bellekDeposu();
  const evIzin = izinci(ev, {});
  for (let i = 0; i < 60; i++) assert.equal((await evIzin({ ip: "ev", oturum: `o${i}` })).tamam, true);
  const kodsuz = await evIzin({ ip: "ev", oturum: "son" });
  assert.deepEqual([kodsuz.tamam, kodsuz.kod], [false, "gunluk"]);
  // Aynı IP geçerli kodla devam edebilir (sayacı ortak, sınırı 150).
  assert.equal((await evIzin({ ip: "ev", oturum: "kodlu", davet: true, davetKodu: "k7m2a" })).tamam, true);
});

test("sayaç: sınav kod sayacını ve IP sayacını yemez", async () => {
  const depo = bellekDeposu();
  const r = await sayacIslem(depo, { DAVET_KOD_GUNLUK: "0" }, { islem: "izin", ip: "a", sinav: true, davet: true, davetKodu: "k7m2a" });
  assert.equal(r.tamam, true);
  assert.equal(await depo.get("dk:k7m2a"), undefined);
});

// --- Kapı: kodun geçerliliğini sunucu denetler (davetCoz, gizli DAVET_KODLARI / DAVET_ANAHTARI) ------------------
const IP = "2001:db8:1:2:aaaa::1"; // IPv6: sınır /64 önekine
const istek = (govde) => new Request("http://x/api/sohbet", {
  method: "POST",
  headers: { "Content-Type": "application/json", "CF-Connecting-IP": IP },
  body: JSON.stringify({ mesajlar: [{ rol: "user", icerik: "İngilizce seviyen?" }], dogrulama: "jeton", ...govde }),
});
const ortam = (ek = {}) => ({ BILGI_METNI: "İngilizcem B2.", GEMINI_API_KEY: "m", IZINLI_KOKENLER: "https://bora-eem.github.io",
  ILETISIM_EPOSTA: "ornek@okul.edu.tr", __depo: bellekDeposu(), HIZ_SINIRI: { limit: async () => ({ success: true }) },
  TURNSTILE_SECRET: "t", IMZA_SIRRI: "s", TURNSTILE_ZORUNLU: "1", OTURUM_SORU: "20", IP_GUNLUK: "60", IP_GUNLUK_DAVET: "150",
  DAVET_KOD_GUNLUK: "60", DAVET_ANAHTARI: "eski-davet-ornek", DAVET_KODLARI: "k7m2a,q9x4r", ...ek });
function sahteAg() {
  const gercek = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes("turnstile")) return new Response(JSON.stringify({ success: true, hostname: "bora-eem.github.io" }));
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"tur":"A","cevap":"İngilizcem B2."}' } }] }));
  };
  return () => { globalThis.fetch = gercek; };
}
// Bu IP bugün 60 soru sormuş olsun (ilk istek günü açar, sonra sayaç 60'a çekilir).
async function altmisSoruSorulmus(env) {
  assert.equal((await istegiIsle(istek({}), env)).status, 200);
  await env.__depo.put("ip:2001:db8:1:2::/64", 60);
}

test("kapı: 61. soru yalnız geçerli kodla geçer; uydurma, listeden düşmüş ve kodsuz 'gunluk' alır; hak IP'den bağımsız", async () => {
  const geri = sahteAg();
  try {
    for (const [ad, davet, beklenen] of [
      ["kodsuz", undefined, 429], ["uydurma", "zzzzz", 429], ["biçimsiz", "<script>", 429],
      ["listeden düşmüş", "a1b2c", 429], ["geçerli şirket kodu", "K7M2A", 200], ["eski tek kod", "eski-davet-ornek", 200],
    ]) {
      const env = ortam();
      await altmisSoruSorulmus(env);
      const y = await istegiIsle(istek({ davet }), env);
      assert.equal(y.status, beklenen, ad);
      const v = await y.json();
      if (beklenen === 429) {
        assert.equal(v.kod, "gunluk", ad);
        assert.equal(v.hata, "Bugünlük soru sınırına geldiniz. Devamı için bana e-postayla yazabilirsiniz.");
      } else {
        // IP 61. sorusunda; sayfa yalnız yeni oturumun kalanını görür (20 - 1).
        assert.deepEqual(v.hak, { kalan: 19, toplam: 20 }, ad);
      }
    }
  } finally { geri(); }
});

test("kapı: geçerli kodla IP 150'de durur; kod sayacı kodun kendisine yazılır", async () => {
  const geri = sahteAg();
  try {
    const env = ortam();
    await altmisSoruSorulmus(env);
    await env.__depo.put("ip:2001:db8:1:2::/64", 149);
    assert.equal((await istegiIsle(istek({ davet: "q9x4r" }), env)).status, 200); // 150.
    assert.equal(await env.__depo.get("dk:q9x4r"), 1);
    const dolu = await istegiIsle(istek({ davet: "q9x4r" }), env); // 151.
    assert.equal(dolu.status, 429);
    assert.equal((await dolu.json()).kod, "gunluk");
  } finally { geri(); }
});

test("kapı: kod 60 soruyu doldurunca 61. soru 'genel' alır, başka IP'den de", async () => {
  const geri = sahteAg();
  try {
    const env = ortam({ DAVET_KOD_GUNLUK: "2" });
    assert.equal((await istegiIsle(istek({ davet: "k7m2a" }), env)).status, 200);
    assert.equal((await istegiIsle(istek({ davet: "k7m2a" }), env)).status, 200);
    const baska = new Request("http://x/api/sohbet", {
      method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": "198.51.100.9" },
      body: JSON.stringify({ mesajlar: [{ rol: "user", icerik: "İngilizce seviyen?" }], dogrulama: "jeton", davet: "k7m2a" }),
    });
    const dolu = await istegiIsle(baska, env);
    assert.equal(dolu.status, 429);
    const v = await dolu.json();
    assert.equal(v.kod, "genel");
    assert.equal(v.hata, "İkiz bugün çok soru aldı. Devamı için bana e-postayla yazabilirsiniz.");
  } finally { geri(); }
});
