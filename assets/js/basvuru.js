(function () {
    var form = document.getElementById("apply-form");
    var select = document.getElementById("job-select");
    var dialog = document.getElementById("notice");
    var button = form.querySelector('button[type="submit"]');

    function showNotice(title, message) {
        document.getElementById("notice-title").textContent = title;
        document.getElementById("notice-message").textContent = message;
        dialog.showModal();
    }

    // İlanları seçim listesine ekle; ?ilan=... ile gelindiyse onu seç.
    var wanted = new URLSearchParams(location.search).get("ilan");
    fetch("ilanlar.json", { cache: "no-cache" })
        .then(function (response) { return response.ok ? response.json() : []; })
        .then(function (jobs) {
            jobs.forEach(function (job) {
                var option = new Option(job.baslik, job.baslik);
                select.add(option);
                if (String(job.id) === wanted) option.selected = true;
            });
        })
        .catch(function () {});

    form.addEventListener("submit", function (event) {
        event.preventDefault();

        if (!window.BASVURU_ADRESI) {
            showNotice("Başvurular henüz açılmadı", "Başvuru alımı kısa süre içinde başlayacak. Şimdilik hiçbir bilgin gönderilmedi ya da kaydedilmedi.");
            return;
        }

        button.disabled = true;
        fetch(window.BASVURU_ADRESI, {
            method: "POST",
            headers: { Accept: "application/json" },
            body: new FormData(form)
        })
            .then(function (response) {
                if (!response.ok) throw new Error(response.status);
                form.reset();
                showNotice("Başvurun alındı", "Teşekkürler. Uygun görülürse e-posta ile sana ulaşılacak.");
            })
            .catch(function () {
                showNotice("Gönderilemedi", "Bağlantını kontrol edip tekrar dene. Yazdıkların formda duruyor.");
            })
            .finally(function () { button.disabled = false; });
    });
})();
