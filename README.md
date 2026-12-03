# Cabinet d'Edina — Akademiler Kıraathanesi

Busena, Cattleya, Claire ve Lumiera akademilerinin makalelerini, **The Daily** bültenlerini ve Edina gazetelerini bir arada okumak, tartışmak ve yeni makaleler yazmak için Viktorya dönemi temalı, sunucusuz bir web uygulaması. Çevrimdışı çalışır (PWA + `sw.js`).

## Neler var

| Bölüm | İçerik |
|---|---|
| **Ön Sayfa** | Gündemin başındaki madde ya da günün makalesi, akademiler, matbuat, günün kavramı, kaldığınız yer |
| **Kütüphane** | 191 eser: süzme, sıralama, okundu/okuma listesi işaretleri |
| **Okuyucu** | İçindekiler, kavram bağlantıları, metinden alıntıyla **çıkarım** ekleme, münazara (Lehte / Aleyhte / Soru / Şerh), yanıt makalesi, `.md` ve paket dışa aktarma |
| **Kavramlar** | 69 kavramlık lügat: geçtiği eserler ve bağlamları, akademilere göre dağılım, birlikte anılan kavramlar, okur tanımları, kavram münazarası, yeni kavram önerme |
| **Kavram Ağı** | Aynı eserlerde birlikte anılan kavramların SVG ağı: kategoriye göre süzme, komşuları vurgulama |
| **Kronoloji** | Kadim Çağ'dan Cumhuriyet Çağı'na dönem ve olaylar; her kayıt kavramına ve eserlerine bağlı |
| **Gündem** | Yeni makaleler ve önergeler: oylama (Katılıyorum / Karşıyım / Çekimser), münazara, karara bağlama |
| **Kalem** | Markdown editörü, canlı önizleme, otomatik taslak, `.md` / `.txt` / `.docx` dosyasından yükleme |
| **Arşiv** | “Mektup” (.json) dışa/içe aktarma; `.md`, `.txt` ve `.docx` dosyalarını içe aktarma; profil; çevrimdışı önbellek |

Yazılar, yorumlar, oylar ve çıkarımlar tarayıcının `localStorage` alanında saklanır. Başka okurlarla paylaşmak için **Arşiv › Mektubu indir** ile dosyayı gönderin; karşı taraf içe aktardığında her şey kimliklerine göre birleşir (oylar okur adına göre birleştirilir, silinenler de silinir).

## Yerelde çalıştırma

```bash
python -m http.server 8000
# http://localhost:8000
```

`index.html` dosyayı doğrudan açarak (file://) çalışmaz: tarayıcı içerik dosyalarının okunmasına izin vermez.

## GitHub Pages'te yayımlama

1. Bu klasörü bir depoya gönderin (`sources/` ve `.zip` dosyaları `.gitignore` ile hariç tutulur).
2. **Settings › Pages › Build and deployment**: *Deploy from a branch*, `main` / `(root)`.
3. Her dağıtımda `sw.js` içindeki `VERSION` değerini artırın; açık sayfalar “yeni baskı hazır” bildirimi gösterir.

## Kütüphaneye kalıcı eser eklemek

Uygulama içinde yazılanlar yalnızca o tarayıcıda durur. Bir eseri herkesin göreceği kütüphaneye eklemek için:

1. Belgeyi (`.docx`, `.md`, `.txt` ya da `.pdf`) `sources/<Akademi Adı>/` altına koyun.
2. `python tools/build_content.py` çalıştırın: `content/library.json`, `content/media/` ve `content/pdf/` yeniden üretilir (yalnızca Python standart kütüphanesi; Pillow kuruluysa büyük görseller küçültülür).
3. Değişiklikleri depoya gönderin.

Kavram listesi `content/concepts.json` dosyasındadır; `aliases` alanı metinde aranacak yazılışları/kökleri belirler.

Kronoloji `content/timeline.json` dosyasındadır (elle düzenlenir). Her olayda `era`, `from` (`YYYY`, `YYYY-MM` ya da `YYYY-MM-DD`), isteğe bağlı `to` (`""` = sürmekte), `approx`, `kind` (`donem` / `olay`), `concept` (kavram kimliği) ve `articles` (eser kimlikleri) bulunur.

## Notlar

- PDF eserler tarayıcının kendi görüntüleyicisinde açılır ve tam metin aramaya dahil değildir.
- Gramofondaki müzikler (`audio/`) akışla çalınır; çevrimdışı önbelleğe alınmaz.
- Yazı tipleri Google Fonts'tan yüklenir ve ilk ziyaretten sonra önbelleğe alınır.
