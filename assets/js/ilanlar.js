// İlanlar kök dizindeki ilanlar.json dosyasından okunur.
(function () {
    var list = document.getElementById("job-list");

    function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text) node.textContent = text;
        return node;
    }

    function empty(title, message) {
        var box = el("div", "card empty");
        var ns = "http://www.w3.org/2000/svg";
        var svg = document.createElementNS(ns, "svg");
        svg.setAttribute("class", "icon");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("aria-hidden", "true");
        var path = document.createElementNS(ns, "path");
        path.setAttribute("d", "M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7a2.5 2.5 0 1 1-2.5 2.5");
        svg.appendChild(path);
        box.appendChild(svg);
        box.appendChild(el("h3", "", title));
        box.appendChild(el("p", "", message));
        list.replaceChildren(box);
    }

    function render(jobs) {
        if (!jobs.length) {
            empty("Şu an açık ilan yok", "Yine de ekibe katılmak istiyorsan genel başvuru bırakabilirsin.");
            return;
        }
        list.replaceChildren();
        jobs.forEach(function (job) {
            var card = el("article", "card job");
            card.appendChild(el("h3", "", job.baslik));
            var tags = el("div", "job-tags");
            [job.alan, job.tur, job.tarih].forEach(function (value) {
                if (value) tags.appendChild(el("span", "tag", value));
            });
            card.appendChild(tags);
            card.appendChild(el("p", "", job.aciklama));
            var link = el("a", "btn btn-solid", "Bu ilana başvur");
            link.href = "basvuru.html?ilan=" + encodeURIComponent(job.id);
            card.appendChild(link);
            list.appendChild(card);
        });
    }

    fetch("ilanlar.json", { cache: "no-cache" })
        .then(function (response) {
            if (!response.ok) throw new Error(response.status);
            return response.json();
        })
        .then(render)
        .catch(function () {
            empty("İlanlar yüklenemedi", "Sayfayı biraz sonra yenilemeyi dene.");
        });
})();
