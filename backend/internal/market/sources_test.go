package market

import (
	"context"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/ranggaacihuy/zainsaham/backend/internal/database"
	"github.com/ranggaacihuy/zainsaham/backend/internal/models"
)

const timeseriesFixture = `{"timeseries":{"result":[
	{"meta":{"type":["quarterlyTotalRevenue"]},"quarterlyTotalRevenue":[
		{"asOfDate":"2026-03-31","periodType":"3M","reportedValue":{"raw":1000}},
		{"asOfDate":"2026-06-30","periodType":"3M","reportedValue":{"raw":1200}}]},
	{"meta":{"type":["quarterlyNetIncome"]},"quarterlyNetIncome":[
		{"asOfDate":"2026-06-30","periodType":"3M","reportedValue":{"raw":300}}]},
	{"meta":{"type":["quarterlyTotalAssets"]},"quarterlyTotalAssets":[
		null,
		{"asOfDate":"2026-06-30","periodType":"3M","reportedValue":{"raw":10000}}]},
	{"meta":{"type":["quarterlyTotalLiabilitiesNetMinorityInterest"]},"quarterlyTotalLiabilitiesNetMinorityInterest":[
		{"asOfDate":"2026-06-30","periodType":"3M","reportedValue":{"raw":6000}}]},
	{"meta":{"type":["quarterlyStockholdersEquity"]},"quarterlyStockholdersEquity":[
		{"asOfDate":"2026-06-30","periodType":"3M","reportedValue":{"raw":4000}}]},
	{"meta":{"type":["quarterlyBasicEPS"]},"quarterlyBasicEPS":[
		{"asOfDate":"2026-06-30","periodType":"3M","reportedValue":{"raw":12.345}}]},
	{"meta":{"type":["annualNetIncome"]},"annualNetIncome":[
		{"asOfDate":"2025-12-31","periodType":"12M","reportedValue":{"raw":1100}}]},
	{"meta":{"type":["annualTotalRevenue"]},"annualTotalRevenue":[
		{"asOfDate":"2025-12-31","periodType":"12M","reportedValue":{"raw":4400}}]},
	{"meta":{"type":["annualStockholdersEquity"]},"annualStockholdersEquity":[
		{"asOfDate":"2025-12-31","periodType":"12M","reportedValue":{"raw":4000}}]}
],"error":null}}`

func bingFixture(base string) string {
	link := func(path string) string {
		return "http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;url=" + url.QueryEscape(base+path) + "&amp;mkt=id-id"
	}

	return `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:News="https://www.bing.com:443/news/search?q=BBCA&amp;format=rss"><channel>
	<item>
		<title>BBCA buyback saham Rp5 triliun</title>
		<link>` + link("/bbca-buyback") + `</link>
		<description>Bank Central Asia menyiapkan buyback saham Rp5 triliun tahun ini.</description>
		<pubDate>Wed, 21 Oct 2026 07:00:00 GMT</pubDate>
		<News:Source>Bloomberg Technoz</News:Source>
		<News:Image>http://www.bing.com/th?id=ONUT.bbca&amp;pid=News</News:Image>
	</item>
	<item>
		<title>Asing lepas BBCA saat IHSG menguat &amp;amp; rupiah melemah</title>
		<link>` + link("/bbca-asing") + `</link>
		<description>Net sell asing mencapai Rp1,6 triliun sepanjang pekan ini.</description>
		<pubDate>Fri, 23 Oct 2026 05:43:22 GMT</pubDate>
		<News:Source>Databoks</News:Source>
	</item>
	<item>
		<title>BBCA dibahas di forum investor</title>
		<link>` + link("/tanpa-gambar") + `</link>
		<pubDate>Thu, 22 Oct 2026 05:00:00 GMT</pubDate>
		<News:Source>Forum</News:Source>
	</item>
	<item>
		<title>BBCA siapkan dividen interim</title>
		<link>` + link("/gangguan") + `</link>
		<description>Rencana dividen interim BBCA dibahas dalam paparan publik.</description>
		<pubDate>Thu, 22 Oct 2026 09:00:00 GMT</pubDate>
		<News:Source>Kontan</News:Source>
	</item>
	<item>
		<title>Saham BBCA</title>
		<link>` + link("/tag/saham-bbca") + `</link>
		<pubDate>Fri, 23 Oct 2026 10:00:00 GMT</pubDate>
		<News:Source>Liputan6</News:Source>
	</item>
	<item>
		<title>IHSG ditutup menguat, saham BBCAX dan bbca bergerak</title>
		<link>` + link("/ihsg") + `</link>
		<News:Source>Kontan</News:Source>
	</item>
	<item>
		<title>BBCA buyback saham Rp5 triliun</title>
		<link>` + link("/bbca-buyback") + `</link>
		<News:Source>Bloomberg Technoz</News:Source>
	</item>
	<item>
		<title>BBCA tautan berbahaya</title>
		<link>http://www.bing.com/news/apiclick.aspx?url=javascript%3aalert(1)</link>
	</item>
</channel></rss>`
}

func TestParseFundamentalsBuildsPeriodsAndRatios(t *testing.T) {
	rows, err := parseFundamentals("BBCA.JK", []byte(timeseriesFixture))
	if err != nil {
		t.Fatal(err)
	}

	if len(rows) != 3 || rows[0].Period != "2026-Q2" || rows[1].Period != "2026-Q1" || rows[2].Period != "2025-FY" {
		t.Fatalf("periode = %v", periods(rows))
	}

	q2 := rows[0]
	if q2.PeriodType != "quarterly" || *q2.Revenue != 1200 || *q2.EPS != 12.35 {
		t.Fatalf("Q2 = %+v", q2)
	}
	if *q2.ROE != 30 || *q2.ROA != 12 || *q2.DebtToEquity != 1.5 {
		t.Fatalf("rasio Q2 (disetahunkan) = ROE %v ROA %v DER %v", *q2.ROE, *q2.ROA, *q2.DebtToEquity)
	}

	annual := rows[2]
	if annual.PeriodType != "annual" || *annual.ROE != 27.5 || annual.ROA != nil {
		t.Fatalf("tahunan = %+v", annual)
	}
}

func periods(rows []models.StockFundamental) []string {
	var labels []string
	for _, row := range rows {
		labels = append(labels, row.Period)
	}

	return labels
}

func TestParseNewsReadsBingFeed(t *testing.T) {
	items, err := parseNews("BBCA", 20, []byte(bingFixture("https://news.example")))
	if err != nil {
		t.Fatal(err)
	}

	links := make([]string, len(items))
	for i, item := range items {
		links[i] = item.SourceURL
	}
	want := []string{"https://news.example/bbca-asing", "https://news.example/gangguan", "https://news.example/tanpa-gambar", "https://news.example/bbca-buyback"}
	if !slices.Equal(links, want) {
		t.Fatalf("link = %v, want %v", links, want)
	}

	latest := items[0]
	if latest.Title != "Asing lepas BBCA saat IHSG menguat & rupiah melemah" || *latest.Source != "Databoks" || latest.ImageURL != nil {
		t.Fatalf("berita terbaru = %+v", latest)
	}
	if latest.Content == nil || *latest.Content != "Net sell asing mencapai Rp1,6 triliun sepanjang pekan ini." {
		t.Fatalf("isi = %v", latest.Content)
	}
	if latest.PublishedAt == nil || latest.PublishedAt.Format(time.RFC3339) != "2026-10-23T05:43:22Z" {
		t.Fatalf("tanggal = %v", latest.PublishedAt)
	}
	if items[2].Content != nil {
		t.Fatalf("isi tanpa deskripsi harus kosong: %q", *items[2].Content)
	}
	if image := items[3].ImageURL; image == nil || *image != "https://www.bing.com/th?id=ONUT.bbca&pid=News" {
		t.Fatalf("gambar Bing = %v", image)
	}

	if limited, _ := parseNews("BBCA", 1, []byte(bingFixture("https://news.example"))); len(limited) != 1 {
		t.Fatalf("limit = %d", len(limited))
	}
}

func TestSyncFundamentalsAndNewsAreIdempotent(t *testing.T) {
	var searches, outages atomic.Int32
	fake, baseURL := newFakeYahoo(t, func(symbol string, w http.ResponseWriter, r *http.Request) {
		switch {
		case strings.HasPrefix(r.URL.Path, "/ws/fundamentals-timeseries/"):
			_, _ = w.Write([]byte(timeseriesFixture))
		case r.URL.Path == "/news/search":
			if searches.Add(1) == 1 {
				w.WriteHeader(http.StatusTooManyRequests)
				return
			}
			w.Header().Set("Content-Type", "application/rss+xml")
			_, _ = w.Write([]byte(bingFixture("http://" + r.Host)))
		case r.URL.Path == "/bbca-asing":
			w.Header().Set("Content-Type", "text/html")
			_, _ = w.Write([]byte(`<html><head><meta content="/img/asing.jpg" property="og:image"></head></html>`))
		case r.URL.Path == "/gangguan":
			if outages.Add(1) == 1 {
				w.WriteHeader(http.StatusServiceUnavailable)
				return
			}
			w.Header().Set("Content-Type", "text/html")
			_, _ = w.Write([]byte(`<html><head><meta property="og:image" content="/img/gangguan.jpg"></head></html>`))
		case r.URL.Path == "/tanpa-gambar":
			w.Header().Set("Content-Type", "text/html")
			_, _ = w.Write([]byte(`<html><head><title>Tanpa gambar</title></head></html>`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	})

	service, db := newTestService(t, baseURL)
	stock := createStock(t, db, "BBCA")
	stock.CompanyName = "Perusahaan Perseroan (Persero) PT Bank Central Asia Tbk"
	db.Save(stock)

	for range 2 {
		if count, err := service.SyncFundamentals(context.Background(), stock); err != nil || count != 3 {
			t.Fatalf("fundamental = %d, err %v", count, err)
		}
		if count, err := service.SyncNews(context.Background(), stock); err != nil || count != 4 {
			t.Fatalf("berita = %d, err %v", count, err)
		}
	}

	var fundamentals, news int64
	db.Model(&models.StockFundamental{}).Count(&fundamentals)
	db.Model(&models.News{}).Count(&news)
	if fundamentals != 3 || news != 4 {
		t.Fatalf("tersimpan: %d fundamental, %d berita", fundamentals, news)
	}

	images := map[string]string{}
	var rows []models.News
	db.Find(&rows)
	for _, row := range rows {
		if row.ImageURL != nil {
			images[strings.TrimPrefix(row.SourceURL, baseURL)] = *row.ImageURL
		}
	}
	host := "https://" + strings.TrimPrefix(baseURL, "http://")
	if images["/bbca-asing"] != host+"/img/asing.jpg" || images["/gangguan"] != host+"/img/gangguan.jpg" {
		t.Fatalf("gambar og:image = %v", images)
	}
	if image, checked := images["/tanpa-gambar"]; !checked || image != "" {
		t.Fatalf("halaman tanpa og:image harus tersimpan sebagai string kosong: %v", images)
	}

	fake.mu.Lock()
	pages := map[string]int{}
	var queries []string
	for _, request := range fake.requests {
		pages[request]++
		if search, err := url.Parse(request); err == nil && search.Path == "/news/search" {
			queries = append(queries, search.Query().Get("q"))
		}
	}
	fake.mu.Unlock()
	if pages["/bbca-asing"] != 1 || pages["/tanpa-gambar"] != 1 || pages["/gangguan"] != 2 || pages["/bbca-buyback"] != 0 {
		t.Fatalf("halaman artikel yang diambil = %v", pages)
	}
	first, second := `"BBCA" saham`, `"BBCA" saham Bank Central Asia`
	if want := []string{first, first, second, first, second}; !slices.Equal(queries, want) {
		t.Fatalf("pencarian = %q, want %q", queries, want)
	}

	var stored models.StockFundamental
	db.Where("period = ?", "2025-FY").First(&stored)
	if stored.PeriodType != "annual" {
		t.Fatalf("period_type = %q", stored.PeriodType)
	}
}

func TestSummariesComputeChangeSparklineAndRSI(t *testing.T) {
	_, baseURL := newFakeYahoo(t, func(symbol string, w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, chartJSON(nil, trendDays("2026-08-03", 40)))
	})

	service, db := newTestService(t, baseURL)
	stock := createStock(t, db, "BBCA")
	empty := createStock(t, db, "XXXX")

	if _, err := service.Sync(context.Background(), stock, "3mo"); err != nil {
		t.Fatal(err)
	}

	summaries, err := service.Summaries([]uint{stock.StockID, empty.StockID}, SummaryOptions{Sparkline: 5, RSI: true})
	if err != nil {
		t.Fatal(err)
	}

	summary := summaries[stock.StockID]
	if summary == nil || *summary.ClosePrice != 5390 || *summary.PrevClose != 5380 || *summary.ChangeValue != 10 || *summary.ChangePct != 0.19 {
		t.Fatalf("ringkasan = %+v", summary)
	}
	if summary.PriceDate.String() != "2026-09-11" || len(summary.Sparkline) != 5 || summary.Sparkline[4] != 5390 || summary.RSI14 == nil {
		t.Fatalf("tanggal %v sparkline %v rsi %v", summary.PriceDate, summary.Sparkline, summary.RSI14)
	}

	if _, exists := summaries[empty.StockID]; exists {
		t.Fatal("saham tanpa harga tidak boleh punya ringkasan")
	}
}

func TestPublicAddressRejectsInternalHosts(t *testing.T) {
	for address, allowed := range map[string]bool{
		"127.0.0.1:80":       false,
		"10.0.0.5:443":       false,
		"172.18.0.2:8000":    false,
		"192.168.1.10:80":    false,
		"169.254.169.254:80": false,
		"[::1]:443":          false,
		"93.184.216.34:443":  true,
	} {
		if err := publicAddress("tcp", address, nil); (err == nil) != allowed {
			t.Errorf("%s: err = %v", address, err)
		}
	}
}

func TestMigrateRemovesInvalidNewsLinks(t *testing.T) {
	_, db := newTestService(t, "http://127.0.0.1:1")
	stock := createStock(t, db, "BBCA")
	db.Create(&models.News{StockID: stock.StockID, Title: "Lama", SourceURL: "https://news.google.com/rss/articles/lama"})
	db.Create(&models.News{StockID: stock.StockID, Title: "Tag", SourceURL: "https://news.example/tag/saham-bbca"})
	db.Create(&models.News{StockID: stock.StockID, Title: "Baru", SourceURL: "https://news.example/baru"})

	if err := database.Migrate(db); err != nil {
		t.Fatal(err)
	}

	var links []string
	db.Model(&models.News{}).Pluck("source_url", &links)
	if !slices.Equal(links, []string{"https://news.example/baru"}) {
		t.Fatalf("berita tersisa = %v", links)
	}
}
