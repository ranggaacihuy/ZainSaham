package httpapi_test

import (
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/ranggaacihuy/zainsaham/backend/internal/models"
	"github.com/ranggaacihuy/zainsaham/backend/internal/testutil"
)

func putCloses(t *testing.T, e *env, ticker string, closes map[int]float64) *models.Stock {
	t.Helper()

	stock := testutil.Stock(t, e.db, ticker)
	for daysAgo, closePrice := range closes {
		e.db.Create(&models.StockPrice{
			StockID: stock.StockID, PriceDate: models.NewDate(time.Now().UTC().AddDate(0, 0, -daysAgo)),
			OpenPrice: closePrice, HighPrice: closePrice, LowPrice: closePrice, ClosePrice: closePrice, Volume: 1,
		})
	}

	return stock
}

func moverTickers(r *response, group string) string {
	var tickers []string
	for _, item := range r.get("data.movers." + group).([]any) {
		tickers = append(tickers, item.(map[string]any)["stock"].(map[string]any)["ticker"].(string))
	}

	return fmt.Sprint(tickers)
}

func TestLoginIsLimitedPerEmail(t *testing.T) {
	e := newEnv(t)
	testutil.User(t, e.db, "budi@example.test")
	testutil.User(t, e.db, "sari@example.test")

	for range 10 {
		e.call(http.MethodPost, "/api/login", "", map[string]any{"email": "budi@example.test", "password": "salah"}).
			assertStatus(http.StatusUnauthorized)
	}

	e.call(http.MethodPost, "/api/login", "", map[string]any{"email": "budi@example.test", "password": "rahasia123"}).
		assertStatus(http.StatusTooManyRequests)
	e.call(http.MethodPost, "/api/login", "", map[string]any{"email": "sari@example.test", "password": "rahasia123"}).
		assertStatus(http.StatusOK)
}

func TestPasswordChangeEndsOtherSessions(t *testing.T) {
	e := newEnv(t)
	user := testutil.User(t, e.db, "budi@example.test")
	current := testutil.Token(t, e.db, user)
	other := testutil.Token(t, e.db, user)

	var stored models.PersonalAccessToken
	e.db.Where("tokenable_id = ?", user.UserID).First(&stored)
	if stored.ExpiresAt == nil {
		t.Fatal("token harus punya waktu kedaluwarsa")
	}

	e.call(http.MethodPut, "/api/profile", current, map[string]any{
		"name": "Budi", "email": "budi@example.test", "current_password": "rahasia123",
		"password": "S4ndiBaru!", "password_confirmation": "S4ndiBaru!",
	}).assertStatus(http.StatusOK)

	e.call(http.MethodGet, "/api/me", current, nil).assertStatus(http.StatusOK)
	e.call(http.MethodGet, "/api/me", other, nil).assertStatus(http.StatusUnauthorized)

	e.db.Model(&models.PersonalAccessToken{}).Where("tokenable_id = ?", user.UserID).
		Updates(map[string]any{"expires_at": nil, "created_at": time.Now().UTC().AddDate(0, 0, -31)})
	e.call(http.MethodGet, "/api/me", current, nil).assertStatus(http.StatusUnauthorized)
}

func TestStockSearchTreatsWildcardsLiterally(t *testing.T) {
	e := newEnv(t)
	e.db.Model(testutil.Stock(t, e.db, "AAAA")).Update("company_name", "PT Untung 100% Tbk")
	e.db.Model(testutil.Stock(t, e.db, "BBBB")).Update("company_name", "PT Kode_A Tbk")
	e.db.Model(testutil.Stock(t, e.db, "CCCC")).Update("company_name", "PT Hore! Tbk")
	testutil.Stock(t, e.db, "DDDD")

	for query, ticker := range map[string]string{"100%": "AAAA", "kode_a": "BBBB", "hore!": "CCCC"} {
		e.call(http.MethodGet, "/api/stocks?page=1&q="+url.QueryEscape(query), "", nil).
			assertPath("meta.total", 1).
			assertPath("data.0.ticker", ticker)
	}
}

func TestMoversSkipStocksWithOutdatedPrices(t *testing.T) {
	e := newEnv(t)
	token := testutil.Token(t, e.db, testutil.User(t, e.db, "budi@example.test"))

	putCloses(t, e, "UPPP", map[int]float64{1: 1000, 0: 1030})
	putCloses(t, e, "FRSH", map[int]float64{1: 1000, 0: 1010})
	putCloses(t, e, "DOWN", map[int]float64{1: 1000, 0: 980})
	putCloses(t, e, "STLE", map[int]float64{31: 100, 30: 125})
	putCloses(t, e, "LAGG", map[int]float64{2: 1000, 1: 900})

	dash := e.call(http.MethodGet, "/api/dashboard", token, nil).assertStatus(http.StatusOK)
	if got := moverTickers(dash, "gainers"); got != "[UPPP FRSH]" {
		t.Fatalf("gainers = %s", got)
	}
	if got := moverTickers(dash, "losers"); got != "[DOWN]" {
		t.Fatalf("losers = %s", got)
	}
}

func TestMoversUseDateReachedByMostStocks(t *testing.T) {
	e := newEnv(t)
	token := testutil.Token(t, e.db, testutil.User(t, e.db, "budi@example.test"))
	yesterday := models.NewDate(time.Now().UTC().AddDate(0, 0, -1)).String()

	putCloses(t, e, "EARL", map[int]float64{2: 1000, 1: 1100, 0: 990})
	putCloses(t, e, "AAAA", map[int]float64{2: 1000, 1: 1050})
	putCloses(t, e, "BBBB", map[int]float64{2: 1000, 1: 950})

	dash := e.call(http.MethodGet, "/api/dashboard", token, nil).
		assertStatus(http.StatusOK).
		assertPath("data.movers.gainers.0.summary.change_pct", 10.0).
		assertPath("data.movers.gainers.0.summary.price_date", yesterday)
	if got := moverTickers(dash, "gainers") + moverTickers(dash, "losers"); got != "[EARL AAAA][BBBB]" {
		t.Fatalf("movers = %s", got)
	}
}

func TestWatchlistStatsUseMoversDate(t *testing.T) {
	e := newEnv(t)
	user := testutil.User(t, e.db, "budi@example.test")
	token := testutil.Token(t, e.db, user)

	for ticker, closes := range map[string]map[int]float64{
		"FRSH": {1: 1000, 0: 1010},
		"DOWN": {1: 1000, 0: 970},
		"STLE": {31: 100, 30: 125},
	} {
		e.db.Create(&models.Watchlist{UserID: user.UserID, StockID: putCloses(t, e, ticker, closes).StockID})
	}
	putCloses(t, e, "UPPP", map[int]float64{1: 1000, 0: 1050})

	e.call(http.MethodGet, "/api/dashboard", token, nil).
		assertPath("data.stats.count", 3).
		assertPath("data.stats.avg_change_pct", -1.0).
		assertPath("data.stats.up", 1).
		assertPath("data.stats.down", 1)
}

func TestAnalysisContextKeepsQuarterlyAndAnnualApart(t *testing.T) {
	f := newAnalysisFixture(t)
	for _, period := range []string{"2025-FY", "2024-FY", "2023-FY", "2022-FY", "2021-FY"} {
		f.db.Create(&models.StockFundamental{StockID: f.stock.StockID, Period: period, Revenue: new(4_000_000.0)})
	}
	f.gemini.set(geminiReply("Analisis fundamental."))

	f.analyze("fundamental", nil).assertStatus(http.StatusCreated)

	var periods []string
	for _, point := range storedContext(t, f).Fundamentals {
		periods = append(periods, point.Period+"/"+point.PeriodType)
	}
	want := "[2026-Q2/quarterly 2026-Q1/quarterly 2025-Q4/quarterly 2025-Q3/quarterly 2025-FY/annual 2024-FY/annual 2023-FY/annual 2022-FY/annual]"
	if got := fmt.Sprint(periods); got != want {
		t.Fatalf("periode = %s", got)
	}
	if !strings.Contains(systemText(f.gemini.last()), "quarterly") {
		t.Fatal("instruksi sistem harus membedakan quarterly dan annual")
	}
}

func TestDashboardNewsSkipsDuplicateAndImagelessArticles(t *testing.T) {
	e := newEnv(t)
	user := testutil.User(t, e.db, "budi@example.test")
	token := testutil.Token(t, e.db, user)
	image := new("https://media.example/foto.jpg")

	for i, ticker := range []string{"BREN", "CUAN"} {
		stock := testutil.Stock(t, e.db, ticker)
		e.db.Create(&models.Watchlist{UserID: user.UserID, StockID: stock.StockID})
		e.db.Create(&models.News{StockID: stock.StockID, Title: ticker + " tanpa gambar", SourceURL: fmt.Sprintf("https://media.example/polos-%d", i), PublishedAt: new(time.Now().UTC().Add(time.Hour))})
		e.db.Create(&models.News{StockID: stock.StockID, Title: "BREN dan CUAN naik", SourceURL: "https://media.example/sama", ImageURL: image, PublishedAt: new(time.Now().UTC())})
		e.db.Create(&models.News{StockID: stock.StockID, Title: ticker + " lainnya", SourceURL: fmt.Sprintf("https://media.example/%d", i), ImageURL: image, PublishedAt: new(time.Now().UTC().Add(-time.Hour))})
	}

	e.call(http.MethodGet, "/api/dashboard", token, nil).
		assertStatus(http.StatusOK).
		assertCount("data.news", 3).
		assertPath("data.news.0.source_url", "https://media.example/sama")
}

func TestNewsWithoutImageIsHidden(t *testing.T) {
	e := newEnv(t)
	stock := testutil.StockWithMarketData(t, e.db, "BBCA", 5, 2)
	e.db.Create(&models.News{StockID: stock.StockID, Title: "BBCA tanpa gambar", SourceURL: "https://media.example/polos", PublishedAt: new(time.Now().UTC())})

	e.call(http.MethodGet, fmt.Sprintf("/api/stocks/%d/news", stock.StockID), "", nil).
		assertStatus(http.StatusOK).
		assertCount("data", 2)
	e.call(http.MethodGet, "/api/news", "", nil).
		assertStatus(http.StatusOK).
		assertCount("data", 2)
}
