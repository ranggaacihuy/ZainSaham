package market

import (
	"context"
	"encoding/json"
	"encoding/xml"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/ranggaacihuy/zainsaham/backend/internal/config"
	"github.com/ranggaacihuy/zainsaham/backend/internal/models"
)

var (
	htmlTag    = regexp.MustCompile(`<[^>]*>`)
	whitespace = regexp.MustCompile(`\s+`)
	imgSrcRe   = regexp.MustCompile(`(?is)<img[^>]+src=["']([^"']+)["']`)
	attrIDRe   = regexp.MustCompile(`data-n-a-id="([^"]+)"`)
	attrTSRe   = regexp.MustCompile(`data-n-a-ts="([^"]+)"`)
	attrSGRe   = regexp.MustCompile(`data-n-a-sg="([^"]+)"`)
	metaTagRe  = regexp.MustCompile(`(?is)<meta\b[^>]*>`)
	metaPropRe = regexp.MustCompile(`(?is)\b(?:property|name)\s*=\s*["']([^"']+)["']`)
	metaContRe = regexp.MustCompile(`(?is)\bcontent\s*=\s*["']([^"']+)["']`)
)

type NewsFeed struct {
	baseURL string
	limit   int
	http    *http.Client
}

func NewNewsFeed(cfg config.News) *NewsFeed {
	return &NewsFeed{
		baseURL: strings.TrimRight(cfg.BaseURL, "/"),
		limit:   max(1, cfg.Limit),
		http:    &http.Client{Timeout: 20 * time.Second},
	}
}

func (n *NewsFeed) Fetch(ctx context.Context, ticker string) ([]models.News, error) {
	ticker = strings.ToUpper(strings.TrimSpace(ticker))
	endpoint := n.baseURL + "/rss/search?" + url.Values{
		"q":    {fmt.Sprintf(`"%s" saham`, ticker)},
		"hl":   {"id"},
		"gl":   {"ID"},
		"ceid": {"ID:id"},
	}.Encode()

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (ZainSaham)")

	resp, err := n.http.Do(req)
	if err != nil {
		return nil, fmt.Errorf("berita %s gagal diambil: %w", ticker, err)
	}
	defer resp.Body.Close()

	if resp.StatusCode >= http.StatusBadRequest {
		return nil, fmt.Errorf("berita %s gagal diambil: HTTP %d", ticker, resp.StatusCode)
	}

	raw, err := io.ReadAll(io.LimitReader(resp.Body, 10<<20))
	if err != nil {
		return nil, fmt.Errorf("berita %s gagal diambil: %w", ticker, err)
	}

	items, err := parseNews(ticker, raw, n.limit)
	if err != nil {
		return nil, err
	}

	n.enrichImages(ctx, items)

	return items, nil
}

func parseNews(ticker string, raw []byte, limit int) ([]models.News, error) {
	var feed struct {
		Channel struct {
			Items []struct {
				Title       string `xml:"title"`
				Link        string `xml:"link"`
				PubDate     string `xml:"pubDate"`
				Description string `xml:"description"`
				Source      string `xml:"source"`
				Media       []struct {
					URL string `xml:"url,attr"`
				} `xml:"content"`
				Thumbnail []struct {
					URL string `xml:"url,attr"`
				} `xml:"thumbnail"`
				Enclosure struct {
					URL  string `xml:"url,attr"`
					Type string `xml:"type,attr"`
				} `xml:"enclosure"`
			} `xml:"item"`
		} `xml:"channel"`
	}

	if err := xml.Unmarshal(raw, &feed); err != nil {
		return nil, fmt.Errorf("berita %s gagal dibaca: %w", ticker, err)
	}

	seen := map[string]bool{}
	var items []models.News

	for _, item := range feed.Channel.Items {
		source := truncate(strings.TrimSpace(item.Source), 100)
		title := strings.TrimSpace(strings.TrimSuffix(strings.TrimSpace(item.Title), " - "+source))
		link := strings.TrimSpace(item.Link)
		description := cleanText(item.Description)

		if title == "" || link == "" || len(link) > 500 || seen[link] {
			continue
		}

		if !strings.Contains(strings.ToUpper(title+" "+description), ticker) {
			continue
		}

		seen[link] = true

		news := models.News{Title: truncate(title, 255), SourceURL: link}
		if source != "" {
			news.Source = new(source)
		}

		if published, err := time.Parse(time.RFC1123, strings.TrimSpace(item.PubDate)); err == nil {
			news.PublishedAt = new(published.UTC())
		}

		content := strings.TrimSpace(strings.TrimSuffix(strings.TrimPrefix(description, title), source))
		if len([]rune(content)) >= 20 {
			news.Content = new(content)
		}

		var candidates []string
		for _, m := range item.Media {
			candidates = append(candidates, m.URL)
		}
		for _, t := range item.Thumbnail {
			candidates = append(candidates, t.URL)
		}
		if strings.HasPrefix(strings.ToLower(item.Enclosure.Type), "image/") || item.Enclosure.Type == "" {
			candidates = append(candidates, item.Enclosure.URL)
		}
		if m := imgSrcRe.FindStringSubmatch(item.Description); len(m) >= 2 {
			candidates = append(candidates, m[1])
		}
		for _, rawImg := range candidates {
			if valid := normalizeImageURL(rawImg, link); valid != "" {
				news.ImageURL = new(valid)
				break
			}
		}

		items = append(items, news)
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

func (n *NewsFeed) enrichImages(ctx context.Context, items []models.News) {
	var indices []int
	for i := range items {
		if items[i].ImageURL == nil || *items[i].ImageURL == "" {
			indices = append(indices, i)
		}
	}
	if len(indices) == 0 {
		return
	}

	client := &http.Client{Timeout: 7 * time.Second}
	jobs := make(chan int, len(indices))
	for _, idx := range indices {
		jobs <- idx
	}
	close(jobs)

	workers := min(4, len(indices))
	var wg sync.WaitGroup
	wg.Add(workers)
	for range workers {
		go func() {
			defer wg.Done()
			for idx := range jobs {
				if ctx.Err() != nil {
					return
				}
				itemCtx, cancel := context.WithTimeout(ctx, 8*time.Second)
				img := resolveArticleImage(itemCtx, client, items[idx].SourceURL)
				cancel()
				if img != "" {
					items[idx].ImageURL = new(img)
				}
			}
		}()
	}
	wg.Wait()
}

func resolveArticleImage(ctx context.Context, client *http.Client, rawURL string) string {
	targetURL := rawURL
	if strings.Contains(rawURL, "news.google.com") {
		resolved := resolveGoogleNewsURL(ctx, client, rawURL)
		if resolved == "" || strings.Contains(resolved, "news.google.com") {
			return ""
		}
		targetURL = resolved
	}

	return fetchOGImage(ctx, client, targetURL)
}

func resolveGoogleNewsURL(ctx context.Context, client *http.Client, rawURL string) string {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return ""
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")

	resp, err := client.Do(req)
	if err != nil {
		return ""
	}
	defer resp.Body.Close()

	if finalURL := resp.Request.URL.String(); finalURL != "" && !strings.Contains(finalURL, "news.google.com") {
		return finalURL
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		return ""
	}

	s := string(body)
	idM, tsM, sgM := attrIDRe.FindStringSubmatch(s), attrTSRe.FindStringSubmatch(s), attrSGRe.FindStringSubmatch(s)
	if len(idM) < 2 || len(tsM) < 2 || len(sgM) < 2 {
		return ""
	}

	inner, err := json.Marshal([]any{
		"garturlreq",
		[]any{
			[]any{"en-ID", "ID", []any{"FINANCE_TOP_INDICES", "WEB_TEST_1_0_0"}, nil, nil, 1, 1, "ID:en", nil, 180, nil, nil, nil, nil, nil, 0},
			"en-ID", "ID", 1, []int{2, 3, 4, 8}, 1, 0, "655000234", 0, 0, nil, 0,
		},
		idM[1],
		tsM[1],
		sgM[1],
	})
	if err != nil {
		return ""
	}

	outer, err := json.Marshal([]any{[]any{[]any{"Fbv4je", string(inner), nil, "generic"}}})
	if err != nil {
		return ""
	}

	form := url.Values{"f.req": {string(outer)}}.Encode()
	postReq, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://news.google.com/_/DotsSplashUi/data/batchexecute", strings.NewReader(form))
	if err != nil {
		return ""
	}
	postReq.Header.Set("Content-Type", "application/x-www-form-urlencoded;charset=UTF-8")
	postReq.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")

	postResp, err := client.Do(postReq)
	if err != nil {
		return ""
	}
	defer postResp.Body.Close()

	postBody, err := io.ReadAll(io.LimitReader(postResp.Body, 256<<10))
	if err != nil {
		return ""
	}

	for line := range strings.SplitSeq(string(postBody), "\n") {
		line = strings.TrimSpace(line)
		if !strings.HasPrefix(line, "[[") {
			continue
		}
		var outerArr [][]any
		if json.Unmarshal([]byte(line), &outerArr) != nil || len(outerArr) == 0 || len(outerArr[0]) <= 2 {
			continue
		}
		payloadStr, ok := outerArr[0][2].(string)
		if !ok {
			continue
		}
		var resArr []any
		if json.Unmarshal([]byte(payloadStr), &resArr) == nil && len(resArr) > 1 {
			if target, ok := resArr[1].(string); ok && strings.HasPrefix(target, "http") {
				return target
			}
		}
	}

	return ""
}

func fetchOGImage(ctx context.Context, client *http.Client, pageURL string) string {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, pageURL, nil)
	if err != nil {
		return ""
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")

	resp, err := client.Do(req)
	if err != nil {
		return ""
	}
	defer resp.Body.Close()

	if resp.StatusCode >= http.StatusBadRequest {
		return ""
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, 256<<10))
	if err != nil {
		return ""
	}

	for _, tag := range metaTagRe.FindAllString(string(body), -1) {
		p := metaPropRe.FindStringSubmatch(tag)
		c := metaContRe.FindStringSubmatch(tag)
		if len(p) < 2 || len(c) < 2 {
			continue
		}
		name := strings.ToLower(strings.TrimSpace(p[1]))
		if name == "og:image" || name == "twitter:image" || name == "twitter:image:src" {
			if img := normalizeImageURL(c[1], pageURL); img != "" {
				return img
			}
		}
	}

	return ""
}

func normalizeImageURL(rawImg, basePageURL string) string {
	imgURL := strings.TrimSpace(html.UnescapeString(rawImg))
	if imgURL == "" || strings.HasPrefix(imgURL, "data:") {
		return ""
	}
	if strings.HasPrefix(imgURL, "//") {
		imgURL = "https:" + imgURL
	} else if strings.HasPrefix(imgURL, "/") {
		if u, err := url.Parse(basePageURL); err == nil && u.Scheme != "" && u.Host != "" {
			imgURL = u.Scheme + "://" + u.Host + imgURL
		}
	}
	if (!strings.HasPrefix(imgURL, "http://") && !strings.HasPrefix(imgURL, "https://")) || len(imgURL) > 1000 {
		return ""
	}

	return imgURL
}

func cleanText(value string) string {
	text := html.UnescapeString(htmlTag.ReplaceAllString(value, " "))
	text = strings.ReplaceAll(text, " ", " ")

	return strings.TrimSpace(whitespace.ReplaceAllString(text, " "))
}

func truncate(value string, limit int) string {
	runes := []rune(value)
	if len(runes) <= limit {
		return value
	}

	return string(runes[:limit])
}
