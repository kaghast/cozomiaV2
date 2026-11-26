# Cozomia — statik site

Üç sayfa, ortak tek CSS ve tek JS dosyası. Derleme gerektirmez; klasörü olduğu gibi sunucuya yükleyebilirsiniz.

```
index.html                              Cozomia ana sayfası (Labs · Academy · Business)
solo-developer.html                     Yapay Zekâ Destekli Solo Developer landing page
atolye-yazilimci-gibi-dusunmek.html     Yazılımcı Gibi Düşünmek atölyesi (ayrı satın alma)
assets/css/style.css                    Tokenlar, 12 kolon grid, tipografi, bileşenler, animasyonlar
assets/js/main.js                       Ayarlar, kaydırma animasyonları, paralaks, form
assets/img/logo.svg, favicon.svg
```

## Yayından önce

1. **iyzico linkleri** — `assets/js/main.js` başındaki `COZOMIA_CONFIG.pay` içine iki linki yapıştırın. `data-pay="program"` ve `data-pay="atolye"` olan tüm butonlar otomatik bu adreslere yönlenir.
2. **Bilgi Al formu** — `COZOMIA_CONFIG.formEndpoint` alanına POST adresini girin (Formspree, WordPress REST uç noktası veya kendi PHP betiğiniz). Boşsa form yalnızca teşekkür ekranını gösterir.
3. **Köşeli parantezli alanlar** — `[FİYAT]`, `[TARİH]`, `[KİŞİ SAYISI]`, `[ÜYELİK SÜRESİ]`, `[GÜN / SAAT]`, `[E-POSTA ADRESİ]`, `[ŞEHİR / ADRES]` vb. HTML içinde arayıp değiştirin.
4. **Yasal sayfalar** — Footer'daki KVKK, mesafeli satış sözleşmesi ve iptal/iade linkleri (`href="#"`) gerçek sayfalara bağlanmalı; iyzico üye işyeri için bu sayfalar gereklidir.
5. **Görseller** — `.ph` sınıflı yer tutucuları `<img>` ile değiştirin.

## Grid sistemi

Mobile-first, 12 kolon:

```html
<div class="container">
  <div class="grid">
    <div class="col-12 md-6 lg-4">…</div>   <!-- mobil 12, tablet 6, masaüstü 4 kolon -->
  </div>
</div>
```

- `.col-N` tüm ekranlar · `.md-N` ≥768px · `.lg-N` ≥1024px · `.lg-start-N` başlangıç kolonu
- `.grid--loose` geniş kolon aralığı (metin + görsel düzenleri), `.grid--flush` aralıksız

## Tipografi

Inter Tight (başlıklar, 200–500), Inter (metin), JetBrains Mono (etiketler). Ölçek `clamp()` ile akışkan; değişkenler `:root` içinde (`--fs-hero` … `--fs-label`).

## WordPress'e taşıma

En kolay yol: CSS ve JS'i temanın `assets` klasörüne koyup `wp_enqueue_style` / `wp_enqueue_script` ile yüklemek, sayfa gövdelerini (header ile footer arası) bir "Özel HTML" bloğuna ya da sayfa şablonuna yapıştırmak. Her sayfanın başındaki gizli `<svg>` ikon sprite'ı da gövdeyle birlikte taşınmalı.
