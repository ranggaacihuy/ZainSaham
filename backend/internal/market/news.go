package market

import (
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"html"
	"io"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/ranggaacihuy/zainsaham/backend/internal/config"
	"github.com/ranggaacihuy/zainsaham/backend/internal/models"
)

var (
	htmlTag      = regexp.MustCompile(`<[^>]*>`)
	imageMeta    = regexp.MustCompile(`(?i)<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]*>`)
	contentAttr  = regexp.MustCompile(`(?i)content=["']([^"']+)["']`)
	companyNoise = regexp.MustCompile(`(?i)\bperusahaan perseroan\b|\(persero\)|\bpt\b\.?|\btbk\b\.?`)
)

type statusError int

func (e statusError) Error() string { return fmt.Sprintf("HTTP %d", int(e)) }

func retryable(err error) bool {
	var status statusError
	return !errors.As(err, &status) || status == http.StatusTooManyRequests || status >= http.StatusInternalServerError
}

type NewsFeed struct {
	baseURL     string
	limit       int
	http        *http.Client
	pages       *http.Client
	retryDelays []time.Duration
}

func NewNewsFeed(cfg config.News) *NewsFeed {
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.DialContext = (&net.Dialer{Timeout: 10 * time.Second, Control: publicAddress}).DialContext

	return &NewsFeed{
		baseURL:     strings.TrimRight(cfg.BaseURL, "/"),
		limit:       max(1, cfg.Limit),
		http:        &http.Client{Timeout: 20 * time.Second},
		pages:       &http.Client{Timeout: 20 * time.Second, Transport: transport},
		retryDelays: []time.Duration{2 * time.Second, 5 * time.Second},
	}
}

func (n *NewsFeed) Fetch(ctx context.Context, ticker, company string) ([]models.News, error) {
	ticker = strings.ToUpper(strings.TrimSpace(ticker))
	raw, err := n.search(ctx, fmt.Sprintf(`"%s" saham`, ticker))
	if err != nil {
		return nil, fmt.Errorf("berita %s gagal diambil: %w", ticker, err)
	}

	items, err := parseNews(ticker, n.limit, raw)
	company = strings.Join(strings.Fields(companyNoise.ReplaceAllString(company, " ")), " ")
	if err != nil || len(items) >= n.limit/2 || company == "" {
		return items, err
	}

	more, err := n.search(ctx, fmt.Sprintf(`"%s" saham %s`, ticker, company))
	if err != nil {
		return items, nil
	}
	if merged, err := parseNews(ticker, n.limit, raw, more); err == nil {
		items = merged
	}

	return items, nil
}

func (n *NewsFeed) ArticleImage(ctx context.Context, pageURL string) *string {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()

	raw, page, err := get(ctx, n.pages, pageURL, 256<<10)
	if err != nil {
		if retryable(err) {
			return nil
		}
		return new("")
	}

	if match := contentAttr.FindSubmatch(imageMeta.Find(raw)); match != nil {
		if image := imageURL(page, string(match[1])); image != nil {
			return image
		}
	}

	return new("")
}

func (n *NewsFeed) search(ctx context.Context, query string) ([]byte, error) {
	endpoint := n.baseURL + "/news/search?" + url.Values{
		"q":       {query},
		"format":  {"rss"},
		"setlang": {"id"},
		"cc":      {"ID"},
		"count":   {strconv.Itoa(n.limit)},
	}.Encode()

	for attempt := 0; ; attempt++ {
		raw, _, err := get(ctx, n.http, endpoint, 10<<20)
		if err == nil || !retryable(err) || attempt >= len(n.retryDelays) {
			return raw, err
		}

		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-time.After(n.retryDelays[attempt]):
		}
	}
}

func get(ctx context.Context, client *http.Client, target string, limit int64) ([]byte, *url.URL, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, target, nil)
	if err != nil {
		return nil, nil, err
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (ZainSaham)")

	resp, err := client.Do(req)
	if err != nil {
		return nil, nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode >= http.StatusBadRequest {
		return nil, nil, statusError(resp.StatusCode)
	}

	raw, err := io.ReadAll(io.LimitReader(resp.Body, limit))
	return raw, resp.Request.URL, err
}

func publicAddress(_, address string, _ syscall.RawConn) error {
	host, _, err := net.SplitHostPort(address)
	if err != nil {
		return err
	}
	if ip := net.ParseIP(host); ip == nil || !ip.IsGlobalUnicast() || ip.IsPrivate() {
		return fmt.Errorf("alamat %s tidak boleh diakses", host)
	}

	return nil
}

func parseNews(ticker string, limit int, feeds ...[]byte) ([]models.News, error) {
	tickerWord := regexp.MustCompile(`\b` + regexp.QuoteMeta(ticker) + `\b`)
	seen := map[string]bool{}
	var items []models.News

	for _, raw := range feeds {
		var feed struct {
			Channel struct {
				Items []struct {
					Title       string `xml:"title"`
					Link        string `xml:"link"`
					PubDate     string `xml:"pubDate"`
					Description string `xml:"description"`
					Source      string `xml:"Source"`
					Image       string `xml:"Image"`
				} `xml:"item"`
			} `xml:"channel"`
		}

		if err := xml.Unmarshal(raw, &feed); err != nil {
			return nil, fmt.Errorf("berita %s gagal dibaca: %w", ticker, err)
		}

		for _, item := range feed.Channel.Items {
			title := cleanText(item.Title)
			link := articleURL(item.Link)
			description := cleanText(item.Description)

			if title == "" || link == "" || seen[link] || strings.Contains(link, "/tag/") || !tickerWord.MatchString(title+" "+description) {
				continue
			}

			seen[link] = true

			news := models.News{Title: truncate(title, 255), SourceURL: link, ImageURL: imageURL(nil, item.Image)}
			if source := truncate(strings.TrimSpace(item.Source), 100); source != "" {
				news.Source = new(source)
			}

			if published, err := time.Parse(time.RFC1123, strings.TrimSpace(item.PubDate)); err == nil {
				news.PublishedAt = new(published.UTC())
			}

			if len([]rune(description)) >= 20 {
				news.Content = new(description)
			}

			items = append(items, news)
		}
	}

	sort.SliceStable(items, func(i, j int) bool {
		if items[i].PublishedAt == nil || items[j].PublishedAt == nil {
			return items[j].PublishedAt == nil && items[i].PublishedAt != nil
		}
		return items[i].PublishedAt.After(*items[j].PublishedAt)
	})

	if len(items) > limit {
		items = items[:limit]
	}

	return items, nil
}

func articleURL(link string) string {
	if bing, err := url.Parse(strings.TrimSpace(link)); err == nil && strings.HasSuffix(bing.Hostname(), "bing.com") {
		link = bing.Query().Get("url")
	}

	return webURL(nil, link, 500)
}

func imageURL(page *url.URL, raw string) *string {
	image := webURL(page, html.UnescapeString(raw), 1000)
	if image == "" {
		return nil
	}
	if rest, ok := strings.CutPrefix(image, "http://"); ok {
		image = "https://" + rest
	}

	return &image
}

func webURL(base *url.URL, raw string, limit int) string {
	target, err := url.Parse(strings.TrimSpace(raw))
	if err != nil {
		return ""
	}
	if base != nil {
		target = base.ResolveReference(target)
	}
	if target.Host == "" || (target.Scheme != "http" && target.Scheme != "https") || len(target.String()) > limit {
		return ""
	}

	return target.String()
}

func cleanText(value string) string {
	return strings.Join(strings.Fields(html.UnescapeString(htmlTag.ReplaceAllString(value, " "))), " ")
}

func truncate(value string, limit int) string {
	runes := []rune(value)
	if len(runes) <= limit {
		return value
	}

	return string(runes[:limit])
}
